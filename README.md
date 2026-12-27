# Summer 2027 — Family Cycling Presentation

An interactive, single-page presentation (SPA) comparing five 2027 Trek Travel cycling trips—**Swiss Alps Gravel**, **Slovenia & Northern Italy**, **Valleys of the Dolomites**, **Sardinia Island**, and **Maine & Acadia Gravel**—built for presenting in Chrome on a living-room TV or browsing on mobile.

## Chapters

1. **Intro** — Full-bleed cinema opener with five interactive destination preview cards
2. **Swiss Alps Gravel** — Eastern Switzerland (Engadin Valley & St. Moritz), 5d/4n
3. **Slovenia & Northern Italy** — Lake Bled, Julian Alps, and Friuli wine country, 6d/5n
4. **Valleys of the Dolomites** — South Tyrol one-hotel luxury stay, Val Pusteria, Plan de Corones, and Anterselva Lake, 6d/5n
5. **Sardinia Island** — Barbagia limestone mountains, Gallura granite coast, and La Maddalena Archipelago, 6d/5n
6. **Maine & Acadia Gravel** — North Woods, Moosehead Lake, Bar Harbor, and Acadia National Park carriage roads, 5d/4n
7. **2027 Calendar & Fit** — Interactive May–August 2027 quiet-window planner vs. holiday & heat waves + comparison lenses
8. **Family Vote** — Live living-room ballot (Mom, Dad, Emma, Anna, Charlie) and frontrunner tally

## Features

- **Zero external runtime dependencies**: Plain Node.js HTTP server (`server.js`) + vanilla HTML/CSS/JS with gzip compression and cached WebP photography.
- **Fluid SPA transitions**: Uses the native View Transitions API with directional glides, native modal `<dialog>` 4K photo lightbox, and non-modal presenter talking points popover.
- **TV & Keyboard Controls**:
  - `←` / `→` or `PageUp` / `PageDown` — Navigate chapters
  - `1`–`8` — Jump directly to a chapter
  - `G` — Open full-screen photo gallery for the active chapter
  - `F` — Toggle TV fullscreen mode
  - `N` — Toggle presenter talking points

## Run Locally

Requires Node.js 20+:

```bash
npm start
```

The server listens on `http://localhost:8080` (or `PORT` when deployed).
