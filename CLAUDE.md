# Working on Six Degrees

## Branches and releases (the owner's standing instruction)

- New features and fixes go to the `dev` branch first, never straight to `main`.
- Every push to `dev` (or `main`) deploys both to GitHub Pages:
  - `dev` → https://sarathchembali.github.io/Six-Degrees/dev/ — for testing, including on a phone
  - `main` → https://sarathchembali.github.io/Six-Degrees/ — the stable game
- Merge `dev` into `main` only after the owner has tested it and says it looks good.
- Add `?debug` to either address to get the check log (Log button); `?debug=off` hides it.

## Rules of the code

- No hand-written fixes for single cases: when a link is missing or wrong, find the general rule
  (see `src/core/wikidataRules.ts`) and change it for the live check and the importer alike.
- `src/core` is pure (no React, services or UI); ESLint enforces it.
- Wikidata work runs on GitHub Actions (Import from Wikidata, Inspect Wikidata workflows);
  `npm run inspect -- Q.. Q..` shows what Wikidata records and what the live check finds.
