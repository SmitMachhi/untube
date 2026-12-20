/*
 * Untube — playlist_tools.js
 *
 * Self-contained bulk Watch Later tools for YouTube playlist pages:
 * - On Watch Later (`?list=WL`): native "Clear Watch Later" dropdown pill with:
 *   Watched (>=80%), Short (<5m), Long (>30m), Keep newest N, Unavailable,
 *   By keyword or channel, and All videos — every mode has confirm/cancel + live Stop.
 * - On public playlists (`?list=<id>`): "Save all to Watch Later" pill with live progress and Stop.
 * - Skips Liked Videos (`?list=LL`).
 *
 * Mounts natively inside the left playlist card directly below Play all / Shuffle
 * (falls back to a compact left-aligned control inside #primary only if no card header exists).
 *
 * Public interface:
 *   const tools = globalThis.UntubePlaylist.createController({ doc, win });
 *   tools.sync(enabled, pathname, href);
 *   tools.destroy();
 *
 * Honest limits:
 * - Automates YouTube's playlist row action menus inside the active tab (no API keys or extra permissions).
 * - Requires a signed-in YouTube session and English menu labels.
 * - Stops cleanly if YouTube shows a sign-in prompt or changes menu structure.
 * - Zero load-time side effects and zero module-level mutable state.
 */
