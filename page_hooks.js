/*
 * Untube — page_hooks.js
 *
 * Lightweight MAIN-world script injected at `document_start` on desktop
 * www.youtube.com, mobile m.youtube.com, and YouTube embeds. Reads flags synced
 * from `untube.js` via `localStorage['untube_page_flags']` and updates live on
 * `untube-flags-updated`.
 *
 * Only owns 3 small, fail-open Web-API hooks that cannot run in the isolated world:
 * 1. Capture-phase hover event block on feed/search cards (stops live video
 *    preview streams on mouseover without breaking clicks).
 * 2. Idle IndexedDB connection release after 15s in background tabs (so the
 *    browser can freeze/reclaim RAM from background YouTube tabs).
 * 3. Opt-in AV1 -> VP9 codec gate (for older GPUs lacking AV1 hardware decode).
 *
 * Honest limits:
 * - Does NOT monkey-patch window.fetch, XMLHttpRequest, or YouTube's internal JSON.
 * - Does NOT stub navigator.locks.
 * - All hooks fail open if disabled or if an API is unavailable.
 */
(() => {
  'use strict';

  const FLAGS_KEY = 'untube_page_flags';
  const IDB_CLOSE_DELAY_MS = 15000;
  const AV1_RE = /\bav0?1\b|\bav99\b/i;
  const HOVER_CARD_SELECTOR =
    'ytd-thumbnail, yt-thumbnail-view-model, ytd-video-renderer, yt-lockup-view-model, ytd-rich-item-renderer, ytm-video-with-context-renderer, ytm-rich-item-renderer';
  const INTERACTIVE_ALLOW_SELECTOR =
    'button, yt-icon-button, [role="button"], ytd-menu-renderer, tp-yt-paper-listbox';

  const DEFAULT_FLAGS = {
    enabled: true,
    disableHoverPreviews: true,
    releaseIdleIdb: true,
    blockAv1: false,
  };

  let flags = { ...DEFAULT_FLAGS };

  function readFlags() {
    try {
      const raw = window.localStorage.getItem(FLAGS_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return;
      flags = {
        enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : DEFAULT_FLAGS.enabled,
        disableHoverPreviews:
          typeof parsed.disableHoverPreviews === 'boolean'
            ? parsed.disableHoverPreviews
            : DEFAULT_FLAGS.disableHoverPreviews,
        releaseIdleIdb:
          typeof parsed.releaseIdleIdb === 'boolean'
            ? parsed.releaseIdleIdb
            : DEFAULT_FLAGS.releaseIdleIdb,
        blockAv1: typeof parsed.blockAv1 === 'boolean' ? parsed.blockAv1 : DEFAULT_FLAGS.blockAv1,
      };
    } catch (_err) {
      // Keep last known flags; never break page startup.
    }
  }

  readFlags();
  window.addEventListener('untube-flags-updated', readFlags);

  // 1. Capture-phase hover preview blocker (non-/watch and non-/embed pages only)
  function blockHoverPreview(event) {
    if (!flags.enabled || !flags.disableHoverPreviews) return;
    if (window.location.pathname === '/watch' || window.location.pathname.startsWith('/embed/')) return;

    const target = event.target;
    if (!target || typeof target.closest !== 'function') return;
    if (!target.closest(HOVER_CARD_SELECTOR)) return;
    if (target.closest(INTERACTIVE_ALLOW_SELECTOR)) return;

    event.stopPropagation();
    event.stopImmediatePropagation();
  }

  for (const type of ['mouseenter', 'mouseover', 'pointerenter', 'pointerover']) {
    window.addEventListener(type, blockHoverPreview, { capture: true, passive: true });
  }

  // 2. Idle IndexedDB release for background tab sleep
  if (window.indexedDB && typeof window.indexedDB.open === 'function') {
    const openDbs = new Set();
    let closeTimer = null;
    const origOpen = window.indexedDB.open.bind(window.indexedDB);

    try {
      window.indexedDB.open = function untubeIdbOpen(...args) {
        const req = origOpen(...args);
        req.addEventListener('success', () => {
          const db = req.result;
          if (!db || typeof db.close !== 'function') return;
          openDbs.add(db);
          if (typeof db.addEventListener === 'function') {
            db.addEventListener('close', () => openDbs.delete(db), { once: true });
          }
        });
        return req;
      };
    } catch (_err) {
      // Ignore if indexedDB.open is non-writable in this environment.
    }

    function cancelCloseTimer() {
      if (closeTimer !== null) {
        window.clearTimeout(closeTimer);
        closeTimer = null;
      }
    }

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'hidden') {
        cancelCloseTimer();
        return;
      }
      if (!flags.enabled || !flags.releaseIdleIdb) return;
      cancelCloseTimer();
      closeTimer = window.setTimeout(() => {
        closeTimer = null;
        if (document.visibilityState !== 'hidden' || !flags.enabled || !flags.releaseIdleIdb) {
          return;
        }
        for (const db of openDbs) {
          try {
            db.close();
          } catch (_err) {
            // ignore already-closed DB
          }
        }
        openDbs.clear();
      }, IDB_CLOSE_DELAY_MS);
    });
  }

  // 3. Opt-in AV1 -> VP9 codec gate
  function shouldBlockAv1(mimeType) {
    return flags.enabled && flags.blockAv1 && typeof mimeType === 'string' && AV1_RE.test(mimeType);
  }

  if (typeof window.MediaSource === 'function' && typeof window.MediaSource.isTypeSupported === 'function') {
    const origIsTypeSupported = window.MediaSource.isTypeSupported.bind(window.MediaSource);
    window.MediaSource.isTypeSupported = function untubeIsTypeSupported(mimeType) {
      if (shouldBlockAv1(mimeType)) return false;
      return origIsTypeSupported(mimeType);
    };
  }

  if (window.HTMLMediaElement && typeof window.HTMLMediaElement.prototype.canPlayType === 'function') {
    const origCanPlayType = window.HTMLMediaElement.prototype.canPlayType;
    window.HTMLMediaElement.prototype.canPlayType = function untubeCanPlayType(mimeType) {
      if (shouldBlockAv1(mimeType)) return '';
      return origCanPlayType.call(this, mimeType);
    };
  }

  if (navigator.mediaCapabilities && typeof navigator.mediaCapabilities.decodingInfo === 'function') {
    const origDecodingInfo = navigator.mediaCapabilities.decodingInfo.bind(navigator.mediaCapabilities);
    navigator.mediaCapabilities.decodingInfo = function untubeDecodingInfo(config) {
      const videoType = config && config.video && config.video.contentType;
      if (shouldBlockAv1(videoType)) {
        return Promise.resolve({ supported: false, smooth: false, powerEfficient: false });
      }
      return origDecodingInfo(config);
    };
  }
})();
