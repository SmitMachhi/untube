# Untube

A minimal, zero-dependency browser extension (MV3) that hides YouTube distractions and cuts wasted network traffic, skeletons, and GPU/preview overhead — without monkey-patching YouTube's JavaScript or JSON.

## Architecture

- `rules.js` — single source of truth for all options, defaults, validation, effective-state rules, redirect paths, CSS generation, and dynamic `declarativeNetRequest` (DNR) rules (pure, no DOM or storage access).
- `untube.js` — `document_start` content script that mounts a single `<style id="untube-styles">` tag and handles client-side redirects (plus optional Videos-only search filtering).
- `sync_rulesets.js` — background worker that seeds missing defaults on install and atomically syncs dynamic DNR rules whenever a network-affecting setting changes.
- `popup.html` / `popup.js` — popup UI rendered directly from `rules.js` with a master On/Off switch, Distractions / Performance sections, parent/child disable states, error banner, and Reset defaults button.

## 4-layer performance stack

Designed to stay working across YouTube updates for 1+ years (zero `window.fetch` patches, zero internal JSON pruning):

1. **Optional server-side search filter (`Search: Videos Only`, OFF by default):** adds `&sp=EgIQAQ==` to `/results?search_query=...` when no custom `sp=` filter is set. Left OFF by default so channels and playlists stay visible in search results.
2. **Browser network-layer blocking (dynamic DNR):** blocks telemetry/QoE beacons (`log_event`, `/api/stats/qoe`, `/api/stats/atr`, `ptracking`, `pcs/activeview`, `generate_204`), animated WebP hover previews (`i.ytimg.com/an_webp/`), and API polling tied to hidden features (`live_chat`, `reel`, `notification`, `youchat`). Watch history endpoints (`/api/stats/watchtime`, `/api/stats/playback`) are never blocked.
3. **Skeleton, lazy-loader & GPU killers:** hides `#home-page-skeleton`, `#watch-page-skeleton`, `ytd-ghost-grid-renderer`, Ambient Mode blur canvas (`#cinematics`), `ytd-video-preview`, and `ytd-continuation-item-renderer` inside hidden feeds to stop infinite-scroll `IntersectionObserver` fetches.
4. **Instant CSS safety net (`document_start`):** applies `display: none` plus `content-visibility: hidden` / `contain: strict` on heavy hidden containers before first paint.

## Default behavior

- **Enabled (Distractions):** Hide Home Feed, Hide Category Chips, Hide Ask YouTube & AI, Hide Recommended, Hide End Screen Cards, Hide Shorts, Hide Mixes, Hide Merch, Hide Event Tickets, Hide Create Button, Hide Voice Search, Hide Explore, Hide More from YouTube.
- **Enabled (Performance):** Block Telemetry & Beacons, Hide Skeletons & Ghosts, Disable Ambient Mode (GPU), Disable Hover Video Previews.
- **Disabled:** Redirect To Subscriptions, Search: Videos Only (keeps channels & playlists), Video Sidebar, Live Chat, Playlist, Fundraiser, Comments, Profile Photos, Video Info, Buttons Bar, Channel, Description, Top Header, Notifications, Subscriptions.

Existing boolean settings from v1.6/v2.0 are preserved verbatim on upgrade.

## Load locally

**Chrome / Brave / Edge:**
1. Open `chrome://extensions` (or `brave://extensions`).
2. Turn on **Developer mode**.
3. Click **Load unpacked** and select this folder.

**Firefox:**
1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on...** and select `manifest.json`.

## Packaging

Run `sh release.sh` to build `untube.zip` from an explicit file allow-list (requires `zip`).

## Known limits

- Supports desktop `https://www.youtube.com` only. Does not run on `m.youtube.com` or embedded YouTube iframes.
- Does NOT intercept `window.fetch` or strip `ytInitialData`, so the initial ~20 items of a page still arrive in the initial HTML payload; this is an intentional trade-off so YouTube JSON changes cannot break playback.
- Selectors rely on YouTube's public DOM structure and long-lived URL routes, which YouTube can change without notice.
- Settings are stored locally in `storage.local` (no account, no server, no cross-device sync).
- The `Hide Shorts` rule still includes two English text-based fallbacks (`title="Shorts"` and `tab-title="Shorts"`) alongside language-independent `/shorts/` `href` selectors.

---

Started as a fork of [Unhook NG](https://github.com/TheArchons/unhookng) (GPL-3.0).
