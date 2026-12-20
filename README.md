# Untube

Untube hides YouTube distractions and cuts tab memory on desktop, mobile (`m.youtube.com`), and YouTube embeds. It also adds one-click video screenshots and bulk Watch Later cleanup.

![Untube before and after demo](screenshots/untube-demo.gif)

## Install

On Chrome, Brave, or Edge:

1. Download `untube-v1.0.0.zip` from the [latest release](https://github.com/SmitMachhi/untube/releases/latest) and unzip it.
2. Open `chrome://extensions` (or `brave://extensions`).
3. Turn on Developer mode.
4. Click `Load unpacked` and pick the unzipped folder.

On Firefox, open `about:debugging#/runtime/this-firefox` and load `manifest.json` as a temporary add-on.

## Popup

![Untube popup overview](screenshots/popup-overview.png)

![Untube popup presets, search, and timed pause](screenshots/popup-controls.png)

The popup opens to six quick switches for Home feed, Shorts, video sidebar, comments, autoplay, and extra speed. You can open `Page clutter` or `Speed & video`, or just start typing to search all 45 switches. Every switch shows a short tooltip when you hover over it.

You can pause Untube from the power icon or by pressing `Alt+Shift+U`. While Untube is paused, the toolbar icon dims and you can set a `10m`, `30m`, or `1h` timer to turn it back on automatically. If you turn a removed section back on while a YouTube tab is open, a `Reload tab` button appears inside the popup.

- `Clean` is the default mode. It hides feeds, topic pills, Ask YouTube & AI, Shorts, mixes, merch, tickets, autoplay, info cards, and extra search shelves. Comments and 4K playback stay on.
- `Focus` also hides the video sidebar, comments, title and description, the notification bell, and subscriptions.
- `Fastest` turns on all extra speed switches for the lightest browsing experience.

## Screenshots

![Untube camera icon in YouTube player controls](screenshots/player-screenshot.png)

Untube adds a camera icon to the YouTube player bar on desktop and embeds. You can click the icon or press `Shift+S` to save a full-resolution PNG named with the video title and timestamp.

## Watch Later

![Untube Watch Later save and cleanup tools](screenshots/watch-later.png)

Public playlists show a `Save all to Watch Later` button. Your Watch Later page shows a `Clear Watch Later` menu with 7 cleanup options (watched `≥80%`, short `<5m`, long `>30m`, keep newest N, unavailable, keyword or channel filter, or all videos).

## Speed

Most YouTube declutter extensions only hide clutter visually while YouTube keeps running heavy background work. Untube hides the clutter and frees up that wasted memory, without breaking playback when YouTube updates.

These numbers compare stock YouTube against Untube v1.0.0 defaults on desktop `www.youtube.com`.

| Metric | Stock YouTube | Untube | Change |
| --- | --- | --- | --- |
| Video page memory | `103.0 MB` | `82.1 MB` | `-20%` |
| Memory after going back home | `92.0 MB` | `67.5 MB` | `-27%` |
| Leftover hidden pages | `2` | `0` | `-100%` |
| Hover preview data | `1,810 KB` | `0 KB` | `-100%` |

## Speed defaults

| Switch | What it does |
| --- | --- |
| `Block tracking` | Blocks YouTube tracking requests and strips tracking tags from links while keeping watch history working. |
| `Hide loading placeholders` | Removes grey loading boxes and skeleton grids. |
| `Turn off video glow` | Turns off the glowing background light behind the video player. |
| `Stop hover previews` | Stops videos from auto-playing when you hover over a thumbnail. |
| `Free unused memory` | Frees memory from hidden sections and old pages without touching your playing video. |
| `Sleep background tabs` | Lets inactive YouTube tabs go to sleep after 15 seconds to save RAM. |

## Extra speed

These switches are off by default.

| Switch | What it does |
| --- | --- |
| `Cap quality at 720p` | Starts videos at 720p without overriding a lower quality you pick. |
| `Videos only in search` | Shows only videos in search results unless you pick another filter. |
| `Lighter video codec` | Uses a lighter video format so older laptops run cooler and use less CPU. |
| `Smaller thumbnails` | Loads smaller, faster-loading thumbnails. |
| `Instant menus` | Turns off UI animations and fade effects. |
| `Hide channel photos` | Hides channel profile pictures so pages load fewer images. |
| `Use system fonts` | Uses your device's built-in fonts instead of downloading extra fonts. |
| `Skip Cast & miniplayer` | Skips loading Cast, miniplayer, and endscreen extras you may not use. |

## Good to know

Untube works on `www.youtube.com`, `m.youtube.com`, and YouTube embeds. If you turn comments or up-next videos back on while `Free unused memory` is enabled, reload the tab to bring them back. Your settings stay private on your device with no account and no tracking.

## License

Untube is licensed under GPL-3.0 ([LICENSE](LICENSE)) and started from [Unhook NG](https://github.com/TheArchons/unhookng).
