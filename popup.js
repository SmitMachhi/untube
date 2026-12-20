/*
 * Untube — popup.js
 *
 * Borderless Cockpit + drill-down popup driven solely by `Untube` in `rules.js`.
 * Features inline Preset dropdown, zero-footer compact layout, type-anywhere
 * search across all 45 switches, auto-resume timer chips when paused, and a
 * contextual Reload tab strip when a pruned section is restored.
 */
(() => {
  'use strict';

  const LOG_PREFIX = '[Untube]';
  const THEME_KEY = 'popupTheme';
  const RESUME_AT_KEY = 'resumeAt';
  const PRUNABLE_KEYS = new Set(['hideComments', 'hideVideoSidebar', 'hideRecommended']);
  const TURBO_TILE_HINT =
    'Toggles 720p cap, 320p thumbnails, system fonts, instant menus, no Cast/miniplayer, and hides avatars';

  const QUICK_TILES = Object.freeze([
    Object.freeze({ key: 'hideHomeFeed', label: 'Home feed', icon: 'home' }),
    Object.freeze({ key: 'hideShorts', label: 'Shorts', icon: 'shorts' }),
    Object.freeze({ key: 'hideVideoSidebar', label: 'Video sidebar', icon: 'sidebar' }),
    Object.freeze({ key: 'hideComments', label: 'Comments', icon: 'comments' }),
    Object.freeze({ key: 'disableAutoplay', label: 'Stop autoplay', icon: 'autoplay' }),
    Object.freeze({ key: '__turbo__', label: 'Extra speed', icon: 'bolt' }),
  ]);
  const TURBO_FASTEST_KEYS = Object.freeze([
    'blockFonts',
    'blockPlayerExtras',
    'lowResThumbnails',
    'capQuality720p',
    'disableAnimations',
    'hideAvatars',
  ]);

  const ICON_PATHS = Object.freeze({
    power: [
      ['path', { d: 'M8 2.5 V7.5' }],
      ['path', { d: 'M4.8 4.2 A5 5 0 1 0 11.2 4.2' }],
    ],
    sun: [
      ['circle', { cx: '8', cy: '8', r: '2.8' }],
      ['path', { d: 'M8 1.8 V3 M8 13 V14.2 M1.8 8 H3 M13 8 H14.2 M3.6 3.6 L4.5 4.5 M11.5 11.5 L12.4 12.4 M12.4 3.6 L11.5 4.5 M4.5 11.5 L3.6 12.4' }],
    ],
    moon: [
      ['path', { d: 'M12.8 9.7 A5 5 0 1 1 6.3 3.2 A4 4 0 0 0 12.8 9.7 Z' }],
    ],
    chevRight: [['path', { d: 'M6 4 L10 8 L6 12' }]],
    chevLeft: [['path', { d: 'M10 4 L6 8 L10 12' }]],
    chevDown: [['path', { d: 'M4 6 L8 10 L12 6' }]],
    reset: [
      ['path', { d: 'M3.5 7.5 A4.8 4.8 0 1 1 4.6 11.2' }],
      ['path', { d: 'M3.5 3.8 V7.5 H7.2' }],
    ],
    github: [
      ['path', { d: 'M6 12.6 C3.2 13.4 3.2 11.2 2 10.9 M10 14 V11.5 C10 10.7 9.7 10.1 9.2 9.7 C11.4 9.5 13.5 8.7 13.5 5.4 C13.5 4.5 13.2 3.7 12.6 3.1 C12.9 2.4 12.9 1.6 12.5 1 C12.5 1 11.7 0.8 10.1 1.9 C8.7 1.5 7.3 1.5 5.9 1.9 C4.3 0.8 3.5 1 3.5 1 C3.1 1.6 3.1 2.4 3.4 3.1 C2.8 3.7 2.5 4.5 2.5 5.4 C2.5 8.7 4.6 9.5 6.8 9.7 C6.3 10.1 6 10.7 6 11.5 V14' }],
    ],
    search: [
      ['circle', { cx: '7', cy: '7', r: '4.2' }],
      ['path', { d: 'M10.2 10.2 L13.5 13.5' }],
    ],
    home: [['path', { d: 'M2.5 7 L8 2.5 L13.5 7 V12.5 A1 1 0 0 1 12.5 13.5 H3.5 A1 1 0 0 1 2.5 12.5 Z' }]],
    shorts: [
      ['rect', { x: '4', y: '2.2', width: '8', height: '11.6', rx: '2' }],
      ['path', { d: 'M6.8 6.4 L10 8 L6.8 9.6 Z' }],
    ],
    sidebar: [
      ['rect', { x: '2.5', y: '3', width: '11', height: '10', rx: '1.8' }],
      ['path', { d: 'M9.5 3 V13' }],
    ],
    comments: [['path', { d: 'M2.5 4.5 A1.5 1.5 0 0 1 4 3 H12 A1.5 1.5 0 0 1 13.5 4.5 V9.5 A1.5 1.5 0 0 1 12 11 H6.5 L3 13.5 V11 H4 A1.5 1.5 0 0 1 2.5 9.5 Z' }]],
    autoplay: [
      ['circle', { cx: '8', cy: '8', r: '5.5' }],
      ['path', { d: 'M6.8 5.8 L10.2 8 L6.8 10.2 Z' }],
    ],
    bolt: [['path', { d: 'M9 2 L3.5 9 H8 L7 14 L12.5 7 H8 Z' }]],
  });

  function createIconSvg(doc, name) {
    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = doc.createElementNS(svgNS, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.5');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    const nodes = ICON_PATHS[name] || [];
    for (const [tag, attrs] of nodes) {
      const el = doc.createElementNS(svgNS, tag);
      for (const [k, v] of Object.entries(attrs)) {
        el.setAttribute(k, v);
      }
      svg.appendChild(el);
    }
    return svg;
  }

  function isYouTubeTabUrl(urlString) {
    if (typeof urlString !== 'string' || urlString.length === 0) return false;
    try {
      const u = new URL(urlString);
      return u.origin === 'https://www.youtube.com' || u.origin === 'https://m.youtube.com';
    } catch (_err) {
      return false;
    }
  }

  function createPopupController({ browserAPI, doc, rules }) {
    const viewport = doc.getElementById('viewport');
    const brandLink = doc.getElementById('brand-link');
    const repoLink = doc.getElementById('repo-link');
    const powerBtn = doc.getElementById(rules.MASTER_KEY);
    const themeToggleBtn = doc.getElementById('theme-toggle');
    const statusBanner = doc.getElementById('status');
    const reloadBar = doc.getElementById('reload-bar');
    const reloadTabBtn = doc.getElementById('reload-tab');
    const pausedView = doc.getElementById('paused-view');
    const pausedTitleEl = doc.getElementById('paused-title');
    const timerRow = doc.getElementById('timer-row');
    const activeView = doc.getElementById('active-view');
    const resumeButton = doc.getElementById('resume');
    const presetWrap = doc.getElementById('preset-wrap');
    const presetTrigger = doc.getElementById('preset-trigger');
    const presetLabelEl = doc.getElementById('preset-label');
    const presetChevronEl = doc.getElementById('preset-chevron');
    const presetMenu = doc.getElementById('preset-menu');
    const customResetBtn = doc.getElementById('custom-reset');
    const tilesContainer = doc.getElementById('tiles');

    const subView = doc.getElementById('sub-view');
    const subBackBtn = doc.getElementById('sub-back');
    const subTitleEl = doc.getElementById('sub-title');
    const resetButton = doc.getElementById('reset');
    const searchIconWrap = doc.getElementById('search-icon');
    const subSearchInput = doc.getElementById('sub-search');
    const subListEl = doc.getElementById('sub-list');

    const distractionOpts = rules.OPTIONS.filter((o) => rules.getOptionGroup(o.key) === 'Distractions');
    const perfOpts = rules.OPTIONS.filter((o) => rules.getOptionGroup(o.key) === 'Performance');
    const turboOpts = rules.OPTIONS.filter((o) => rules.getOptionGroup(o.key) === 'Turbo');
    const speedOpts = [...turboOpts, ...perfOpts];
    const allOpts = [...distractionOpts, ...speedOpts];
    const optionByKey = new Map(rules.OPTIONS.map((opt) => [opt.key, opt]));

    const childrenByParent = new Map();
    for (const opt of rules.OPTIONS) {
      if (!opt.parent) continue;
      if (!childrenByParent.has(opt.parent)) {
        childrenByParent.set(opt.parent, []);
      }
      childrenByParent.get(opt.parent).push(opt);
    }

    const presetBtnById = new Map();
    const tileBtnByKey = new Map();
    const expandedParents = new Set();

    let currentSettings = rules.normalizeSettings(null);
    let currentResumeAt = null;
    let currentTheme = null;
    let activeDrill = null; // null | 'clutter' | 'speed' | 'all'
    let lastDrillTrigger = null;
    let drillFocusTimer = null;
    let presetMenuOpen = false;
    let searchQuery = '';
    let activeYouTubeTabId = null;
    let needsReload = false;

    function getEffectiveTheme() {
      if (currentTheme === 'dark' || currentTheme === 'light') {
        return currentTheme;
      }
      const win = doc.defaultView;
      if (win && typeof win.matchMedia === 'function' && win.matchMedia('(prefers-color-scheme: light)').matches) {
        return 'light';
      }
      return 'dark';
    }

    function renderTheme() {
      if (currentTheme === 'dark' || currentTheme === 'light') {
        doc.documentElement.dataset.theme = currentTheme;
      } else {
        delete doc.documentElement.dataset.theme;
      }
      const effective = getEffectiveTheme();
      themeToggleBtn.textContent = '';
      themeToggleBtn.appendChild(createIconSvg(doc, effective === 'dark' ? 'sun' : 'moon'));
      const themeLabel = effective === 'dark' ? 'Switch to light theme' : 'Switch to dark theme';
      themeToggleBtn.setAttribute('aria-label', themeLabel);
      themeToggleBtn.title = themeLabel;
    }

    async function loadTheme() {
      try {
        const res = await browserAPI.storage.local.get([THEME_KEY]);
        const saved = res && res[THEME_KEY];
        currentTheme = saved === 'dark' || saved === 'light' ? saved : null;
      } catch (_err) {
        currentTheme = null;
      }
      renderTheme();
    }

    async function toggleTheme() {
      const next = getEffectiveTheme() === 'dark' ? 'light' : 'dark';
      currentTheme = next;
      renderTheme();
      try {
        await browserAPI.storage.local.set({ [THEME_KEY]: next });
      } catch (err) {
        console.error(`${LOG_PREFIX} Failed to save theme:`, err);
      }
    }

    function showError(message) {
      statusBanner.textContent = message;
      statusBanner.hidden = false;
    }

    function clearError() {
      statusBanner.textContent = '';
      statusBanner.hidden = true;
    }

    function isDefaultSettings(settings) {
      for (const key of rules.getOptionKeys()) {
        if (Boolean(settings[key]) !== Boolean(rules.DEFAULTS[key])) {
          return false;
        }
      }
      return true;
    }

    function buildDisabledReason(settings, opt) {
      if (!settings[rules.MASTER_KEY]) {
        return 'Paused while Untube is off';
      }
      if (!opt || !opt.parent) {
        return '';
      }
      const parentOpt = optionByKey.get(opt.parent);
      const parentLabel = parentOpt ? parentOpt.label : opt.parent;
      if (opt.parentMode === 'requires' && !settings[opt.parent]) {
        return `Turn on ${parentLabel} first`;
      }
      if (opt.parentMode === 'subsumedBy' && settings[opt.parent]) {
        return `Hidden by ${parentLabel}`;
      }
      return '';
    }

    function buildTooltip(settings, opt) {
      const hint = opt && opt.hint ? opt.hint : '';
      const disabled = rules.isOptionDisabledInUi(settings, opt);
      if (disabled) {
        const reason = buildDisabledReason(settings, opt);
        if (hint && reason) return `${hint} (${reason})`;
        return reason || hint || (opt ? opt.label : '');
      }
      return hint || (opt ? opt.label : '');
    }

    function buildStaticChrome() {
      powerBtn.textContent = '';
      powerBtn.appendChild(createIconSvg(doc, 'power'));

      subBackBtn.textContent = '';
      subBackBtn.appendChild(createIconSvg(doc, 'chevLeft'));
      const backLabel = doc.createElement('span');
      backLabel.textContent = 'Back';
      subBackBtn.appendChild(backLabel);

      searchIconWrap.textContent = '';
      searchIconWrap.appendChild(createIconSvg(doc, 'search'));

      presetChevronEl.textContent = '';
      presetChevronEl.appendChild(createIconSvg(doc, 'chevDown'));
      presetTrigger.title = 'Choose a preset';

      customResetBtn.textContent = '';
      customResetBtn.appendChild(createIconSvg(doc, 'reset'));

      if (repoLink) {
        repoLink.textContent = '';
        repoLink.appendChild(createIconSvg(doc, 'github'));
      }

      resetButton.textContent = '';
      resetButton.appendChild(createIconSvg(doc, 'reset'));

      for (const slot of doc.querySelectorAll('.nav-chevron')) {
        slot.textContent = '';
        slot.appendChild(createIconSvg(doc, 'chevRight'));
      }
    }

    function openPresetMenu() {
      presetMenuOpen = true;
      presetMenu.hidden = false;
      presetTrigger.setAttribute('aria-expanded', 'true');
      const activeItem = presetMenu.querySelector('.preset-item.is-active') || presetMenu.querySelector('.preset-item');
      if (activeItem) {
        activeItem.focus();
      }
    }

    function closePresetMenu(restoreFocus) {
      if (!presetMenuOpen) return;
      presetMenuOpen = false;
      presetMenu.hidden = true;
      presetTrigger.setAttribute('aria-expanded', 'false');
      if (restoreFocus) {
        presetTrigger.focus();
      }
    }

    function buildPresets() {
      const fragment = doc.createDocumentFragment();
      for (const preset of rules.PRESETS) {
        const btn = doc.createElement('button');
        btn.type = 'button';
        btn.setAttribute('role', 'menuitemradio');
        btn.className = 'preset-item';
        btn.dataset.preset = preset.id;
        if (preset.hint) {
          btn.title = preset.hint;
        }
        btn.addEventListener('click', () => {
          closePresetMenu(true);
          applySettingsPatch({ ...preset.settings });
        });
        fragment.appendChild(btn);
        presetBtnById.set(preset.id, btn);
      }
      presetMenu.appendChild(fragment);
    }

    function buildTiles() {
      const fragment = doc.createDocumentFragment();
      for (const tile of QUICK_TILES) {
        const btn = doc.createElement('button');
        btn.type = 'button';
        btn.setAttribute('role', 'switch');
        btn.className = 'tile';
        btn.dataset.tile = tile.key;

        const top = doc.createElement('span');
        top.className = 'tile-top';
        top.appendChild(createIconSvg(doc, tile.icon));

        const meta = doc.createElement('span');
        meta.className = 'tile-meta';

        const partial = doc.createElement('span');
        partial.className = 'tile-partial';
        partial.hidden = true;
        meta.appendChild(partial);

        const dot = doc.createElement('span');
        dot.className = 'tile-dot';
        dot.setAttribute('aria-hidden', 'true');
        meta.appendChild(dot);

        top.appendChild(meta);

        const label = doc.createElement('span');
        label.className = 'tile-label';
        label.textContent = tile.label;

        btn.appendChild(top);
        btn.appendChild(label);

        btn.addEventListener('click', () => {
          if (tile.key === '__turbo__') {
            const allOn = TURBO_FASTEST_KEYS.every((k) => Boolean(currentSettings[k]));
            const patch = {};
            for (const k of TURBO_FASTEST_KEYS) {
              patch[k] = !allOn;
            }
            applySettingsPatch(patch);
            return;
          }
          const opt = optionByKey.get(tile.key);
          if (!opt || rules.isOptionDisabledInUi(currentSettings, opt)) return;
          applySettingsPatch({ [tile.key]: !currentSettings[tile.key] });
        });

        fragment.appendChild(btn);
        tileBtnByKey.set(tile.key, btn);
      }
      tilesContainer.appendChild(fragment);
    }

    function createOptionRow(opt, isSub, visibleChildren) {
      const disabled = rules.isOptionDisabledInUi(currentSettings, opt);
      const checked = Boolean(currentSettings[opt.key]);
      const row = doc.createElement('div');
      row.className = isSub ? 'row is-sub' : 'row';
      row.dataset.key = opt.key;
      if (disabled) row.classList.add('is-disabled');
      const tip = buildTooltip(currentSettings, opt);
      if (tip) {
        row.title = tip;
      }

      const main = doc.createElement('div');
      main.className = 'row-main';

      const hasChildren = !isSub && visibleChildren.length > 0;
      const toggleExpand = () => {
        if (expandedParents.has(opt.key)) {
          expandedParents.delete(opt.key);
        } else {
          expandedParents.add(opt.key);
        }
        renderSubList();
      };

      if (hasChildren) {
        row.classList.add('has-children');
        const expanded = expandedParents.has(opt.key);
        const expandBtn = doc.createElement('button');
        expandBtn.type = 'button';
        expandBtn.className = 'expand-btn';
        expandBtn.setAttribute('aria-expanded', String(expanded));
        expandBtn.setAttribute('aria-label', `Toggle ${opt.label} options`);
        expandBtn.appendChild(createIconSvg(doc, 'chevRight'));
        expandBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          toggleExpand();
        });
        main.appendChild(expandBtn);
        main.addEventListener('click', toggleExpand);
      } else {
        main.addEventListener('click', () => {
          if (!disabled) {
            applySettingsPatch({ [opt.key]: !checked });
          }
        });
      }

      const label = doc.createElement('span');
      label.className = 'row-label';
      label.textContent = opt.label;
      main.appendChild(label);

      if (hasChildren) {
        const activeChildren = visibleChildren.filter((c) => Boolean(currentSettings[c.key])).length;
        const parentOn = Boolean(currentSettings[opt.key]);
        const allSubsumed = visibleChildren.every((c) => c.parentMode === 'subsumedBy');
        if (parentOn && allSubsumed) {
          const count = doc.createElement('span');
          count.className = 'mono-count is-on';
          count.textContent = 'All';
          main.appendChild(count);
        } else if (activeChildren > 0) {
          const count = doc.createElement('span');
          count.className = parentOn ? 'mono-count is-on' : 'mono-count';
          count.textContent = `${activeChildren}/${visibleChildren.length}`;
          main.appendChild(count);
        }
      }

      const sw = doc.createElement('button');
      sw.type = 'button';
      sw.setAttribute('role', 'switch');
      sw.id = opt.key;
      sw.className = 'switch-btn';
      sw.setAttribute('aria-checked', String(checked));
      sw.setAttribute('aria-label', opt.label);
      if (tip) {
        sw.title = tip;
      }
      sw.disabled = disabled;
      sw.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!disabled) {
          applySettingsPatch({ [opt.key]: !checked });
        }
      });

      row.appendChild(main);
      row.appendChild(sw);
      return row;
    }

    function appendOptionList(fragment, list, query) {
      const filtered = query
        ? list.filter((o) => o.label.toLowerCase().includes(query))
        : list;

      if (filtered.length === 0) {
        const empty = doc.createElement('div');
        empty.className = 'empty-msg';
        empty.textContent = 'No matching switches';
        fragment.appendChild(empty);
        return { hasParents: false, count: 0 };
      }

      const visibleKeys = new Set(filtered.map((o) => o.key));
      let hasParents = false;

      for (const opt of filtered) {
        if (!query && opt.parent && visibleKeys.has(opt.parent)) {
          continue;
        }
        const allChildren = childrenByParent.get(opt.key) || [];
        const visibleChildren = query ? [] : allChildren.filter((c) => visibleKeys.has(c.key));
        if (visibleChildren.length > 0) {
          hasParents = true;
        }

        fragment.appendChild(createOptionRow(opt, false, visibleChildren));

        if (visibleChildren.length > 0 && expandedParents.has(opt.key)) {
          const group = doc.createElement('div');
          group.className = 'sub-group';
          for (const child of visibleChildren) {
            group.appendChild(createOptionRow(child, true, []));
          }
          fragment.appendChild(group);
        }
      }

      return { hasParents, count: filtered.length };
    }

    function renderSubList() {
      const fragment = doc.createDocumentFragment();
      const query = searchQuery.trim().toLowerCase();

      if (activeDrill === 'clutter') {
        const res = appendOptionList(fragment, distractionOpts, query);
        subListEl.classList.toggle('has-parents', res.hasParents);
      } else if (activeDrill === 'speed') {
        subListEl.classList.remove('has-parents');
        if (query) {
          appendOptionList(fragment, speedOpts, query);
        } else {
          appendOptionList(fragment, turboOpts, '');
          const divider = doc.createElement('div');
          divider.className = 'list-divider';
          divider.setAttribute('aria-hidden', 'true');
          fragment.appendChild(divider);

          const label = doc.createElement('div');
          label.className = 'section-label';
          label.textContent = 'Defaults';
          fragment.appendChild(label);

          appendOptionList(fragment, perfOpts, '');
        }
      } else if (activeDrill === 'all') {
        subListEl.classList.remove('has-parents');
        appendOptionList(fragment, allOpts, query || ' ');
        if (!query) {
          fragment.textContent = '';
          appendOptionList(fragment, allOpts, '');
          subListEl.classList.add('has-parents');
        }
      }

      subListEl.textContent = '';
      subListEl.appendChild(fragment);
    }

    function renderPresets() {
      const matched = rules.matchPreset(currentSettings);
      const matchedPreset = matched ? rules.PRESETS.find((p) => p.id === matched) : null;
      presetLabelEl.textContent = matchedPreset ? matchedPreset.label : 'Custom';

      for (const preset of rules.PRESETS) {
        const btn = presetBtnById.get(preset.id);
        if (!btn) continue;
        const active = preset.id === matched;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-checked', String(active));
        btn.textContent = '';
        const label = doc.createElement('span');
        label.textContent = preset.label;
        btn.appendChild(label);
        if (active) {
          const dot = doc.createElement('span');
          dot.className = 'tally-dot';
          dot.setAttribute('aria-hidden', 'true');
          btn.appendChild(dot);
        }
      }
      customResetBtn.hidden = !currentSettings[rules.MASTER_KEY] || isDefaultSettings(currentSettings);
    }

    function renderTiles() {
      const enabled = Boolean(currentSettings[rules.MASTER_KEY]);
      for (const tile of QUICK_TILES) {
        const btn = tileBtnByKey.get(tile.key);
        if (!btn) continue;
        const partialEl = btn.querySelector('.tile-partial');
        if (tile.key === '__turbo__') {
          const turboOn = TURBO_FASTEST_KEYS.filter((k) => Boolean(currentSettings[k])).length;
          const allOn = enabled && turboOn === TURBO_FASTEST_KEYS.length;
          btn.setAttribute('aria-checked', String(allOn));
          btn.disabled = !enabled;
          btn.title = enabled ? TURBO_TILE_HINT : `${TURBO_TILE_HINT} (Paused while Untube is off)`;
          if (enabled && turboOn > 0 && turboOn < TURBO_FASTEST_KEYS.length) {
            partialEl.hidden = false;
            partialEl.textContent = `${turboOn}/${TURBO_FASTEST_KEYS.length}`;
          } else {
            partialEl.hidden = true;
          }
        } else {
          const opt = optionByKey.get(tile.key);
          const disabled = rules.isOptionDisabledInUi(currentSettings, opt);
          btn.setAttribute('aria-checked', String(enabled && Boolean(currentSettings[tile.key])));
          btn.disabled = disabled;
          btn.title = buildTooltip(currentSettings, opt);
          partialEl.hidden = true;
        }
      }
    }

    function renderPausedTimer() {
      const now = Date.now();
      const activeTimer = currentResumeAt !== null && currentResumeAt > now ? currentResumeAt : null;
      const minsLeft = activeTimer ? Math.max(1, Math.ceil((activeTimer - now) / 60000)) : null;

      if (minsLeft !== null) {
        pausedTitleEl.textContent = minsLeft >= 60 ? 'Resumes in 1h' : `Resumes in ${minsLeft}m`;
      } else {
        pausedTitleEl.textContent = 'Untube is paused';
      }

      for (const btn of timerRow.querySelectorAll('.timer-btn')) {
        const targetMins = Number(btn.dataset.minutes);
        const matches = minsLeft !== null && Math.abs(minsLeft - targetMins) <= 1;
        btn.setAttribute('aria-pressed', String(matches));
      }
    }

    function renderState(settings, resumeAt) {
      currentSettings = settings;
      if (resumeAt !== undefined) {
        currentResumeAt = typeof resumeAt === 'number' && Number.isFinite(resumeAt) ? resumeAt : null;
      }
      const enabled = Boolean(settings[rules.MASTER_KEY]);

      if (!enabled) {
        closePresetMenu(false);
        if (drillFocusTimer !== null && doc.defaultView) {
          doc.defaultView.clearTimeout(drillFocusTimer);
          drillFocusTimer = null;
        }
        if (activeDrill) {
          activeDrill = null;
          searchQuery = '';
          subSearchInput.value = '';
          viewport.scrollLeft = 0;
        }
      }

      powerBtn.setAttribute('aria-pressed', String(enabled));
      powerBtn.title = enabled ? 'Pause Untube (Alt+Shift+U)' : 'Turn on Untube (Alt+Shift+U)';
      presetWrap.hidden = !enabled;
      pausedView.hidden = enabled;
      activeView.hidden = !enabled;
      reloadBar.hidden = !needsReload;

      resetButton.disabled = isDefaultSettings(settings);

      renderPresets();
      renderTiles();
      renderPausedTimer();

      viewport.classList.toggle('is-drilled', Boolean(activeDrill));
      if (!activeDrill && viewport.scrollLeft !== 0) {
        viewport.scrollLeft = 0;
      }
      subView.setAttribute('aria-hidden', String(!activeDrill));
      if (activeDrill === 'speed') subTitleEl.textContent = 'Speed & video';
      else if (activeDrill === 'all') subTitleEl.textContent = 'Search';
      else subTitleEl.textContent = 'Page clutter';

      if (activeDrill) {
        renderSubList();
      }
    }

    function openDrill(target, initialQuery) {
      if (!currentSettings[rules.MASTER_KEY]) return;
      closePresetMenu(false);
      lastDrillTrigger = target === 'all' ? null : target;
      activeDrill = target;
      searchQuery = typeof initialQuery === 'string' ? initialQuery : '';
      subSearchInput.value = searchQuery;
      subListEl.scrollTop = 0;
      renderState(currentSettings);
      const win = doc.defaultView;
      if (win) {
        if (drillFocusTimer !== null) {
          win.clearTimeout(drillFocusTimer);
        }
        drillFocusTimer = win.setTimeout(() => {
          drillFocusTimer = null;
          if (!activeDrill) return;
          subSearchInput.focus();
          const len = subSearchInput.value.length;
          try {
            subSearchInput.setSelectionRange(len, len);
          } catch (_err) {
            // Some input types may ignore selection range.
          }
        }, 40);
      }
    }

    function closeDrill() {
      if (drillFocusTimer !== null && doc.defaultView) {
        doc.defaultView.clearTimeout(drillFocusTimer);
        drillFocusTimer = null;
      }
      if (!activeDrill) return;
      const triggerName = lastDrillTrigger;
      activeDrill = null;
      lastDrillTrigger = null;
      searchQuery = '';
      subSearchInput.value = '';
      viewport.scrollLeft = 0;
      renderState(currentSettings);
      if (triggerName) {
        const trigger = doc.querySelector(`[data-drill="${triggerName}"]`);
        if (trigger) {
          trigger.focus();
        }
      } else if (doc.activeElement === subSearchInput) {
        subSearchInput.blur();
      }
    }

    async function loadSettings() {
      try {
        const keys = [...rules.getOptionKeys(), RESUME_AT_KEY];
        const raw = await browserAPI.storage.local.get(keys);
        clearError();
        renderState(rules.normalizeSettings(raw), raw ? raw[RESUME_AT_KEY] : null);
      } catch (err) {
        console.error(`${LOG_PREFIX} Failed to read settings:`, err);
        showError('Could not load settings');
      }
    }

    function didRestorePrunedSection(prev, next) {
      if (!prev.pruneDom || activeYouTubeTabId === null) return false;
      if (prev[rules.MASTER_KEY] && !next[rules.MASTER_KEY]) {
        for (const k of PRUNABLE_KEYS) {
          if (prev[k]) return true;
        }
        return false;
      }
      if (next[rules.MASTER_KEY]) {
        for (const k of PRUNABLE_KEYS) {
          if (prev[k] && !next[k]) return true;
        }
      }
      return false;
    }

    async function applySettingsPatch(patch, extraStoragePatch) {
      const prevSettings = currentSettings;
      const nextSettings = rules.normalizeSettings({ ...prevSettings, ...patch });
      if (didRestorePrunedSection(prevSettings, nextSettings)) {
        needsReload = true;
      }

      const storagePayload = extraStoragePatch ? { ...patch, ...extraStoragePatch } : { ...patch };
      const nextResumeAt = Object.prototype.hasOwnProperty.call(storagePayload, RESUME_AT_KEY)
        ? storagePayload[RESUME_AT_KEY]
        : (nextSettings[rules.MASTER_KEY] ? null : currentResumeAt);
      if (nextSettings[rules.MASTER_KEY]) {
        storagePayload[RESUME_AT_KEY] = null;
      }

      renderState(nextSettings, nextResumeAt);

      try {
        await browserAPI.storage.local.set(storagePayload);
        clearError();
      } catch (err) {
        console.error(`${LOG_PREFIX} Failed to save settings:`, err);
        showError('Could not save settings');
        await loadSettings();
      }
    }

    async function detectActiveYouTubeTab() {
      try {
        if (!browserAPI.tabs || typeof browserAPI.tabs.query !== 'function') return;
        const tabs = await browserAPI.tabs.query({ active: true, currentWindow: true });
        const tab = tabs && tabs[0];
        if (tab && typeof tab.id === 'number' && isYouTubeTabUrl(tab.url)) {
          activeYouTubeTabId = tab.id;
        }
      } catch (_err) {
        activeYouTubeTabId = null;
      }
    }

    async function start() {
      try {
        const manifest = browserAPI.runtime && browserAPI.runtime.getManifest
          ? browserAPI.runtime.getManifest()
          : null;
        if (manifest && manifest.version) {
          if (brandLink) brandLink.title = `Untube v${manifest.version}`;
          if (repoLink) repoLink.title = `Please star Untube on GitHub (v${manifest.version})`;
        }
      } catch (_err) {
        // Keep static fallback title.
      }

      buildStaticChrome();
      buildPresets();
      buildTiles();
      renderTheme();
      renderState(currentSettings, null);

      themeToggleBtn.addEventListener('click', toggleTheme);
      powerBtn.addEventListener('click', () => {
        const nextEnabled = !currentSettings[rules.MASTER_KEY];
        applySettingsPatch({ [rules.MASTER_KEY]: nextEnabled }, { [RESUME_AT_KEY]: null });
      });
      resumeButton.addEventListener('click', () => {
        applySettingsPatch({ [rules.MASTER_KEY]: true }, { [RESUME_AT_KEY]: null });
      });
      resetButton.addEventListener('click', () => {
        applySettingsPatch({ ...rules.DEFAULTS }, { [RESUME_AT_KEY]: null });
      });
      customResetBtn.addEventListener('click', () => {
        applySettingsPatch({ ...rules.DEFAULTS }, { [RESUME_AT_KEY]: null });
      });

      reloadTabBtn.addEventListener('click', async () => {
        const tabId = activeYouTubeTabId;
        needsReload = false;
        renderState(currentSettings);
        if (tabId !== null && browserAPI.tabs && typeof browserAPI.tabs.reload === 'function') {
          try {
            await browserAPI.tabs.reload(tabId);
          } catch (err) {
            console.error(`${LOG_PREFIX} Failed to reload tab:`, err);
          }
        }
      });

      for (const btn of timerRow.querySelectorAll('.timer-btn')) {
        btn.addEventListener('click', () => {
          const mins = Number(btn.dataset.minutes);
          const alreadySelected = btn.getAttribute('aria-pressed') === 'true';
          const nextResumeAt = alreadySelected ? null : Date.now() + mins * 60000;
          applySettingsPatch({ [rules.MASTER_KEY]: false }, { [RESUME_AT_KEY]: nextResumeAt });
        });
      }

      presetTrigger.addEventListener('click', (e) => {
        e.stopPropagation();
        if (presetMenuOpen) {
          closePresetMenu(false);
        } else {
          openPresetMenu();
        }
      });

      doc.addEventListener('click', (e) => {
        if (presetMenuOpen && presetWrap && !presetWrap.contains(e.target)) {
          closePresetMenu(false);
        }
      });

      for (const btn of doc.querySelectorAll('[data-drill]')) {
        btn.addEventListener('click', () => openDrill(btn.dataset.drill, ''));
      }
      subBackBtn.addEventListener('click', closeDrill);
      subSearchInput.addEventListener('input', () => {
        searchQuery = subSearchInput.value;
        renderSubList();
      });

      doc.addEventListener('keydown', (e) => {
        if (presetMenuOpen) {
          if (e.key === 'Escape') {
            e.preventDefault();
            closePresetMenu(true);
            return;
          }
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            const items = Array.from(presetMenu.querySelectorAll('.preset-item'));
            if (items.length === 0) return;
            e.preventDefault();
            const cur = items.indexOf(doc.activeElement);
            const delta = e.key === 'ArrowDown' ? 1 : -1;
            const next = cur < 0 ? 0 : (cur + delta + items.length) % items.length;
            items[next].focus();
            return;
          }
          return;
        }

        if (activeDrill) {
          if (e.key === 'Escape') {
            e.preventDefault();
            closeDrill();
          }
          return;
        }

        if (!currentSettings[rules.MASTER_KEY]) return;
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        const target = e.target;
        const tag = target && target.tagName ? target.tagName.toUpperCase() : '';
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (target && target.isContentEditable)) {
          return;
        }
        if (e.key === '/') {
          e.preventDefault();
          openDrill('all', '');
        } else if (typeof e.key === 'string' && e.key.length === 1 && /\S/.test(e.key)) {
          e.preventDefault();
          openDrill('all', e.key);
        }
      });

      browserAPI.storage.onChanged.addListener((changes, areaName) => {
        if (areaName !== 'local') return;
        if (Object.prototype.hasOwnProperty.call(changes, THEME_KEY)) {
          loadTheme();
        }
        const watchedKeys = [...rules.getOptionKeys(), RESUME_AT_KEY];
        if (watchedKeys.some((k) => Object.prototype.hasOwnProperty.call(changes, k))) {
          loadSettings();
        }
      });

      await loadTheme();
      await detectActiveYouTubeTab();
      await loadSettings();
    }

    return { start };
  }

  const rules = globalThis.Untube;
  if (!rules) {
    const status = document.getElementById('status');
    if (status) {
      status.textContent = 'Failed to load rules.js';
      status.hidden = false;
    }
    console.error(`${LOG_PREFIX} rules.js must load before popup.js`);
    return;
  }

  let browserAPI;
  try {
    browserAPI = rules.getBrowserApi(globalThis);
  } catch (err) {
    const status = document.getElementById('status');
    if (status) {
      status.textContent = err.message;
      status.hidden = false;
    }
    console.error(`${LOG_PREFIX}`, err);
    return;
  }

  createPopupController({
    browserAPI,
    doc: document,
    rules,
  }).start();
})();
