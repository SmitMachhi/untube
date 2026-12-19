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

  function isYouTubeDark(doc) {
    return doc.documentElement.hasAttribute('dark');
  }

  function makeButton(doc, label, primary, dark) {
    const btn = doc.createElement('button');
    btn.type = 'button';
    btn.textContent = label;
    btn.style.appearance = 'none';
    btn.style.height = '32px';
    btn.style.padding = '0 14px';
    btn.style.borderRadius = '8px';
    btn.style.fontFamily = '-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif';
    btn.style.fontSize = '12px';
    btn.style.fontWeight = '500';
    btn.style.lineHeight = '1';
    btn.style.cursor = 'pointer';
    btn.style.whiteSpace = 'nowrap';
    btn.style.border = primary
      ? 'none'
      : dark ? '1px solid rgba(255, 255, 255, 0.14)' : '1px solid rgba(23, 23, 23, 0.14)';
    btn.style.background = primary
      ? '#d9383a'
      : dark ? 'rgba(255, 255, 255, 0.08)' : '#ffffff';
    btn.style.color = primary ? '#ffffff' : (dark ? '#ededed' : '#171717');
    return btn;
  }

  function createBarDom(doc) {
    const dark = isYouTubeDark(doc);
    const bar = doc.createElement('div');
    bar.id = BAR_ID;
    bar.style.display = 'flex';
    bar.style.alignItems = 'center';
    bar.style.justifyContent = 'space-between';
    bar.style.gap = '12px';
    bar.style.padding = '10px 14px';
    bar.style.margin = '0 0 12px';
    bar.style.borderRadius = '12px';
    bar.style.background = dark ? '#19191b' : '#f4f4f5';
    bar.style.border = dark ? '1px solid rgba(237, 237, 237, 0.1)' : '1px solid rgba(23, 23, 23, 0.08)';
    bar.style.color = dark ? '#ededed' : '#171717';
    bar.style.fontFamily = '-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif';
    bar.style.fontSize = '12px';
    bar.style.boxSizing = 'border-box';

    const left = doc.createElement('div');
    left.style.display = 'flex';
    left.style.alignItems = 'center';
    left.style.gap = '8px';
    left.style.minWidth = '0';

    const dot = doc.createElement('span');
    dot.setAttribute('aria-hidden', 'true');
    dot.style.width = '6px';
    dot.style.height = '6px';
    dot.style.borderRadius = '3px';
    dot.style.background = dark ? '#e5484d' : '#dc2626';
    dot.style.flexShrink = '0';

    const status = doc.createElement('span');
    status.dataset.role = 'status';
    status.style.color = dark ? '#a1a1a6' : '#525252';
    status.style.fontVariantNumeric = 'tabular-nums';
    status.style.overflow = 'hidden';
    status.style.textOverflow = 'ellipsis';
    status.style.whiteSpace = 'nowrap';

    left.appendChild(dot);
    left.appendChild(status);

    const actions = doc.createElement('div');
    actions.style.display = 'flex';
    actions.style.alignItems = 'center';
    actions.style.gap = '8px';
    actions.style.flexShrink = '0';

    const primaryBtn = makeButton(doc, '', false, dark);
    primaryBtn.dataset.role = 'primary';

    const cancelBtn = makeButton(doc, 'Cancel', false, dark);
    cancelBtn.dataset.role = 'cancel';
    cancelBtn.hidden = true;

    const stopBtn = makeButton(doc, 'Stop', true, dark);
    stopBtn.dataset.role = 'stop';
    stopBtn.hidden = true;

    actions.appendChild(cancelBtn);
    actions.appendChild(stopBtn);
    actions.appendChild(primaryBtn);

    bar.appendChild(left);
    bar.appendChild(actions);

    return { bar, status, primaryBtn, cancelBtn, stopBtn, dark };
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

    function setStatus(text) {
      if (barUi) barUi.status.textContent = text;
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
        barUi.primaryBtn.style.background = barUi.dark ? 'rgba(255, 255, 255, 0.08)' : '#ffffff';
        barUi.primaryBtn.style.border = barUi.dark ? '1px solid rgba(255, 255, 255, 0.14)' : '1px solid rgba(23, 23, 23, 0.14)';
        barUi.primaryBtn.style.color = barUi.dark ? '#ededed' : '#171717';
        if (!barUi.status.textContent) setStatus('Watch Later');
      } else if (activeMode === 'save') {
        barUi.primaryBtn.textContent = 'Save all to Watch Later';
        barUi.primaryBtn.style.background = barUi.dark ? '#d9383a' : '#dc2626';
        barUi.primaryBtn.style.border = 'none';
        barUi.primaryBtn.style.color = '#ffffff';
        if (!barUi.status.textContent) setStatus('Playlist');
      }
    }

    function armConfirm() {
      if (!barUi) return;
      clearConfirmTimer();
      confirmArmed = true;
      barUi.primaryBtn.textContent = 'Confirm clear?';
      barUi.primaryBtn.style.background = barUi.dark ? '#d9383a' : '#dc2626';
      barUi.primaryBtn.style.border = 'none';
      barUi.primaryBtn.style.color = '#ffffff';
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
        setStatus('Sign in to YouTube first');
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
        setStatus('No videos found');
        return;
      }

      renderRunning(`Saving 0 / ${totalSeen}...`);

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
            setStatus('Could not find row menu');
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
            setStatus('Could not open row menu');
            return;
          }

          const directItem = findMenuItem(items, /save to watch later/i);
          if (directItem) {
            directItem.click();
            saved++;
            setStatus(`Saving ${saved} / ${totalSeen}...`);
            await delay(win, STEP_DELAY_MS);
            continue;
          }

          const saveItem = findMenuItem(items, /save to playlist/i);
          if (!saveItem) {
            dismissOverlays(doc, win);
            setStatus('Could not find Watch Later menu item');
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
            setStatus('Could not find Watch Later option');
            return;
          }

          if (modalState.kind === 'signin') {
            dismissOverlays(doc, win);
            setStatus('Sign in to YouTube first');
            return;
          }

          if (!isOptionChecked(modalState.el)) {
            modalState.el.click();
          }
          dismissOverlays(doc, win);
          saved++;
          setStatus(`Saving ${saved} / ${totalSeen}...`);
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
        setStatus('Sign in to YouTube first');
        return;
      }
      running = true;
      cancelRequested = false;
      let removed = 0;

      if (getRows(doc).length === 0) {
        running = false;
        renderIdle();
        setStatus('No videos found');
        return;
      }

      renderRunning('Removing 0...');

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
            setStatus('Could not find row menu');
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
            setStatus('Could not find Remove from Watch Later');
            return;
          }

          removeItem.click();
          await waitFor(win, () => !row.isConnected || getRows(doc).length < prevCount, REMOVE_WAIT_MS);
          removed++;
          setStatus(`Removing ${removed}...`);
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
        setStatus('Stopping...');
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
