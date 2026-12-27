(() => {
  'use strict';

  const DATA = window.ALPS_DATA;
  const ASSET_BASE = (() => {
    const scriptEl =
      document.currentScript ||
      Array.from(document.scripts).find((s) => s.src && /(?:^|\/)app\.js(?:[?#]|$)/.test(s.src));
    try {
      return new URL('./', (scriptEl && scriptEl.src) || window.location.href).href;
    } catch {
      return '';
    }
  })();

  function resolveRelativeAssets(node) {
    if (!ASSET_BASE || !node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i += 1) {
        if (typeof node[i] === 'string' && node[i].startsWith('images/')) {
          node[i] = new URL(node[i], ASSET_BASE).href;
        } else {
          resolveRelativeAssets(node[i]);
        }
      }
      return;
    }
    for (const key of Object.keys(node)) {
      const val = node[key];
      if (typeof val === 'string' && val.startsWith('images/')) {
        node[key] = new URL(val, ASSET_BASE).href;
      } else if (val && typeof val === 'object') {
        resolveRelativeAssets(val);
      }
    }
  }
  resolveRelativeAssets(DATA);

  const stage = document.getElementById('stage');
  const chapterStrip = document.getElementById('chapter-strip');
  const slideCounter = document.getElementById('slide-counter');
  const btnPrev = document.getElementById('btn-prev');
  const btnNext = document.getElementById('btn-next');
  const btnFullscreen = document.getElementById('btn-fullscreen');
  const brandHomeBtn = document.getElementById('brand-home-btn');
  const notesPanel = document.getElementById('notes-panel');
  const notesList = document.getElementById('notes-list');

  // Lightbox elements
  const lightbox = document.getElementById('photo-lightbox');
  const lightboxImg = document.getElementById('lightbox-img');
  const lightboxCaption = document.getElementById('lightbox-caption');
  const lightboxCounter = document.getElementById('lightbox-counter');
  const lightboxTrip = document.getElementById('lightbox-trip');
  const lightboxThumbs = document.getElementById('lightbox-thumbs');
  const lightboxPrev = document.getElementById('lightbox-prev');
  const lightboxNext = document.getElementById('lightbox-next');

  // Application State (in-memory for fluid zero-reload living room presentation)
  const state = {
    chapterIndex: 0,
    introHeroIndex: 0,
    reelPlaying: !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    reelTimer: null,
    tripSubtab: {
      'swiss-gravel': 'moments',
      slovenia: 'moments',
      'valleys-dolomites': 'moments',
      sardinia: 'moments',
      acadia: 'moments',
    },
    tripDayIndex: {
      'swiss-gravel': 0,
      slovenia: 0,
      'valleys-dolomites': 0,
      sardinia: 0,
      acadia: 0,
    },
    selectedLens: 'quiet',
    selectedDateKey: 'swiss-gravel|Aug 22–26',
    familyBallots: [
      { id: 0, name: 'Mom', pick: null },
      { id: 1, name: 'Dad', pick: null },
      { id: 2, name: 'Emma', pick: null },
      { id: 3, name: 'Anna', pick: null },
      { id: 4, name: 'Charlie', pick: null },
    ],
    lightboxItems: [],
    lightboxIndex: 0,
    lightboxTitle: '',
  };

  const preloaded = new Set();

  function preloadImage(src) {
    if (!src || preloaded.has(src)) return;
    preloaded.add(src);
    const img = new Image();
    img.src = src;
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getTrip(id) {
    return DATA.trips.find((t) => t.id === id);
  }

  /* ========================================================================
     Navigation & View Transitions
     ======================================================================== */

  function renderChapterNav() {
    chapterStrip.innerHTML = DATA.chapters
      .map(
        (ch, idx) => `
        <button
          type="button"
          class="chap-pill"
          data-chapter-idx="${idx}"
          ${idx === state.chapterIndex ? 'aria-current="step"' : ''}
        >
          <span class="chap-num">${ch.num}</span>
          <span>${escapeHtml(ch.shortLabel)}</span>
        </button>`
      )
      .join('');

    const total = String(DATA.chapters.length).padStart(2, '0');
    const cur = String(state.chapterIndex + 1).padStart(2, '0');
    slideCounter.textContent = `${cur} / ${total}`;
    btnPrev.disabled = state.chapterIndex === 0;
    btnNext.disabled = state.chapterIndex === DATA.chapters.length - 1;

    const activePill = chapterStrip.querySelector('[aria-current="step"]');
    if (activePill && chapterStrip.scrollWidth > chapterStrip.clientWidth) {
      const targetLeft =
        activePill.offsetLeft - (chapterStrip.clientWidth - activePill.offsetWidth) / 2;
      chapterStrip.scrollTo({ left: Math.max(0, targetLeft), behavior: 'smooth' });
    }
  }

  function updateNotes() {
    const ch = DATA.chapters[state.chapterIndex];
    const notes = DATA.presenterNotes[ch.id] || [];
    notesList.innerHTML = notes.map((n) => `<li>${escapeHtml(n)}</li>`).join('');
  }

  function preloadAdjacentChapters() {
    const nextIdx = state.chapterIndex + 1;
    if (nextIdx < DATA.chapters.length) {
      const nextCh = DATA.chapters[nextIdx];
      if (nextCh.tripId) {
        const t = getTrip(nextCh.tripId);
        if (t) {
          preloadImage(t.heroImage);
          t.highlights.slice(0, 3).forEach((h) => preloadImage(h.image));
        }
      }
    }
  }

  function goToChapter(targetIdx, sourceCardEl = null) {
    const clamped = Math.max(0, Math.min(DATA.chapters.length - 1, targetIdx));
    if (clamped === state.chapterIndex && stage.innerHTML.trim() !== '') return;

    const direction = clamped >= state.chapterIndex ? 'forward' : 'backward';
    stopIntroReel();

    if (sourceCardEl) {
      sourceCardEl.style.viewTransitionName = 'trip-hero';
    }

    const updateDOM = () => {
      state.chapterIndex = clamped;
      renderChapterNav();
      renderStage();
      updateNotes();
      window.scrollTo({ top: 0, behavior: 'instant' });
    };

    const afterRender = () => {
      if (sourceCardEl) {
        sourceCardEl.style.viewTransitionName = '';
      }
      const heading = stage.querySelector('h1');
      if (heading) {
        heading.setAttribute('tabindex', '-1');
        heading.focus({ preventScroll: true });
      }
      if (DATA.chapters[state.chapterIndex].id === 'intro' && state.reelPlaying) {
        startIntroReel();
      }
      preloadAdjacentChapters();
    };

    if (!document.startViewTransition || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      updateDOM();
      afterRender();
      return;
    }

    const transition = document.startViewTransition({
      update: updateDOM,
      types: [direction],
    });
    transition.finished.finally(afterRender);
  }

  /* ========================================================================
     Intro Reel Timer (WCAG 2.2.2 Pause/Play Control)
     ======================================================================== */

  function startIntroReel() {
    stopIntroReel();
    if (!state.reelPlaying) return;
    state.reelTimer = window.setInterval(() => {
      if (DATA.chapters[state.chapterIndex].id !== 'intro') {
        stopIntroReel();
        return;
      }
      setIntroPreview((state.introHeroIndex + 1) % DATA.trips.length);
    }, 6000);
  }

  function stopIntroReel() {
    if (state.reelTimer) {
      window.clearInterval(state.reelTimer);
      state.reelTimer = null;
    }
  }

  function setIntroPreview(idx) {
    state.introHeroIndex = idx;
    const imgs = stage.querySelectorAll('.intro-backdrop img');
    const cards = stage.querySelectorAll('.intro-card');
    imgs.forEach((im, i) => im.classList.toggle('active', i === idx));
    cards.forEach((c, i) => c.classList.toggle('active', i === idx));
  }

  /* ========================================================================
     Chapter Renderers
     ======================================================================== */

  function renderIntro() {
    const slidesHtml = DATA.trips
      .map(
        (t, idx) => `
        <img
          src="${t.heroImage}"
          alt="${escapeHtml(t.heroAlt)}"
          class="${idx === state.introHeroIndex ? 'active' : ''}"
          ${idx === 0 ? 'fetchpriority="high"' : 'fetchpriority="low"'}
          width="1800"
          height="1100"
        >`
      )
      .join('');

    const cardsHtml = DATA.trips
      .map(
        (t, idx) => `
        <button
          type="button"
          class="intro-card ${idx === state.introHeroIndex ? 'active' : ''}"
          data-intro-preview="${idx}"
          data-jump-trip="${t.id}"
        >
          <img src="${t.cardImage}" alt="${escapeHtml(t.name)}" width="640" height="400">
          <div class="intro-card-content">
            <div class="intro-card-kicker">
              <span>${escapeHtml(t.trafficBadge)}</span>
              <span>${escapeHtml(t.duration)}</span>
            </div>
            <h2>${escapeHtml(t.name)}</h2>
            <p>${escapeHtml(t.subtitle)}</p>
          </div>
        </button>`
      )
      .join('');

    return `
      <section class="intro-cinema" aria-label="Opening pitch">
        <div class="intro-backdrop" aria-hidden="true">${slidesHtml}</div>
        <div class="intro-scrim" aria-hidden="true"></div>

        <div class="intro-top">
          <div class="intro-copy">
            <p class="eyebrow">Summer 2027 · Five Riders · Five Worlds</p>
            <h1 class="display-h1">Five Ways to Ride 2027.</h1>
            <p class="lead-copy">
              Five extraordinary Trek Travel journeys—from glacier gravel in Switzerland and Slovenia’s emerald lakes to the Dolomites, Sardinia’s turquoise coast, and Maine’s Acadia National Park—curated for quiet roads, effortless mixed e-bike riding, and moments our family will remember forever.
            </p>
            <div class="intro-actions">
              <button type="button" class="btn-primary" id="intro-start-btn">
                Begin the Presentation
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M5 12h14M13 5l7 7-7 7"/></svg>
              </button>
              <button type="button" class="btn-ghost" id="intro-gallery-btn">
                View Highlights Reel
              </button>
            </div>
          </div>

          <button type="button" class="reel-control" id="reel-toggle-btn">
            ${state.reelPlaying ? '❚❚ Pause backdrop' : '▶ Play backdrop'}
          </button>
        </div>

        <div class="intro-deck">
          <div class="intro-deck-label">
            <span>Five Finalists — Hover to Preview, Click to Explore</span>
            <span>May 1 – Aug 31, 2027 Window</span>
          </div>
          <div class="intro-cards">${cardsHtml}</div>
        </div>
      </section>
    `;
  }

  /* ========================================================================
     Acadia Flat-Vector Illustrated Poster Helpers ("Let's bike Maine" style)
     ======================================================================== */

  function renderAcadiaHeroArt() {
    return `
      <svg class="acadia-hero-svg" viewBox="0 0 1440 520" preserveAspectRatio="xMaxYMax slice" aria-hidden="true">
        <!-- Blush Pink Sky -->
        <rect width="1440" height="520" fill="#ffb5d5"/>
        <!-- Giant Golden Sun -->
        <circle cx="1118" cy="222" r="198" fill="#ffcb1f"/>
        <!-- Rolling Cerulean Hills -->
        <path d="M-40 370 Q175 245 390 320 Q600 218 825 322 Q1035 235 1235 316 Q1355 275 1480 326 L1480 520 L-40 520 Z" fill="#1e9be8"/>
        <!-- Pine Tree Silhouettes on Ridge -->
        <g fill="#00604a">
          <polygon points="818,358 836,274 854,358"/>
          <polygon points="852,356 876,248 900,356"/>
          <polygon points="902,358 920,282 938,358"/>
          <polygon points="1352,366 1372,268 1392,366"/>
          <polygon points="1390,370 1412,286 1434,370"/>
        </g>
        <!-- Pine Forest Foreground Hill -->
        <path d="M-40 378 Q260 302 585 374 Q920 444 1225 352 Q1350 318 1480 364 L1480 520 L-40 520 Z" fill="#00604a"/>

        <!-- Dashed Yellow-and-Indigo Road -->
        <path d="M-20 478 Q380 456 760 462 T1460 456" fill="none" stroke="#ffcb1f" stroke-width="24"/>
        <path d="M-20 478 Q380 456 760 462 T1460 456" fill="none" stroke="#2417a8" stroke-width="4" stroke-dasharray="22 22"/>

        <!-- Cycling Maine Lobster Mascot -->
        <g transform="translate(880, 128)">
          <!-- Back & Front Wheels -->
          <g transform="translate(132, 272)">
            <circle r="68" fill="#140a55"/>
            <circle r="54" fill="none" stroke="#ffffff" stroke-width="4"/>
            <g stroke="#ffffff" stroke-width="2.6">
              <line x1="-54" y1="0" x2="54" y2="0"/>
              <line x1="0" y1="-54" x2="0" y2="54"/>
              <line x1="-38" y1="-38" x2="38" y2="38"/>
              <line x1="-38" y1="38" x2="38" y2="-38"/>
            </g>
            <circle r="9" fill="#2417a8"/>
          </g>
          <g transform="translate(362, 272)">
            <circle r="68" fill="#140a55"/>
            <circle r="54" fill="none" stroke="#ffffff" stroke-width="4"/>
            <g stroke="#ffffff" stroke-width="2.6">
              <line x1="-54" y1="0" x2="54" y2="0"/>
              <line x1="0" y1="-54" x2="0" y2="54"/>
              <line x1="-38" y1="-38" x2="38" y2="38"/>
              <line x1="-38" y1="38" x2="38" y2="-38"/>
            </g>
            <circle r="9" fill="#2417a8"/>
          </g>

          <!-- Bicycle Frame (Deep Royal Indigo) -->
          <g fill="none" stroke="#2417a8" stroke-width="11" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="132,272 226,272 318,176 196,176 132,272"/>
            <line x1="196" y1="176" x2="226" y2="272"/>
            <line x1="312" y1="162" x2="362" y2="272"/>
            <!-- Drop Handlebars -->
            <path d="M312 162 L344 162 Q364 162 364 182 Q364 198 346 198"/>
            <!-- Saddle -->
            <line x1="176" y1="168" x2="216" y2="168" stroke="#140a55" stroke-width="10"/>
          </g>
          <!-- Yellow Crankset -->
          <circle cx="226" cy="272" r="18" fill="#ffcb1f" stroke="#140a55" stroke-width="4"/>

          <!-- Lobster Pedaling Legs -->
          <path d="M214 148 L254 202 L226 266" fill="none" stroke="#ff4030" stroke-width="15" stroke-linecap="round" stroke-linejoin="round"/>
          <path d="M214 148 L254 202 L226 266" fill="none" stroke="#b81d1a" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
          <path d="M236 148 L290 218 L258 294" fill="none" stroke="#ff4030" stroke-width="15" stroke-linecap="round" stroke-linejoin="round"/>
          <!-- Yellow Cycling Shoe -->
          <path d="M242 296 L278 296 L284 310 L242 310 Z" fill="#ffcb1f" stroke="#140a55" stroke-width="3"/>

          <!-- Lobster Tail Fan -->
          <g fill="#ff4030" stroke="#b81d1a" stroke-width="3">
            <ellipse cx="48" cy="144" rx="28" ry="15" transform="rotate(-24 48 144)"/>
            <ellipse cx="44" cy="166" rx="26" ry="13" transform="rotate(14 44 166)"/>
            <ellipse cx="64" cy="176" rx="24" ry="13" transform="rotate(42 64 176)"/>
          </g>

          <!-- Segmented Lobster Body -->
          <g fill="#ff4030" stroke="#b81d1a" stroke-width="3">
            <ellipse cx="102" cy="148" rx="38" ry="28" transform="rotate(-12 102 148)"/>
            <ellipse cx="144" cy="138" rx="40" ry="33" transform="rotate(-18 144 138)"/>
            <ellipse cx="188" cy="122" rx="44" ry="38" transform="rotate(-20 188 122)"/>
            <!-- Head / Carapace -->
            <ellipse cx="256" cy="94" rx="68" ry="50" transform="rotate(-18 256 94)"/>
          </g>

          <!-- Sweeping Antennae -->
          <path d="M262 46 Q210 4 128 8" fill="none" stroke="#b81d1a" stroke-width="3.5" stroke-linecap="round"/>
          <path d="M270 54 Q216 20 140 28" fill="none" stroke="#b81d1a" stroke-width="3" stroke-linecap="round"/>

          <!-- Front Arm Reaching for Handlebars -->
          <path d="M294 124 L334 156 L362 152" fill="none" stroke="#ff4030" stroke-width="14" stroke-linecap="round" stroke-linejoin="round"/>
          <path d="M352 142 C372 132 396 144 388 164 C378 176 356 172 348 158 Z" fill="#ff4030" stroke="#b81d1a" stroke-width="3"/>

          <!-- Raised Waving Claw! -->
          <path d="M298 106 L342 82 L364 56" fill="none" stroke="#ff4030" stroke-width="15" stroke-linecap="round" stroke-linejoin="round"/>
          <path d="M350 56 C344 24 370 -4 388 4 C394 18 386 38 388 46 C398 32 418 16 428 24 C438 46 414 82 384 94 C362 96 350 76 350 56 Z" fill="#ff4030" stroke="#b81d1a" stroke-width="3"/>

          <!-- Yellow Bike Helmet with Indigo Stripes -->
          <path d="M214 78 C216 36 268 18 308 42 C316 48 318 56 312 62 L218 86 Z" fill="#ffcb1f" stroke="#140a55" stroke-width="4" stroke-linejoin="round"/>
          <path d="M234 52 Q264 38 294 48" fill="none" stroke="#140a55" stroke-width="3.5" stroke-linecap="round"/>
          <path d="M230 66 Q262 52 296 60" fill="none" stroke="#140a55" stroke-width="3.5" stroke-linecap="round"/>
          <!-- Chin Strap -->
          <path d="M254 78 L272 122 L292 108" fill="none" stroke="#140a55" stroke-width="3.2" stroke-linecap="round"/>

          <!-- Googly Eye & Cheerful Smile -->
          <circle cx="318" cy="60" r="15" fill="#ffffff" stroke="#140a55" stroke-width="3.2"/>
          <circle cx="322" cy="58" r="6.5" fill="#140a55"/>
          <path d="M288 104 Q306 118 322 100" fill="none" stroke="#140a55" stroke-width="4" stroke-linecap="round"/>
        </g>
      </svg>
    `;
  }

  function renderAcadiaOverviewBanner() {
    return `
      <section class="acadia-poster-duo" aria-label="Maine and Acadia illustrated route overview">
        <!-- Slide 2 Homage: Pine Green Route Map + Moose -->
        <div class="acadia-duo-card acadia-duo-route">
          <div class="acadia-duo-copy">
            <p class="acadia-duo-kicker">North Woods → Atlantic Coast</p>
            <h3>Five days, four nights, one big ride</h3>
            <p>Two nights at the historic 1890 Greenville Inn on Moosehead Lake, then two nights oceanfront in Bar Harbor right beside Acadia National Park.</p>
            <ul class="acadia-duo-facts">
              <li><span>~60% Gravel</span> Smooth logging lanes & Rockefeller carriage roads</li>
              <li><span>Zero Jet Lag</span> Easy domestic flight into Bangor (BGR)</li>
              <li><span>All E-Bikes</span> Both Verve+ (incl.) & Checkpoint+ SL 6 AXS</li>
            </ul>
          </div>
          <svg class="acadia-route-svg" viewBox="0 0 280 230" aria-hidden="true">
            <rect width="280" height="230" rx="14" fill="#004d3b"/>
            <!-- Pine trees -->
            <g fill="#006e54">
              <polygon points="210,56 222,22 234,56"/>
              <polygon points="236,68 248,30 260,68"/>
              <polygon points="222,102 234,68 246,102"/>
              <polygon points="40,124 52,88 64,124"/>
              <polygon points="18,150 30,114 42,150"/>
            </g>
            <!-- Moosehead Lake -->
            <path d="M84 14 Q104 18 102 48 Q98 70 84 68 Q68 62 72 34 Z" fill="#1e9be8"/>
            <circle cx="88" cy="40" r="6" fill="#ffcb1f" stroke="#140a55" stroke-width="2"/>
            <text x="112" y="34" fill="#ffcb1f" font-size="10" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">Moosehead Lake</text>
            <!-- Atlantic Bay -->
            <path d="M180 158 Q210 135 280 144 L280 230 L146 230 Q158 186 180 158 Z" fill="#1e9be8"/>
            <!-- Acadia Island -->
            <ellipse cx="222" cy="186" rx="26" ry="20" fill="#00604a" stroke="#ffcb1f" stroke-width="2.5"/>
            <text x="268" y="136" text-anchor="end" fill="#ffffff" font-size="10" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">Acadia &amp; Bar Harbor</text>
            <!-- Winding Dashed Route -->
            <path d="M88 46 Q92 86 146 96 Q204 106 206 168" fill="none" stroke="#ffcb1f" stroke-width="7" stroke-linecap="round"/>
            <path d="M88 46 Q92 86 146 96 Q204 106 206 168" fill="none" stroke="#2417a8" stroke-width="2" stroke-dasharray="6 6"/>
            <circle cx="88" cy="46" r="5" fill="#ff4030"/>
            <circle cx="148" cy="96" r="5" fill="#ff4030"/>
            <circle cx="206" cy="168" r="6" fill="#ff4030" stroke="#ffffff" stroke-width="2"/>
            <!-- Navy Moose with Pink Antlers -->
            <g transform="translate(46, 152)">
              <rect x="14" y="24" width="38" height="22" rx="9" fill="#140a55"/>
              <rect x="44" y="14" width="16" height="16" rx="6" fill="#140a55"/>
              <line x1="20" y1="42" x2="20" y2="62" stroke="#140a55" stroke-width="5" stroke-linecap="round"/>
              <line x1="30" y1="44" x2="30" y2="62" stroke="#140a55" stroke-width="5" stroke-linecap="round"/>
              <line x1="42" y1="44" x2="42" y2="62" stroke="#140a55" stroke-width="5" stroke-linecap="round"/>
              <line x1="50" y1="42" x2="50" y2="62" stroke="#140a55" stroke-width="5" stroke-linecap="round"/>
              <!-- Pink Antlers! -->
              <path d="M48 16 C40 4 36 0 44 -4 C50 -6 54 6 54 14 Z" fill="#ffb5d5"/>
              <path d="M55 16 C64 4 72 2 68 -4 C62 -6 56 6 55 14 Z" fill="#ffb5d5"/>
              <circle cx="56" cy="20" r="1.8" fill="#ffffff"/>
            </g>
          </svg>
        </div>

        <!-- Slide 4 Homage: Royal Indigo Elevation Peaks -->
        <div class="acadia-duo-card acadia-duo-peaks">
          <p class="acadia-duo-kicker">Pick Your Daily Pace</p>
          <h3>Car-free gravel to Cadillac Mountain</h3>
          <p>Roll relaxed along crushed-granite carriage roads beneath Rockefeller’s stone bridges—or chase the East Coast’s highest coastal peak.</p>
          <div class="acadia-peaks-row">
            <div class="acadia-peak-item">
              <svg viewBox="0 0 96 64" width="84" height="56" aria-hidden="true">
                <polygon points="8,60 48,34 88,60" fill="#ffb5d5"/>
              </svg>
              <strong>25 mi</strong>
              <span>Day 1 · 1,980 ft</span>
              <em>North Woods Dirt</em>
            </div>
            <div class="acadia-peak-item">
              <svg viewBox="0 0 96 64" width="84" height="56" aria-hidden="true">
                <polygon points="8,60 48,20 88,60" fill="#1e9be8"/>
              </svg>
              <strong>31 mi</strong>
              <span>Day 4 · 2,313 ft</span>
              <em>Carriage Roads</em>
            </div>
            <div class="acadia-peak-item">
              <svg viewBox="0 0 96 64" width="84" height="56" aria-hidden="true">
                <polygon points="8,60 48,6 88,60" fill="#ffcb1f"/>
              </svg>
              <strong>41 mi</strong>
              <span>Avid · 3,515 ft</span>
              <em>Cadillac Mtn</em>
            </div>
          </div>
        </div>
      </section>
    `;
  }

  function renderAcadiaClawBanner() {
    const clawSvg = `
      <svg viewBox="0 0 44 52" width="38" height="44" aria-hidden="true">
        <path d="M12 46 C4 36 4 18 14 6 C19 2 22 14 21 24 C25 14 32 4 38 8 C44 18 38 38 28 46 Z" fill="#ff4030" stroke="#b81d1a" stroke-width="2.2"/>
      </svg>`;
    return `
      <div class="acadia-claw-banner">
        <div class="acadia-claw-copy">
          <strong>All in favor of Maine & Acadia, raise a claw!</strong>
          <span>Zero transatlantic flights · Prime quiet dates Jun 27–Jul 1, Jul 18–22, or Aug 15–19, 2027</span>
        </div>
        <div class="acadia-claws-group" aria-hidden="true">
          ${clawSvg}${clawSvg}${clawSvg}${clawSvg}${clawSvg}
        </div>
        <button type="button" class="acadia-claw-btn" data-jump-chapter="vote">
          Go to Family Vote →
        </button>
      </div>
    `;
  }

  function renderAcadiaRoadRail(days, activeIdx) {
    return `
      <div class="acadia-road-rail" role="tablist" aria-label="Jump along Maine five-day road">
        <div class="acadia-road-line" aria-hidden="true"></div>
        <div class="acadia-road-stops">
          ${days
            .map(
              (d, i) => `
            <button
              type="button"
              class="acadia-road-stop ${i === activeIdx ? 'active' : ''}"
              role="tab"
              aria-selected="${i === activeIdx ? 'true' : 'false'}"
              data-select-day="${i}"
            >
              ${i === activeIdx ? `Day ${d.day}` : `<span>D${d.day}</span>`}
            </button>`
            )
            .join('')}
        </div>
      </div>
    `;
  }

  function renderTripSubview(trip) {
    const activeTab = state.tripSubtab[trip.id] || 'moments';
    const isAcadia = trip.id === 'acadia';

    if (activeTab === 'moments') {
      const spans = ['span-7', 'span-5', 'span-4', 'span-4', 'span-4'];
      const acadiaTones = ['tone-pine', 'tone-pink', 'tone-stars', 'tone-indigo', 'tone-pine'];
      const cards = trip.highlights
        .map(
          (h, idx) => `
          <article class="moment-card ${spans[idx] || 'span-4'} ${isAcadia ? acadiaTones[idx] || 'tone-indigo' : ''}">
            <button
              type="button"
              class="moment-photo-btn"
              data-open-gallery-src="${h.image}"
              aria-label="Open full-screen photo: ${escapeHtml(h.title)}"
            >
              <img src="${h.image}" alt="${escapeHtml(h.title)}" width="1200" height="750">
              <span class="zoom-hint">Full-Screen Photo</span>
            </button>
            <div class="moment-copy">
              <p class="moment-tag">${escapeHtml(h.tag)}</p>
              <h3>${escapeHtml(h.title)}</h3>
              <p>${escapeHtml(h.desc)}</p>
            </div>
          </article>`
        )
        .join('');

      return `
        ${isAcadia ? renderAcadiaOverviewBanner() : ''}
        <div class="moments-grid">${cards}</div>
        <div class="trip-verdict-row">
          <div class="verdict-box">
            <h3>Why Our Family Will Love This</h3>
            <p>${escapeHtml(trip.whyLoveIt)}</p>
          </div>
          <div class="verdict-box tradeoff">
            <h3>One Honest Note</h3>
            <p>${escapeHtml(trip.honestTradeoff)}</p>
          </div>
        </div>
        ${isAcadia ? renderAcadiaClawBanner() : ''}
      `;
    }

    if (activeTab === 'days') {
      const dIdx = state.tripDayIndex[trip.id] || 0;
      const day = trip.days[dIdx] || trip.days[0];
      const acadiaMood = dIdx <= 1 ? 'stars' : dIdx <= 3 ? 'acadia' : 'lobster';
      const listHtml = trip.days
        .map(
          (d, i) => `
          <button
            type="button"
            class="day-btn"
            role="tab"
            aria-selected="${i === dIdx ? 'true' : 'false'}"
            data-select-day="${i}"
          >
            <span class="day-num">D${d.day}</span>
            <span class="day-btn-meta">
              <strong>${escapeHtml(d.title)}</strong>
              <span>${escapeHtml(d.stats)}</span>
            </span>
          </button>`
        )
        .join('');

      return `
        <div class="day-explorer">
          <div class="day-list" role="tablist" aria-label="Select itinerary day">${listHtml}</div>
          <article class="day-stage" ${isAcadia ? `data-acadia-mood="${acadiaMood}"` : ''}>
            <button
              type="button"
              class="day-photo-btn"
              data-open-gallery-src="${day.image}"
              aria-label="Open full-screen photo for Day ${day.day}"
            >
              <img src="${day.image}" alt="${escapeHtml(day.title)}" width="1200" height="800">
              <span class="zoom-hint">Full-Screen</span>
            </button>
            <div class="day-stage-copy">
              <p class="day-stage-route">Day ${day.day} · ${escapeHtml(day.route)}</p>
              <h3>${escapeHtml(day.title)}</h3>
              <span class="day-stats-pill">${escapeHtml(day.stats)}</span>
              <p class="day-stage-desc">${escapeHtml(day.desc)}</p>
              <div class="day-highlight-note">
                <strong>Signature Moment:</strong> ${escapeHtml(day.highlight)}
              </div>
            </div>
          </article>
        </div>
        ${isAcadia ? renderAcadiaRoadRail(trip.days, dIdx) : ''}
      `;
    }

    if (activeTab === 'hotels') {
      return `
        <div class="hotels-grid">
          ${trip.hotels
            .map(
              (h, idx) => `
            <article class="hotel-card ${isAcadia ? (idx === 0 ? 'tone-pine' : 'tone-indigo') : ''}">
              <button
                type="button"
                class="hotel-photo-btn"
                data-open-gallery-src="${h.image}"
                aria-label="Open full-screen photo of ${escapeHtml(h.name)}"
              >
                <img src="${h.image}" alt="${escapeHtml(h.name)}" width="1024" height="640">
                <span class="zoom-hint">Full-Screen</span>
              </button>
              <div class="hotel-body">
                <div class="hotel-meta">
                  <span>${escapeHtml(h.location)}</span>
                  <span>${escapeHtml(h.tier)}</span>
                </div>
                <h3>${escapeHtml(h.name)}</h3>
                <p>${escapeHtml(h.desc)}</p>
              </div>
            </article>`
            )
            .join('')}
        </div>
      `;
    }

    // Full Photo Archive Mosaic
    return `
      <div class="gallery-intro">
        <span>Authentic Trek Travel Archive — ${trip.gallery.length} curated shots from this exact route. Click any photo (or press <kbd>G</kbd>) for full-screen TV cinema mode.</span>
        <button type="button" class="btn-ghost" data-launch-slideshow="${trip.id}">▶ Launch Full-Screen Reel</button>
      </div>
      <div class="gallery-grid">
        ${trip.gallery
          .map(
            (g, i) => `
          <button
            type="button"
            class="gallery-tile"
            data-open-gallery-idx="${i}"
            aria-label="Open photo ${i + 1}: ${escapeHtml(g.caption)}"
          >
            <img src="${g.src}" alt="${escapeHtml(g.caption)}" loading="lazy" width="600" height="450">
            <span class="zoom-hint">Expand</span>
            <span class="gallery-tile-cap">${escapeHtml(g.caption)}</span>
          </button>`
          )
          .join('')}
      </div>
    `;
  }

  function renderTripChapter(trip) {
    const activeTab = state.tripSubtab[trip.id] || 'moments';
    const isAcadia = trip.id === 'acadia';
    const tabs = [
      { id: 'moments', label: 'Signature Moments' },
      { id: 'days', label: `Day-by-Day (${trip.days.length} Days)` },
      { id: 'hotels', label: trip.hotelTabLabel || `Where We Stay (${trip.hotels.length})` },
      { id: 'gallery', label: `Photo Archive (${trip.gallery.length})` },
    ];

    const heroHtml = isAcadia
      ? `
        <section class="trip-hero trip-hero--acadia" aria-label="${escapeHtml(trip.name)} overview">
          ${renderAcadiaHeroArt()}
          <div class="trip-hero-inner acadia-hero-inner">
            <div class="trip-hero-left acadia-hero-left">
              <p class="trip-region">Option ${trip.number} · ${escapeHtml(trip.region)}</p>
              <h1 class="acadia-display-h1">
                <span class="acadia-h1-lead">Let’s bike</span>
                <span class="acadia-h1-main">Maine & Acadia</span>
              </h1>
              <div class="acadia-hero-bottom">
                <p class="acadia-hero-kicker">${escapeHtml(trip.duration)} · Zero Jet Lag</p>
                <p class="trip-hero-tagline">With Trek Travel, from Moosehead Lake to the Atlantic — North Woods moose ponds, car-free carriage roads & working lobster boats.</p>
                <div class="trip-quick-bar">
                  <span class="quick-chip"><strong>Surface:</strong> ${escapeHtml(trip.surface)}</span>
                  <span class="quick-chip"><strong>E-Bikes:</strong> ${escapeHtml(trip.ebikeOptions)}</span>
                  <span class="quick-chip"><strong>Prime 2027:</strong> ${escapeHtml(trip.bestDates)}</span>
                </div>
                <div class="acadia-hero-actions">
                  <button type="button" class="btn-primary acadia-cta-btn" data-launch-slideshow="${trip.id}">
                    Open ${trip.gallery.length}-Photo Cinema Reel
                  </button>
                  <div class="acadia-price-col">
                    <span class="price-whisper">${escapeHtml(trip.priceNote)} · ${escapeHtml(trip.familyBallpark)}</span>
                    ${
                      trip.trekUrl
                        ? `<a class="trek-source-link" href="${escapeHtml(trip.trekUrl)}" target="_blank" rel="noopener noreferrer">
                            View on Trek Travel
                            <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M7 17L17 7M9 7h8v8"/></svg>
                          </a>`
                        : ''
                    }
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>`
      : `
        <section class="trip-hero" aria-label="${escapeHtml(trip.name)} overview">
          <img class="trip-hero-img" src="${trip.heroImage}" alt="${escapeHtml(trip.heroAlt)}" fetchpriority="high" width="1800" height="1100">
          <div class="trip-hero-scrim" aria-hidden="true"></div>
          <div class="trip-hero-inner">
            <div class="trip-hero-left">
              <p class="trip-region">Option ${trip.number} · ${escapeHtml(trip.region)}</p>
              <h1 class="display-h1">${escapeHtml(trip.name)}</h1>
              <p class="trip-hero-tagline">${escapeHtml(trip.tagline)}</p>
              <div class="trip-quick-bar">
                <span class="quick-chip"><strong>${escapeHtml(trip.duration)}</strong></span>
                <span class="quick-chip"><strong>${escapeHtml(trip.trafficBadge)}</strong> · ${escapeHtml(trip.surface)}</span>
                <span class="quick-chip"><strong>E-Bikes:</strong> ${escapeHtml(trip.ebikeOptions)}</span>
                <span class="quick-chip"><strong>Prime 2027 Window:</strong> ${escapeHtml(trip.bestDates)}</span>
              </div>
            </div>
            <div class="trip-hero-actions">
              <button type="button" class="btn-primary" data-launch-slideshow="${trip.id}">
                Open ${trip.gallery.length}-Photo Cinema Reel
              </button>
              <span class="price-whisper">${escapeHtml(trip.priceNote)} · ${escapeHtml(trip.familyBallpark)}</span>
              ${
                trip.trekUrl
                  ? `<a class="trek-source-link" href="${escapeHtml(trip.trekUrl)}" target="_blank" rel="noopener noreferrer">
                      View on Trek Travel
                      <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M7 17L17 7M9 7h8v8"/></svg>
                    </a>`
                  : ''
              }
            </div>
          </div>
        </section>`;

    return `
      <div class="trip-chapter ${isAcadia ? 'trip-chapter--acadia' : ''}" style="--trip-accent: ${trip.accent}">
        ${heroHtml}

        <div class="subnav-bar">
          <div class="subnav-tabs" role="tablist" aria-label="${escapeHtml(trip.name)} views">
            ${tabs
              .map(
                (t) => `
              <button
                type="button"
                class="subtab"
                role="tab"
                aria-selected="${t.id === activeTab ? 'true' : 'false'}"
                data-trip-subtab="${t.id}"
              >
                ${escapeHtml(t.label)}
              </button>`
              )
              .join('')}
          </div>
          <div class="subnav-meta">${escapeHtml(trip.gateway)}</div>
        </div>

        <div class="subview-body" id="trip-subview-body">
          ${renderTripSubview(trip)}
        </div>
      </div>
    `;
  }

  function renderCalendar() {
    const startTs = Date.parse('2027-05-01');
    const endTs = Date.parse('2027-09-05');
    const totalSpan = endTs - startTs;
    const pct = (iso) => Math.max(0, Math.min(100, ((Date.parse(iso) - startTs) / totalSpan) * 100));

    const monthLines = ['2027-06-01', '2027-07-01', '2027-08-01'].map(
      (d) => `<span class="cal-month-line" style="left:${pct(d)}%"></span>`
    ).join('');

    let selectedInfo = null;

    const rowsHtml = DATA.trips
      .map((trip) => {
        const bars = trip.dates2027
          .map((d) => {
            const left = pct(d.start);
            const width = Math.max(4.4, pct(d.end) - left);
            const key = `${trip.id}|${d.label}`;
            const isSel = key === state.selectedDateKey;
            if (isSel) selectedInfo = { trip, d };
            return `
              <button
                type="button"
                class="cal-bar ${d.quiet} ${isSel ? 'selected' : ''}"
                style="left:${left}%; width:${width}%"
                data-cal-key="${escapeHtml(key)}"
                title="${escapeHtml(trip.name)}: ${escapeHtml(d.label)} (${escapeHtml(d.price)})"
              >
                ${escapeHtml(d.label.split('–')[0])}
              </button>`;
          })
          .join('');

        return `
          <div class="cal-row">
            <div class="cal-row-label">
              <strong>${escapeHtml(trip.name)}</strong>
              <span>${escapeHtml(trip.duration)} · ${escapeHtml(trip.priceNote)}</span>
            </div>
            <div class="cal-track">
              ${monthLines}
              ${bars}
            </div>
          </div>`;
      })
      .join('');

    const crowdBands = DATA.crowdEvents
      .map((ev) => {
        const left = pct(ev.start);
        const width = Math.max(11.5, pct(ev.end) - left);
        const top = (ev.lane || 0) * 28;
        return `<div class="crowd-band ${ev.tone}" style="left:${left}%; width:${width}%; top:${top}px" title="${escapeHtml(ev.label)} (${escapeHtml(ev.region)})">${escapeHtml(ev.label)}</div>`;
      })
      .join('');

    if (!selectedInfo) {
      selectedInfo = { trip: DATA.trips[0], d: DATA.trips[0].dates2027[7] };
    }

    const lens = DATA.lenses.find((l) => l.id === state.selectedLens) || DATA.lenses[0];
    const ranked = [...DATA.trips].sort((a, b) => b[lens.scoreKey] - a[lens.scoreKey]);

    const lensCardsHtml = ranked
      .map(
        (t, idx) => `
        <article class="lens-card ${idx === 0 ? 'leader' : ''}">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <span class="eyebrow" style="margin:0;">${idx === 0 ? 'Top Match' : `#${idx + 1} Fit`}</span>
            <strong style="font-size:0.86rem;color:var(--gold);">${t[lens.scoreKey]}/100</strong>
          </div>
          <h3>${escapeHtml(t.name)}</h3>
          <div class="lens-score-track"><div class="lens-score-fill" style="width:${t[lens.scoreKey]}%"></div></div>
          <ul class="lens-meta-list">
            <li><strong>Vibe:</strong> ${escapeHtml(t.trafficBadge)}</li>
            <li><strong>Surface:</strong> ${escapeHtml(t.surface)}</li>
            <li><strong>Best Quiet Dates:</strong> ${escapeHtml(t.bestDates.split('(')[0].trim())}</li>
            <li><strong>Ballpark (5 riders):</strong> ${escapeHtml(t.familyBallpark)}</li>
          </ul>
        </article>`
      )
      .join('');

    return `
      <section class="section-wrap" aria-label="2027 Summer Calendar and Comparison">
        <p class="eyebrow">07 · Timing the Quietest Windows (May 1 – Aug 31, 2027)</p>
        <h1 class="display-h1">When to Go — and What to Skip.</h1>
        <p class="lead-copy">
          Sardinia runs only through mid-June before Mediterranean heat sets in, while July 4th, the Dolomites Maratona, and Italy’s Ferragosto bring peak crowds. Click any 2027 departure below to inspect our quietest sweet spots.
        </p>

        <div class="calendar-panel">
          <div class="cal-legend">
            <strong>Open 2027 Departures (5+ Spots Available)</strong>
            <div class="legend-items">
              <span class="legend-dot"><i style="background:#2f8c76"></i> Star Quiet Window</span>
              <span class="legend-dot"><i style="background:#3c7369"></i> Quiet Shoulder</span>
              <span class="legend-dot"><i style="background:#9b7a45"></i> Moderate Summer</span>
              <span class="legend-dot"><i style="background:#8f4d44"></i> Peak Holiday / Crowds</span>
            </div>
          </div>

          <p class="cal-scroll-hint">Swipe timeline horizontally to tap any 2027 departure →</p>
          <div class="cal-scroll">
            <div class="cal-canvas">
              <div class="cal-months">
                <span>Destination</span>
                <span>May 2027</span>
                <span>June 2027</span>
                <span>July 2027</span>
                <span>August 2027</span>
              </div>

              <div class="cal-rows">${rowsHtml}</div>

              <div class="cal-crowd-strip">
                <div class="cal-row-label">
                  <strong>Watch-Out Waves</strong>
                  <span>Holidays, heat & festivals</span>
                </div>
                <div class="cal-crowd-track">${crowdBands}</div>
              </div>
            </div>
          </div>

          <div class="cal-inspector">
            <div>
              <strong>${escapeHtml(selectedInfo.trip.name)} · ${escapeHtml(selectedInfo.d.label)}, 2027 (${escapeHtml(selectedInfo.d.price)} pp)</strong>
              <p>${escapeHtml(selectedInfo.d.note)} · Gateway: ${escapeHtml(selectedInfo.trip.gateway)}</p>
            </div>
            <button type="button" class="btn-ghost" data-jump-trip="${selectedInfo.trip.id}">
              Revisit ${escapeHtml(selectedInfo.trip.name)} →
            </button>
          </div>
        </div>

        <div class="lens-section">
          <div class="lens-header">
            <div>
              <p class="eyebrow">Side-by-Side Family Lens</p>
              <h2 class="display-h2">${escapeHtml(lens.label)}</h2>
              <p style="margin:0.35rem 0 0;color:var(--ink-muted);font-size:0.94rem;">${escapeHtml(lens.winnerNote)}</p>
            </div>
            <div class="lens-pills" role="group" aria-label="Choose comparison lens">
              ${DATA.lenses
                .map(
                  (l) => `
                <button
                  type="button"
                  class="lens-pill"
                  aria-pressed="${l.id === state.selectedLens ? 'true' : 'false'}"
                  data-select-lens="${l.id}"
                >
                  ${escapeHtml(l.label)}
                </button>`
                )
                .join('')}
            </div>
          </div>

          <div class="lens-cards">${lensCardsHtml}</div>
        </div>
      </section>
    `;
  }

  function renderVote() {
    const counts = {};
    DATA.trips.forEach((t) => { counts[t.id] = 0; });
    let totalCast = 0;
    state.familyBallots.forEach((b) => {
      if (b.pick && counts[b.pick] !== undefined) {
        counts[b.pick] += 1;
        totalCast += 1;
      }
    });

    const sortedTrips = [...DATA.trips].sort((a, b) => counts[b.id] - counts[a.id]);
    const hasVotes = totalCast > 0;
    const winner = hasVotes ? sortedTrips[0] : null;
    const topCount = hasVotes ? counts[winner.id] : 0;
    const tied = hasVotes && sortedTrips.filter((t) => counts[t.id] === topCount).length > 1;
    const totalVoters = state.familyBallots.length;

    const shortNames = {
      'swiss-gravel': 'Swiss Gravel',
      slovenia: 'Slovenia',
      'valleys-dolomites': 'Dolomites',
      sardinia: 'Sardinia',
      acadia: 'Acadia',
    };

    const ballotsHtml = state.familyBallots
      .map(
        (b) => `
        <div class="ballot-row">
          <input
            type="text"
            class="voter-name-input"
            value="${escapeHtml(b.name)}"
            data-voter-name="${b.id}"
            aria-label="Family member ${b.id + 1} name"
          >
          <div class="ballot-choices" role="group" aria-label="Vote for ${escapeHtml(b.name)}">
            ${DATA.trips
              .map(
                (t) => `
              <button
                type="button"
                class="vote-chip"
                aria-pressed="${b.pick === t.id ? 'true' : 'false'}"
                data-voter-id="${b.id}"
                data-vote-trip="${t.id}"
              >
                ${escapeHtml(shortNames[t.id] || t.name)}
              </button>`
              )
              .join('')}
          </div>
        </div>`
      )
      .join('');

    const barsHtml = sortedTrips
      .map((t, idx) => {
        const c = counts[t.id];
        const w = (c / totalVoters) * 100;
        return `
          <div class="tally-bar-row ${hasVotes && idx === 0 && c > 0 ? 'top' : ''}">
            <div class="tally-bar-head">
              <strong>${escapeHtml(t.name)}</strong>
              <span>${c} ${c === 1 ? 'vote' : 'votes'}</span>
            </div>
            <div class="tally-track"><div class="tally-fill" style="width:${w}%"></div></div>
          </div>`;
      })
      .join('');

    const heroBackdrop = winner ? winner.heroImage : DATA.trips[1].heroImage;
    const heroAlt = winner ? winner.name : 'Summer 2027 family cycling panorama';
    const heroKicker = !hasVotes
      ? `0 of ${totalVoters} Votes Cast`
      : tied
        ? `Currently Tied at the Top · ${totalCast} of ${totalVoters} Cast`
        : `Living Room Frontrunner · ${totalCast} of ${totalVoters} Cast`;
    const heroTitle = winner ? winner.name : 'Cast Your Family Ballots';

    const nextStepsHtml = winner
      ? `
        <strong>One Quick Call Locks It In · Trek Travel (866-464-8735)</strong>
        <div>1. Target quiet window: <b>${escapeHtml(winner.bestDates)}</b></div>
        <div>2. Confirm 5 public spots (and ask if a triple room trims the 1 single supplement)</div>
        <div>3. Reserve exact frame sizes for our Checkpoint+ / Verve+ e-bikes before booking flights</div>
        ${
          winner.trekUrl
            ? `<div style="margin-top:0.45rem;">
                <a class="trek-source-link" href="${escapeHtml(winner.trekUrl)}" target="_blank" rel="noopener noreferrer">
                  View ${escapeHtml(winner.name)} on Trek Travel
                  <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M7 17L17 7M9 7h8v8"/></svg>
                </a>
              </div>`
            : ''
        }`
      : `
        <strong>Ready for the Living Room Vote</strong>
        <div>Tap each family member’s favorite destination to tally the live results right on the TV. Tap a selected trip again to clear an individual pick.</div>`;

    return `
      <section class="section-wrap" aria-label="Family Live Vote">
        <p class="eyebrow">08 · Living Room Decision Time</p>
        <h1 class="display-h1">Where Are We Pedaling in 2027?</h1>
        <p class="lead-copy">
          Tap each person’s favorite destination—Mom, Dad, Emma, Anna, and Charlie—and watch our frontrunner take the lead right on the TV.
        </p>

        <div class="vote-layout">
          <div class="ballots-grid">
            ${ballotsHtml}
            <div style="display:flex;flex-wrap:wrap;gap:0.75rem;margin-top:0.4rem;">
              <button type="button" class="btn-ghost" id="btn-back-start">↺ Back to Opening Pitch</button>
              ${
                hasVotes
                  ? `<button type="button" class="btn-ghost" id="btn-reset-votes">Clear Votes</button>
                     <button type="button" class="btn-ghost" data-launch-slideshow="${winner.id}">View ${escapeHtml(winner.name)} Photos</button>`
                  : `<button type="button" class="btn-ghost" id="intro-gallery-btn">View Highlights Reel</button>`
              }
            </div>
          </div>

          <aside class="tally-panel" aria-label="Live family vote tally">
            <div class="tally-hero">
              <img src="${heroBackdrop}" alt="${escapeHtml(heroAlt)}" width="900" height="500">
              <div class="tally-hero-copy">
                <span>${heroKicker}</span>
                <h2>${escapeHtml(heroTitle)}</h2>
              </div>
            </div>
            <div class="tally-body">
              <div class="tally-bars">${barsHtml}</div>
              <div class="next-steps-box">${nextStepsHtml}</div>
            </div>
          </aside>
        </div>
      </section>
    `;
  }

  function renderStage() {
    const ch = DATA.chapters[state.chapterIndex];
    if (ch.id === 'intro') {
      stage.innerHTML = renderIntro();
    } else if (ch.tripId) {
      stage.innerHTML = renderTripChapter(getTrip(ch.tripId));
    } else if (ch.id === 'calendar') {
      stage.innerHTML = renderCalendar();
    } else if (ch.id === 'vote') {
      stage.innerHTML = renderVote();
    }
  }

  /* ========================================================================
     4K TV Cinema Photo Lightbox (Native <dialog closedby="any">)
     ======================================================================== */

  function openLightbox(items, startIndex, title) {
    if (!items || items.length === 0) return;
    state.lightboxItems = items;
    state.lightboxIndex = Math.max(0, Math.min(items.length - 1, startIndex));
    state.lightboxTitle = title || 'Trek Travel Photo Archive';
    updateLightboxFrame();
    if (!lightbox.open) {
      lightbox.showModal();
    }
  }

  function updateLightboxFrame() {
    const item = state.lightboxItems[state.lightboxIndex];
    if (!item) return;
    lightboxImg.src = item.src;
    lightboxImg.alt = item.caption || '';
    lightboxCaption.textContent = item.caption || '';
    lightboxCounter.textContent = `${state.lightboxIndex + 1} / ${state.lightboxItems.length}`;
    lightboxTrip.textContent = state.lightboxTitle;

    // Preload adjacent gallery images for instant TV flipping
    const nextItem = state.lightboxItems[(state.lightboxIndex + 1) % state.lightboxItems.length];
    const prevItem = state.lightboxItems[(state.lightboxIndex - 1 + state.lightboxItems.length) % state.lightboxItems.length];
    if (nextItem) preloadImage(nextItem.src);
    if (prevItem) preloadImage(prevItem.src);

    lightboxThumbs.innerHTML = state.lightboxItems
      .map(
        (it, idx) => `
        <button
          type="button"
          class="lightbox-thumb ${idx === state.lightboxIndex ? 'active' : ''}"
          data-lb-thumb="${idx}"
          aria-label="View photo ${idx + 1}"
        >
          <img src="${it.src}" alt="" loading="lazy" width="76" height="50">
        </button>`
      )
      .join('');

    const activeThumb = lightboxThumbs.querySelector('.lightbox-thumb.active');
    if (activeThumb) {
      activeThumb.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }

  function stepLightbox(delta) {
    if (!lightbox.open || state.lightboxItems.length === 0) return;
    state.lightboxIndex = (state.lightboxIndex + delta + state.lightboxItems.length) % state.lightboxItems.length;
    updateLightboxFrame();
  }

  function openCurrentChapterGallery() {
    const ch = DATA.chapters[state.chapterIndex];
    if (ch.tripId) {
      const trip = getTrip(ch.tripId);
      openLightbox(trip.gallery, 0, `${trip.name} · Photo Archive`);
      return;
    }
    // Opening highlight reel across all 5 trips
    const bestOf = DATA.trips.flatMap((t) =>
      t.gallery.slice(0, 4).map((g) => ({ src: g.src, caption: `${t.name} — ${g.caption}` }))
    );
    openLightbox(bestOf, 0, 'Summer 2027 · Best-Of Highlights Reel');
  }

  // Reset returnValue on close (Modern Web Guidance dialog best practice)
  lightbox.addEventListener('close', () => {
    lightbox.returnValue = '';
  });

  // Fallback light-dismiss for browsers without native closedby support
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    const isOutside = (e, dlg) => {
      const r = dlg.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let pressedOutside = false;
    lightbox.addEventListener('pointerdown', (e) => {
      pressedOutside = isOutside(e, lightbox);
    });
    lightbox.addEventListener('pointerup', (e) => {
      if (pressedOutside && isOutside(e, lightbox)) lightbox.close();
    });
  }

  lightboxPrev.addEventListener('click', () => stepLightbox(-1));
  lightboxNext.addEventListener('click', () => stepLightbox(1));
  lightboxThumbs.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-lb-thumb]');
    if (!btn) return;
    state.lightboxIndex = Number(btn.dataset.lbThumb);
    updateLightboxFrame();
  });

  /* ========================================================================
     Event Delegation
     ======================================================================== */

  chapterStrip.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-chapter-idx]');
    if (!btn) return;
    goToChapter(Number(btn.dataset.chapterIdx));
  });

  btnPrev.addEventListener('click', () => goToChapter(state.chapterIndex - 1));
  btnNext.addEventListener('click', () => goToChapter(state.chapterIndex + 1));
  brandHomeBtn.addEventListener('click', () => goToChapter(0));

  btnFullscreen.addEventListener('click', () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  });

  document.addEventListener('fullscreenchange', () => {
    const label = btnFullscreen.querySelector('.ctrl-label');
    if (label) {
      label.textContent = document.fullscreenElement ? 'Exit TV' : 'TV Mode';
    }
  });

  stage.addEventListener('mouseover', (e) => {
    const card = e.target.closest('[data-intro-preview]');
    if (!card) return;
    const idx = Number(card.dataset.introPreview);
    if (idx !== state.introHeroIndex) {
      setIntroPreview(idx);
    }
  });

  stage.addEventListener('click', (e) => {
    const target = e.target;

    if (target.closest('#intro-start-btn')) {
      goToChapter(1);
      return;
    }

    if (target.closest('#intro-gallery-btn')) {
      openCurrentChapterGallery();
      return;
    }

    if (target.closest('#reel-toggle-btn')) {
      state.reelPlaying = !state.reelPlaying;
      const btn = stage.querySelector('#reel-toggle-btn');
      if (btn) btn.textContent = state.reelPlaying ? '❚❚ Pause backdrop' : '▶ Play backdrop';
      if (state.reelPlaying) startIntroReel();
      else stopIntroReel();
      return;
    }

    const jumpTripBtn = target.closest('[data-jump-trip]');
    if (jumpTripBtn) {
      const tid = jumpTripBtn.dataset.jumpTrip;
      const idx = DATA.chapters.findIndex((c) => c.tripId === tid);
      if (idx >= 0) {
        const morphEl = jumpTripBtn.classList.contains('intro-card') ? jumpTripBtn : null;
        goToChapter(idx, morphEl);
      }
      return;
    }

    const jumpChapterBtn = target.closest('[data-jump-chapter]');
    if (jumpChapterBtn) {
      const cid = jumpChapterBtn.dataset.jumpChapter;
      const idx = DATA.chapters.findIndex((c) => c.id === cid);
      if (idx >= 0) goToChapter(idx);
      return;
    }

    const subtabBtn = target.closest('[data-trip-subtab]');
    if (subtabBtn) {
      const ch = DATA.chapters[state.chapterIndex];
      if (!ch.tripId) return;
      state.tripSubtab[ch.tripId] = subtabBtn.dataset.tripSubtab;
      const trip = getTrip(ch.tripId);
      const bodyEl = document.getElementById('trip-subview-body');
      if (bodyEl) {
        stage.querySelectorAll('[data-trip-subtab]').forEach((b) => {
          b.setAttribute('aria-selected', b.dataset.tripSubtab === state.tripSubtab[ch.tripId] ? 'true' : 'false');
        });
        bodyEl.innerHTML = renderTripSubview(trip);
      }
      return;
    }

    const dayBtn = target.closest('[data-select-day]');
    if (dayBtn) {
      const ch = DATA.chapters[state.chapterIndex];
      if (!ch.tripId) return;
      state.tripDayIndex[ch.tripId] = Number(dayBtn.dataset.selectDay);
      const trip = getTrip(ch.tripId);
      const bodyEl = document.getElementById('trip-subview-body');
      if (bodyEl) bodyEl.innerHTML = renderTripSubview(trip);
      return;
    }

    const slideshowBtn = target.closest('[data-launch-slideshow]');
    if (slideshowBtn) {
      const trip = getTrip(slideshowBtn.dataset.launchSlideshow);
      if (trip) openLightbox(trip.gallery, 0, `${trip.name} · Photo Archive`);
      return;
    }

    const openIdxBtn = target.closest('[data-open-gallery-idx]');
    if (openIdxBtn) {
      const ch = DATA.chapters[state.chapterIndex];
      const trip = ch.tripId ? getTrip(ch.tripId) : null;
      if (trip) openLightbox(trip.gallery, Number(openIdxBtn.dataset.openGalleryIdx), `${trip.name} · Photo Archive`);
      return;
    }

    const openSrcBtn = target.closest('[data-open-gallery-src]');
    if (openSrcBtn) {
      const ch = DATA.chapters[state.chapterIndex];
      const trip = ch.tripId ? getTrip(ch.tripId) : null;
      if (trip) {
        const src = openSrcBtn.dataset.openGallerySrc;
        let idx = trip.gallery.findIndex((g) => g.src === src);
        let items = trip.gallery;
        if (idx < 0) {
          items = [{ src, caption: trip.name }, ...trip.gallery];
          idx = 0;
        }
        openLightbox(items, idx, `${trip.name} · Photo Archive`);
      }
      return;
    }

    const calBtn = target.closest('[data-cal-key]');
    if (calBtn) {
      state.selectedDateKey = calBtn.dataset.calKey;
      renderStage();
      return;
    }

    const lensBtn = target.closest('[data-select-lens]');
    if (lensBtn) {
      state.selectedLens = lensBtn.dataset.selectLens;
      renderStage();
      return;
    }

    const voteBtn = target.closest('[data-vote-trip]');
    if (voteBtn) {
      const voterId = Number(voteBtn.dataset.voterId);
      const ballot = state.familyBallots.find((b) => b.id === voterId);
      if (ballot) {
        const picked = voteBtn.dataset.voteTrip;
        ballot.pick = ballot.pick === picked ? null : picked;
        renderStage();
      }
      return;
    }

    if (target.closest('#btn-reset-votes')) {
      state.familyBallots.forEach((b) => { b.pick = null; });
      renderStage();
      return;
    }

    if (target.closest('#btn-back-start')) {
      goToChapter(0);
      return;
    }
  });

  stage.addEventListener('input', (e) => {
    const inp = e.target.closest('[data-voter-name]');
    if (!inp) return;
    const id = Number(inp.dataset.voterName);
    const ballot = state.familyBallots.find((b) => b.id === id);
    if (ballot) ballot.name = inp.value;
  });

  /* ========================================================================
     Keyboard & TV Presentation Clicker Controls
     ======================================================================== */

  document.addEventListener('keydown', (e) => {
    if (e.target.matches('input, textarea')) return;

    if (lightbox.open) {
      if (e.key === 'ArrowRight' || e.key === ' ') {
        e.preventDefault();
        stepLightbox(1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepLightbox(-1);
      }
      return;
    }

    if (e.key === 'ArrowRight' || e.key === 'PageDown') {
      e.preventDefault();
      goToChapter(state.chapterIndex + 1);
    } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
      e.preventDefault();
      goToChapter(state.chapterIndex - 1);
    } else if (e.key >= '1' && e.key <= String(DATA.chapters.length)) {
      e.preventDefault();
      goToChapter(Number(e.key) - 1);
    } else if (e.key.toLowerCase() === 'f') {
      e.preventDefault();
      btnFullscreen.click();
    } else if (e.key.toLowerCase() === 'g') {
      e.preventDefault();
      openCurrentChapterGallery();
    } else if (e.key.toLowerCase() === 'n') {
      e.preventDefault();
      if (notesPanel.togglePopover) {
        notesPanel.togglePopover();
      }
    }
  });

  // Boot the SPA
  renderChapterNav();
  renderStage();
  updateNotes();
  if (state.reelPlaying) startIntroReel();
  preloadAdjacentChapters();
})();
