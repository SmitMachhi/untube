/*
 * Untube — playlist_tools.js
 *
 * Self-contained bulk Watch Later tools for YouTube playlist pages:
 * - On Watch Later (`?list=WL`): two-step "Clear Watch Later" with live progress and Stop.
 * - On public playlists (`?list=<id>`): "Save all to Watch Later" with live progress and Stop.
 * - Skips Liked Videos (`?list=LL`).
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

  const BAR_CSS = `
    #${BAR_ID} {
      --ut-bg: #f4f4f5;
      --ut-border: rgba(23, 23, 23, 0.08);
      --ut-sheen: 0 1px 2px rgba(0, 0, 0, 0.04);
      --ut-ink: #171717;
      --ut-ink-2: #525252;
      --ut-accent: #dc2626;
      --ut-accent-fill: #dc2626;
      --ut-accent-ink: #ffffff;
      --ut-sec-bg: #ffffff;
      --ut-sec-hover: #fafafa;
      --ut-sec-border: rgba(23, 23, 23, 0.14);
      --ut-error: #991b1b;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 8px 12px;
      margin: 0 0 12px;
      border-radius: 12px;
      background: var(--ut-bg);
      border: 1px solid var(--ut-border);
      box-shadow: var(--ut-sheen);
      color: var(--ut-ink);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
      font-size: 12px;
      line-height: 1.3;
      letter-spacing: 0;
      box-sizing: border-box;
    }
    html[dark] #${BAR_ID} {
      --ut-bg: #19191b;
      --ut-border: rgba(237, 237, 237, 0.08);
      --ut-sheen: inset 0 1px 0 rgba(255, 255, 255, 0.06);
      --ut-ink: #ededed;
      --ut-ink-2: #a1a1a6;
      --ut-accent: #e5484d;
      --ut-accent-fill: #d9383a;
      --ut-accent-ink: #ffffff;
      --ut-sec-bg: #232325;
      --ut-sec-hover: #2c2c30;
      --ut-sec-border: rgba(237, 237, 237, 0.14);
      --ut-error: #fca5a5;
    }
    #${BAR_ID} .ut-left {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
    }
    #${BAR_ID} .ut-mark {
      width: 18px;
      height: 18px;
      flex-shrink: 0;
      display: block;
    }
    #${BAR_ID} .ut-name {
      font-size: 13px;
      font-weight: 500;
      color: var(--ut-ink);
      flex-shrink: 0;
    }
    #${BAR_ID} .ut-status {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 11px;
      font-variant-numeric: tabular-nums;
      color: var(--ut-ink-2);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    #${BAR_ID} .ut-status:empty {
      display: none;
    }
    #${BAR_ID} .ut-status[data-tone="error"] {
      font-family: inherit;
      font-size: 12px;
      color: var(--ut-error);
    }
    #${BAR_ID} .ut-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-shrink: 0;
    }
    #${BAR_ID} .ut-btn {
      appearance: none;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      height: 32px;
      padding: 0 16px;
      border-radius: 8px;
      border: 1px solid var(--ut-sec-border);
      background: var(--ut-sec-bg);
      color: var(--ut-ink);
      font-family: inherit;
      font-size: 12px;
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
    #${BAR_ID} .ut-btn.is-primary {
      border-color: transparent;
      background: var(--ut-accent-fill);
      color: var(--ut-accent-ink);
    }
    #${BAR_ID} .ut-btn:focus-visible {
      outline: 2px solid var(--ut-accent);
      outline-offset: 2px;
    }
    @media (hover: hover) {
      #${BAR_ID} .ut-btn:hover:not(:disabled) {
        background: var(--ut-sec-hover);
      }
      #${BAR_ID} .ut-btn.is-primary:hover:not(:disabled) {
        background: var(--ut-accent-fill);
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

  function createLogoSvg(doc) {
    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = doc.createElementNS(svgNS, 'svg');
    svg.setAttribute('class', 'ut-mark');
    svg.setAttribute('viewBox', '0 0 128 128');
    svg.setAttribute('aria-hidden', 'true');
    const bg = doc.createElementNS(svgNS, 'rect');
    bg.setAttribute('x', '4');
    bg.setAttribute('y', '4');
    bg.setAttribute('width', '120');
    bg.setAttribute('height', '120');
    bg.setAttribute('rx', '30');
    bg.setAttribute('fill', '#18181b');
    const rim = doc.createElementNS(svgNS, 'rect');
    rim.setAttribute('x', '5');
    rim.setAttribute('y', '5');
    rim.setAttribute('width', '118');
    rim.setAttribute('height', '118');
    rim.setAttribute('rx', '29');
    rim.setAttribute('fill', 'none');
    rim.setAttribute('stroke', 'rgba(255,255,255,0.10)');
    rim.setAttribute('stroke-width', '2');
    const u = doc.createElementNS(svgNS, 'path');
    u.setAttribute('d', 'M30 33 C30 31.3 31.3 30 33 30 H44 C45.7 30 47 31.3 47 33 V66 C47 75.9 54.6 84 64 84 C73.4 84 81 75.9 81 66 V33 C81 31.3 82.3 30 84 30 H95 C96.7 30 98 31.3 98 33 V66 C98 85.3 82.8 100 64 100 C45.2 100 30 85.3 30 66 Z');
    u.setAttribute('fill', '#ededed');
    const bar = doc.createElementNS(svgNS, 'rect');
    bar.setAttribute('x', '54');
    bar.setAttribute('y', '30');
    bar.setAttribute('width', '20');
    bar.setAttribute('height', '14');
    bar.setAttribute('rx', '3.5');
    bar.setAttribute('fill', '#e5484d');
    svg.appendChild(bg);
    svg.appendChild(rim);
    svg.appendChild(u);
    svg.appendChild(bar);
    return svg;
  }

  function makeButton(doc, label, primary) {
    const btn = doc.createElement('button');
    btn.type = 'button';
    btn.className = primary ? 'ut-btn is-primary' : 'ut-btn';
    btn.textContent = label;
    return btn;
  }

  function createBarDom(doc) {
    ensureBarStyle(doc);
    const bar = doc.createElement('div');
    bar.id = BAR_ID;

    const left = doc.createElement('div');
    left.className = 'ut-left';

    const name = doc.createElement('span');
    name.className = 'ut-name';
    name.textContent = 'Untube';

    const status = doc.createElement('span');
    status.className = 'ut-status';
    status.dataset.role = 'status';

    left.appendChild(createLogoSvg(doc));
    left.appendChild(name);
    left.appendChild(status);

    const actions = doc.createElement('div');
    actions.className = 'ut-actions';

    const primaryBtn = makeButton(doc, '', false);
    primaryBtn.dataset.role = 'primary';

    const cancelBtn = makeButton(doc, 'Cancel', false);
    cancelBtn.dataset.role = 'cancel';
    cancelBtn.hidden = true;

    const stopBtn = makeButton(doc, 'Stop', true);
    stopBtn.dataset.role = 'stop';
    stopBtn.hidden = true;

    actions.appendChild(cancelBtn);
    actions.appendChild(stopBtn);
    actions.appendChild(primaryBtn);

    bar.appendChild(left);
    bar.appendChild(actions);

    return { bar, status, primaryBtn, cancelBtn, stopBtn };
  }

  function createController({ doc, win }) {
    let activeMode = null;
    let barUi = null;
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

    function renderIdle() {
      if (!barUi) return;
      clearConfirmTimer();
      confirmArmed = false;
      barUi.stopBtn.hidden = true;
      barUi.cancelBtn.hidden = true;
      barUi.primaryBtn.disabled = false;
      barUi.primaryBtn.hidden = false;

      if (activeMode === 'clear') {
        barUi.primaryBtn.textContent = 'Clear Watch Later';
        barUi.primaryBtn.className = 'ut-btn';
      } else if (activeMode === 'save') {
        barUi.primaryBtn.textContent = 'Save all to Watch Later';
        barUi.primaryBtn.className = 'ut-btn is-primary';
      }
    }

    function armConfirm() {
      if (!barUi) return;
      clearConfirmTimer();
      confirmArmed = true;
      barUi.primaryBtn.textContent = 'Confirm clear';
      barUi.primaryBtn.className = 'ut-btn is-primary';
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
      barUi.cancelBtn.hidden = true;
      barUi.primaryBtn.hidden = true;
      barUi.stopBtn.hidden = false;
      setStatus(label);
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
            setStatus(`Saving ${saved} / ${totalSeen}`);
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
          setStatus(`Saving ${saved} / ${totalSeen}`);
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
          setStatus(`Removing ${removed}`);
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
      const existing = doc.getElementById(BAR_ID);
      if (existing) existing.remove();
      const style = doc.getElementById(STYLE_ID);
      if (style) style.remove();
      barUi = null;
    }

    function mount(mode) {
      const primary = doc.querySelector('ytd-browse[page-subtype="playlist"] #primary');
      if (!primary) return;

      const existing = doc.getElementById(BAR_ID);
      if (existing && barUi && existing.parentElement === primary && activeMode === mode) {
        return;
      }
      if (existing) existing.remove();

      activeMode = mode;
      barUi = createBarDom(doc);
      barUi.primaryBtn.addEventListener('click', handlePrimaryClick);
      barUi.cancelBtn.addEventListener('click', () => {
        if (!running) renderIdle();
      });
      barUi.stopBtn.addEventListener('click', () => {
        cancelRequested = true;
        setStatus('Stopping');
      });

      primary.insertBefore(barUi.bar, primary.firstChild);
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
