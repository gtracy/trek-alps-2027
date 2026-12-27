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

  function renderTripSubview(trip) {
    const activeTab = state.tripSubtab[trip.id] || 'moments';

    if (activeTab === 'moments') {
      const spans = ['span-7', 'span-5', 'span-4', 'span-4', 'span-4'];
      const cards = trip.highlights
        .map(
          (h, idx) => `
          <article class="moment-card ${spans[idx] || 'span-4'}">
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
      `;
    }

    if (activeTab === 'days') {
      const dIdx = state.tripDayIndex[trip.id] || 0;
      const day = trip.days[dIdx] || trip.days[0];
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
          <article class="day-stage">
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
      `;
    }

    if (activeTab === 'hotels') {
      return `
        <div class="hotels-grid">
          ${trip.hotels
            .map(
              (h) => `
            <article class="hotel-card">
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
    const tabs = [
      { id: 'moments', label: 'Signature Moments' },
      { id: 'days', label: `Day-by-Day (${trip.days.length} Days)` },
      { id: 'hotels', label: trip.hotelTabLabel || `Where We Stay (${trip.hotels.length})` },
      { id: 'gallery', label: `Photo Archive (${trip.gallery.length})` },
    ];

    return `
      <div class="trip-chapter" style="--trip-accent: ${trip.accent}">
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
        </section>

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
