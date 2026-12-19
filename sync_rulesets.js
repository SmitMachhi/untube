/*
 * Unhook NG — sync_rulesets.js
 *
 * MV3 background service worker (Chrome/Brave) / background script (Firefox).
 * Seeds missing default settings on install without overwriting existing user
 * choices, and keeps the declarativeNetRequest redirect ruleset aligned with
 * the effective `redirectToSubscriptions` state.
 *
 * Honest limits:
 * - Only manages the `redirectToSubscriptions` static ruleset.
 * - Client-side SPA clicks on YouTube are handled by `unhook.js`.
 */
if (typeof globalThis.UnhookNG === 'undefined' && typeof importScripts === 'function') {
  importScripts('rules.js');
}

(() => {
  'use strict';

  const RULESET_ID = 'redirectToSubscriptions';
  const REDIRECT_DEPS = ['enabled', 'hideHomeFeed', 'redirectToSubscriptions'];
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

  async function syncRedirectRuleset(browserAPI, rules) {
    try {
      const raw = await browserAPI.storage.local.get(REDIRECT_DEPS);
      const settings = rules.normalizeSettings(raw);
      const shouldEnable = rules.isEffective(settings, 'redirectToSubscriptions');

      await browserAPI.declarativeNetRequest.updateEnabledRulesets(
        shouldEnable
          ? { enableRulesetIds: [RULESET_ID] }
          : { disableRulesetIds: [RULESET_ID] }
      );
    } catch (err) {
      console.error(`${LOG_PREFIX} Failed to sync redirect ruleset:`, err);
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

  browserAPI.runtime.onInstalled.addListener(() => {
    seedMissingDefaults(browserAPI, rules).then(() => {
      syncRedirectRuleset(browserAPI, rules);
    });
  });

  browserAPI.runtime.onStartup.addListener(() => {
    syncRedirectRuleset(browserAPI, rules);
  });

  browserAPI.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local') return;
    if (
      changes[rules.MASTER_KEY] ||
      changes.hideHomeFeed ||
      changes.redirectToSubscriptions
    ) {
      syncRedirectRuleset(browserAPI, rules);
    }
  });
})();
