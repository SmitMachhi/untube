# Unhook NG

A minimal, zero-dependency browser extension (MV3) that hides YouTube distractions with one master toggle and clear defaults.

## Architecture

- `rules.js` — single source of truth for all options, defaults, validation, effective-state rules, redirect paths, and CSS generation (pure, no DOM or storage access).
- `unhook.js` — `document_start` content script that mounts a single `<style id="unhook-ng-styles">` tag and handles client-side redirects to Subscriptions.
- `sync_rulesets.js` — background worker that seeds missing defaults on install and toggles the `redirectToSubscriptions` declarativeNetRequest ruleset only when its effective state changes.
- `popup.html` / `popup.js` — popup UI rendered directly from `rules.js` with a master On/Off switch, parent/child disable states, error banner, and Reset defaults button.

## Default behavior

On first install, Unhook NG turns on with sensible defaults:

- **Enabled:** Hide Home Feed, Hide Recommended, Hide End Screen Cards, Hide Shorts, Hide Mixes, Hide Merch, Hide Event Tickets, Hide Explore, Hide More from YouTube.
- **Disabled:** Redirect To Subscriptions, Video Sidebar, Live Chat, Playlist, Fundraiser, Comments, Profile Photos, Video Info, Buttons Bar, Channel, Description, Top Header, Notifications, Subscriptions.

Existing boolean settings from v1.6 are preserved verbatim on upgrade.

## Load locally

**Chrome / Brave / Edge:**
1. Open `chrome://extensions` (or `brave://extensions`).
2. Turn on **Developer mode**.
3. Click **Load unpacked** and select this folder.

**Firefox:**
1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on...** and select `manifest.json`.

## Packaging

Run `sh release.sh` to build `unhook.zip` from an explicit file allow-list (requires `zip`).

## Known limits

- Supports desktop `https://www.youtube.com` only. Does not run on `m.youtube.com` or embedded YouTube iframes.
- Only hides rendered DOM and redirects matching routes; it does not block YouTube from fetching feed data in the background.
- Selectors rely on YouTube's public DOM structure and URL routes, which YouTube can change without notice.
- Settings are stored locally in `storage.local` (no account, no server, no cross-device sync).
- The `Hide Shorts` rule still includes two English text-based fallbacks (`title="Shorts"` and `tab-title="Shorts"`) alongside language-independent `/shorts/` `href` selectors.
