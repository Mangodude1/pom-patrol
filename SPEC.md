# Pom Patrol: Jungle Defense — Design Spec (from Opus, the advisor)

Single file: ./index.html (HTML + CSS + JS, all inline).
3D with Three.js r160 loaded via importmap from
`https://unpkg.com/three@0.160.0/build/three.module.js` (addons: `https://unpkg.com/three@0.160.0/examples/jsm/`).
A local copy exists at ./node_modules/three for testing only; the final file must use the unpkg URL.

## Theme
Deep jungle at dusk-ish daylight. Pomeranians (towers) defend their dog den from waves of cats (enemies)
that walk a long, unpredictable, curving road through the jungle.

## Hard visual rules (the game must NOT look AI-generated)
- No emojis anywhere (UI, code strings, comments are fine to be plain).
- No CSS gradients at all (no linear/radial-gradient). Flat colors, solid borders, hard drop shadows (`box-shadow: 0 4px 0 #...`) only.
- No purple or blue-ish accents. No sparkle/star icons.
- No default fonts: load Google Fonts "Lilita One" (display: numbers, buttons, titles) and "Nunito" (body, 700/800 weights).
- No placeholder copy ("Lorem", "Welcome to the game!", "Awesome!"). Write short, specific, in-world text.
- Handle edge states: cannot afford (tower card dimmed + price red), invalid placement (ghost tower + range ring turn red), tower at max upgrade ("MAX" state), selling, pausing, game over, victory after final wave, window resize, clicking empty ground deselects.
- Icons: draw them yourself (inline SVG silhouettes or small canvas renders of the 3D models). No external icon images.

## ART DIRECTION UPDATE (from the user, overrides anything below)
- The UI must be BRIGHT and COLORFUL like Bloons TD6: cheerful, saturated, chunky, toy-like. Nothing dark or gloomy in the UI.
  UI panels: warm light wood / bright sky / sunny colors, thick dark outlines, hard drop shadows, chunky rounded buttons.
  UI palette (CSS vars):
  --ui-wood #c98a4b  --ui-wood-dark #8a5428  --ui-panel #f6e3b4 (cream card)  --ui-sky #3fb6e8 (bright blue panels/buttons OK, flat only)
  --ui-lime #8fd14f (go / play / affordable)  --ui-orange #ff9a2e  --ui-gold #ffd23f  --ui-red #e8483b  --ui-ink #2a1a10 (outlines)  --ui-white #fffaf0
  Still: NO gradients of any kind, no purple, no emojis, no default fonts. Flat fills + thick outlines + hard shadows = the Bloons look.
- The MAP can be creepy and mysterious: dense dark jungle, low-lying green-grey fog, twisted trees with hanging vines, glowing mushrooms, drifting fireflies, old mossy stone ruins/statues, dim filtered light. But keep the road and the units readable (cats and Poms must pop against the ground, the road a lighter clay).
- The contrast (bright toy UI over a mysterious jungle) is the intended style.

## BTD6-style UI details (Opus, from research + general knowledge; original art only)
- Top-left: lives and cash as big white Lilita One numbers with a thick dark outline, each with a flat icon to its left; no panel behind them, just floating outlined text over the map (classic BTD look).
- Top-right: "Round 3/30" in the same outlined text, with a round settings/pause button (flat gear-free icon: two vertical bars) beside it, and a mute button.
- Right side: tower shop as a tall rounded panel (sky-blue fill, thick ink outline, wood-colored header strip). Tower cards: 2 columns, cream tile with the portrait, price label in gold outlined text under it. Unaffordable: tile desaturated + price turns red. Hover: card scales up 6% with a quick bounce.
- Upgrade panel (when a tower is selected): slides in on the left, cream card with wood border. Header = tower name + portrait + "Cats stopped: N". Two upgrade paths as rows of 3 tier pips; next buyable tier shown as a big lime button with name + price; bought tiers filled lime; too expensive = button grey with red price; capped path shows "MAX". Targeting row: left/right arrow buttons around "First / Last / Strong / Close". Bottom: orange "Sell for $N" button.
- Bottom-right: big round lime Play button (flat triangle). During a round it becomes the fast-forward toggle (double triangle, orange when 2x on).
- Juice: floating "+$N" gold text where a cat is stopped, round-start banner sliding across ("Round 5"), button press = squash down 4px (shadow shrinks), numbers bump in scale when they change.
- Pause menu: Continue / Restart / Mute. Defeat screen: "The cats got in!" big outlined title, stats (round reached, cats stopped, Poms placed), buttons Try Again (lime) + Restart map with new road (orange). Victory screen after round 30 similar.
- Hotkeys: Space = start round / toggle fast-forward, Backspace or Delete = sell selected, Tab = cycle targeting, , and . = buy path 1/2 upgrade, Esc = cancel placement / deselect / pause.

