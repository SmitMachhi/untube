/*
 * Unhook NG — rules.js
 *
 * Single source of truth for all extension options, defaults, validation,
 * effective-state logic, redirect paths, and CSS rule generation.
 *
 * Pure data + pure functions only. No DOM access, no storage access,
 * no load-time side effects. Exposed as a frozen `globalThis.UnhookNG` object.
 *
 * Honest limits:
 * - Targets desktop https://www.youtube.com only (not m.youtube.com or embeds).
 * - Relies on YouTube's public DOM structure and URL routes, which YouTube may
 *   change without notice.
 * - Settings are local to the browser profile (`storage.local`).
 */
(() => {
  'use strict';

  const MASTER_KEY = 'enabled';
  const SUBSCRIPTIONS_URL = 'https://www.youtube.com/feed/subscriptions';
  const REDIRECT_PATHS = new Set(['/', '/feed/trending']);

  // Existing v1.6 storage keys are preserved verbatim for seamless upgrades.
  const OPTIONS = [
    {
      key: 'hideHomeFeed',
      label: 'Hide Home Feed',
      defaultValue: true,
      paths: ['/'],
      css: [
        'ytd-browse[page-subtype="home"] ytd-rich-grid-renderer',
        'ytd-browse[page-subtype="home"] #chips-wrapper',
        'ytd-browse[page-subtype="home"] ytd-feed-filter-chip-bar-renderer',
      ].join(', ') + ' { display: none !important; }',
    },
    {
      key: 'redirectToSubscriptions',
      label: 'Redirect To Subscriptions',
      parent: 'hideHomeFeed',
      parentMode: 'requires',
      defaultValue: false,
      css: '',
    },
    {
      key: 'hideVideoSidebar',
      label: 'Hide Video Sidebar',
      defaultValue: false,
      css: 'ytd-watch-flexy #secondary { display: none !important; }',
    },
    {
      key: 'hideRecommended',
      label: 'Hide Recommended',
      parent: 'hideVideoSidebar',
      parentMode: 'subsumedBy',
      defaultValue: true,
      css: 'ytd-watch-flexy #related { display: none !important; }',
    },
    {
      key: 'hideLiveChat',
      label: 'Hide Live Chat',
      parent: 'hideVideoSidebar',
      parentMode: 'subsumedBy',
      defaultValue: false,
      css: 'ytd-watch-flexy #chat-container, ytd-watch-flexy ytd-live-chat-frame { display: none !important; }',
    },
    {
      key: 'hidePlaylist',
      label: 'Hide Playlist',
      parent: 'hideVideoSidebar',
      parentMode: 'subsumedBy',
      defaultValue: false,
      css: 'ytd-watch-flexy #secondary #playlist, ytd-watch-flexy ytd-playlist-panel-renderer { display: none !important; }',
    },
    {
      key: 'hideFundraiser',
      label: 'Hide Fundraiser',
      parent: 'hideVideoSidebar',
      parentMode: 'subsumedBy',
      defaultValue: false,
      css: 'ytd-watch-flexy #donation-shelf, ytd-donation-shelf-renderer { display: none !important; }',
    },
    {
      key: 'hideEndScreenCards',
      label: 'Hide End Screen Cards',
      defaultValue: true,
      css: [
        '.ytp-ce-element',
        '.ytp-endscreen-content',
        '.ytp-videowall-still',
        '.ytp-fullscreen-grid',
        '.ytp-suggestion-set',
      ].join(', ') + ' { display: none !important; }',
    },
    {
      key: 'hideShorts',
      label: 'Hide Shorts',
      defaultValue: true,
      css: [
        'ytd-guide-entry-renderer:has(a[href^="/shorts"])',
        'ytd-mini-guide-entry-renderer:has(a[href^="/shorts"])',
        'a#endpoint[title="Shorts"]',
        'ytd-shorts',
        'ytd-reel-shelf-renderer',
        'ytd-rich-shelf-renderer[is-shorts]',
        'ytd-rich-section-renderer:has(ytd-rich-shelf-renderer[is-shorts])',
        'ytd-rich-section-renderer:has(ytd-reel-shelf-renderer)',
        'grid-shelf-view-model:has(a[href^="/shorts/"])',
        'ytd-rich-section-renderer:has(grid-shelf-view-model a[href^="/shorts/"])',
        'ytd-video-renderer:has(a[href^="/shorts/"])',
        'ytd-grid-video-renderer:has(a[href^="/shorts/"])',
        'ytd-rich-item-renderer:has(a[href^="/shorts/"])',
        'ytm-shorts-lockup-view-model',
        'ytm-shorts-lockup-view-model-v2',
        'yt-tab-shape[tab-title="Shorts"]',
      ].join(', ') + ' { display: none !important; }',
    },
    {
      key: 'hideComments',
      label: 'Hide Comments',
      defaultValue: false,
      css: 'ytd-watch-flexy ytd-comments#comments { display: none !important; }',
    },
    {
      key: 'hideProfilePhotos',
      label: 'Hide Profile Photos',
      parent: 'hideComments',
      parentMode: 'subsumedBy',
      defaultValue: false,
      css: 'ytd-comments #author-thumbnail, ytd-comment-thread-renderer #author-thumbnail { display: none !important; }',
    },
    {
      key: 'hideMixes',
      label: 'Hide Mixes',
      defaultValue: true,
      css: [
        'yt-lockup-view-model:has(a[href*="list=RD"])',
        'ytd-playlist-renderer:has(a[href*="list=RD"])',
        'ytd-radio-renderer',
        'ytd-compact-radio-renderer',
        'ytd-rich-item-renderer:has(a[href*="list=RD"])',
      ].join(', ') + ' { display: none !important; }',
    },
    {
      key: 'hideMerch',
      label: 'Hide Merch',
      defaultValue: true,
      css: 'ytd-merch-shelf-renderer, ytd-product-details-renderer { display: none !important; }',
    },
    {
      key: 'hideEventTickets',
      label: 'Hide Event Tickets',
      defaultValue: true,
      css: 'ytd-ticket-shelf-renderer { display: none !important; }',
    },
    {
      key: 'hideVideoInfo',
      label: 'Hide Video Info',
      defaultValue: false,
      css: 'ytd-watch-flexy ytd-watch-metadata { display: none !important; }',
    },
    {
      key: 'hideButtonsBar',
      label: 'Hide Buttons Bar',
      parent: 'hideVideoInfo',
      parentMode: 'subsumedBy',
      defaultValue: false,
      css: 'ytd-watch-flexy ytd-watch-metadata #actions { display: none !important; }',
    },
    {
      key: 'hideChannel',
      label: 'Hide Channel',
      parent: 'hideVideoInfo',
      parentMode: 'subsumedBy',
      defaultValue: false,
      css: 'ytd-watch-flexy ytd-watch-metadata #owner { display: none !important; }',
    },
    {
      key: 'hideDescription',
      label: 'Hide Description',
      parent: 'hideVideoInfo',
      parentMode: 'subsumedBy',
      defaultValue: false,
      css: 'ytd-watch-flexy ytd-watch-metadata #description { display: none !important; }',
    },
    {
      key: 'hideTopHeader',
      label: 'Hide Top Header',
      defaultValue: false,
      css: '#masthead-container { display: none !important; } ytd-app { --ytd-masthead-height: 0px !important; }',
    },
    {
      key: 'hideNotifications',
      label: 'Hide Notifications',
      parent: 'hideTopHeader',
      parentMode: 'subsumedBy',
      defaultValue: false,
      css: 'ytd-notification-topbar-button-renderer { display: none !important; }',
    },
    {
      key: 'hideExplore',
      label: 'Hide Explore',
      defaultValue: true,
      css: 'ytd-guide-section-renderer:has(a[href="/gaming"], a[href="/feed/trending"], a[href="/feed/podcasts"], a[href="/feed/shopping"], a[href="/channel/UC-9-kyTW8ZkZNDHQJ6FgpwQ"]) { display: none !important; }',
    },
    {
      key: 'hideMoreFromYT',
      label: 'Hide More from YouTube',
      defaultValue: true,
      css: 'ytd-guide-section-renderer:has(a[href="/premium"], a[href^="https://music.youtube.com"], a[href^="https://www.youtubekids.com"], a[href^="https://studio.youtube.com"]) { display: none !important; }',
    },
    {
      key: 'hideSubscriptions',
      label: 'Hide Subscriptions',
      defaultValue: false,
      css: [
        'ytd-guide-entry-renderer:has(a[href="/feed/subscriptions"])',
        'ytd-mini-guide-entry-renderer:has(a[href="/feed/subscriptions"])',
        'ytd-guide-section-renderer:has(a[href="/feed/channels"])',
        'ytd-guide-section-renderer:has(a[href="/feed/subscriptions"]):not(:has(a[href="/"]))',
      ].join(', ') + ' { display: none !important; }',
      pathCss: {
        '/feed/subscriptions': 'ytd-browse[page-subtype="subscriptions"] ytd-rich-grid-renderer { display: none !important; }',
      },
    },
  ].map((opt) => Object.freeze(opt));

  const OPTION_BY_KEY = new Map(OPTIONS.map((opt) => [opt.key, opt]));

  const defaults = { [MASTER_KEY]: true };
  for (const opt of OPTIONS) {
    defaults[opt.key] = opt.defaultValue;
  }
  const DEFAULTS = Object.freeze(defaults);

  function getBrowserApi(root) {
    const api = root && (root.browser || root.chrome);
    if (!api) {
      throw new Error('WebExtension API unavailable');
    }
    return api;
  }

  function getOptionKeys() {
    return [MASTER_KEY, ...OPTIONS.map((opt) => opt.key)];
  }

  function isKnownKey(key) {
    return key === MASTER_KEY || OPTION_BY_KEY.has(key);
  }

  function normalizePathname(pathname) {
    if (typeof pathname !== 'string' || pathname.length === 0) {
      return '/';
    }
    if (pathname.length > 1 && pathname.endsWith('/')) {
      return pathname.slice(0, -1);
    }
    return pathname;
  }

  function normalizeSettings(raw) {
    const normalized = {};
    for (const key of getOptionKeys()) {
      normalized[key] = raw && typeof raw[key] === 'boolean' ? raw[key] : DEFAULTS[key];
    }
    return normalized;
  }

  function isOptionDisabledInUi(settings, opt) {
    if (!settings[MASTER_KEY]) {
      return true;
    }
    if (!opt || !opt.parent) {
      return false;
    }
    const parentOn = Boolean(settings[opt.parent]);
    if (opt.parentMode === 'requires') {
      return !parentOn;
    }
    if (opt.parentMode === 'subsumedBy') {
      return parentOn;
    }
    return false;
  }

  function isEffective(settings, key) {
    if (!settings || !settings[MASTER_KEY]) {
      return false;
    }
    const opt = OPTION_BY_KEY.get(key);
    if (!opt) {
      return false;
    }
    if (opt.parent && opt.parentMode === 'requires' && !settings[opt.parent]) {
      return false;
    }
    return Boolean(settings[key]);
  }

  function shouldRedirect(settings, pathname) {
    return (
      isEffective(settings, 'redirectToSubscriptions') &&
      REDIRECT_PATHS.has(normalizePathname(pathname))
    );
  }

  function buildCss(settings, pathname) {
    if (!settings || !settings[MASTER_KEY]) {
      return '';
    }
    const path = normalizePathname(pathname);
    const rules = [];

    for (const opt of OPTIONS) {
      if (!isEffective(settings, opt.key)) {
        continue;
      }
      if (opt.parent && opt.parentMode === 'subsumedBy' && settings[opt.parent]) {
        continue;
      }
      if (opt.paths && !opt.paths.includes(path)) {
        continue;
      }
      if (opt.css) {
        rules.push(opt.css);
      }
      if (opt.pathCss && opt.pathCss[path]) {
        rules.push(opt.pathCss[path]);
      }
    }

    return rules.join('\n');
  }

  globalThis.UnhookNG = Object.freeze({
    MASTER_KEY,
    SUBSCRIPTIONS_URL,
    REDIRECT_PATHS,
    OPTIONS: Object.freeze(OPTIONS),
    DEFAULTS,
    getBrowserApi,
    getOptionKeys,
    isKnownKey,
    normalizePathname,
    normalizeSettings,
    isOptionDisabledInUi,
    isEffective,
    shouldRedirect,
    buildCss,
  });
})();