(() => {
  'use strict';

  const BAR_ID = 'untube-playlist-bar';
  const STYLE_ID = 'untube-playlist-style';
  const CONFIRM_TIMEOUT_MS = 8000;
  const MENU_WAIT_MS = 1500;
  const MODAL_WAIT_MS = 1800;
  const REMOVE_WAIT_MS = 2000;
  const SCROLL_WAIT_MS = 900;
  const STEP_DELAY_MS = 250;

  const ROW_SELECTOR =
    'ytd-browse[page-subtype="playlist"] #primary ytd-playlist-video-renderer, ytd-browse[page-subtype="playlist"] #primary yt-lockup-view-model';
  const MENU_BTN_SELECTOR =
    'button[aria-label*="More"], button[aria-label*="Action"], ytd-menu-renderer button, #menu button';
  const MENU_ITEM_SELECTOR =
    'tp-yt-iron-dropdown ytd-menu-service-item-renderer, tp-yt-iron-dropdown yt-list-item-view-model, yt-sheet-view-model yt-list-item-view-model';
  const MODAL_SELECTOR =
    'ytd-add-to-playlist-renderer, tp-yt-paper-dialog, yt-sheet-view-model, tp-yt-iron-dropdown';
  const MODAL_OPTION_SELECTOR =
    'ytd-playlist-add-to-option-renderer, toggleable-list-item-view-model, yt-list-item-view-model';

  const BAR_CSS = `
    #${BAR_ID} {
      --ut-pill-bg: rgba(255, 255, 255, 0.15);
      --ut-pill-hover: rgba(255, 255, 255, 0.25);
      --ut-pill-ink: #ffffff;
      --ut-status-ink: rgba(255, 255, 255, 0.85);
      --ut-error-ink: #fecaca;
      --ut-danger-bg: #d9383a;
      --ut-menu-bg: #282828;
      --ut-menu-hover: rgba(255, 255, 255, 0.1);
      --ut-menu-ink: #f1f1f1;
      --ut-menu-muted: #aaaaaa;
      --ut-menu-sep: rgba(255, 255, 255, 0.12);
      --ut-menu-danger: #f87171;
      --ut-input-bg: rgba(255, 255, 255, 0.12);
      --ut-input-border: rgba(255, 255, 255, 0.2);
      position: relative;
      width: 100%;
      margin-top: 12px;
      display: flex;
      flex-direction: column;
      gap: 8px;
      box-sizing: border-box;
      font-family: "Roboto", -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
    }
    #${BAR_ID}.is-light-card {
      --ut-pill-bg: rgba(0, 0, 0, 0.06);
      --ut-pill-hover: rgba(0, 0, 0, 0.11);
      --ut-pill-ink: #0f0f0f;
      --ut-status-ink: #525252;
      --ut-error-ink: #991b1b;
      --ut-input-bg: rgba(0, 0, 0, 0.05);
      --ut-input-border: rgba(0, 0, 0, 0.16);
    }
    html:not([dark]) #${BAR_ID} {
      --ut-menu-bg: #ffffff;
      --ut-menu-hover: rgba(0, 0, 0, 0.05);
      --ut-menu-ink: #0f0f0f;
      --ut-menu-muted: #606060;
      --ut-menu-sep: rgba(0, 0, 0, 0.1);
      --ut-menu-danger: #dc2626;
    }
    #${BAR_ID}.is-fallback {
      margin: 0 24px 12px;
      max-width: 320px;
    }
    #${BAR_ID} .ut-row {
      display: flex;
      align-items: center;
      gap: 8px;
      width: 100%;
    }
    #${BAR_ID} .ut-btn {
      appearance: none;
      flex: 1 1 0;
      min-width: 0;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      height: 36px;
      padding: 0 16px;
      border: none;
      border-radius: 18px;
      background: var(--ut-pill-bg);
      color: var(--ut-pill-ink);
      font-family: inherit;
      font-size: 14px;
      font-weight: 500;
      line-height: 1;
      letter-spacing: 0;
      white-space: nowrap;
      cursor: pointer;
      transition-property: background-color, opacity, transform;
      transition-duration: 140ms;
      transition-timing-function: cubic-bezier(0.22, 1, 0.36, 1);
    }
    #${BAR_ID} .ut-btn.is-compact {
      flex: 0 0 auto;
      padding: 0 14px;
      font-size: 13px;
    }
    #${BAR_ID} .ut-btn.is-icon {
      flex: 0 0 36px;
      width: 36px;
      padding: 0;
    }
    #${BAR_ID} .ut-btn[hidden] {
      display: none;
    }
    #${BAR_ID} .ut-btn:disabled {
      opacity: 0.45;
      cursor: default;
    }
    #${BAR_ID} .ut-btn.is-danger {
      background: var(--ut-danger-bg);
      color: #ffffff;
    }
    #${BAR_ID} .ut-btn svg {
      width: 16px;
      height: 16px;
      flex-shrink: 0;
      display: block;
    }
    #${BAR_ID} .ut-btn .ut-caret {
      width: 14px;
      height: 14px;
      opacity: 0.85;
      transition-property: transform;
      transition-duration: 140ms;
      transition-timing-function: cubic-bezier(0.22, 1, 0.36, 1);
    }
    #${BAR_ID} .ut-btn[aria-expanded="true"] .ut-caret {
      transform: rotate(180deg);
    }
    #${BAR_ID} .ut-btn:focus-visible,
    #${BAR_ID} .ut-input:focus-visible,
    #${BAR_ID} .ut-num:focus-visible,
    #${BAR_ID} .ut-menu-item:focus-visible {
      outline: 2px solid #e5484d;
      outline-offset: 2px;
    }
    #${BAR_ID} .ut-inline-label {
      flex: 0 0 auto;
      font-size: 13px;
      font-weight: 500;
      color: var(--ut-pill-ink);
      white-space: nowrap;
      padding-left: 2px;
    }
    #${BAR_ID} .ut-input,
    #${BAR_ID} .ut-num {
      height: 36px;
      padding: 0 12px;
      border-radius: 18px;
      border: 1px solid var(--ut-input-border);
      background: var(--ut-input-bg);
      color: var(--ut-pill-ink);
      font-family: inherit;
      font-size: 13px;
      outline: none;
      box-sizing: border-box;
      min-width: 0;
    }
    #${BAR_ID} .ut-input {
      flex: 1 1 auto;
    }
    #${BAR_ID} .ut-input::placeholder {
      color: var(--ut-status-ink);
      opacity: 0.75;
    }
    #${BAR_ID} .ut-num {
      width: 68px;
      flex: 0 0 68px;
      text-align: center;
      font-variant-numeric: tabular-nums;
    }
    #${BAR_ID} .ut-menu {
      position: absolute;
      top: 42px;
      left: 0;
      right: 0;
      z-index: 2200;
      padding: 8px 0;
      border-radius: 12px;
      background: var(--ut-menu-bg);
      color: var(--ut-menu-ink);
      box-shadow: 0 4px 32px rgba(0, 0, 0, 0.36);
      display: flex;
      flex-direction: column;
    }
    #${BAR_ID} .ut-menu[hidden] {
      display: none;
    }
    #${BAR_ID} .ut-menu-item {
      appearance: none;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      width: 100%;
      height: 36px;
      padding: 0 16px;
      border: none;
      background: transparent;
      color: var(--ut-menu-ink);
      font-family: inherit;
      font-size: 14px;
      font-weight: 400;
      text-align: left;
      cursor: pointer;
      transition-property: background-color;
      transition-duration: 120ms;
      transition-timing-function: cubic-bezier(0.22, 1, 0.36, 1);
    }
    #${BAR_ID} .ut-menu-item.is-danger {
      color: var(--ut-menu-danger);
    }
    #${BAR_ID} .ut-menu-meta {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 12px;
      font-variant-numeric: tabular-nums;
      color: var(--ut-menu-muted);
    }
    #${BAR_ID} .ut-menu-sep {
      height: 1px;
      margin: 6px 0;
      background: var(--ut-menu-sep);
    }
    #${BAR_ID} .ut-progress {
      flex: 1 1 auto;
      min-width: 0;
      padding: 0 4px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 12px;
      font-variant-numeric: tabular-nums;
      color: var(--ut-status-ink);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    #${BAR_ID} .ut-progress[hidden] {
      display: none;
    }
    #${BAR_ID} .ut-status {
      font-size: 12px;
      line-height: 1.3;
      color: var(--ut-status-ink);
      padding: 0 4px;
    }
    #${BAR_ID} .ut-status:empty {
      display: none;
    }
    #${BAR_ID} .ut-status[data-tone="error"] {
      color: var(--ut-error-ink);
    }
    @media (hover: hover) {
      #${BAR_ID} .ut-btn:hover:not(:disabled) {
        background: var(--ut-pill-hover);
      }
      #${BAR_ID} .ut-btn.is-danger:hover:not(:disabled) {
        background: var(--ut-danger-bg);
        opacity: 0.92;
      }
      #${BAR_ID} .ut-menu-item:hover {
        background: var(--ut-menu-hover);
      }
    }
    @media (prefers-reduced-motion: no-preference) {
      #${BAR_ID} .ut-btn:active:not(:disabled) {
        transform: scale(0.98);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      #${BAR_ID} .ut-btn,
      #${BAR_ID} .ut-btn .ut-caret,
      #${BAR_ID} .ut-menu-item {
        transition-duration: 0ms;
      }
    }
  `;

  function getPlaylistMode(pathname, href) {
    if (typeof pathname !== 'string' || typeof href !== 'string') return null;
    const normalized = pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
    if (normalized !== '/playlist') return null;
    let listId = '';
    try {
      listId = new URL(href).searchParams.get('list') || '';
    } catch (_err) {
      return null;
    }
    if (!listId || listId === 'LL') return null;
    if (listId === 'WL') return 'clear';
    return 'save';
  }

  function isSubframe(win) {
    try {
      return win.top !== win;
    } catch (_err) {
      return true;
    }
  }

  function delay(win, ms) {
    return new Promise((resolve) => win.setTimeout(resolve, ms));
  }

  function waitFor(win, fn, timeoutMs) {
    return new Promise((resolve) => {
      const start = Date.now();
      function check() {
        const result = fn();
        if (result) {
          resolve(result);
          return;
        }
        if (Date.now() - start >= timeoutMs) {
          resolve(null);
          return;
        }
        win.setTimeout(check, 60);
      }
      check();
    });
  }

  function getVisibleText(el) {
    return (el && el.textContent ? el.textContent : '').trim().replace(/\s+/g, ' ');
  }

  function getRows(doc) {
    return Array.from(doc.querySelectorAll(ROW_SELECTOR));
  }

  function getVisibleMenuItems(doc) {
    return Array.from(doc.querySelectorAll(MENU_ITEM_SELECTOR)).filter((el) => el.offsetHeight > 0);
  }

  function findMenuItem(items, pattern) {
    return items.find((el) => pattern.test(getVisibleText(el))) || null;
  }

  function getWatchedPercent(row) {
    const bar = row.querySelector(
      'ytd-thumbnail-overlay-resume-playback-renderer #progress, .ytThumbnailOverlayProgressBarHostWatchedProgressBarSegment'
    );
    if (!bar) return 0;
    const raw = (bar.style && bar.style.width) || '';
    const m = raw.match(/([\d.]+)\s*%/);
    return m ? Number(m[1]) : 0;
  }

  function getDurationSeconds(row) {
    const el = row.querySelector(
      'ytd-thumbnail-overlay-time-status-renderer #text, span.ytd-thumbnail-overlay-time-status-renderer, badge-shape .badge-shape-wiz__text, .yt-badge-shape__text'
    );
    const text = getVisibleText(el).toUpperCase();
    if (!text) return null;
    if (text === 'SHORTS') return 30;
    if (!/^\d{1,2}(?::\d{2}){1,2}$/.test(text)) return null;
    const parts = text.split(':').map(Number);
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }

  function getRowTitle(row) {
    const el = row.querySelector('#video-title, h3, a[href*="/watch"]');
    return getVisibleText(el);
  }

  function isUnavailableRow(row) {
    const title = getRowTitle(row);
    return /^\[?(deleted video|private video|unavailable video)\]?$/i.test(title);
  }

  function matchesQuery(row, query) {
    const needle = (query || '').trim().toLowerCase();
    if (!needle) return false;
    const parts = [];
    for (const el of row.querySelectorAll(
      '#video-title, h3, #channel-name, ytd-channel-name, .yt-content-metadata-view-model__metadata-text'
    )) {
      const txt = getVisibleText(el);
      if (txt) parts.push(txt);
    }
    const haystack = (parts.length > 0 ? parts.join(' ') : getVisibleText(row)).toLowerCase();
    return haystack.includes(needle);
  }

  function isOptionChecked(el) {
    if (el.getAttribute('aria-checked') === 'true' || el.getAttribute('aria-pressed') === 'true') {
      return true;
    }
    const checkbox = el.querySelector('input[type="checkbox"], [aria-checked="true"], [aria-pressed="true"]');
    if (!checkbox) return false;
    if (checkbox.tagName === 'INPUT') return Boolean(checkbox.checked);
    return true;
  }

  function isSignedOut(doc) {
    if (doc.querySelector('#masthead #avatar-btn, ytd-topbar-menu-button-renderer #avatar-btn')) {
      return false;
    }
    return Boolean(
      doc.querySelector(
        '#masthead a[href*="accounts.google.com"], #masthead a[href*="ServiceLogin"], #buttons a[href*="accounts.google.com"]'
      )
    );
  }

  function hasSignInPrompt(doc) {
    const containers = Array.from(doc.querySelectorAll(MODAL_SELECTOR)).filter((el) => el.offsetHeight > 0);
    for (const box of containers) {
      if (box.querySelector('a[href*="accounts.google.com"], a[href*="ServiceLogin"]')) {
        return true;
      }
      const txt = getVisibleText(box);
      if (/sign in to save|want to save|sign in to add/i.test(txt)) {
        return true;
      }
    }
    return false;
  }

  function dismissOverlays(doc, win) {
    const evt = new win.KeyboardEvent('keydown', {
      key: 'Escape',
      code: 'Escape',
      keyCode: 27,
      which: 27,
      bubbles: true,
      cancelable: true,
    });
    doc.dispatchEvent(evt);
    const closeBtn = doc.querySelector(
      'ytd-add-to-playlist-renderer #close-button button, tp-yt-paper-dialog #close-button button'
    );
    if (closeBtn && closeBtn.offsetHeight > 0) {
      closeBtn.click();
    }
  }

  function isVisible(el) {
    if (!el) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  function findFirstVisible(root, selector) {
    const list = root.querySelectorAll(selector);
    for (const el of list) {
      if (isVisible(el)) return el;
    }
    return null;
  }

  async function revealUnavailableVideos(doc, win) {
    const banner = Array.from(doc.querySelectorAll('ytd-alert-with-button-renderer')).find((el) =>
      /unavailable videos are hidden/i.test(getVisibleText(el))
    );
    if (!banner) return;

    const headerBtn = findFirstVisible(
      doc,
      'ytd-browse[page-subtype="playlist"] ytd-playlist-header-renderer ytd-menu-renderer button, ytd-browse[page-subtype="playlist"] yt-page-header-view-model button[aria-label*="More"]'
    );
    if (!headerBtn) return;

    headerBtn.click();
    const showItem = await waitFor(win, () => {
      const list = getVisibleMenuItems(doc);
      return findMenuItem(list, /show unavailable videos/i);
    }, MENU_WAIT_MS);

    if (showItem) {
      showItem.click();
      await delay(win, SCROLL_WAIT_MS);
    } else {
      dismissOverlays(doc, win);
    }
  }

  function ensureBarStyle(doc) {
    let style = doc.getElementById(STYLE_ID);
    if (style) return style;
    style = doc.createElement('style');
    style.id = STYLE_ID;
    style.textContent = BAR_CSS;
    const mount = doc.head || doc.documentElement;
    if (mount) mount.appendChild(style);
    return style;
  }

  function createIconSvg(doc, children, cls) {
    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = doc.createElementNS(svgNS, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.5');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    if (cls) svg.setAttribute('class', cls);
    for (const [tag, attrs] of children) {
      const el = doc.createElementNS(svgNS, tag);
      for (const [k, v] of Object.entries(attrs)) {
        el.setAttribute(k, v);
      }
      svg.appendChild(el);
    }
    return svg;
  }

  const createSaveIcon = (doc) =>
    createIconSvg(doc, [['path', { d: 'M3.5 2.5 H12.5 V13.5 L8 10.7 L3.5 13.5 Z' }]]);

  const createClearIcon = (doc) =>
    createIconSvg(doc, [['path', { d: 'M2.5 4.2 H13.5 M6 4.2 V2.8 H10 V4.2 M4.5 4.2 L5.1 13.2 H10.9 L11.5 4.2' }]]);

  const createCaretIcon = (doc) =>
    createIconSvg(doc, [['path', { d: 'M4 6 L8 10 L12 6' }]], 'ut-caret');

  const createCloseIcon = (doc) =>
    createIconSvg(doc, [['path', { d: 'M4.5 4.5 L11.5 11.5 M11.5 4.5 L4.5 11.5' }]]);

  function findMountPoint(doc) {
    const browse = doc.querySelector('ytd-browse[page-subtype="playlist"]');
    if (!browse) return null;

    const flexActions = findFirstVisible(browse, 'yt-flexible-actions-view-model');
    if (flexActions && flexActions.parentElement) {
      return { anchor: flexActions, kind: 'after' };
    }

    const playMenu = findFirstVisible(browse, 'ytd-playlist-header-renderer .play-menu');
    if (playMenu && playMenu.parentElement) {
      return { anchor: playMenu, kind: 'after' };
    }

    const primary = browse.querySelector('#primary');
    if (primary) {
      return { anchor: primary, kind: 'fallback' };
    }

    return null;
  }

  function isDarkTextColor(win, el) {
    if (!el) return false;
    const sample = el.querySelector('h1, yt-formatted-string#text, yt-dynamic-text-view-model') || el;
    const raw = win.getComputedStyle(sample).color || '';
    const m = raw.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
    if (!m) return false;
    const r = Number(m[1]);
    const g = Number(m[2]);
    const b = Number(m[3]);
    const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return luminance < 0.5;
  }

  const CLEAR_MENU_ITEMS = [
    { id: 'watched', label: 'Watched videos', meta: '≥80%', confirmLabel: 'Confirm watched' },
    { id: 'short', label: 'Short videos', meta: '<5m', confirmLabel: 'Confirm short' },
    { id: 'long', label: 'Long videos', meta: '>30m', confirmLabel: 'Confirm long' },
    { id: 'keep', label: 'Keep newest...' },
    { id: 'unavailable', label: 'Unavailable videos', confirmLabel: 'Confirm unavailable' },
    { id: 'filter', label: 'By keyword or channel...' },
    { sep: true },
    { id: 'all', label: 'All videos', danger: true, confirmLabel: 'Confirm clear all' },
  ];

  function createBarDom(doc) {
    ensureBarStyle(doc);
    const bar = doc.createElement('div');
    bar.id = BAR_ID;

    const row = doc.createElement('div');
    row.className = 'ut-row';

    const menu = doc.createElement('div');
    menu.className = 'ut-menu';
    menu.setAttribute('role', 'menu');
    menu.hidden = true;

    const status = doc.createElement('div');
    status.className = 'ut-status';
    status.dataset.role = 'status';

    bar.appendChild(row);
    bar.appendChild(menu);
    bar.appendChild(status);

    return { bar, row, menu, status };
  }

  function createController({ doc, win }) {
    let activeMode = null;
    let barUi = null;
    let mountKind = null;
    let running = false;
    let cancelRequested = false;
    let menuOpen = false;
    let confirmTimer = null;
    let outsideListener = null;

    function clearConfirmTimer() {
      if (confirmTimer !== null) {
        win.clearTimeout(confirmTimer);
        confirmTimer = null;
      }
    }

    function detachOutsideListener() {
      if (outsideListener) {
        doc.removeEventListener('click', outsideListener, { capture: true });
        doc.removeEventListener('keydown', outsideListener, { capture: true });
        outsideListener = null;
      }
    }

    function closeMenu() {
      menuOpen = false;
      detachOutsideListener();
      if (!barUi) return;
      barUi.menu.hidden = true;
      const trigger = barUi.row.querySelector('[data-role="primary"]');
      if (trigger) trigger.setAttribute('aria-expanded', 'false');
    }

    function setStatus(text, tone) {
      if (!barUi) return;
      barUi.status.textContent = text;
      if (tone) {
        barUi.status.dataset.tone = tone;
      } else {
        delete barUi.status.dataset.tone;
      }
    }

    function setButtonContent(btn, icon, label, trailingIcon) {
      btn.textContent = '';
      if (icon) btn.appendChild(icon);
      btn.appendChild(doc.createTextNode(label));
      if (trailingIcon) btn.appendChild(trailingIcon);
    }

    function pluralVideos(n) {
      return n === 1 ? '1 video' : `${n} videos`;
    }

    function makeBtn(label, className, role) {
      const btn = doc.createElement('button');
      btn.type = 'button';
      btn.className = className ? `ut-btn ${className}` : 'ut-btn';
      if (role) btn.dataset.role = role;
      if (label) btn.textContent = label;
      return btn;
    }

    function renderIdle() {
      if (!barUi) return;
      clearConfirmTimer();
      closeMenu();
      barUi.row.textContent = '';

      if (activeMode === 'save') {
        const btn = makeBtn('', '', 'primary');
        setButtonContent(btn, createSaveIcon(doc), 'Save all to Watch Later');
        btn.addEventListener('click', () => {
          if (!running) saveAllToWatchLater();
        });
        barUi.row.appendChild(btn);
        return;
      }

      if (activeMode === 'clear') {
        const btn = makeBtn('', '', 'primary');
        btn.setAttribute('aria-haspopup', 'menu');
        btn.setAttribute('aria-expanded', 'false');
        setButtonContent(btn, createClearIcon(doc), 'Clear Watch Later', createCaretIcon(doc));
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          if (running) return;
          if (menuOpen) {
            closeMenu();
          } else {
            openMenu();
          }
        });
        barUi.row.appendChild(btn);
      }
    }

    function buildMenuItems() {
      if (!barUi) return;
      barUi.menu.textContent = '';
      for (const spec of CLEAR_MENU_ITEMS) {
        if (spec.sep) {
          const sep = doc.createElement('div');
          sep.className = 'ut-menu-sep';
          sep.setAttribute('role', 'separator');
          barUi.menu.appendChild(sep);
          continue;
        }
        const item = doc.createElement('button');
        item.type = 'button';
        item.className = spec.danger ? 'ut-menu-item is-danger' : 'ut-menu-item';
        item.setAttribute('role', 'menuitem');
        item.dataset.action = spec.id;

        const label = doc.createElement('span');
        label.textContent = spec.label;
        item.appendChild(label);

        if (spec.meta) {
          const meta = doc.createElement('span');
          meta.className = 'ut-menu-meta';
          meta.textContent = spec.meta;
          item.appendChild(meta);
        }

        item.addEventListener('click', (e) => {
          e.stopPropagation();
          closeMenu();
          handleMenuChoice(spec);
        });
        barUi.menu.appendChild(item);
      }
    }

    function openMenu() {
      if (!barUi) return;
      setStatus('');
      buildMenuItems();
      menuOpen = true;
      barUi.menu.hidden = false;
      const trigger = barUi.row.querySelector('[data-role="primary"]');
      if (trigger) trigger.setAttribute('aria-expanded', 'true');

      detachOutsideListener();
      outsideListener = (e) => {
        if (e.type === 'keydown') {
          if (e.key === 'Escape') closeMenu();
          return;
        }
        if (barUi && !barUi.bar.contains(e.target)) {
          closeMenu();
        }
      };
      doc.addEventListener('click', outsideListener, { capture: true });
      doc.addEventListener('keydown', outsideListener, { capture: true });
    }

    function renderConfirm(label, onConfirm) {
      if (!barUi) return;
      clearConfirmTimer();
      setStatus('');
      barUi.row.textContent = '';

      const confirmBtn = makeBtn(label, 'is-danger', 'confirm');
      confirmBtn.addEventListener('click', () => {
        clearConfirmTimer();
        onConfirm();
      });

      const cancelBtn = makeBtn('Cancel', '', 'cancel');
      cancelBtn.addEventListener('click', () => {
        if (!running) renderIdle();
      });

      barUi.row.appendChild(confirmBtn);
      barUi.row.appendChild(cancelBtn);

      confirmTimer = win.setTimeout(() => {
        confirmTimer = null;
        if (!running) renderIdle();
      }, CONFIRM_TIMEOUT_MS);
    }

    function renderKeepPrompt() {
      if (!barUi) return;
      clearConfirmTimer();
      setStatus('');
      barUi.row.textContent = '';

      const lbl = doc.createElement('span');
      lbl.className = 'ut-inline-label';
      lbl.textContent = 'Keep top';

      const num = doc.createElement('input');
      num.type = 'number';
      num.min = '1';
      num.value = '20';
      num.className = 'ut-num';
      num.dataset.role = 'keep-input';
      num.setAttribute('aria-label', 'Number of newest videos to keep');

      const goBtn = makeBtn('Clear', 'is-danger is-compact', 'keep-submit');
      const closeBtn = makeBtn('', 'is-icon', 'cancel');
      closeBtn.setAttribute('aria-label', 'Cancel');
      closeBtn.appendChild(createCloseIcon(doc));

      const submit = () => {
        const keepCount = Math.max(1, parseInt(num.value, 10) || 20);
        runClearMode({
          findNext: (rows) => (rows.length > keepCount ? rows[keepCount] : null),
          noScrollIfEmpty: true,
        });
      };

      goBtn.addEventListener('click', submit);
      num.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          submit();
        } else if (e.key === 'Escape') {
          renderIdle();
        }
      });
      closeBtn.addEventListener('click', () => renderIdle());

      barUi.row.appendChild(lbl);
      barUi.row.appendChild(num);
      barUi.row.appendChild(goBtn);
      barUi.row.appendChild(closeBtn);
      num.focus();
      num.select();
    }

    function renderFilterPrompt() {
      if (!barUi) return;
      clearConfirmTimer();
      setStatus('');
      barUi.row.textContent = '';

      const input = doc.createElement('input');
      input.type = 'text';
      input.className = 'ut-input';
      input.placeholder = 'Title or channel';
      input.dataset.role = 'filter-input';
      input.setAttribute('aria-label', 'Filter by title or channel');

      const goBtn = makeBtn('Clear (0)', 'is-danger is-compact', 'filter-submit');
      goBtn.disabled = true;

      const closeBtn = makeBtn('', 'is-icon', 'cancel');
      closeBtn.setAttribute('aria-label', 'Cancel');
      closeBtn.appendChild(createCloseIcon(doc));

      const updateCount = () => {
        const q = input.value.trim();
        const matches = q ? getRows(doc).filter((r) => matchesQuery(r, q)).length : 0;
        goBtn.textContent = `Clear (${matches})`;
        goBtn.disabled = !q || matches === 0;
      };

      const submit = () => {
        const q = input.value.trim();
        if (!q) return;
        const matches = getRows(doc).filter((r) => matchesQuery(r, q)).length;
        if (matches === 0) return;
        runClearMode({
          findNext: (rows, skipped) => rows.find((r) => !skipped.has(r) && matchesQuery(r, q)) || null,
        });
      };

      input.addEventListener('input', updateCount);
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          submit();
        } else if (e.key === 'Escape') {
          renderIdle();
        }
      });
      goBtn.addEventListener('click', submit);
      closeBtn.addEventListener('click', () => renderIdle());

      barUi.row.appendChild(input);
      barUi.row.appendChild(goBtn);
      barUi.row.appendChild(closeBtn);
      input.focus();
    }

    function renderRunning(label) {
      if (!barUi) return;
      clearConfirmTimer();
      closeMenu();
      setStatus('');
      barUi.row.textContent = '';

      const prog = doc.createElement('span');
      prog.className = 'ut-progress';
      prog.dataset.role = 'progress';
      prog.textContent = label;

      const stopBtn = makeBtn('Stop', 'is-danger is-compact', 'stop');
      stopBtn.addEventListener('click', () => {
        cancelRequested = true;
        prog.textContent = 'Stopping';
      });

      barUi.row.appendChild(prog);
      barUi.row.appendChild(stopBtn);
      return prog;
    }

    function handleMenuChoice(spec) {
      if (spec.id === 'keep') {
        renderKeepPrompt();
        return;
      }
      if (spec.id === 'filter') {
        renderFilterPrompt();
        return;
      }
      const modeMap = {
        watched: {
          findNext: (rows, skipped) =>
            rows.find((r) => !skipped.has(r) && getWatchedPercent(r) >= 80) || null,
        },
        short: {
          findNext: (rows, skipped) =>
            rows.find((r) => {
              if (skipped.has(r)) return false;
              const d = getDurationSeconds(r);
              return d !== null && d < 300;
            }) || null,
        },
        long: {
          findNext: (rows, skipped) =>
            rows.find((r) => {
              if (skipped.has(r)) return false;
              const d = getDurationSeconds(r);
              return d !== null && d > 1800;
            }) || null,
        },
        unavailable: {
          revealUnavailable: true,
          findNext: (rows, skipped) =>
            rows.find((r) => !skipped.has(r) && isUnavailableRow(r)) || null,
        },
        all: {
          findNext: (rows, skipped) => rows.find((r) => !skipped.has(r)) || null,
        },
      };
      const cfg = modeMap[spec.id];
      if (!cfg) return;
      renderConfirm(spec.confirmLabel, () => runClearMode(cfg));
    }

    async function runClearMode(modeConfig) {
      if (isSignedOut(doc)) {
        renderIdle();
        setStatus('Sign in to YouTube first', 'error');
        return;
      }
      running = true;
      cancelRequested = false;
      const skipped = new WeakSet();
      let removed = 0;

      const prog = renderRunning('Removing 0');

      try {
        if (modeConfig.revealUnavailable) {
          await revealUnavailableVideos(doc, win);
        }

        while (!cancelRequested) {
          let rows = getRows(doc);
          let targetRow = modeConfig.findNext(rows, skipped);

          if (!targetRow) {
            if (modeConfig.noScrollIfEmpty && rows.length === 0) {
              break;
            }
            win.scrollTo(0, doc.documentElement.scrollHeight);
            await delay(win, SCROLL_WAIT_MS);
            rows = getRows(doc);
            targetRow = modeConfig.findNext(rows, skipped);
            if (!targetRow) break;
          }

          const prevCount = rows.length;
          targetRow.scrollIntoView({ block: 'center' });
          const menuBtn = targetRow.querySelector(MENU_BTN_SELECTOR);
          if (!menuBtn) {
            skipped.add(targetRow);
            continue;
          }

          menuBtn.click();
          const removeItem = await waitFor(win, () => {
            const list = getVisibleMenuItems(doc);
            return findMenuItem(list, /remove from watch later/i);
          }, MENU_WAIT_MS);

          if (cancelRequested) {
            dismissOverlays(doc, win);
            break;
          }

          if (!removeItem) {
            dismissOverlays(doc, win);
            skipped.add(targetRow);
            continue;
          }

          removeItem.click();
          const detached = await waitFor(
            win,
            () => !targetRow.isConnected || getRows(doc).length < prevCount,
            REMOVE_WAIT_MS
          );
          if (detached) {
            removed++;
            if (prog) prog.textContent = `Removing ${removed}`;
          } else {
            skipped.add(targetRow);
          }
          await delay(win, STEP_DELAY_MS);
        }

        if (cancelRequested) {
          setStatus(`Stopped at ${removed}`);
        } else if (removed === 0) {
          setStatus('No matching videos');
        } else {
          setStatus(`Cleared ${pluralVideos(removed)}`);
        }
      } finally {
        running = false;
        cancelRequested = false;
        renderIdle();
      }
    }

    async function saveAllToWatchLater() {
      if (isSignedOut(doc)) {
        setStatus('Sign in to YouTube first', 'error');
        return;
      }
      running = true;
      cancelRequested = false;
      const processed = new WeakSet();
      let saved = 0;
      let totalSeen = getRows(doc).length;

      if (totalSeen === 0) {
        running = false;
        renderIdle();
        setStatus('No videos found', 'error');
        return;
      }

      const prog = renderRunning(`Saving 0 / ${totalSeen}`);

      try {
        while (!cancelRequested) {
          const rows = getRows(doc);
          totalSeen = Math.max(totalSeen, rows.length);
          const nextRow = rows.find((r) => !processed.has(r));

          if (!nextRow) {
            win.scrollTo(0, doc.documentElement.scrollHeight);
            await delay(win, SCROLL_WAIT_MS);
            const afterScroll = getRows(doc);
            if (!afterScroll.some((r) => !processed.has(r))) {
              break;
            }
            totalSeen = Math.max(totalSeen, afterScroll.length);
            continue;
          }

          processed.add(nextRow);
          nextRow.scrollIntoView({ block: 'center' });
          const menuBtn = nextRow.querySelector(MENU_BTN_SELECTOR);
          if (!menuBtn) {
            setStatus('Could not find row menu', 'error');
            return;
          }

          menuBtn.click();
          const items = await waitFor(win, () => {
            const list = getVisibleMenuItems(doc);
            return list.length > 0 ? list : null;
          }, MENU_WAIT_MS);

          if (cancelRequested) {
            dismissOverlays(doc, win);
            break;
          }

          if (!items) {
            setStatus('Could not open row menu', 'error');
            return;
          }

          const directItem = findMenuItem(items, /save to watch later/i);
          if (directItem) {
            directItem.click();
            saved++;
            if (prog) prog.textContent = `Saving ${saved} / ${totalSeen}`;
            await delay(win, STEP_DELAY_MS);
            continue;
          }

          const saveItem = findMenuItem(items, /save to playlist/i);
          if (!saveItem) {
            dismissOverlays(doc, win);
            setStatus('Could not find Watch Later menu item', 'error');
            return;
          }

          saveItem.click();
          const modalState = await waitFor(win, () => {
            if (hasSignInPrompt(doc)) return { kind: 'signin' };
            const boxes = Array.from(doc.querySelectorAll(MODAL_SELECTOR)).filter((el) => el.offsetHeight > 0);
            for (const box of boxes) {
              const opts = Array.from(box.querySelectorAll(MODAL_OPTION_SELECTOR));
              const wlOpt = opts.find((el) => /watch later/i.test(getVisibleText(el)));
              if (wlOpt) return { kind: 'option', el: wlOpt };
            }
            return null;
          }, MODAL_WAIT_MS);

          if (cancelRequested) {
            dismissOverlays(doc, win);
            break;
          }

          if (!modalState) {
            dismissOverlays(doc, win);
            setStatus('Could not find Watch Later option', 'error');
            return;
          }

          if (modalState.kind === 'signin') {
            dismissOverlays(doc, win);
            setStatus('Sign in to YouTube first', 'error');
            return;
          }

          if (!isOptionChecked(modalState.el)) {
            modalState.el.click();
          }
          dismissOverlays(doc, win);
          saved++;
          if (prog) prog.textContent = `Saving ${saved} / ${totalSeen}`;
          await delay(win, STEP_DELAY_MS);
        }

        setStatus(cancelRequested ? `Stopped at ${saved}` : `Saved ${pluralVideos(saved)}`);
      } finally {
        running = false;
        cancelRequested = false;
        renderIdle();
      }
    }

    function unmount() {
      cancelRequested = true;
      clearConfirmTimer();
      closeMenu();
      activeMode = null;
      mountKind = null;
      const existing = doc.getElementById(BAR_ID);
      if (existing) existing.remove();
      const style = doc.getElementById(STYLE_ID);
      if (style) style.remove();
      barUi = null;
    }

    function applyCardTone(anchor, kind) {
      if (!barUi) return;
      const ref = kind === 'after'
        ? (anchor.closest('yt-page-header-view-model, ytd-playlist-header-renderer') || anchor)
        : anchor;
      const lightCard = isDarkTextColor(win, ref);
      barUi.bar.classList.toggle('is-light-card', lightCard);
      barUi.bar.classList.toggle('is-fallback', kind === 'fallback');
    }

    function mount(mode) {
      const target = findMountPoint(doc);
      if (!target) return;

      const existing = doc.getElementById(BAR_ID);
      if (existing && barUi && activeMode === mode) {
        if (target.kind === 'after' && existing.previousElementSibling === target.anchor) {
          applyCardTone(target.anchor, target.kind);
          return;
        }
        if (target.kind === 'fallback' && mountKind === 'fallback' && existing.parentElement === target.anchor) {
          applyCardTone(target.anchor, target.kind);
          return;
        }
        if (target.kind === 'after') {
          target.anchor.insertAdjacentElement('afterend', existing);
          mountKind = target.kind;
          applyCardTone(target.anchor, target.kind);
          return;
        }
      }

      if (existing) existing.remove();

      activeMode = mode;
      mountKind = target.kind;
      barUi = createBarDom(doc);

      if (target.kind === 'after') {
        target.anchor.insertAdjacentElement('afterend', barUi.bar);
      } else {
        target.anchor.insertBefore(barUi.bar, target.anchor.firstChild);
      }
      applyCardTone(target.anchor, target.kind);
      renderIdle();
    }

    function sync(enabled, pathname, href) {
      if (!enabled || isSubframe(win)) {
        unmount();
        return;
      }
      const mode = getPlaylistMode(pathname, href);
      if (!mode) {
        unmount();
        return;
      }
      if (activeMode && activeMode !== mode) {
        unmount();
      }
      mount(mode);
    }

    return {
      sync,
      destroy: unmount,
    };
  }

  globalThis.UntubePlaylist = Object.freeze({ createController });
})();
