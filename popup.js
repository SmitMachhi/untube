/*
 * Untube — popup.js
 *
 * Fast, context-aware popup UI driven solely by `Untube` in `rules.js`.
 * Groups controls into graphite cards with a matte red tally accent,
 * keeps nested options in a recessed sub-tray, and shows only the active
 * YouTube page's controls.
 */
(() => {
  'use strict';

  const LOG_PREFIX = '[Untube]';
  const THEME_KEY = 'popupTheme';
  const PAGE_TAB_LABELS = Object.freeze({
    home: 'Home',
    watch: 'Video',
    search: 'Search',
    playlist: 'Playlist',
    core: 'Basics',
  });

  function createSvgIcon(doc, children) {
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

  function createSunSvg(doc) {
    return createSvgIcon(doc, [
      ['circle', { cx: '8', cy: '8', r: '3' }],
      ['path', { d: 'M8 1.5 V3 M8 13 V14.5 M1.5 8 H3 M13 8 H14.5 M3.4 3.4 L4.5 4.5 M11.5 11.5 L12.6 12.6 M12.6 3.4 L11.5 4.5 M4.5 11.5 L3.4 12.6' }],
    ]);
  }

  function createMoonSvg(doc) {
    return createSvgIcon(doc, [
      ['path', { d: 'M13.2 9.8 A5.5 5.5 0 1 1 6.2 2.8 A4.3 4.3 0 0 0 13.2 9.8 Z' }],
    ]);
  }

  function createChevronSvg(doc) {
    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = doc.createElementNS(svgNS, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('aria-hidden', 'true');
    const path = doc.createElementNS(svgNS, 'path');
    path.setAttribute('d', 'M6 4 L10 8 L6 12');
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-width', '1.5');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
    svg.appendChild(path);
    return svg;
  }

  function createPopupController({ browserAPI, doc, rules }) {
    const masterCheckbox = doc.getElementById(rules.MASTER_KEY);
    const themeToggleBtn = doc.getElementById('theme-toggle');
    const statusBanner = doc.getElementById('status');
    const pausedView = doc.getElementById('paused-view');
    const activeView = doc.getElementById('active-view');
    const resumeButton = doc.getElementById('resume');
    const presetsContainer = doc.getElementById('presets');
    const tabsContainer = doc.getElementById('tabs');
    const optionsContainer = doc.getElementById('options');
    const resetButton = doc.getElementById('reset');
    const versionEl = doc.getElementById('version');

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
    const tabBtnById = new Map();
    const expandedParents = new Set();

    let currentSettings = rules.normalizeSettings(null);
    let currentTab = 'page';
    let pageContext = 'core';
    let currentTheme = null;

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
      if (!themeToggleBtn) return;
      const effective = getEffectiveTheme();
      themeToggleBtn.textContent = '';
      themeToggleBtn.appendChild(effective === 'dark' ? createSunSvg(doc) : createMoonSvg(doc));
      themeToggleBtn.setAttribute(
        'aria-label',
        effective === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'
      );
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
      if (!opt.parent) {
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

    function buildPresets() {
      const fragment = doc.createDocumentFragment();
      for (const preset of rules.PRESETS) {
        const btn = doc.createElement('button');
        btn.type = 'button';
        btn.className = 'preset-btn';
        btn.dataset.preset = preset.id;
        if (preset.hint) {
          btn.title = preset.hint;
        }
        btn.textContent = preset.label;
        btn.addEventListener('click', () => applySettingsPatch(preset.settings));
        fragment.appendChild(btn);
        presetBtnById.set(preset.id, btn);
      }
      presetsContainer.appendChild(fragment);
    }

    function buildTabs() {
      const tabs = [
        { id: 'page', label: PAGE_TAB_LABELS[pageContext] || 'Basics' },
        { id: 'speed', label: 'Speed' },
        { id: 'all', label: 'All' },
      ];
      tabsContainer.textContent = '';
      tabBtnById.clear();

      const fragment = doc.createDocumentFragment();
      for (const tab of tabs) {
        const btn = doc.createElement('button');
        btn.type = 'button';
        btn.className = 'tab-btn';
        btn.dataset.tab = tab.id;
        btn.textContent = tab.label;
        btn.addEventListener('click', () => {
          if (currentTab === tab.id) return;
          currentTab = tab.id;
          renderTabs();
          renderOptions();
        });
        fragment.appendChild(btn);
        tabBtnById.set(tab.id, btn);
      }
      tabsContainer.appendChild(fragment);
    }

    function renderTabs() {
      for (const [id, btn] of tabBtnById.entries()) {
        const active = id === currentTab;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', String(active));
      }
    }

    function renderPresets() {
      const matched = rules.matchPreset(currentSettings);
      for (const [id, btn] of presetBtnById.entries()) {
        const active = id === matched;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', String(active));
      }
    }

    function createSwitch(opt) {
      const label = doc.createElement('label');
      label.className = 'switch';
      label.addEventListener('click', (e) => e.stopPropagation());

      const input = doc.createElement('input');
      input.type = 'checkbox';
      input.id = opt.key;
      input.checked = Boolean(currentSettings[opt.key]);
      input.disabled = rules.isOptionDisabledInUi(currentSettings, opt);
      input.setAttribute('aria-label', opt.label);

      const track = doc.createElement('span');
      track.className = 'track';
      track.setAttribute('aria-hidden', 'true');

      label.appendChild(input);
      label.appendChild(track);
      return label;
    }

    function createSeparator() {
      const sep = doc.createElement('div');
      sep.className = 'row-sep';
      sep.setAttribute('aria-hidden', 'true');
      return sep;
    }

    function createOptionRow(opt, isSub, visibleChildren) {
      const disabled = rules.isOptionDisabledInUi(currentSettings, opt);
      const row = doc.createElement('div');
      row.className = isSub ? 'row is-sub' : 'row';
      if (disabled) row.classList.add('is-disabled');
      const tip = disabled ? buildDisabledReason(currentSettings, opt) : (opt.hint || '');
      if (tip) {
        row.title = tip;
      }

      const main = doc.createElement('div');
      main.className = 'row-main';

      const hasChildren = !isSub && visibleChildren.length > 0;
      if (hasChildren) {
        row.classList.add('has-children');
        const expanded = expandedParents.has(opt.key);
        const expandBtn = doc.createElement('button');
        expandBtn.type = 'button';
        expandBtn.className = 'expand-btn';
        expandBtn.setAttribute('aria-expanded', String(expanded));
        expandBtn.setAttribute('aria-label', `Toggle ${opt.label} options`);
        expandBtn.appendChild(createChevronSvg(doc));
        main.appendChild(expandBtn);

        const toggleExpand = () => {
          if (expandedParents.has(opt.key)) {
            expandedParents.delete(opt.key);
          } else {
            expandedParents.add(opt.key);
          }
          renderOptions();
        };
        main.addEventListener('click', toggleExpand);
        expandBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          toggleExpand();
        });
      } else {
        main.addEventListener('click', () => {
          const input = doc.getElementById(opt.key);
          if (input && !input.disabled) {
            input.click();
          }
        });
      }

      const text = doc.createElement('span');
      text.className = 'row-label';
      text.textContent = opt.label;
      main.appendChild(text);

      if (hasChildren) {
        const activeChildren = visibleChildren.filter((c) => Boolean(currentSettings[c.key])).length;
        const parentOn = Boolean(currentSettings[opt.key]);
        const allSubsumed = visibleChildren.every((c) => c.parentMode === 'subsumedBy');
        if (parentOn && allSubsumed) {
          const badge = doc.createElement('span');
          badge.className = 'child-count is-on';
          badge.textContent = 'All';
          main.appendChild(badge);
        } else if (activeChildren > 0) {
          const badge = doc.createElement('span');
          badge.className = parentOn ? 'child-count is-on' : 'child-count';
          badge.textContent = `${activeChildren}/${visibleChildren.length}`;
          main.appendChild(badge);
        }
      }

      row.appendChild(main);
      row.appendChild(createSwitch(opt));
      return row;
    }

    function createCard(entries) {
      const card = doc.createElement('div');
      card.className = 'card';
      entries.forEach((entry, idx) => {
        if (idx > 0) {
          card.appendChild(createSeparator());
        }
        card.appendChild(createOptionRow(entry.opt, false, entry.visibleChildren));

        if (entry.visibleChildren.length > 0 && expandedParents.has(entry.opt.key)) {
          const tray = doc.createElement('div');
          tray.className = 'sub-tray';
          entry.visibleChildren.forEach((child, childIdx) => {
            if (childIdx > 0) {
              tray.appendChild(createSeparator());
            }
            tray.appendChild(createOptionRow(child, true, []));
          });
          card.appendChild(tray);
        }
      });
      return card;
    }

    function renderOptions() {
      const viewOpts = rules.getOptionsForView(currentTab, pageContext);
      const visibleKeys = new Set(viewOpts.map((opt) => opt.key));
      const fragment = doc.createDocumentFragment();

      const primaryEntries = [];
      const turboEntries = [];
      let inTurbo = false;
      let hasAnyParents = false;

      for (const opt of viewOpts) {
        if (opt.parent && visibleKeys.has(opt.parent)) {
          continue;
        }
        if (currentTab === 'speed' && opt.section === 'Turbo') {
          inTurbo = true;
        }

        const allChildren = childrenByParent.get(opt.key) || [];
        const visibleChildren = allChildren.filter((c) => visibleKeys.has(c.key));
        if (visibleChildren.length > 0) {
          hasAnyParents = true;
        }

        const bucket = inTurbo ? turboEntries : primaryEntries;
        bucket.push({ opt, visibleChildren });
      }

      if (primaryEntries.length > 0) {
        fragment.appendChild(createCard(primaryEntries));
      }

      if (turboEntries.length > 0) {
        const label = doc.createElement('div');
        label.className = 'section-label';
        label.textContent = 'Extra speed';
        fragment.appendChild(label);
        fragment.appendChild(createCard(turboEntries));
      }

      optionsContainer.classList.toggle('has-parents', hasAnyParents);
      optionsContainer.textContent = '';
      optionsContainer.appendChild(fragment);
    }

    function renderState(settings) {
      currentSettings = settings;
      const enabled = Boolean(settings[rules.MASTER_KEY]);

      masterCheckbox.checked = enabled;
      pausedView.hidden = enabled;
      activeView.hidden = !enabled;

      resetButton.disabled = isDefaultSettings(settings);

      renderPresets();
      renderTabs();
      if (enabled) {
        renderOptions();
      }
    }

    async function loadSettings() {
      try {
        const raw = await browserAPI.storage.local.get(rules.getOptionKeys());
        clearError();
        renderState(rules.normalizeSettings(raw));
      } catch (err) {
        console.error(`${LOG_PREFIX} Failed to read settings:`, err);
        showError('Could not load settings');
      }
    }

    async function applySettingsPatch(patch) {
      const nextSettings = rules.normalizeSettings({ ...currentSettings, ...patch });
      renderState(nextSettings);

      try {
        await browserAPI.storage.local.set(patch);
        clearError();
      } catch (err) {
        console.error(`${LOG_PREFIX} Failed to save settings:`, err);
        showError('Could not save settings');
        await loadSettings();
      }
    }

    function handleToggleChange(event) {
      const target = event.target;
      if (!target || target.type !== 'checkbox') return;

      const key = target.id;
      if (!rules.isKnownKey(key)) {
        showError(`Ignored unknown setting: ${key}`);
        return;
      }

      applySettingsPatch({ [key]: Boolean(target.checked) });
    }

    async function detectActiveTabContext() {
      try {
        if (!browserAPI.tabs || typeof browserAPI.tabs.query !== 'function') return;
        const tabs = await browserAPI.tabs.query({ active: true, currentWindow: true });
        const url = tabs && tabs[0] && tabs[0].url;
        if (typeof url === 'string' && url.length > 0) {
          pageContext = rules.detectPageContext(url);
        }
      } catch (_err) {
        pageContext = 'core';
      }
    }

    async function start() {
      try {
        const manifest = browserAPI.runtime && browserAPI.runtime.getManifest
          ? browserAPI.runtime.getManifest()
          : null;
        if (manifest && manifest.version && versionEl) {
          versionEl.textContent = `v${manifest.version}`;
        }
      } catch (_err) {
        // Keep static fallback text.
      }

      buildPresets();
      buildTabs();
      renderTheme();
      renderState(currentSettings);

      doc.addEventListener('change', handleToggleChange);
      if (themeToggleBtn) {
        themeToggleBtn.addEventListener('click', toggleTheme);
      }
      resumeButton.addEventListener('click', () => applySettingsPatch({ [rules.MASTER_KEY]: true }));
      resetButton.addEventListener('click', () => applySettingsPatch({ ...rules.DEFAULTS }));

      browserAPI.storage.onChanged.addListener((changes, areaName) => {
        if (areaName !== 'local') return;
        if (Object.prototype.hasOwnProperty.call(changes, THEME_KEY)) {
          loadTheme();
        }
        if (rules.getOptionKeys().some((k) => Object.prototype.hasOwnProperty.call(changes, k))) {
          loadSettings();
        }
      });

      await loadTheme();
      await detectActiveTabContext();
      buildTabs();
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
