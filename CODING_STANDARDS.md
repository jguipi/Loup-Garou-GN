# Normes de code (lues à la revue)

Les règles mécaniques (tiret cadratin, attentes fixes) sont vérifiées par `src/texte.test.js`. Ici, les jugements.

- Les tests réutilisent `src/testing/`. Ne recopie pas `env`, `run`, `byRole` ou la fabrique de partie dans un fichier de test.
- Un test attend une condition (`vi.waitFor`, `findBy*`, un locator Playwright), jamais un délai. Une absence à prouver se marque `// attente-negative: <raison>`.
- Une valeur de règle du jeu a un nom (`MAX_LIVES` dans `rules.js`), pas un chiffre au milieu du moteur.
