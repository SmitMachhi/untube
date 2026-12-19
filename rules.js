/*
 * Untube — rules.js
 *
 * Single source of truth for all extension options, defaults, validation,
 * effective-state logic, redirect paths, CSS rule generation, and dynamic
 * declarativeNetRequest (DNR) network rules.
 *
 * Pure data + pure functions only. No DOM access, no storage access,
 * no load-time side effects. Exposed as a frozen `globalThis.Untube` object.
 *
 * Honest limits:
 * - Targets desktop https://www.youtube.com only (not m.youtube.com or embeds).
 * - Does NOT monkey-patch window.fetch or prune YouTube's internal JSON, so
 *   YouTube layout/JSON changes will not break playback.
 * - Relies on YouTube's public DOM structure and long-lived URL routes.
 * - Settings are local to the browser profile (`storage.local`).
 */
(() => {
  'use strict';

  const MASTER_KEY = 'enabled';
  const SUBSCRIPTIONS_URL = 'https://www.youtube.com/feed/subscriptions';
  const SEARCH_VIDEOS_SP = 'EgIQAQ==';
  const REDIRECT_PATHS = new Set(['/', '/feed/trending']);
  const HEAVY_HIDE = ' { display: none !important; content-visibility: hidden !important; contain: strict !important; }';

  // Existing v1.6/v2.0 storage keys are preserved verbatim for seamless upgrades.
  const OPTIONS = [
    {
      key: 'hideHomeFeed',
      section: 'Distractions',
      label: 'Home feed',
      pages: ['home', 'core'],
      defaultValue: true,
      paths: ['/'],
      css: [
        'ytd-browse[page-subtype="home"] ytd-rich-grid-renderer',
        'ytd-browse[page-subtype="home"] #chips-wrapper',
        'ytd-browse[page-subtype="home"] ytd-feed-filter-chip-bar-renderer',
        'ytd-browse[page-subtype="home"] ytd-continuation-item-renderer',
      ].join(', ') + HEAVY_HIDE,
    },
    {
      key: 'redirectToSubscriptions',
      label: 'Go to Subscriptions instead',
      pages: ['home', 'core'],
      parent: 'hideHomeFeed',
      parentMode: 'requires',
      defaultValue: false,
      css: '',
    },
    {
      key: 'hideCategoryChips',
      label: 'Topic pills',
      pages: ['home', 'search', 'core'],
      defaultValue: true,
      hint: 'Hides topic chip bars (+ Custom feed, All, Podcasts, Related chips).',
      css: [
        'ytd-feed-filter-chip-bar-renderer',
        'yt-related-chip-cloud-renderer',
        'ytd-browse[page-subtype="home"] #header.ytd-rich-grid-renderer:has(ytd-feed-filter-chip-bar-renderer)',
      ].join(', ') + ' { display: none !important; } #frosted-glass.with-chipbar { height: var(--ytd-masthead-height, 56px) !important; }',
    },
    {
      key: 'hideAskAI',
      label: 'Ask YouTube & AI',
      pages: ['home', 'watch', 'search', 'core'],
      defaultValue: true,
      hint: 'Hides Ask YouTube buttons, description Ask cards, YouChat panel, and blocks YouChat API calls.',
      css: [
        'yt-searchbox div:has(> button-view-model > button[aria-label="Ask YouTube"])',
        'yt-searchbox button-view-model:has(button[aria-label="Ask YouTube"])',
        'yt-button-view-model:has(button[aria-label="Ask"])',
        'button-view-model.you-chat-entrypoint-button',
        'yt-video-description-youchat-section-view-model',
        'ytd-engagement-panel-section-list-renderer[target-id="PAyouchat"]',
        'ytd-expandable-metadata-renderer:has(yt-video-description-youchat-section-view-model)',
        'ytd-video-summary-renderer',
      ].join(', ') + ' { display: none !important; }',
    },
    {
      key: 'hideVideoSidebar',
      label: 'Video sidebar',
      pages: ['watch', 'core'],
      defaultValue: false,
      css: 'ytd-watch-flexy #secondary' + HEAVY_HIDE,
    },
    {
      key: 'hideRecommended',
      label: 'Up next videos',
      pages: ['watch', 'core'],
      parent: 'hideVideoSidebar',
      parentMode: 'subsumedBy',
      defaultValue: true,
      css: [
        'ytd-watch-flexy #related',
        'ytd-watch-flexy #related ytd-continuation-item-renderer',
      ].join(', ') + HEAVY_HIDE,
    },
    {
      key: 'hideLiveChat',
      label: 'Live chat',
      pages: ['watch'],
      parent: 'hideVideoSidebar',
      parentMode: 'subsumedBy',
      defaultValue: false,
      hint: 'Hides live chat and blocks live chat polling requests.',
      css: 'ytd-watch-flexy #chat-container, ytd-watch-flexy ytd-live-chat-frame { display: none !important; }',
    },
    {
      key: 'hidePlaylist',
      label: 'Playlist panel',
      pages: ['watch'],
      parent: 'hideVideoSidebar',
      parentMode: 'subsumedBy',
      defaultValue: false,
      css: 'ytd-watch-flexy #secondary #playlist, ytd-watch-flexy ytd-playlist-panel-renderer { display: none !important; }',
    },
    {
      key: 'hideFundraiser',
      label: 'Fundraiser',
      pages: ['watch'],
      parent: 'hideVideoSidebar',
      parentMode: 'subsumedBy',
      defaultValue: false,
      css: 'ytd-watch-flexy #donation-shelf, ytd-donation-shelf-renderer { display: none !important; }',
    },
    {
      key: 'hideEndScreenCards',
      label: 'End screen cards',
      pages: ['watch'],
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
      label: 'Shorts',
      pages: ['home', 'search', 'core'],
      defaultValue: true,
      hint: 'Hides Shorts UI and blocks Shorts reel API requests.',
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
      label: 'Comments',
      pages: ['watch', 'core'],
      defaultValue: false,
      css: [
        'ytd-watch-flexy ytd-comments#comments',
        'ytd-watch-flexy ytd-comments#comments ytd-continuation-item-renderer',
      ].join(', ') + HEAVY_HIDE,
    },
    {
      key: 'hideProfilePhotos',
      label: 'Comment photos',
      pages: ['watch', 'core'],
      parent: 'hideComments',
      parentMode: 'subsumedBy',
      defaultValue: false,
      css: 'ytd-comments #author-thumbnail, ytd-comment-thread-renderer #author-thumbnail { display: none !important; }',
    },
    {
      key: 'hideMixes',
      label: 'Mix playlists',
      pages: ['home', 'search'],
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
      label: 'Merch shelf',
      pages: ['watch'],
      defaultValue: true,
      css: 'ytd-merch-shelf-renderer, ytd-product-details-renderer { display: none !important; }',
    },
    {
      key: 'hideEventTickets',
      label: 'Event tickets',
      pages: ['watch'],
      defaultValue: true,
      css: 'ytd-ticket-shelf-renderer { display: none !important; }',
    },
    {
      key: 'hideVideoInfo',
      label: 'Title & description',
      pages: ['watch'],
      defaultValue: false,
      css: 'ytd-watch-flexy ytd-watch-metadata { display: none !important; }',
    },
    {
      key: 'hideButtonsBar',
      label: 'Like & share buttons',
      pages: ['watch'],
      parent: 'hideVideoInfo',
      parentMode: 'subsumedBy',
      defaultValue: false,
      css: 'ytd-watch-flexy ytd-watch-metadata #actions { display: none !important; }',
    },
    {
      key: 'hideChannel',
      label: 'Channel row',
      pages: ['watch'],
      parent: 'hideVideoInfo',
      parentMode: 'subsumedBy',
      defaultValue: false,
      css: 'ytd-watch-flexy ytd-watch-metadata #owner { display: none !important; }',
    },
    {
      key: 'hideDescription',
      label: 'Description box',
      pages: ['watch'],
      parent: 'hideVideoInfo',
      parentMode: 'subsumedBy',
      defaultValue: false,
      css: 'ytd-watch-flexy ytd-watch-metadata #description { display: none !important; }',
    },
    {
      key: 'hideTopHeader',
      label: 'Top bar',
      pages: ['home', 'search'],
      defaultValue: false,
      css: '#masthead-container, #frosted-glass { display: none !important; } ytd-app { --ytd-masthead-height: 0px !important; }',
    },
    {
      key: 'hideNotifications',
      label: 'Notification bell',
      pages: ['home', 'search'],
      parent: 'hideTopHeader',
      parentMode: 'subsumedBy',
      defaultValue: false,
      hint: 'Hides the bell button and blocks notification API polling.',
      css: 'ytd-notification-topbar-button-renderer { display: none !important; }',
    },
    {
      key: 'hideCreateButton',
      label: 'Create button',
      pages: ['home', 'search'],
      parent: 'hideTopHeader',
      parentMode: 'subsumedBy',
      defaultValue: true,
      hint: 'Hides the + Create button in the top bar without hiding Sign in.',
      css: [
        '#masthead #end #buttons > ytd-button-renderer:not(:has(a[href*="accounts.google.com"], a[href*="ServiceLogin"]))',
        '#masthead #end #buttons ytd-button-renderer:has(button[aria-label="Create"])',
      ].join(', ') + ' { display: none !important; }',
    },
    {
      key: 'hideVoiceSearch',
      label: 'Voice mic',
      pages: ['home', 'search'],
      parent: 'hideTopHeader',
      parentMode: 'subsumedBy',
      defaultValue: true,
      hint: 'Hides the microphone voice search button next to the search bar.',
      css: '#masthead #voice-search-button { display: none !important; }',
    },
    {
      key: 'hideExplore',
      label: 'Explore menu',
      pages: ['home'],
      defaultValue: true,
      css: 'ytd-guide-section-renderer:has(a[href="/gaming"], a[href="/feed/trending"], a[href="/feed/podcasts"], a[href="/feed/shopping"], a[href="/channel/UC-9-kyTW8ZkZNDHQJ6FgpwQ"]) { display: none !important; }',
    },
    {
      key: 'hideMoreFromYT',
      label: 'More from YouTube',
      pages: ['home'],
      defaultValue: true,
      css: 'ytd-guide-section-renderer:has(a[href="/premium"], a[href^="https://music.youtube.com"], a[href^="https://www.youtubekids.com"], a[href^="https://studio.youtube.com"]) { display: none !important; }',
    },
    {
      key: 'hideSubscriptions',
      label: 'Subscriptions',
      pages: ['core'],
      defaultValue: false,
      css: [
        'ytd-guide-entry-renderer:has(a[href="/feed/subscriptions"])',
        'ytd-mini-guide-entry-renderer:has(a[href="/feed/subscriptions"])',
        'ytd-guide-section-renderer:has(a[href="/feed/channels"])',
        'ytd-guide-section-renderer:has(a[href="/feed/subscriptions"]):not(:has(a[href="/"]))',
      ].join(', ') + ' { display: none !important; }',
      pathCss: {
        '/feed/subscriptions': [
          'ytd-browse[page-subtype="subscriptions"] ytd-rich-grid-renderer',
          'ytd-browse[page-subtype="subscriptions"] ytd-continuation-item-renderer',
        ].join(', ') + HEAVY_HIDE,
      },
    },
    {
      key: 'blockTelemetry',
      section: 'Performance',
      label: 'Block tracking',
      defaultValue: true,
      hint: 'Blocks YouTube logging/QoE beacons while preserving watch history.',
      css: '',
    },
    {
      key: 'hideSkeletons',
      label: 'No loading ghosts',
      defaultValue: true,
      hint: 'Hides loading skeleton placeholders and ghost grids.',
      css: '#home-page-skeleton, #watch-page-skeleton, .watch-skeleton, ytd-ghost-grid-renderer { display: none !important; }',
    },
    {
      key: 'disableAmbientMode',
      label: 'No glow behind video',
      defaultValue: true,
      hint: 'Stops the animated blur canvas behind the video player.',
      css: '#cinematics, #cinematics-container, ytd-watch-flexy #cinematics { display: none !important; content-visibility: hidden !important; }',
    },
    {
      key: 'disableHoverPreviews',
      label: 'No hover video previews',
      defaultValue: true,
      hint: 'Stops hover preview players and blocks animated WebP preview downloads.',
      css: 'ytd-video-preview, #video-preview, #mouseover-overlay, #hover-overlays { display: none !important; pointer-events: none !important; }',
    },
    {
      key: 'pruneDom',
      label: 'Clean up memory',
      defaultValue: true,
      hint: 'Removes hidden heavy sections (related, comments, skeletons) and cleans inactive SPA pages to cut RAM.',
      css: '',
    },
    {
      key: 'releaseIdleIdb',
      label: 'Sleep background tabs',
      defaultValue: true,
      hint: 'Closes idle IndexedDB locks after 15s in background tabs so Chrome/Brave can freeze them.',
      css: '',
    },
    {
      key: 'blockFonts',
      section: 'Turbo',
      label: 'Use system fonts',
      defaultValue: false,
      hint: 'Uses system fonts (-330 to -430 KB, -8 MB RAM). Keeps all YouTube icons intact.',
      css: '',
    },
    {
      key: 'blockPlayerExtras',
      label: 'Skip Cast & miniplayer',
      defaultValue: false,
      hint: 'Blocks Cast, remote, offline, miniplayer, endscreen & Lottie scripts (-230 to -300 KB). Disables Chromecast & miniplayer.',
      css: '',
    },
    {
      key: 'lowResThumbnails',
      label: 'Smaller thumbnails',
      defaultValue: false,
      hint: 'Rewrites high-res thumbnails to mqdefault.jpg (-90 to -180 KB per page).',
      css: '',
    },
    {
      key: 'capQuality720p',
      label: 'Cap quality at 720p',
      defaultValue: false,
      hint: 'Sets YouTube default player quality to 720p at startup (3-5x less video data than 4K).',
      css: '',
    },
    {
      key: 'blockAv1',
      label: 'Simpler video codec',
      defaultValue: false,
      hint: 'Forces VP9 instead of AV1 for lower CPU/battery on laptops without AV1 hardware decode. Keeps 4K.',
      css: '',
    },
    {
      key: 'disableAnimations',
      label: 'Instant menus',
      defaultValue: false,
      hint: 'Sets non-player UI transitions & animations to 0s without touching will-change.',
      css: 'ytd-app *:not(#movie_player):not(#movie_player *), tp-yt-paper-dialog, tp-yt-iron-dropdown { animation-duration: 0s !important; transition-duration: 0s !important; }',
    },
    {
      key: 'hideAvatars',
      label: 'Hide channel photos',
      defaultValue: false,
      hint: 'Blocks yt3.ggpht.com avatar images (-30 to -91 KB, -10 to -20 requests per page).',
      css: '#avatar-link, #avatar, #author-thumbnail, yt-avatar-shape { display: none !important; }',
    },
    {
      key: 'searchVideosOnly',
      label: 'Videos only in search',
      defaultValue: false,
      hint: 'Applies YouTube server-side video filter (&sp=EgIQAQ==); hides channels and playlists in search.',
      css: '',
    },
  ].map((opt) => Object.freeze(opt));

  const NETWORK_OPTION_KEYS = Object.freeze([
    MASTER_KEY,
    'hideHomeFeed',
    'redirectToSubscriptions',
    'hideAskAI',
    'blockTelemetry',
    'disableHoverPreviews',
    'hideLiveChat',
    'hideShorts',
    'hideNotifications',
    'blockFonts',
    'blockPlayerExtras',
    'lowResThumbnails',
    'hideAvatars',
    'searchVideosOnly',
  ]);

  const OPTION_BY_KEY = new Map(OPTIONS.map((opt) => [opt.key, opt]));

  const defaults = { [MASTER_KEY]: true };
  for (const opt of OPTIONS) {
    defaults[opt.key] = opt.defaultValue;
  }
  const DEFAULTS = Object.freeze(defaults);

  // Track which top-level section each option belongs to (Performance / Turbo / Distractions).
  const GROUP_BY_KEY = new Map();
  let currentSection = 'Distractions';
  for (const opt of OPTIONS) {
    if (opt.section) {
      currentSection = opt.section;
    }
    GROUP_BY_KEY.set(opt.key, currentSection);
  }

  const PRESETS = Object.freeze([
    Object.freeze({
      id: 'clean',
      label: 'Clean',
      hint: 'Balanced defaults: hides distractions, keeps HD, fonts & comments.',
      settings: Object.freeze({ ...DEFAULTS }),
    }),
    Object.freeze({
      id: 'focus',
      label: 'Focus',
      hint: 'Video only: also hides sidebar, comments, title bar & bell.',
      settings: Object.freeze({
        ...DEFAULTS,
        hideVideoSidebar: true,
        hideComments: true,
        hideVideoInfo: true,
        hideNotifications: true,
        hideSubscriptions: true,
      }),
    }),
    Object.freeze({
      id: 'fastest',
      label: 'Fastest',
      hint: 'Turns on speed switches (keeps channels & playlists in search).',
      settings: Object.freeze({
        ...DEFAULTS,
        blockFonts: true,
        blockPlayerExtras: true,
        lowResThumbnails: true,
        capQuality720p: true,
        disableAnimations: true,
        hideAvatars: true,
      }),
    }),
  ]);

  function matchPreset(settings) {
    if (!settings || !settings[MASTER_KEY]) {
      return null;
    }
    const keys = getOptionKeys();
    for (const preset of PRESETS) {
      let allMatch = true;
      for (const key of keys) {
        if (Boolean(settings[key]) !== Boolean(preset.settings[key])) {
          allMatch = false;
          break;
        }
      }
      if (allMatch) {
        return preset.id;
      }
    }
    return null;
  }

  function detectPageContext(urlString) {
    if (typeof urlString !== 'string' || urlString.length === 0) {
      return 'core';
    }
    let parsed;
    try {
      parsed = new URL(urlString);
    } catch (_err) {
      return 'core';
    }
    if (parsed.origin !== 'https://www.youtube.com') {
      return 'core';
    }
    const path = normalizePathname(parsed.pathname);
    if (path === '/') return 'home';
    if (path === '/watch') return 'watch';
    if (path === '/results') return 'search';
    return 'core';
  }

  function getOptionGroup(key) {
    return GROUP_BY_KEY.get(key) || 'Distractions';
  }

  function getOptionsForView(view, context) {
    if (view === 'speed') {
      return OPTIONS.filter((opt) => {
        const g = getOptionGroup(opt.key);
        return g === 'Performance' || g === 'Turbo';
      });
    }
    if (view === 'all') {
      return OPTIONS.filter((opt) => getOptionGroup(opt.key) === 'Distractions');
    }
    // Contextual "page" view: only Distractions relevant to the current YouTube page.
    const ctx = context || 'core';
    return OPTIONS.filter(
      (opt) =>
        getOptionGroup(opt.key) === 'Distractions' &&
        Array.isArray(opt.pages) &&
        opt.pages.includes(ctx)
    );
  }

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

  function getFilteredSearchUrl(settings, href) {
    if (!isEffective(settings, 'searchVideosOnly')) {
      return null;
    }
    if (typeof href !== 'string' || href.length === 0) {
      return null;
    }
    let url;
    try {
      url = new URL(href);
    } catch (_err) {
      return null;
    }
    if (url.origin !== 'https://www.youtube.com') {
      return null;
    }
    if (normalizePathname(url.pathname) !== '/results') {
      return null;
    }
    if (!url.searchParams.has('search_query') || url.searchParams.has('sp')) {
      return null;
    }
    url.searchParams.set('sp', SEARCH_VIDEOS_SP);
    return url.toString();
  }

  function mergePrefAmbientOff(cookieString) {
    const raw = typeof cookieString === 'string' ? cookieString : '';
    let prefValue = '';
    for (const part of raw.split(';')) {
      const trimmed = part.trim();
      if (trimmed.startsWith('PREF=')) {
        prefValue = trimmed.slice(5);
        break;
      }
    }

    const params = prefValue ? prefValue.split('&').filter(Boolean) : [];
    let found = false;
    let updated = false;

    for (let i = 0; i < params.length; i++) {
      const eq = params[i].indexOf('=');
      const key = eq >= 0 ? params[i].slice(0, eq) : params[i];
      if (key !== 'f7') continue;

      found = true;
      const val = eq >= 0 ? params[i].slice(eq + 1) : '';
      const parsed = parseInt(val || '0', 16);
      const cur = Number.isNaN(parsed) ? 0 : parsed;
      if ((cur & 0x40) !== 0) {
        return null;
      }
      params[i] = `f7=${(cur | 0x40).toString(16)}`;
      updated = true;
      break;
    }

    if (!found) {
      params.push('f7=40');
      updated = true;
    }

    return updated ? params.join('&') : null;
  }

  function getPruneSelectors(settings) {
    if (!isEffective(settings, 'pruneDom')) {
      return [];
    }
    const selectors = [];
    if (isEffective(settings, 'hideRecommended') || isEffective(settings, 'hideVideoSidebar')) {
      selectors.push(
        'ytd-watch-flexy #related ytd-compact-video-renderer',
        'ytd-watch-flexy #related yt-lockup-view-model',
        'ytd-watch-flexy #related ytd-continuation-item-renderer'
      );
    }
    if (isEffective(settings, 'hideComments')) {
      selectors.push(
        'ytd-watch-flexy ytd-comments#comments ytd-comment-thread-renderer',
        'ytd-watch-flexy ytd-comments#comments ytd-continuation-item-renderer'
      );
    }
    if (isEffective(settings, 'hideSkeletons')) {
      selectors.push(
        '#home-page-skeleton',
        '#watch-page-skeleton',
        '.watch-skeleton',
        'ytd-ghost-grid-renderer'
      );
    }
    if (isEffective(settings, 'disableAmbientMode')) {
      selectors.push('#cinematics canvas', '#cinematics-container canvas');
    }
    if (isEffective(settings, 'disableHoverPreviews')) {
      selectors.push('ytd-video-preview');
    }
    return selectors;
  }

  function buildNetworkRules(settings) {
    if (!settings || !settings[MASTER_KEY]) {
      return [];
    }
    const rules = [];

    if (isEffective(settings, 'redirectToSubscriptions')) {
      rules.push({
        id: 1,
        priority: 3,
        action: {
          type: 'redirect',
          redirect: { url: SUBSCRIPTIONS_URL },
        },
        condition: {
          regexFilter: '^https://www\\.youtube\\.com/(feed/trending/?)?(\\?.*)?$',
          resourceTypes: ['main_frame'],
        },
      });
    }

    if (isEffective(settings, 'searchVideosOnly')) {
      // Priority-4 allow keeps user-chosen filters (any existing `sp=` param) untouched
      // without using negative lookahead, which RE2 does not support.
      rules.push(
        {
          id: 2,
          priority: 4,
          action: { type: 'allow' },
          condition: {
            regexFilter: '^https://www\\.youtube\\.com/results\\?(?:[^#]*&)?sp=',
            resourceTypes: ['main_frame'],
          },
        },
        {
          id: 3,
          priority: 3,
          action: {
            type: 'redirect',
            redirect: {
              transform: {
                queryTransform: {
                  addOrReplaceParams: [{ key: 'sp', value: SEARCH_VIDEOS_SP }],
                },
              },
            },
          },
          condition: {
            regexFilter: '^https://www\\.youtube\\.com/results\\?.*search_query=',
            resourceTypes: ['main_frame'],
          },
        }
      );
    }

    if (isEffective(settings, 'blockTelemetry')) {
      // uBO-safe set: NEVER block /api/stats/watchtime, /api/stats/playback,
      // /api/stats/qoe, or /generate_204 (breaks watch history or causes fake buffering).
      const telemetryRules = [
        [10, '||www.youtube.com/youtubei/v1/log_event', ['xmlhttprequest', 'ping', 'other']],
        [12, '||www.youtube.com/api/stats/atr', ['xmlhttprequest', 'ping', 'image', 'other']],
        [13, '||www.youtube.com/ptracking', ['xmlhttprequest', 'ping', 'image', 'other']],
        [14, '||www.youtube.com/pcs/activeview', ['xmlhttprequest', 'ping', 'image', 'other']],
        [16, '||www.youtube.com/attribution_link?', ['image', 'other']],
      ];
      for (const [id, urlFilter, resourceTypes] of telemetryRules) {
        rules.push({
          id,
          priority: 1,
          action: { type: 'block' },
          condition: { urlFilter, resourceTypes },
        });
      }
      rules.push({
        id: 17,
        priority: 1,
        action: {
          type: 'redirect',
          redirect: {
            transform: {
              queryTransform: {
                removeParams: ['pp', 'si', 'is'],
              },
            },
          },
        },
        condition: {
          urlFilter: '||www.youtube.com/',
          resourceTypes: ['main_frame'],
        },
      });
    }

    if (isEffective(settings, 'disableHoverPreviews')) {
      rules.push({
        id: 20,
        priority: 1,
        action: { type: 'block' },
        condition: {
          urlFilter: '||i.ytimg.com/an_webp/',
          resourceTypes: ['image', 'other'],
        },
      });
    }

    if (isEffective(settings, 'hideLiveChat')) {
      rules.push(
        {
          id: 21,
          priority: 1,
          action: { type: 'block' },
          condition: {
            urlFilter: '||www.youtube.com/youtubei/v1/live_chat/',
            resourceTypes: ['xmlhttprequest', 'other'],
          },
        },
        {
          id: 22,
          priority: 1,
          action: { type: 'block' },
          condition: {
            urlFilter: '||www.youtube.com/live_chat?',
            resourceTypes: ['sub_frame'],
          },
        }
      );
    }

    if (isEffective(settings, 'hideShorts')) {
      rules.push({
        id: 23,
        priority: 1,
        action: { type: 'block' },
        condition: {
          urlFilter: '||www.youtube.com/youtubei/v1/reel/',
          resourceTypes: ['xmlhttprequest', 'other'],
        },
      });
    }

    if (isEffective(settings, 'hideNotifications')) {
      rules.push({
        id: 24,
        priority: 1,
        action: { type: 'block' },
        condition: {
          urlFilter: '||www.youtube.com/youtubei/v1/notification/',
          resourceTypes: ['xmlhttprequest', 'other'],
        },
      });
    }

    if (isEffective(settings, 'hideAskAI')) {
      rules.push({
        id: 25,
        priority: 1,
        action: { type: 'block' },
        condition: {
          urlFilter: '||www.youtube.com/youtubei/v1/youchat/',
          resourceTypes: ['xmlhttprequest', 'other'],
        },
      });
    }

    if (isEffective(settings, 'blockFonts')) {
      // Never block fonts.gstatic.com/s/i/* (UI icon SVGs — blocking causes a 377-req retry storm).
      const fontRules = [
        [30, '||fonts.googleapis.com/', ['stylesheet', 'font', 'other']],
        [31, '||fonts.gstatic.com/s/roboto/', ['font', 'other']],
        [32, '||fonts.gstatic.com/s/youtubemarquee/', ['font', 'other']],
        [33, '||fonts.gstatic.com/l/', ['font', 'other']],
      ];
      for (const [id, urlFilter, resourceTypes] of fontRules) {
        rules.push({
          id,
          priority: 1,
          action: { type: 'block' },
          condition: { urlFilter, resourceTypes },
        });
      }
    }

    if (isEffective(settings, 'blockPlayerExtras')) {
      const extraRules = [
        [34, '||www.gstatic.com/cv/js/sender/', ['script', 'other']],
        [35, '||www.gstatic.com/eureka/clank/', ['script', 'other']],
        [36, '||www.youtube.com/s/player/*/remote.js', ['script']],
        [37, '||www.youtube.com/s/player/*/offline.js', ['script']],
        [38, '||www.youtube.com/s/player/*/annotations_module.js', ['script']],
        [39, '||www.youtube.com/s/player/*/endscreen.js', ['script']],
        [40, '||www.youtube.com/s/player/*/miniplayer.js', ['script']],
        [41, '||www.youtube.com/s/desktop/*/lottie-light.js', ['script']],
      ];
      for (const [id, urlFilter, resourceTypes] of extraRules) {
        rules.push({
          id,
          priority: 1,
          action: { type: 'block' },
          condition: { urlFilter, resourceTypes },
        });
      }
    }

    if (isEffective(settings, 'lowResThumbnails')) {
      rules.push({
        id: 42,
        priority: 1,
        action: {
          type: 'redirect',
          redirect: {
            regexSubstitution: 'https://i.ytimg.com/vi/\\1/mqdefault.jpg',
          },
        },
        condition: {
          // Keep regex RE2-compact (< 2KB) and anchored to end so suffix/query string is replaced cleanly.
          regexFilter: '^https://i\\.ytimg\\.com/vi(?:_webp)?/([^/?#]+)/(?:hq720|hqdefault|sddefault|maxresdefault)\\..*$',
          resourceTypes: ['image'],
        },
      });
    }

    if (isEffective(settings, 'hideAvatars')) {
      rules.push(
        {
          id: 43,
          priority: 1,
          action: { type: 'block' },
          condition: {
            urlFilter: '||yt3.ggpht.com/',
            resourceTypes: ['image'],
          },
        },
        {
          id: 44,
          priority: 1,
          action: { type: 'block' },
          condition: {
            urlFilter: '||yt3.googleusercontent.com/',
            resourceTypes: ['image'],
          },
        }
      );
    }

    return rules;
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

  globalThis.Untube = Object.freeze({
    MASTER_KEY,
    SUBSCRIPTIONS_URL,
    SEARCH_VIDEOS_SP,
    REDIRECT_PATHS,
    NETWORK_OPTION_KEYS,
    OPTIONS: Object.freeze(OPTIONS),
    DEFAULTS,
    PRESETS,
    getBrowserApi,
    getOptionKeys,
    getOptionGroup,
    matchPreset,
    detectPageContext,
    getOptionsForView,
    isKnownKey,
    normalizePathname,
    normalizeSettings,
    isOptionDisabledInUi,
    isEffective,
    shouldRedirect,
    getFilteredSearchUrl,
    mergePrefAmbientOff,
    getPruneSelectors,
    buildNetworkRules,
    buildCss,
  });
})();
