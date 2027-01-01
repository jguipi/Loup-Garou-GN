// Capture vidéo : incrustation du nom (bandeau) et correction du micro.
function drawLowerThird(context, width, height, name) {
  const paddingX = Math.round(width * 0.025);
  const paddingY = Math.round(height * 0.022);
  const accentWidth = Math.max(3, Math.round(width * 0.004));
  const labelSize = Math.max(9, Math.round(width * 0.012));
  let nameSize = Math.max(12, Math.round(width * 0.029));
  const maxTextWidth = width * 0.55 - paddingX * 2 - accentWidth;
  const rightMargin = Math.max(12, Math.round(width * 0.025));
  const bottomMargin = Math.max(12, Math.round(height * 0.035));

  context.save();
  context.font = `700 ${labelSize}px "Segoe UI", Arial, sans-serif`;
  const labelWidth = context.measureText("CONFESSIONNAL").width;
  context.font = `700 ${nameSize}px "Segoe UI", Arial, sans-serif`;
  while (context.measureText(name).width > maxTextWidth && nameSize > 12) {
    nameSize -= 1;
    context.font = `700 ${nameSize}px "Segoe UI", Arial, sans-serif`;
  }

  let displayName = name;
  while (context.measureText(displayName).width > maxTextWidth && displayName.length > 1) {
    displayName = `${displayName.slice(0, -2)}…`;
  }

  const textWidth = Math.max(labelWidth, context.measureText(displayName).width);
  const boxWidth = textWidth + paddingX * 2 + accentWidth;
  const boxHeight = paddingY * 2 + labelSize + Math.max(4, Math.round(nameSize * 0.18)) + nameSize;
  const x = width - rightMargin - boxWidth;
  const y = height - bottomMargin - boxHeight;

  context.fillStyle = "rgba(28, 23, 25, 0.86)";
  context.fillRect(x, y, boxWidth, boxHeight);
  context.fillStyle = "#ee6a42";
  context.fillRect(x, y, accentWidth, boxHeight);

  context.textBaseline = "top";
  context.fillStyle = "#f1a186";
  context.font = `700 ${labelSize}px "Segoe UI", Arial, sans-serif`;
  context.fillText("CONFESSIONNAL", x + accentWidth + paddingX, y + paddingY);
  context.fillStyle = "#ffffff";
  context.font = `700 ${nameSize}px "Segoe UI", Arial, sans-serif`;
  context.fillText(displayName, x + accentWidth + paddingX, y + paddingY + labelSize + Math.max(4, Math.round(nameSize * 0.18)));
  context.restore();
}

export function createRecordingComposition(video, sourceStream, name) {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context || typeof canvas.captureStream !== "function") {
    throw new Error("Ce navigateur ne permet pas d’ajouter le nom à la vidéo.");
  }

  canvas.width = video.videoWidth || 1280;
  canvas.height = video.videoHeight || 720;
  const drawFrame = () => {
    if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.videoWidth) {
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
    } else {
      context.fillStyle = "#211d20";
      context.fillRect(0, 0, canvas.width, canvas.height);
    }
    drawLowerThird(context, canvas.width, canvas.height, name);
    frameId = window.requestAnimationFrame(drawFrame);
  };
  let frameId = window.requestAnimationFrame(drawFrame);
  const canvasStream = canvas.captureStream(30);
  const stream = new MediaStream([
    ...canvasStream.getVideoTracks(),
    ...sourceStream.getAudioTracks(),
  ]);

  return {
    stream,
    stop() {
      window.cancelAnimationFrame(frameId);
      canvasStream.getTracks().forEach((track) => track.stop());
    },
  };
}

const PHONE_MIC = /iphone|ipad|ipod/i;
const MAC_MIC = /macbook|built-in|intégré|integre|imac|mac mini|mac studio|mac pro/i;

// Remplace le micro du flux par celui du Mac quand le navigateur a choisi un iPhone (Caméra de continuité).
export async function useComputerMicrophone(stream) {
  try {
    const track = stream.getAudioTracks()[0];
    if (!track || !PHONE_MIC.test(track.label)) return;
    const inputs = (await navigator.mediaDevices.enumerateDevices()).filter((device) => device.kind === "audioinput");
    const candidates = inputs.filter((device) => !PHONE_MIC.test(device.label) && device.deviceId !== "default" && device.deviceId !== "communications");
    const mic = candidates.find((device) => MAC_MIC.test(device.label)) || candidates[0];
    if (!mic) return;
    const replacement = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: mic.deviceId } } });
    stream.removeTrack(track);
    track.stop();
    stream.addTrack(replacement.getAudioTracks()[0]);
  } catch {
    // On garde le micro choisi par le navigateur.
  }
}
