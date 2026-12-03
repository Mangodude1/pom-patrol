# Pom Patrol: Jungle Defense

A 3D tower defense game in ONE file: `index.html` (HTML + CSS + JS, Three.js r160 from unpkg via importmap).
Pomeranian dog towers defend their den from waves of cats on a randomized winding jungle road.
Built for a school "vibe coding" assignment and published on GitHub (and GitHub Pages).

## Layout
- `index.html`: the game. This is the only file that ships. Sections are marked with banner comments:
  CONFIG, GAME STATE, MODELS, WORLD (swappable, `buildWorld`), ENEMIES, TOWERS, PROJECTILES, UPGRADES, INPUT, UI, SOUND, LEGAL GATE, GAME LOOP.
- `SPEC.md`: the original design spec and art direction. Read it before changing visuals.
- `dev/parts/`: the separate source pieces that were merged into index.html: `models.js` (Pom/cat models), `world.js` (3D jungle; readable source in `world-dev/src/`), `ui-kit.html` (UI design system), `sound.js` (WebAudio SFX), `legal-gate.html`. They are reference copies; edit `index.html` directly.
- `dev/versions/`: the step-by-step history (v1 base, v2 types, v3 upgrades, v4 sound/juice, v5 UI, v6 world).
- `tests/`: Python Playwright tests. Run `npm install` (installs three for local test routing), `pip install playwright`, `python -m playwright install chromium`, then e.g. `python tests/test_flow.py 7` (the argument is the map seed).
- Repo docs: README, TERMS, PRIVACY, LEGAL, SECURITY, THIRD_PARTY_NOTICES, LICENSE (MIT), EXPLORE (assignment notes).

## Rules (keep these)
- Must NOT look AI-made: no emojis, no CSS gradients, no purple/blue gradients, no default fonts (Lilita One + Nunito), no generic placeholder copy, handle every edge state.
- UI is bright and toy-like (Bloons TD6-inspired, all original art). The map is creepy and mysterious but readable.
- Security (public repo): no secrets, names, emails or local paths; no eval / new Function / document.write; never build HTML from variables with innerHTML (textContent / createElement / DOMParser for constant SVG); keep the CSP meta tag and the SRI integrity hashes (recompute sha384 if the three.js version changes); all localStorage access in try/catch and validated. Keys: `pompatrol.legal.v1`, `pompatrol.mute`, `pompatrol.best`.
- If the legal docs change, bump the version in the in-game templates AND the .md files so players are asked to accept again, and keep PRIVACY.md accurate to what the game stores.
- Not affiliated with Ninja Kiwi. Never use Bloons assets, names or logos.
- Keep beginner-friendly comments; the code is read by students.
