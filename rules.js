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
 * - Targets desktop www.youtube.com, mobile m.youtube.com, and YouTube embeds
 *   (including youtube-nocookie.com).
 * - Does NOT monkey-patch window.fetch or prune YouTube's internal JSON, so
 *   YouTube layout/JSON changes will not break playback.
 * - Relies on YouTube's public DOM structure and long-lived URL routes.
 * - Settings are local to the browser profile (`storage.local`).
 */
(() => {
  'use strict';

  const MASTER_KEY = 'enabled';
  const YOUTUBE_HOSTS = new Set([
    'https://www.youtube.com',
    'https://m.youtube.com',
    'https://www.youtube-nocookie.com',
  ]);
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
      hint: 'Hides the video grid on the YouTube home page',
      pages: ['home', 'core'],
      defaultValue: true,
      paths: ['/'],
      css: [
        'ytd-browse[page-subtype="home"] ytd-rich-grid-renderer',
        'ytd-browse[page-subtype="home"] #chips-wrapper',
        'ytd-browse[page-subtype="home"] ytd-feed-filter-chip-bar-renderer',
        'ytd-browse[page-subtype="home"] ytd-continuation-item-renderer',
        'ytm-browse ytm-rich-grid-renderer',
        'ytm-browse ytm-feed-nudge-renderer',
      ].join(', ') + HEAVY_HIDE,
    },
    {
      key: 'redirectToSubscriptions',
      label: 'Go to Subscriptions instead',
      hint: 'Opens your Subscriptions feed whenever you visit Home or Trending',
      pages: ['home', 'core'],
      parent: 'hideHomeFeed',
      parentMode: 'requires',
      defaultValue: false,
      css: '',
    },
    {
      key: 'hideShorts',
      label: 'Shorts',
      hint: 'Hides Shorts from the sidebar, home feed, search, and channel tabs',
      pages: ['home', 'search', 'core'],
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
        'ytm-reel-shelf-renderer',
        'ytm-pivot-bar-item-renderer:has(.pivot-shorts)',
        'ytm-rich-section-renderer:has(ytm-reel-shelf-renderer)',
      ].join(', ') + ' { display: none !important; }',
    },
    {
      key: 'hideVideoSidebar',
      label: 'Video sidebar',
      hint: 'Hides the entire right column next to the video player',
      pages: ['watch', 'core'],
      defaultValue: false,
      css: 'ytd-watch-flexy #secondary, ytm-item-section-renderer[section-identifier="related-items"]' + HEAVY_HIDE,
    },
    {
      key: 'hideRecommended',
      label: 'Up next videos',
      hint: 'Hides recommended Up next videos beside and over the paused player',
      pages: ['watch', 'core'],
      parent: 'hideVideoSidebar',
      parentMode: 'subsumedBy',
      defaultValue: true,
      css: [
        'ytd-watch-flexy #related',
        'ytd-watch-flexy #related ytd-continuation-item-renderer',
        'ytm-item-section-renderer[section-identifier="related-items"]',
        '.ytp-pause-overlay',
        '.ytp-pause-overlay-container',
      ].join(', ') + HEAVY_HIDE,
    },
    {
      key: 'hidePlaylist',
      label: 'Playlist panel',
      hint: 'Hides the playlist queue box in the video sidebar',
      pages: ['watch'],
      parent: 'hideVideoSidebar',
      parentMode: 'subsumedBy',
      defaultValue: false,
      css: 'ytd-watch-flexy #secondary #playlist, ytd-watch-flexy ytd-playlist-panel-renderer { display: none !important; }',
    },
    {
      key: 'hideLiveChat',
      label: 'Live chat',
      hint: 'Hides and blocks live chat next to streams and premieres',
      pages: ['watch'],
      parent: 'hideVideoSidebar',
      parentMode: 'subsumedBy',
      defaultValue: false,
      css: 'ytd-watch-flexy #chat-container, ytd-watch-flexy ytd-live-chat-frame { display: none !important; }',
    },
    {
      key: 'hideFundraiser',
      label: 'Fundraiser',
      hint: 'Hides charity and fundraiser boxes under videos',
      pages: ['watch'],
      parent: 'hideVideoSidebar',
      parentMode: 'subsumedBy',
      defaultValue: false,
      css: 'ytd-watch-flexy #donation-shelf, ytd-donation-shelf-renderer { display: none !important; }',
    },
    {
      key: 'hideComments',
      label: 'Comments',
      hint: 'Hides the entire comments section below videos',
      pages: ['watch', 'core'],
      defaultValue: false,
      css: [
        'ytd-watch-flexy ytd-comments#comments',
        'ytd-watch-flexy ytd-comments#comments ytd-continuation-item-renderer',
        'ytm-comments-entry-point-header-renderer',
        'ytm-comment-section-renderer',
        'ytm-engagement-panel-section-list-renderer[target-id="engagement-panel-comments-section"]',
      ].join(', ') + HEAVY_HIDE,
    },
    {
      key: 'hideProfilePhotos',
      label: 'Comment photos',
      hint: 'Hides commenter profile pictures while keeping comment text',
      pages: ['watch', 'core'],
      parent: 'hideComments',
      parentMode: 'subsumedBy',
      defaultValue: false,
      css: 'ytd-comments #author-thumbnail, ytd-comment-thread-renderer #author-thumbnail { display: none !important; }',
    },
    {
      key: 'disableAutoplay',
      label: 'Stop autoplay',
      hint: 'Turns off automatic playback of the next video when one ends',
      pages: ['watch', 'core'],
      defaultValue: true,
      css: '.ytp-autonav-endscreen-upnext-container, .ytp-autonav-endscreen-countdown-overlay, .ytm-autonav-overlay { display: none !important; }',
    },
    {
      key: 'hideEndScreenCards',
      label: 'End screen cards',
      hint: 'Hides video cards and suggested thumbnails at the end of a video',
      pages: ['watch'],
      defaultValue: true,
      css: [
        '.ytp-ce-element',
        '.ytp-endscreen-content',
        '.ytp-videowall-still',
        '.ytp-fullscreen-grid',
        '.ytp-suggestion-set',
        '.html5-endscreen',
        '.ytp-pause-overlay',
        '.ytp-pause-overlay-container',
      ].join(', ') + ' { display: none !important; }',
    },
    {
      key: 'hideSubscriptions',
      label: 'Subscriptions',
      hint: 'Hides the Subscriptions link and feed from the sidebar and page',
      pages: ['core'],
      defaultValue: false,
      css: [
        'ytd-guide-entry-renderer:has(a[href="/feed/subscriptions"])',
        'ytd-mini-guide-entry-renderer:has(a[href="/feed/subscriptions"])',
        'ytd-guide-section-renderer:has(a[href="/feed/channels"])',
        'ytd-guide-section-renderer:has(a[href="/feed/subscriptions"]):not(:has(a[href="/"]))',
        'ytm-pivot-bar-item-renderer:has(.pivot-subs)',
      ].join(', ') + ' { display: none !important; }',
      pathCss: {
        '/feed/subscriptions': [
          'ytd-browse[page-subtype="subscriptions"] ytd-rich-grid-renderer',
          'ytd-browse[page-subtype="subscriptions"] ytd-continuation-item-renderer',
        ].join(', ') + HEAVY_HIDE,
      },
    },
    {
      key: 'hideTopHeader',
      label: 'Top bar',
      hint: 'Hides the top YouTube bar including search, logo, and account buttons',
      pages: ['home', 'search'],
      defaultValue: false,
      css: '#masthead-container, #frosted-glass, ytm-mobile-topbar-renderer { display: none !important; } ytd-app { --ytd-masthead-height: 0px !important; }',
    },
    {
      key: 'hideNotifications',
      label: 'Notification bell',
      hint: 'Hides the notification bell and stops notification badge requests',
      pages: ['home', 'search'],
      parent: 'hideTopHeader',
      parentMode: 'subsumedBy',
      defaultValue: false,
      css: 'ytd-notification-topbar-button-renderer { display: none !important; }',
    },
    {
      key: 'hideCreateButton',
      label: 'Create button',
      hint: 'Hides the Create upload button in the top bar',
      pages: ['home', 'search'],
      parent: 'hideTopHeader',
      parentMode: 'subsumedBy',
      defaultValue: true,
      css: [
        '#masthead #end #buttons > ytd-button-renderer:not(:has(a[href*="accounts.google.com"], a[href*="ServiceLogin"]))',
        '#masthead #end #buttons ytd-button-renderer:has(button[aria-label="Create"])',
      ].join(', ') + ' { display: none !important; }',
    },
    {
      key: 'hideVoiceSearch',
      label: 'Voice mic',
      hint: 'Hides the microphone voice search button next to the search box',
      pages: ['home', 'search'],
      parent: 'hideTopHeader',
      parentMode: 'subsumedBy',
      defaultValue: true,
      css: '#masthead #voice-search-button { display: none !important; }',
    },
    {
      key: 'hideVideoInfo',
      label: 'Title & description',
      hint: 'Hides the video title, channel bar, action buttons, and description',
      pages: ['watch'],
      defaultValue: false,
      css: 'ytd-watch-flexy ytd-watch-metadata, ytm-slim-video-metadata-section-renderer { display: none !important; }',
    },
    {
      key: 'hideDescription',
      label: 'Description box',
      hint: 'Hides the expandable description box under videos',
      pages: ['watch'],
      parent: 'hideVideoInfo',
      parentMode: 'subsumedBy',
      defaultValue: false,
      css: 'ytd-watch-flexy ytd-watch-metadata #description { display: none !important; }',
    },
    {
      key: 'hideButtonsBar',
      label: 'Like & share buttons',
      hint: 'Hides the Like, Dislike, Share, and Save buttons under videos',
      pages: ['watch'],
      parent: 'hideVideoInfo',
      parentMode: 'subsumedBy',
      defaultValue: false,
      css: 'ytd-watch-flexy ytd-watch-metadata #actions, ytm-slim-video-action-bar-renderer { display: none !important; }',
    },
    {
      key: 'hideChannel',
      label: 'Channel row',
      hint: 'Hides the channel name, avatar, and Subscribe button under videos',
      pages: ['watch'],
      parent: 'hideVideoInfo',
      parentMode: 'subsumedBy',
      defaultValue: false,
      css: 'ytd-watch-flexy ytd-watch-metadata #owner, ytm-slim-owner-renderer { display: none !important; }',
    },
    {
      key: 'screenshotButton',
      label: 'Screenshot button',
      pages: ['watch'],
      defaultValue: true,
      hint: 'Adds a camera icon to the player to save and copy PNG frames (Shift+S)',
      css: '',
    },
    {
      key: 'hideAskAI',
      label: 'Ask YouTube & AI',
      hint: 'Hides Ask YouTube buttons, AI chat panels, and AI video summaries',
      pages: ['home', 'watch', 'search', 'core'],
      defaultValue: true,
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
      key: 'hideCategoryChips',
      label: 'Topic pills',
      hint: 'Hides the horizontal topic filter pills above feeds and search',
      pages: ['home', 'search', 'core'],
      defaultValue: true,
      css: [
        'ytd-feed-filter-chip-bar-renderer',
        'yt-related-chip-cloud-renderer',
        'ytd-browse[page-subtype="home"] #header.ytd-rich-grid-renderer:has(ytd-feed-filter-chip-bar-renderer)',
        'ytm-feed-filter-chip-bar-renderer',
      ].join(', ') + ' { display: none !important; } #frosted-glass.with-chipbar { height: var(--ytd-masthead-height, 56px) !important; }',
    },
    {
      key: 'hideInaptSearch',
      label: 'Related search shelves',
      hint: 'Hides "People also watched" and "For you" shelves in search results',
      pages: ['search'],
      defaultValue: true,
      css: 'ytd-search ytd-shelf-renderer, ytd-search ytd-horizontal-card-list-renderer, ytd-search ytd-exploratory-results-renderer, ytm-search ytm-shelf-renderer, ytm-search ytm-horizontal-card-list-renderer { display: none !important; }',
    },
    {
      key: 'hideMixes',
      label: 'Mix playlists',
      hint: 'Hides auto-generated YouTube Mix playlists from feeds and search',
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
      key: 'disableAnnotations',
      label: 'In-video info cards',
      hint: 'Hides in-video info card popups and top-right "i" card teasers',
      pages: ['watch'],
      defaultValue: true,
      css: '.ytp-cards-button, .ytp-cards-teaser, .ytp-cards-button-icon, .annotation, .video-annotations, .iv-branding { display: none !important; }',
    },
    {
      key: 'hideExplore',
      label: 'Explore menu',
      hint: 'Hides the Explore section (Trending, Gaming, Podcasts) in the left menu',
      pages: ['home'],
      defaultValue: true,
      css: 'ytd-guide-section-renderer:has(a[href="/gaming"], a[href="/feed/trending"], a[href="/feed/podcasts"], a[href="/feed/shopping"], a[href="/channel/UC-9-kyTW8ZkZNDHQJ6FgpwQ"]), ytm-pivot-bar-item-renderer:has(.pivot-explore) { display: none !important; }',
    },
    {
      key: 'hideMoreFromYT',
      label: 'More from YouTube',
      hint: 'Hides YouTube Premium, Music, Kids, and Studio links in the left menu',
      pages: ['home'],
      defaultValue: true,
      css: 'ytd-guide-section-renderer:has(a[href="/premium"], a[href^="https://music.youtube.com"], a[href^="https://www.youtubekids.com"], a[href^="https://studio.youtube.com"]) { display: none !important; }',
    },
    {
      key: 'hideMerch',
      label: 'Merch shelf',
      hint: 'Hides creator merch and product shelves under videos',
      pages: ['watch'],
      defaultValue: true,
      css: 'ytd-merch-shelf-renderer, ytd-product-details-renderer { display: none !important; }',
    },
    {
      key: 'hideEventTickets',
      label: 'Event tickets',
      hint: 'Hides concert and live event ticket shelves under videos',
      pages: ['watch'],
      defaultValue: true,
      css: 'ytd-ticket-shelf-renderer { display: none !important; }',
    },
    {
      key: 'disableHoverPreviews',
      section: 'Performance',
      label: 'Stop hover previews',
      hint: 'Stops animated previews from playing and loading when you hover a card',
      defaultValue: true,
      css: 'ytd-video-preview, #video-preview, #mouseover-overlay, #hover-overlays, ytm-video-preview-portal { display: none !important; pointer-events: none !important; }',
    },
    {
      key: 'disableAmbientMode',
      label: 'Turn off video glow',
      hint: 'Turns off the blurred color glow behind the video player to save GPU',
      defaultValue: true,
      css: '#cinematics, #cinematics-container, ytd-watch-flexy #cinematics, ytm-cinematic-container-renderer { display: none !important; content-visibility: hidden !important; }',
    },
    {
      key: 'pruneDom',
      label: 'Free unused memory',
      hint: 'Removes hidden comments, sidebars, and old pages from memory',
      defaultValue: true,
      css: '',
    },
    {
      key: 'releaseIdleIdb',
      label: 'Sleep background tabs',
      hint: 'Closes idle database handles in hidden tabs so the browser can sleep them',
      defaultValue: true,
      css: '',
    },
    {
      key: 'hideSkeletons',
      label: 'Hide loading placeholders',
      hint: 'Hides grey loading placeholder blocks before content appears',
      defaultValue: true,
      css: '#home-page-skeleton, #watch-page-skeleton, .watch-skeleton, ytd-ghost-grid-renderer { display: none !important; }',
    },
    {
      key: 'blockTelemetry',
      label: 'Block tracking',
      hint: 'Blocks tracking beacons and strips tracking params without breaking watch history',
      defaultValue: true,
      css: '',
    },
    {
      key: 'capQuality720p',
      section: 'Turbo',
      label: 'Cap quality at 720p',
      hint: 'Starts videos at 720p to cut bandwidth and CPU without locking manual picks',
      defaultValue: false,
      css: '',
    },
    {
      key: 'searchVideosOnly',
      label: 'Videos only in search',
      defaultValue: false,
      hint: 'Shows only videos in search results by hiding channels and playlists',
      css: '',
    },
    {
      key: 'blockAv1',
      label: 'Lighter video codec',
      defaultValue: false,
      hint: 'Prefers VP9 over AV1 video decoding to reduce CPU use on older devices',
      css: '',
    },
    {
      key: 'lowResThumbnails',
      label: 'Smaller thumbnails',
      defaultValue: false,
      hint: 'Loads smaller 320p thumbnails instead of full-size images',
      css: '',
    },
    {
      key: 'disableAnimations',
      label: 'Instant menus',
      hint: 'Turns off YouTube menu and UI animations so clicks feel instant',
      defaultValue: false,
      css: 'ytd-app *:not(#movie_player):not(#movie_player *), tp-yt-paper-dialog, tp-yt-iron-dropdown { animation-duration: 0s !important; transition-duration: 0s !important; }',
    },
    {
      key: 'hideAvatars',
      label: 'Hide channel photos',
      hint: 'Hides channel avatars and blocks avatar image downloads',
      defaultValue: false,
      css: '#avatar-link, #avatar, #author-thumbnail, yt-avatar-shape, ytm-profile-icon { display: none !important; }',
    },
    {
      key: 'blockFonts',
      label: 'Use system fonts',
      hint: 'Uses your system font instead of downloading YouTube custom webfonts',
      defaultValue: false,
      css: '',
    },
    {
      key: 'blockPlayerExtras',
      label: 'Skip Cast & miniplayer',
      hint: 'Skips loading Chromecast, remote, offline, and miniplayer scripts',
      defaultValue: false,
      css: '',
    },
  ].map((opt) => Object.freeze(opt));

  const NETWORK_OPTION_KEYS = Object.freeze([
    MASTER_KEY,
    'hideHomeFeed',
    'redirectToSubscriptions',
    'disableAnnotations',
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
      hint: 'Hides feeds, Shorts, and AI clutter',
      settings: Object.freeze({ ...DEFAULTS }),
    }),
    Object.freeze({
      id: 'focus',
      label: 'Focus',
      hint: 'Hides sidebar, comments, title bar, and bell',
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
      hint: 'Turns on extra speed switches',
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
    if (!YOUTUBE_HOSTS.has(parsed.origin)) {
      return 'core';
    }
    const path = normalizePathname(parsed.pathname);
    if (path === '/') return 'home';
    if (path === '/watch' || path.startsWith('/embed/')) return 'watch';
    if (path === '/results') return 'search';
    return 'core';
  }

  function getSubscriptionsUrl(origin) {
    if (origin === 'https://m.youtube.com') {
      return 'https://m.youtube.com/feed/subscriptions';
    }
    return SUBSCRIPTIONS_URL;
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
    if (url.origin !== 'https://www.youtube.com' && url.origin !== 'https://m.youtube.com') {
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
    const ytDomains = ['www.youtube.com', 'm.youtube.com', 'www.youtube-nocookie.com'];

    if (isEffective(settings, 'redirectToSubscriptions')) {
      rules.push({
        id: 1,
        priority: 3,
        action: {
          type: 'redirect',
          redirect: {
            regexSubstitution: 'https://\\1.youtube.com/feed/subscriptions',
          },
        },
        condition: {
          regexFilter: '^https://(www|m)\\.youtube\\.com/(?:feed/trending/?)?(?:\\?.*)?$',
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
            regexFilter: '^https://(?:www|m)\\.youtube\\.com/results\\?(?:[^#]*&)?sp=',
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
            regexFilter: '^https://(?:www|m)\\.youtube\\.com/results\\?.*search_query=',
            resourceTypes: ['main_frame'],
          },
        }
      );
    }

    if (isEffective(settings, 'blockTelemetry')) {
      // uBO-safe set: NEVER block /api/stats/watchtime, /api/stats/playback,
      // /api/stats/qoe, or /generate_204 (breaks watch history or causes fake buffering).
      const telemetryRules = [
        [10, '/youtubei/v1/log_event', ['xmlhttprequest', 'ping', 'other']],
        [12, '/api/stats/atr', ['xmlhttprequest', 'ping', 'image', 'other']],
        [13, '/ptracking', ['xmlhttprequest', 'ping', 'image', 'other']],
        [14, '/pcs/activeview', ['xmlhttprequest', 'ping', 'image', 'other']],
        [16, '/attribution_link?', ['image', 'other']],
      ];
      for (const [id, urlFilter, resourceTypes] of telemetryRules) {
        rules.push({
          id,
          priority: 1,
          action: { type: 'block' },
          condition: { urlFilter, requestDomains: ytDomains, resourceTypes },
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
          requestDomains: ['www.youtube.com', 'm.youtube.com'],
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
            urlFilter: '/youtubei/v1/live_chat/',
            requestDomains: ytDomains,
            resourceTypes: ['xmlhttprequest', 'other'],
          },
        },
        {
          id: 22,
          priority: 1,
          action: { type: 'block' },
          condition: {
            urlFilter: '/live_chat?',
            requestDomains: ytDomains,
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
          urlFilter: '/youtubei/v1/reel/',
          requestDomains: ytDomains,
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
          urlFilter: '/youtubei/v1/notification/',
          requestDomains: ytDomains,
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
          urlFilter: '/youtubei/v1/youchat/',
          requestDomains: ytDomains,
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

    if (isEffective(settings, 'blockPlayerExtras') || isEffective(settings, 'disableAnnotations')) {
      rules.push({
        id: 38,
        priority: 1,
        action: { type: 'block' },
        condition: {
          urlFilter: '/s/player/*/annotations_module.js',
          requestDomains: ytDomains,
          resourceTypes: ['script'],
        },
      });
    }

    if (isEffective(settings, 'blockPlayerExtras')) {
      const extraRules = [
        [34, '||www.gstatic.com/cv/js/sender/', null, ['script', 'other']],
        [35, '||www.gstatic.com/eureka/clank/', null, ['script', 'other']],
        [36, '/s/player/*/remote.js', ytDomains, ['script']],
        [37, '/s/player/*/offline.js', ytDomains, ['script']],
        [39, '/s/player/*/endscreen.js', ytDomains, ['script']],
        [40, '/s/player/*/miniplayer.js', ytDomains, ['script']],
        [41, '/s/desktop/*/lottie-light.js', ytDomains, ['script']],
      ];
      for (const [id, urlFilter, requestDomains, resourceTypes] of extraRules) {
        const condition = { urlFilter, resourceTypes };
        if (requestDomains) {
          condition.requestDomains = requestDomains;
        }
        rules.push({
          id,
          priority: 1,
          action: { type: 'block' },
          condition,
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
    getSubscriptionsUrl,
    getFilteredSearchUrl,
    mergePrefAmbientOff,
    getPruneSelectors,
    buildNetworkRules,
    buildCss,
  });
})();
