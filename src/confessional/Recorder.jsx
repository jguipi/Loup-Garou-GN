import React, { useEffect, useRef, useState } from "react";
import { createRecordingComposition, useComputerMicrophone } from "./capture.js";

const formatSeconds = (value) => `${Math.max(0, Math.ceil(value))} s`;

// Enregistreur d'une vidéo courte avec le nom incrusté. Le parent décide où sauver (onSave) et ce qui suit (onSaved).
export default function Recorder({ name, maxSeconds = 30, onSave, onSaved, saveLabel, children }) {
  const cameraRef = useRef(null);
  const reviewRef = useRef(null);
  const recorderRef = useRef(null);
  const chunksRef = useRef([]);
  const streamRef = useRef(null);
  const compositionRef = useRef(null);
  const meterFillRef = useRef(null);
  const stopOnceRef = useRef(false);
  const mountedRef = useRef(true);
  const [stage, setStage] = useState("ready"); // ready | camera | recording | review
  const [cameraReady, setCameraReady] = useState(false);
  const [micLabel, setMicLabel] = useState("");
  const [recordedBlob, setRecordedBlob] = useState(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [reviewPlaying, setReviewPlaying] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    mountedRef.current = true;
    openCamera();
    return () => {
      mountedRef.current = false; // une caméra qui s'ouvre encore sera coupée à son arrivée (voir openCamera)
      const recorder = recorderRef.current;
      if (recorder?.state === "recording") { recorder.ondataavailable = null; recorder.onstop = null; recorder.stop(); }
      streamRef.current?.getTracks().forEach((track) => track.stop());
      compositionRef.current?.stop();
    };
  }, []);

  useEffect(() => {
    if (stage === "camera" && cameraRef.current) cameraRef.current.srcObject = streamRef.current;
  }, [stage, cameraReady]);

  useEffect(() => {
    if (!recordedBlob) { setPreviewUrl(""); return undefined; }
    const url = URL.createObjectURL(recordedBlob);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [recordedBlob]);

  useEffect(() => {
    setReviewPlaying(false);
    if (previewUrl) reviewRef.current?.play().catch(() => {});
  }, [previewUrl]);

  useEffect(() => {
    if (stage !== "recording") return undefined;
    const id = window.setInterval(() => {
      const recorder = recorderRef.current;
      if (recorder?.state === "recording") setSeconds(Math.min(maxSeconds, (Date.now() - recorder.startedAt) / 1000));
    }, 150);
    return () => window.clearInterval(id);
  }, [stage, maxSeconds]);

  // Jauge du micro.
  useEffect(() => {
    const track = cameraReady ? streamRef.current?.getAudioTracks()[0] : null;
    const fill = meterFillRef.current;
    if (!track || !fill) return undefined;
    setMicLabel(track.label || "Micro");
    const context = new AudioContext();
    const analyser = context.createAnalyser();
    analyser.fftSize = 512;
    context.createMediaStreamSource(new MediaStream([track])).connect(analyser);
    const samples = new Uint8Array(analyser.fftSize);
    let frame = 0, level = 0;
    const tick = () => {
      analyser.getByteTimeDomainData(samples);
      let peak = 0;
      for (const sample of samples) peak = Math.max(peak, Math.abs(sample - 128) / 128);
      level = Math.max(peak, level * 0.9);
      fill.style.width = `${Math.min(100, Math.sqrt(level) * 100)}%`;
      fill.dataset.level = level > 0.9 ? "hot" : level > 0.02 ? "ok" : "low";
      frame = requestAnimationFrame(tick);
    };
    tick();
    return () => { cancelAnimationFrame(frame); context.close(); };
  }, [cameraReady, stage === "review"]);

  async function openCamera() {
    setMessage("");
    if (streamRef.current) { setStage("camera"); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: { facingMode: "user" } });
      await useComputerMicrophone(stream);
      if (!mountedRef.current) { stream.getTracks().forEach((track) => track.stop()); return; }
      streamRef.current = stream;
      setCameraReady(true);
      setStage("camera");
    } catch {
      setMessage("La caméra ou le micro n’est pas accessible. Vérifie les permissions du navigateur.");
    }
  }

  function finishRecording() {
    if (stopOnceRef.current || recorderRef.current?.state !== "recording") return;
    stopOnceRef.current = true;
    recorderRef.current.stop();
  }

  function startRecording() {
    if (!streamRef.current || !cameraRef.current) return;
    try {
      compositionRef.current = createRecordingComposition(cameraRef.current, streamRef.current, name);
      const mimeType = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"].find((type) => MediaRecorder.isTypeSupported(type));
      const recorder = mimeType ? new MediaRecorder(compositionRef.current.stream, { mimeType }) : new MediaRecorder(compositionRef.current.stream);
      chunksRef.current = [];
      stopOnceRef.current = false;
      recorder.ondataavailable = (event) => {
        if (event.data.size) chunksRef.current.push(event.data);
        if (Date.now() - recorder.startedAt >= maxSeconds * 1000) window.queueMicrotask(finishRecording);
      };
      recorder.onstop = () => {
        setRecordedBlob(new Blob(chunksRef.current, { type: recorder.mimeType || "video/webm" }));
        compositionRef.current?.stop();
        compositionRef.current = null;
        setStage("review");
        setSeconds(Math.min(maxSeconds, (Date.now() - recorder.startedAt) / 1000));
      };
      recorder.startedAt = Date.now();
      recorderRef.current = recorder;
      recorder.start(250);
      setSeconds(0);
      setStage("recording");
      window.setTimeout(() => { if (recorderRef.current === recorder && recorder.state === "recording") finishRecording(); }, maxSeconds * 1000);
    } catch (error) {
      compositionRef.current?.stop();
      compositionRef.current = null;
      setMessage(error.message || "Impossible de préparer la vidéo avec son incrustation.");
    }
  }

  function retake() { setRecordedBlob(null); setStage("camera"); setSeconds(0); }

  async function save() {
    setBusy(true);
    try {
      const clip = await onSave(recordedBlob, { seconds });
      setRecordedBlob(null);
      setStage("camera");
      setMessage("");
      onSaved?.(clip);
    } catch (error) {
      setMessage(error.message || "Le clip n’a pas pu être enregistré.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="record-panel" aria-label="Enregistrement vidéo">
      <div className="section-heading">
        <span>{stage === "review" ? "Revois ton extrait" : "À toi la parole"}</span>
        <span className="duration-note">{stage === "review" ? `Durée : ${Math.max(1, Math.round(seconds))} s` : `${maxSeconds} secondes max.`}</span>
      </div>
      <div className={`camera-frame ${stage === "recording" ? "is-recording" : ""} ${stage === "review" ? "is-review" : ""}`}>
        {stage === "review" ? (
          previewUrl && (
            <video key={previewUrl} ref={reviewRef} src={previewUrl} controls playsInline
              onPlay={() => setReviewPlaying(true)} onPause={() => setReviewPlaying(false)} onEnded={() => setReviewPlaying(false)} />
          )
        ) : <video ref={cameraRef} autoPlay muted playsInline />}
        {stage === "review" && previewUrl && !reviewPlaying && (
          <button className="review-play" onClick={() => reviewRef.current?.play()}><span>▶</span> Revoir mon extrait</button>
        )}
        {stage === "review" && <span className="review-pill">▶ EXTRAIT ENREGISTRÉ · PRÉVISUALISATION</span>}
        {!cameraReady && stage !== "review" && <div className="camera-placeholder"><span className="camera-icon">◉</span><span>Prêt quand tu l’es</span></div>}
        {stage === "recording" && <span className="recording-pill"><span /> EN DIRECT</span>}
        {stage === "recording" && <span className="timer">{formatSeconds(maxSeconds - seconds)}</span>}
        {stage === "recording" && (
          <div className="recording-lower-third" aria-hidden="true"><span>CONFESSIONNAL</span><strong>{name}</strong></div>
        )}
      </div>
      {cameraReady && stage !== "review" && (
        <div className="mic-meter" title={micLabel}>
          <span className="mic-label">🎙️ {micLabel}</span>
          <div className="mic-track"><div className="mic-fill" ref={meterFillRef} /></div>
        </div>
      )}
      <div className="record-actions">
        {stage === "ready" ? (
          <button className="primary-button" onClick={openCamera}>Ouvrir la caméra</button>
        ) : stage === "camera" ? (
          <button className="primary-button" onClick={startRecording}>Commencer</button>
        ) : stage === "recording" ? (
          <button className="stop-button" onClick={finishRecording}><span /> Terminer</button>
        ) : (
          <div className="review-actions">
            <button className="secondary-button" onClick={retake}>Reprendre</button>
            <button className="primary-button" onClick={save} disabled={busy}>{busy ? "Enregistrement…" : saveLabel || `Garder pour ${name}`}</button>
          </div>
        )}
      </div>
      {children}
      {message && <p className="message" role="status">{message}</p>}
    </section>
  );
}
