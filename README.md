# Alps 2027 — Family Cycling Presentation

An interactive, single-page presentation (SPA) comparing four 2027 Trek Travel Alpine cycling trips across Switzerland, Slovenia, Bavaria, and Northern Italy—built for presenting in Chrome on a living-room TV or browsing on mobile.

## Chapters

1. **Intro** — Full-bleed Alpine cinema opener with interactive destination preview cards
2. **Swiss Alps Gravel** — Eastern Switzerland (Engadin Valley & St. Moritz), 5d/4n
3. **Slovenia & Northern Italy** — Lake Bled, Julian Alps, and Friuli wine country, 6d/5n
4. **Germany & Austria** — Bavarian Alps, Tegernsee, Neuschwanstein, and Lake Plansee, 6d/5n
5. **Classic Switzerland** — Lake Thun, Lauterbrunnen, GoldenPass Train to Gstaad, Gruyères, and Montreux, 6d/5n
6. **2027 Calendar & Fit** — Interactive May–August 2027 quiet-window planner vs. European school holiday waves + comparison lenses
7. **Family Vote** — Live living-room ballot and frontrunner tally

## Features

- **Zero external runtime dependencies**: Plain Node.js HTTP server (`server.js`) + vanilla HTML/CSS/JS with gzip compression and cached WebP photography.
- **Fluid SPA transitions**: Uses the native View Transitions API with directional glides, native modal `<dialog>` 4K photo lightbox, and non-modal presenter talking points popover.
- **TV & Keyboard Controls**:
  - `←` / `→` or `PageUp` / `PageDown` — Navigate chapters
  - `1`–`7` — Jump directly to a chapter
  - `G` — Open full-screen photo gallery for the active chapter
  - `F` — Toggle TV fullscreen mode
  - `N` — Toggle presenter talking points

## Run Locally

Requires Node.js 20+:

```bash
npm start
```

The server listens on `http://localhost:8080` (or `PORT` when deployed).
