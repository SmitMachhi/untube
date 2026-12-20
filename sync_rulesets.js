/*
 * Untube — sync_rulesets.js
 *
 * MV3 background service worker (Chrome/Brave) / background script (Firefox).
 * Seeds missing default settings on install without overwriting existing user
 * choices, keeps dynamic declarativeNetRequest rules aligned with
 * `Untube.buildNetworkRules(settings)`, dims the toolbar icon while paused,
 * manages auto-resume alarms, and handles the Alt+Shift+U shortcut.
 *
 * Honest limits:
 * - Client-side SPA clicks/navigation on YouTube are handled by `untube.js`.
 * - Dynamic rule updates are serialized so concurrent changes never collide.
 */
if (typeof globalThis.Untube === 'undefined' && typeof importScripts === 'function') {
  importScripts('rules.js');
}

(() => {
  'use strict';

  const LOG_PREFIX = '[Untube]';
  const RESUME_AT_KEY = 'resumeAt';
  const RESUME_ALARM = 'untube-auto-resume';
  const ACTIVE_ICONS = Object.freeze({
    16: 'icons/untube_16.png',
    32: 'icons/untube.png',
    128: 'icons/untube_128.png',
  });
  const PAUSED_ICONS = Object.freeze({
    16: 'icons/untube_paused_16.png',
    32: 'icons/untube_paused.png',
    128: 'icons/untube_paused_128.png',
  });

  async function seedMissingDefaults(browserAPI, rules) {
    try {
      const keys = rules.getOptionKeys();
      const stored = await browserAPI.storage.local.get(keys);
      const missing = {};
      let hasMissing = false;

      for (const key of keys) {
        if (typeof stored[key] !== 'boolean') {
          missing[key] = rules.DEFAULTS[key];
          hasMissing = true;
        }
      }

      if (hasMissing) {
        await browserAPI.storage.local.set(missing);
      }
    } catch (err) {
      console.error(`${LOG_PREFIX} Failed to seed default settings:`, err);
    }
  }

  async function syncNetworkRules(browserAPI, rules) {
    try {
      const raw = await browserAPI.storage.local.get(rules.NETWORK_OPTION_KEYS);
      const settings = rules.normalizeSettings(raw);
      const addRules = rules.buildNetworkRules(settings);
      const existing = await browserAPI.declarativeNetRequest.getDynamicRules();
      const removeRuleIds = existing.map((rule) => rule.id);

      await browserAPI.declarativeNetRequest.updateDynamicRules({
        removeRuleIds,
        addRules,
      });
    } catch (err) {
      console.error(`${LOG_PREFIX} Failed to sync network rules:`, err);
    }
  }

  async function syncActionBadgeAndAlarm(browserAPI, rules) {
    try {
      const stored = await browserAPI.storage.local.get([rules.MASTER_KEY, RESUME_AT_KEY]);
      const enabled = typeof stored[rules.MASTER_KEY] === 'boolean'
        ? stored[rules.MASTER_KEY]
        : rules.DEFAULTS[rules.MASTER_KEY];
      const resumeAt = typeof stored[RESUME_AT_KEY] === 'number' && Number.isFinite(stored[RESUME_AT_KEY])
        ? stored[RESUME_AT_KEY]
        : null;

      if (!enabled && resumeAt !== null && resumeAt <= Date.now()) {
        await browserAPI.storage.local.set({ [rules.MASTER_KEY]: true, [RESUME_AT_KEY]: null });
        return;
      }

      if (browserAPI.action) {
        if (typeof browserAPI.action.setIcon === 'function') {
          await browserAPI.action.setIcon({ path: enabled ? ACTIVE_ICONS : PAUSED_ICONS });
        }
        if (typeof browserAPI.action.setTitle === 'function') {
          let title = 'Untube';
          if (!enabled) {
            if (resumeAt !== null && resumeAt > Date.now()) {
              const mins = Math.max(1, Math.ceil((resumeAt - Date.now()) / 60000));
              title = `Untube (resumes in ${mins}m)`;
            } else {
              title = 'Untube (paused)';
            }
          }
          await browserAPI.action.setTitle({ title });
        }
      }

      if (browserAPI.alarms) {
        if (!enabled && resumeAt !== null && resumeAt > Date.now()) {
          browserAPI.alarms.create(RESUME_ALARM, { when: resumeAt });
        } else {
          await browserAPI.alarms.clear(RESUME_ALARM);
        }
      }
    } catch (err) {
      console.error(`${LOG_PREFIX} Failed to sync icon/alarm:`, err);
    }
  }

  const rules = globalThis.Untube;
  if (!rules) {
    console.error(`${LOG_PREFIX} rules.js must load before sync_rulesets.js.`);
    return;
  }

  let browserAPI;
  try {
    browserAPI = rules.getBrowserApi(globalThis);
  } catch (err) {
    console.error(`${LOG_PREFIX}`, err);
    return;
  }

  let syncQueue = Promise.resolve();
  function enqueueSync() {
    syncQueue = syncQueue
      .then(() => syncNetworkRules(browserAPI, rules))
      .catch((err) => {
        console.error(`${LOG_PREFIX} Network rule queue error:`, err);
      });
    return syncQueue;
  }

  browserAPI.runtime.onInstalled.addListener(() => {
    seedMissingDefaults(browserAPI, rules)
      .then(() => enqueueSync())
      .then(() => syncActionBadgeAndAlarm(browserAPI, rules));
  });

  browserAPI.runtime.onStartup.addListener(() => {
    enqueueSync();
    syncActionBadgeAndAlarm(browserAPI, rules);
  });

  browserAPI.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local') return;
    if (rules.NETWORK_OPTION_KEYS.some((key) => Object.prototype.hasOwnProperty.call(changes, key))) {
      enqueueSync();
    }
    if (
      Object.prototype.hasOwnProperty.call(changes, rules.MASTER_KEY) ||
      Object.prototype.hasOwnProperty.call(changes, RESUME_AT_KEY)
    ) {
      syncActionBadgeAndAlarm(browserAPI, rules);
    }
  });

  if (browserAPI.alarms && browserAPI.alarms.onAlarm) {
    browserAPI.alarms.onAlarm.addListener((alarm) => {
      if (alarm && alarm.name === RESUME_ALARM) {
        browserAPI.storage.local.set({ [rules.MASTER_KEY]: true, [RESUME_AT_KEY]: null });
      }
    });
  }

  if (browserAPI.commands && browserAPI.commands.onCommand) {
    browserAPI.commands.onCommand.addListener(async (command) => {
      if (command !== 'toggle-untube') return;
      try {
        const stored = await browserAPI.storage.local.get([rules.MASTER_KEY]);
        const current = typeof stored[rules.MASTER_KEY] === 'boolean'
          ? stored[rules.MASTER_KEY]
          : rules.DEFAULTS[rules.MASTER_KEY];
        await browserAPI.storage.local.set({ [rules.MASTER_KEY]: !current, [RESUME_AT_KEY]: null });
      } catch (err) {
        console.error(`${LOG_PREFIX} Failed to toggle Untube via shortcut:`, err);
      }
    });
  }
})();