## Palette (original, for the MAP only now; the UI uses the bright palette above)
--jungle-900 #14241a  (darkest panel bg)
--jungle-700 #1f3a27  (panel)
--jungle-500 #2f5a36  (panel highlight / borders)
--leaf      #6b9b3a
--bark      #5a3b22
--clay      #a8693a  (road)
--gold      #f2b53a
--lives     #d9483b
--cream     #f4ead2  (text)
--ink       #0e1510  (text stroke / hard shadows)
Text on HUD: cream fill with a 3px ink outline (use `-webkit-text-stroke` + `paint-order: stroke fill`) like a cartoon TD game.

## HUD layout (Bloons TD6-inspired structure, original art)
- Top-left: Lives (red paw/heart-free icon: a simple red dog-den house SVG) + number; Gold (gold coin SVG, flat) + number. Big chunky Lilita One numbers.
- Top-right: "Round 3 / 30" counter.
- Right side: vertical shop panel (~230px wide), 2-column grid of tower cards: SVG portrait, name, price. Click card to enter placement mode; Esc or right-click cancels.
- When a placed tower is clicked: upgrade panel slides in on the LEFT side: tower name, pops count, 2 upgrade paths each with 3 tiers (name + price buttons), targeting priority toggle (First / Last / Strong / Close), Sell button (70% refund).
- Bottom-right: big round Play button (start next round) which becomes a fast-forward toggle (1x / 2x) during a round. Use a simple flat triangle SVG.
- Placement: translucent ghost of the tower follows the mouse + range ring on the ground; red when on road/water/too close to another tower or out of bounds.

## LEGAL GATE + SECURITY (user requirement; the repo will be public on GitHub)
### One-tick legal gate (first screen)
- Before the title/game starts, a bright UI card (same toy style) shows: game title, a single checkbox "I have read and agree to the Terms of Service, Privacy Policy and Legal Notices", three text links that open each document in an in-game scrollable modal (not new tabs), and a lime "Start" button disabled until the box is ticked. One tick accepts all three.
- Acceptance stored in localStorage key `pompatrol.legal.v1` = "accepted:<version>" (no timestamp needed). If the documents' version string changes, ask again. If localStorage is unavailable (private mode / throws), just ask every visit; never crash. All storage access wrapped in try/catch.
- Keyboard accessible: checkbox and buttons focusable, Enter/Space work, visible focus ring, modal closes with Esc, focus returns to the link.
- Document text lives in the HTML as static markup (in <template> elements), short and plain-English. The same text also ships as TERMS.md, PRIVACY.md, LEGAL.md in the repo.

### Security rules for the code
- No API keys, tokens, passwords, emails, personal names, school names, or local file paths anywhere in the code, comments, or repo files. No backend, no network calls besides the two CDNs.
- No `eval`, `new Function`, `setTimeout("string")`, `document.write`. Do not build HTML from variables with innerHTML; use textContent / createElement. Static SVG icon strings authored in the code are fine, but set them only from constants.
- Content-Security-Policy meta tag: default-src 'none'; script-src 'self' 'unsafe-inline' https://unpkg.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'none'; media-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'. Also `<meta name="referrer" content="no-referrer">`.
- Pin exact version three@0.160.0 and add Subresource Integrity: the importmap gets an "integrity" map with the sha384 of three.module.js (compute from node_modules/three/build/three.module.js — identical to the npm/unpkg file). Add crossorigin="anonymous" where relevant.
- localStorage only stores: legal acceptance, mute setting, best round. Validate on read (parse numbers safely, clamp, ignore junk).
- No analytics, cookies, trackers, ads, external images.

