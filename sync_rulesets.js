/*
 * Unhook NG — sync_rulesets.js
 *
 * MV3 background service worker (Chrome/Brave) / background script (Firefox).
 * Seeds missing default settings on install without overwriting existing user
 * choices, and keeps dynamic declarativeNetRequest rules aligned with
 * `UnhookNG.buildNetworkRules(settings)`.
 *
 * Honest limits:
 * - Client-side SPA clicks/navigation on YouTube are handled by `unhook.js`.
 * - Dynamic rule updates are serialized so concurrent changes never collide.
 */
if (typeof globalThis.UnhookNG === 'undefined' && typeof importScripts === 'function') {
  importScripts('rules.js');
}

(() => {
  'use strict';

  const LOG_PREFIX = '[Unhook NG]';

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

  const rules = globalThis.UnhookNG;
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
    seedMissingDefaults(browserAPI, rules).then(() => enqueueSync());
  });

  browserAPI.runtime.onStartup.addListener(() => {
    enqueueSync();
  });

  browserAPI.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local') return;
    if (rules.NETWORK_OPTION_KEYS.some((key) => Object.prototype.hasOwnProperty.call(changes, key))) {
      enqueueSync();
    }
  });
})();
