/*
 * Untube — playlist_tools.js
 *
 * Self-contained bulk Watch Later tools for YouTube playlist pages:
 * - On Watch Later (`?list=WL`): two-step "Clear Watch Later" pill with live progress and Stop.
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
  const CONFIRM_TIMEOUT_MS = 5000;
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
    #${BAR_ID} .ut-btn[hidden] {
      display: none;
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
    #${BAR_ID} .ut-btn:focus-visible {
      outline: 2px solid #e5484d;
      outline-offset: 2px;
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
    }
    @media (prefers-reduced-motion: no-preference) {
      #${BAR_ID} .ut-btn:active:not(:disabled) {
        transform: scale(0.98);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      #${BAR_ID} .ut-btn {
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

  function createIconSvg(doc, children) {
    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = doc.createElementNS(svgNS, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.5');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    for (const [tag, attrs] of children) {
      const el = doc.createElementNS(svgNS, tag);
      for (const [k, v] of Object.entries(attrs)) {
        el.setAttribute(k, v);
      }
      svg.appendChild(el);
    }
    return svg;
  }

  function createSaveIcon(doc) {
    return createIconSvg(doc, [
      ['path', { d: 'M3.5 2.5 H12.5 V13.5 L8 10.7 L3.5 13.5 Z' }],
    ]);
  }

  function createClearIcon(doc) {
    return createIconSvg(doc, [
      ['path', { d: 'M2.5 4.2 H13.5 M6 4.2 V2.8 H10 V4.2 M4.5 4.2 L5.1 13.2 H10.9 L11.5 4.2' }],
    ]);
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

  function createBarDom(doc) {
    ensureBarStyle(doc);
    const bar = doc.createElement('div');
    bar.id = BAR_ID;

    const row = doc.createElement('div');
    row.className = 'ut-row';

    const primaryBtn = doc.createElement('button');
    primaryBtn.type = 'button';
    primaryBtn.className = 'ut-btn';
    primaryBtn.dataset.role = 'primary';

    const cancelBtn = doc.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'ut-btn';
    cancelBtn.dataset.role = 'cancel';
    cancelBtn.textContent = 'Cancel';
    cancelBtn.hidden = true;

    const progress = doc.createElement('span');
    progress.className = 'ut-progress';
    progress.dataset.role = 'progress';
    progress.hidden = true;

    const stopBtn = doc.createElement('button');
    stopBtn.type = 'button';
    stopBtn.className = 'ut-btn is-danger';
    stopBtn.dataset.role = 'stop';
    stopBtn.textContent = 'Stop';
    stopBtn.hidden = true;

    row.appendChild(primaryBtn);
    row.appendChild(cancelBtn);
    row.appendChild(progress);
    row.appendChild(stopBtn);

    const status = doc.createElement('div');
    status.className = 'ut-status';
    status.dataset.role = 'status';

    bar.appendChild(row);
    bar.appendChild(status);

    return { bar, primaryBtn, cancelBtn, progress, stopBtn, status };
  }

  function createController({ doc, win }) {
    let activeMode = null;
    let barUi = null;
    let mountKind = null;
    let running = false;
    let cancelRequested = false;
    let confirmArmed = false;
    let confirmTimer = null;

    function clearConfirmTimer() {
      if (confirmTimer !== null) {
        win.clearTimeout(confirmTimer);
        confirmTimer = null;
      }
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

    function setButtonContent(btn, icon, label) {
      btn.textContent = '';
      if (icon) btn.appendChild(icon);
      btn.appendChild(doc.createTextNode(label));
    }

    function renderIdle() {
      if (!barUi) return;
      clearConfirmTimer();
      confirmArmed = false;
      barUi.progress.hidden = true;
      barUi.progress.textContent = '';
      barUi.stopBtn.hidden = true;
      barUi.cancelBtn.hidden = true;
      barUi.primaryBtn.disabled = false;
      barUi.primaryBtn.hidden = false;
      barUi.primaryBtn.className = 'ut-btn';

      if (activeMode === 'clear') {
        setButtonContent(barUi.primaryBtn, createClearIcon(doc), 'Clear Watch Later');
      } else if (activeMode === 'save') {
        setButtonContent(barUi.primaryBtn, createSaveIcon(doc), 'Save all to Watch Later');
      }
    }

    function armConfirm() {
      if (!barUi) return;
      clearConfirmTimer();
      confirmArmed = true;
      setStatus('');
      barUi.primaryBtn.className = 'ut-btn is-danger';
      setButtonContent(barUi.primaryBtn, null, 'Confirm clear');
      barUi.cancelBtn.hidden = false;
      confirmTimer = win.setTimeout(() => {
        confirmTimer = null;
        if (!running && confirmArmed) {
          renderIdle();
        }
      }, CONFIRM_TIMEOUT_MS);
    }

    function renderRunning(label) {
      if (!barUi) return;
      clearConfirmTimer();
      confirmArmed = false;
      setStatus('');
      barUi.cancelBtn.hidden = true;
      barUi.primaryBtn.hidden = true;
      barUi.progress.textContent = label;
      barUi.progress.hidden = false;
      barUi.stopBtn.hidden = false;
    }

    function pluralVideos(n) {
      return n === 1 ? '1 video' : `${n} videos`;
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

      renderRunning(`Saving 0 / ${totalSeen}`);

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
            if (barUi) barUi.progress.textContent = `Saving ${saved} / ${totalSeen}`;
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
          if (barUi) barUi.progress.textContent = `Saving ${saved} / ${totalSeen}`;
          await delay(win, STEP_DELAY_MS);
        }

        setStatus(cancelRequested ? `Stopped at ${saved}` : `Saved ${pluralVideos(saved)}`);
      } finally {
        running = false;
        cancelRequested = false;
        renderIdle();
      }
    }

    async function clearWatchLater() {
      if (isSignedOut(doc)) {
        setStatus('Sign in to YouTube first', 'error');
        return;
      }
      running = true;
      cancelRequested = false;
      let removed = 0;

      if (getRows(doc).length === 0) {
        running = false;
        renderIdle();
        setStatus('No videos found', 'error');
        return;
      }

      renderRunning('Removing 0');

      try {
        while (!cancelRequested) {
          let rows = getRows(doc);
          if (rows.length === 0) {
            win.scrollTo(0, doc.documentElement.scrollHeight);
            await delay(win, SCROLL_WAIT_MS);
            rows = getRows(doc);
            if (rows.length === 0) break;
          }

          const row = rows[0];
          const prevCount = rows.length;
          const menuBtn = row.querySelector(MENU_BTN_SELECTOR);
          if (!menuBtn) {
            setStatus('Could not find row menu', 'error');
            return;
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
            setStatus('Could not find Remove from Watch Later', 'error');
            return;
          }

          removeItem.click();
          await waitFor(win, () => !row.isConnected || getRows(doc).length < prevCount, REMOVE_WAIT_MS);
          removed++;
          if (barUi) barUi.progress.textContent = `Removing ${removed}`;
          await delay(win, STEP_DELAY_MS);
        }

        setStatus(cancelRequested ? `Stopped at ${removed}` : `Cleared ${pluralVideos(removed)}`);
      } finally {
        running = false;
        cancelRequested = false;
        renderIdle();
      }
    }

    function handlePrimaryClick() {
      if (running) return;
      if (activeMode === 'save') {
        saveAllToWatchLater();
      } else if (activeMode === 'clear') {
        if (!confirmArmed) {
          armConfirm();
        } else {
          clearWatchLater();
        }
      }
    }

    function unmount() {
      cancelRequested = true;
      clearConfirmTimer();
      confirmArmed = false;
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
        // Upgrade fallback placement into the left playlist card as soon as it renders.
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
      barUi.primaryBtn.addEventListener('click', handlePrimaryClick);
      barUi.cancelBtn.addEventListener('click', () => {
        if (!running) renderIdle();
      });
      barUi.stopBtn.addEventListener('click', () => {
        cancelRequested = true;
        if (barUi) barUi.progress.textContent = 'Stopping';
      });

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