### Repo files (Haiku drafts, Opus reviews)
README.md, LICENSE (MIT), TERMS.md, PRIVACY.md, LEGAL.md (trademark/no-affiliation + credits), THIRD_PARTY_NOTICES.md (three.js MIT text, Lilita One + Nunito SIL OFL 1.1), SECURITY.md (how to report issues via GitHub issues; no email), .gitignore (node_modules, tests output, .env, OS junk).

## World
- Large map (~ 120 x 80 units). Ground: flat green with slight vertex-noise color variation.
- Road: generated from a CatmullRomCurve3 through ~14 control points that swing back and forth across the map (S-bends, a near-loop, a hairpin). Build road as a ribbon mesh of clay color, slightly raised. Make the control points randomized from a seed per game (seeded RNG) so the road is "unpredictable", but always enters from one map edge and ends at the dog den.
- Jungle dressing: instanced trees (trunk cylinder + 2-3 stacked low-poly cone/icosahedron leaf clumps in varied greens), ferns, rocks, a small river with a bridge where the path crosses it. Keep trees off the road and off a buffer around it.
- Dog den at the end of the path (wooden hut).
- Lighting: hemisphere light + warm directional sun with shadows. Fog in deep green for depth.
- Camera: angled perspective (~55 degrees down). Orbit-lite controls: mouse-wheel zoom, right-drag or WASD pan, clamped to map. Left click is reserved for game actions.

## Pomeranians (towers) — model from primitives, fluffy look
Body = cluster of overlapping spheres (fur ball), head sphere, pointy ear cones, small snout, tail puff curled up. Each type tints/accessorizes differently. They rotate to face their target and do a small hop when firing.
1. Barker Pom (cost 200) — fires bark sound-wave rings (projectile). Basic.
2. Fluff Sniper Pom (350) — long range, slow, high damage, can hit "Shadow" cats. Wears a little scout hat.
3. Zoomie Pom (300) — very fast fire, short range, low damage.
4. Snow Pom (400) — white fur, slows cats in an area (frost puff), low damage.
5. Alpha Pom (750) — splash damage "ground pound" AoE.

## Cats (enemies) — model from primitives
Body capsule/ellipsoid, head sphere, triangle ears, tail cylinder that sways, walking bob animation. Health bar billboard above each.
1. Tabby — normal (hp 10, speed 1)
2. Zoom Cat (sleek, light grey) — fast, low hp
3. Chonk (big orange) — slow, high hp
4. Shadow Cat (black, semi-transparent) — only Fluff Sniper or upgraded towers with "Keen Nose" can target it
5. Armored Lion-Cat (boss, mane ring) — every 10th round, very high hp, spawns 3 Tabbies on death

## Systems
- `enemies` array (top-level, clearly commented) storing active cats. `towers` array. `projectiles` array.
- Wave definitions table for 30 rounds, escalating. Gold per pop + end-of-round bonus. Start: 650 gold, 100 lives.
- Lives lost per cat reaching den = cat's remaining "rank" (Tabby 1, Chonk 3, boss 25...).
- Game Over screen when lives <= 0 (stats: round reached, cats stopped, Retry button). Victory screen after round 30.
- Sound effects via WebAudio synthesized (no files): bark, hit, cat meow-ish blip on leak, coin, upgrade. Mute toggle top-right.
- Hit effects: small particle bursts (fur tufts) when cat pops.

## Code style
- Beginner-friendly comments throughout explaining each section and key functions.
- Group into clear sections with banner comments: CONFIG, SCENE SETUP, MAP & PATH, MODELS, ENEMIES, TOWERS, PROJECTILES, INPUT, UI, GAME LOOP.
- Tunable numbers at top in a CONFIG object (startGold, startLives, etc.).
