# Untube

A minimal, zero-dependency browser extension (MV3) that declutters YouTube and cuts wasted RAM, DOM bloat, tracking beacons, and GPU overhead — without monkey-patching YouTube's JavaScript or JSON.

## Architecture

- `rules.js` — single source of truth for all options, defaults, validation, effective-state rules, redirect paths, DOM prune selectors, CSS rules, and dynamic `declarativeNetRequest` (DNR) rules (pure, no DOM or storage access).
- `untube.js` — `document_start` content script that mounts `<style id="untube-styles">`, sets native Ambient Mode OFF via `PREF.f7`, optionally caps startup quality at 720p, runs a debounced `MutationObserver` to prune hidden heavy DOM & inactive SPA pages, syncs flags to `page_hooks.js`, and handles fast SPA redirects.
- `page_hooks.js` — lightweight `MAIN`-world script (zero `fetch`/`XHR`/JSON patches) that blocks hover preview events on feed/search cards, closes idle IndexedDB handles after 15s in background tabs, and provides the opt-in AV1→VP9 codec gate.
- `sync_rulesets.js` — background worker that seeds missing defaults on install and atomically syncs dynamic DNR rules whenever a network-affecting setting changes.
- `popup.html` / `popup.js` — popup UI rendered directly from `rules.js` with a master On/Off switch, **Distractions / Performance / Turbo** sections, parent/child disable states, error banner, and Reset defaults button.

## Default behavior (v1.0.0)

Designed so everything works cleanly on day 1 for public users (no broken Chromecast, fonts, 4K, or search channels/playlists until you opt in):

- **Distractions (ON by default):** Hide Home Feed, Hide Category Chips, Hide Ask YouTube & AI, Hide Recommended, Hide End Screen Cards, Hide Shorts, Hide Mixes, Hide Merch, Hide Event Tickets, Hide Create Button, Hide Voice Search, Hide Explore, Hide More from YouTube.
- **Performance (ON by default — safe speed stack):**
  - **Block Telemetry & Beacons:** uBO-safe DNR set (`log_event`, `/api/stats/atr`, `ptracking`, `pcs/activeview`, `attribution_link`, plus strips `pp`/`si`/`is` tracking query params). Never blocks `/api/stats/watchtime`, `/api/stats/playback`, `/api/stats/qoe`, or `generate_204`.
  - **Hide Skeletons & Ghosts:** hides loading skeleton placeholders and ghost grids.
  - **Disable Ambient Mode (GPU):** hides `#cinematics` and sets native `PREF.f7` bit `0x40` so canvases are never created.
  - **Disable Hover Video Previews:** disables hover preview containers/overlays, stops card hover events in `page_hooks.js` so YouTube doesn't spin up hover `videoplayback` streams, and blocks `i.ytimg.com/an_webp/`.
  - **Prune Hidden DOM & SPA Leak:** removes hidden heavy elements (`#related` cards, comment threads, skeletons, `#cinematics canvas`, `ytd-video-preview`) and cleans inactive hidden SPA pages in `ytd-page-manager` (never touches an active playing video or miniplayer).
  - **Free Background Tab Memory:** closes idle IndexedDB connections 15s after a tab goes hidden so Chrome/Brave can freeze background tabs.
- **Turbo (OFF by default — opt-in power toggles):**
  - **Block Google Fonts:** uses system fonts (`-330 to -430 KB`, `-8 MB` heap). Keeps `fonts.gstatic.com/s/i/*` UI icons untouched.
  - **Block Cast & Extra Player JS:** blocks Cast, remote, offline, annotations, endscreen, miniplayer, and Lottie scripts (`-230 to -300 KB`). Disables Chromecast & miniplayer.
  - **Lightweight Thumbnails (320p):** rewrites high-res thumbnails to `mqdefault.jpg` (`-90 to -180 KB` per page).
  - **Cap Video Quality at 720p:** sets startup `localStorage['yt-player-quality']` to 720p without overriding manual lower choices.
  - **Block AV1 Codec (Use VP9):** forces VP9 on older GPUs lacking AV1 hardware decode while keeping 4K.
  - **Disable UI Animations:** sets non-player UI transitions and animations to `0s` without touching `will-change`.
  - **Block Channel Avatars:** blocks `yt3.ggpht.com` avatar images (`-30 to -91 KB`, `-10 to -20` requests per page).
  - **Search: Videos Only:** adds `&sp=EgIQAQ==` to `/results?search_query=...` when no custom `sp=` filter is set (hides channels & playlists in search).

Existing boolean settings from earlier versions are preserved verbatim on upgrade.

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
- Does NOT intercept `window.fetch` or prune `ytInitialData`, so YouTube updates won't break playback.
- Re-enabling a section while **Prune Hidden DOM & SPA Leak** is active (for example comments or related videos) takes effect after refreshing the page.
- Settings are stored locally in `storage.local` (no account, no server, no cross-device sync).
- The `Hide Shorts` rule still includes two English text-based fallbacks (`title="Shorts"` and `tab-title="Shorts"`) alongside language-independent `/shorts/` `href` selectors.

---

Started as a fork of [Unhook NG](https://github.com/TheArchons/unhookng) (GPL-3.0).
