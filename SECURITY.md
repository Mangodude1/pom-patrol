# Security Policy

Version 1.0 - Effective 1 December 2026

## Supported versions

Only the latest version in this repository is supported. Older copies are not updated.

## What the Game is

Pom Patrol: Jungle Defense runs entirely in your web browser. It has no backend server, no user accounts, no database, and no secrets such as API keys, passwords, or tokens. The Game does not send data to any server run by the developer. Its only network requests go to three.js on unpkg.com and to the fonts on Google Fonts.

## How to report a problem

- Bugs and ideas: open an issue on this project's GitHub repository.
- Security concerns: if the repository's Security tab offers private vulnerability reporting, use it. If not, open an issue. Describe what you found and where, but do not post working exploit code in a public issue.

## In scope

- The code in index.html and anything else in this repository.
- Anything the Game does in your browser, including how it stores data in localStorage.

## Out of scope

- Problems in third-party services such as unpkg.com, Google Fonts, or GitHub. Please report those to the service owners.
- Problems in your own browser or device.
