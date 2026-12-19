/*
 * Unhook NG — popup.js
 *
 * Data-driven popup UI generated directly from `UnhookNG.OPTIONS`.
 * Validates every write against `UnhookNG.isKnownKey`, keeps parent/child
 * controls consistent, and surfaces storage errors in `#status`.
 */
(() => {
  'use strict';

  const LOG_PREFIX = '[Unhook NG]';

  function createPopupController({ browserAPI, doc, rules }) {
    const masterCheckbox = doc.getElementById(rules.MASTER_KEY);
    const optionsContainer = doc.getElementById('options');
    const resetButton = doc.getElementById('reset');
    const statusBanner = doc.getElementById('status');

    const rowByKey = new Map();
    const optionByKey = new Map(rules.OPTIONS.map((opt) => [opt.key, opt]));
    let currentSettings = rules.normalizeSettings(null);

    function showError(message) {
      statusBanner.textContent = message;
      statusBanner.hidden = false;
    }

    function clearError() {
      statusBanner.textContent = '';
      statusBanner.hidden = true;
    }

    function buildDisabledReason(settings, opt) {
      if (!settings[rules.MASTER_KEY]) {
        return 'Paused because Unhook NG is turned off.';
      }
      if (!opt.parent) {
        return '';
      }
      const parentOpt = optionByKey.get(opt.parent);
      const parentLabel = parentOpt ? parentOpt.label : opt.parent;
      if (opt.parentMode === 'requires' && !settings[opt.parent]) {
        return `Requires "${parentLabel}" to be turned on.`;
      }
      if (opt.parentMode === 'subsumedBy' && settings[opt.parent]) {
        return `Already hidden by "${parentLabel}".`;
      }
      return '';
    }

    function renderOptionList() {
      const fragment = doc.createDocumentFragment();
      for (const opt of rules.OPTIONS) {
        if (opt.section) {
          const heading = doc.createElement('div');
          heading.className = 'section-title';
          heading.textContent = opt.section;
          fragment.appendChild(heading);
        }

        const label = doc.createElement('label');
        label.className = opt.parent ? 'option sub' : 'option';

        const checkbox = doc.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.id = opt.key;

        const text = doc.createElement('span');
        text.textContent = opt.label;

        label.appendChild(checkbox);
        label.appendChild(text);
        fragment.appendChild(label);
        rowByKey.set(opt.key, { label, checkbox, opt });
      }
      optionsContainer.appendChild(fragment);
    }

    function renderState(settings) {
      currentSettings = settings;
      masterCheckbox.checked = Boolean(settings[rules.MASTER_KEY]);

      for (const { label, checkbox, opt } of rowByKey.values()) {
        checkbox.checked = Boolean(settings[opt.key]);
        const disabled = rules.isOptionDisabledInUi(settings, opt);
        checkbox.disabled = disabled;
        label.classList.toggle('is-disabled', disabled);
        label.title = disabled ? buildDisabledReason(settings, opt) : (opt.hint || '');
      }
    }

    async function loadSettings() {
      try {
        const raw = await browserAPI.storage.local.get(rules.getOptionKeys());
        clearError();
        renderState(rules.normalizeSettings(raw));
      } catch (err) {
        console.error(`${LOG_PREFIX} Failed to read settings:`, err);
        showError('Could not load saved settings.');
      }
    }

    async function handleToggleChange(event) {
      const target = event.target;
      if (!target || target.type !== 'checkbox') return;

      const key = target.id;
      if (!rules.isKnownKey(key)) {
        showError(`Ignored unknown setting: ${key}`);
        return;
      }

      const nextSettings = { ...currentSettings, [key]: Boolean(target.checked) };
      renderState(nextSettings);

      try {
        await browserAPI.storage.local.set({ [key]: nextSettings[key] });
        clearError();
      } catch (err) {
        console.error(`${LOG_PREFIX} Failed to save "${key}":`, err);
        showError(`Could not save "${key}".`);
        await loadSettings();
      }
    }

    async function handleReset() {
      const defaults = { ...rules.DEFAULTS };
      try {
        await browserAPI.storage.local.set(defaults);
        clearError();
        renderState(defaults);
      } catch (err) {
        console.error(`${LOG_PREFIX} Failed to reset defaults:`, err);
        showError('Could not reset settings to defaults.');
      }
    }

    function start() {
      renderOptionList();
      loadSettings();

      doc.addEventListener('change', handleToggleChange);
      resetButton.addEventListener('click', handleReset);

      browserAPI.storage.onChanged.addListener((_changes, areaName) => {
        if (areaName === 'local') {
          loadSettings();
        }
      });
    }

    return { start };
  }

  const rules = globalThis.UnhookNG;
  if (!rules) {
    const status = document.getElementById('status');
    if (status) {
      status.textContent = 'Extension failed to load rules.js.';
      status.hidden = false;
    }
    console.error(`${LOG_PREFIX} rules.js must load before popup.js.`);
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
