# Pom Patrol: Jungle Defense

![Gameplay](screenshots/gameplay.png)

Version 1.0 — Effective 1 December 2026

Pomeranian dog towers guard their den against waves of cats in a 3D jungle.

Pom Patrol is a free tower defense game that runs in your web browser. There is nothing to install.

**Play it here: https://mangodude1.github.io/pom-patrol/**

## How to play

- Open the link above in a modern web browser (Chrome, Edge, Firefox or Safari), or
- Download this repository and open index.html.

The game loads three.js and fonts from the internet, so it needs a connection to start.

## What's new

- Rounds start by themselves 3 seconds after the last one ends. You can turn this off with "Auto rounds" in the pause menu.
- The game keeps running when you switch to another tab, so a round can finish in the background.
- New furry Pomeranian models and more detailed cats, with ears, tails and whiskers that move.
- The shop and upgrade pictures are now made from the real 3D models.
- All menu and message text fits on small screens, including phones.

## Controls

- Left-click: place a tower, or select one.
- Esc: cancel placing a tower, deselect, or pause when nothing is selected.
- Q / E or middle-drag: rotate the camera. R: reset the view.
- Space: start a round early, or fast-forward.
- Backspace or Delete: sell the selected tower.
- Tab: cycle targeting.
- , (comma) and . (period): buy the path 1 or path 2 upgrade for the selected tower.
- Mouse wheel: zoom.
- WASD or right-drag: pan the camera.

## Towers (Pomeranians)

- Barker Pom: the basic tower. Fires bark rings.
- Fluff Sniper Pom: long range, slow firing, high damage. Can hit Shadow Cats.
- Zoomie Pom: very fast firing, short range, low damage.
- Snow Pom: white fur. Slows cats in an area with frost.
- Alpha Pom: splash damage with a ground pound.

## Cats (enemies)

- Tabby: the standard cat.
- Zoom Cat: fast, low health.
- Chonk: big and orange. Slow, high health.
- Shadow Cat: black and see-through. Only Fluff Sniper Poms, or upgraded towers with Keen Nose, can target it.
- Armored Lion-Cat: a boss that appears every 10th round. When it is defeated, it spawns three Tabbies.

The game has 30 rounds.

## Project structure

- index.html: the whole game (HTML, CSS, and JavaScript in one file)
- README.md: this file
- TERMS.md: Terms of Service
- PRIVACY.md: Privacy Policy
- LEGAL.md: legal notices, trademark and credits
- THIRD_PARTY_NOTICES.md: licenses for three.js and the fonts
- SECURITY.md: how to report problems
- LICENSE: MIT License for the code
- legal-snippets.txt: short plain-text versions of the documents, for the in-game pop-up
- .gitignore: files Git should not track

## Documents

- [Terms of Service](TERMS.md)
- [Privacy Policy](PRIVACY.md)
- [Legal Notices](LEGAL.md)
- [Third-Party Notices](THIRD_PARTY_NOTICES.md)
- [Security Policy](SECURITY.md)
- [License (MIT)](LICENSE)

## Feedback

Open an issue on this project's GitHub repository.
