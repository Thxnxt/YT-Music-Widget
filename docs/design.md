# YouTube Music Desktop Widget — Design

Date: 2026-11-28

## Intent and why
The user listens to YouTube Music in the Opera browser on Windows 10 and wants a small, good-looking "now playing" card on their own desktop, styled like the reference image they sent. It is for personal use, for the look and for glanceable info.

The reference image is saved next to this document as `reference.png`; the builder must look at it and match its proportions, glass opacity, blur, bar shapes and type weights as closely as practical. Measured layout, wide dark bar (~540 x 80 px in the image): left square cover thumbnail (~80 px); middle rounded panel with a blurred, red-tinted copy of the cover as background, bold white title ("Love Me") over a lighter artist line ("JMSN"); right rounded dark-glass panel with elapsed time (00:12) at left, five vertical equalizer bars in the center, total time (04:33) at right, and a thin full-width white progress bar underneath. A faint wide cover blur shows behind the whole bar.

## Goals
- Always-on-top, frameless, transparent widget on the desktop showing the current track: cover art, title, artist, elapsed/total time, progress bar, animated equalizer bars.
- Visual style follows the reference image.
- User can pick the screen corner (top-left, top-right, bottom-left, bottom-right); the choice is remembered between launches.
- User can show or hide the widget on demand.
- Track data comes only from the YouTube Music tab, via an Opera extension, so videos in other tabs never appear.

## Non-goals
- No playback controls (play/pause/skip) in v1.
- No library, search, playlist or lyrics features.
- No macOS/Linux support in v1.
- No reading from Windows' media session (SMTC) in v1.

## Anti-goals (failure even if it technically works)
- Showing a track from any source other than the YouTube Music tab.
- Widget steals focus, blocks clicks on windows beneath it, or shows up in the taskbar/Alt-Tab.
- Progress bar visibly jumping or freezing between updates.
- Any other program or web page being able to feed fake data into the widget or reach it from outside this computer.

## Constraints
- Windows 10, Opera (Chromium-based, loads extensions from `opera://extensions` in developer mode), site music.youtube.com.
- No official YouTube Music API; the source of truth is the player on the page.
- Development machine is Linux: the Electron widget and the extension can be developed and exercised with mock data there, but running in the user's real Opera on Windows needs the user to try it and report back.

## Approaches considered
- **A. Electron reading Windows SMTC directly.** Simplest install, but cannot tell YouTube Music apart from other Opera media, so it breaks the anti-goal about foreign tracks.
- **B. Opera extension plus Electron widget over a local WebSocket (chosen).** Exact data from the YouTube Music tab only. Trade-off: two pieces to install, the extension is loaded unpacked in developer mode, the widget app must be running to receive data.
- **C. Tauri/Rust.** Lighter, but needs the Rust toolchain and is harder to deliver without testing on Windows. Rejected.

## Decided with the user
- Approach B in v1: the Opera extension ships with the first version (the user chose this over accepting stray tracks or guessing from metadata).
- Corner choice and show/hide exist.
- Electron for the widget (the user accepted it when choosing between approaches).

## My calls (proposals, not agreed)
- The extension is the only data source in v1. The earlier SMTC idea is dropped from v1, since the extension is more accurate and gets rid of the native-module build that cannot be tested on Linux. The data layer should still be a pluggable "source" so SMTC or another source can be added later.
- Extension talks to the widget over a WebSocket on 127.0.0.1 only (never all interfaces), on a fixed default port; the widget validates every message shape and ignores anything malformed. The widget should accept connections only from the extension, for example by checking the origin of the connection and/or a shared token the user pastes once; builder to choose and note it.
- Extension reads title, artist, cover URL, current time, duration and play state from the page, and sends a message on change plus a light heartbeat; the widget interpolates elapsed time between messages.
- Corner picker and show/hide live in the system-tray menu, plus a global hotkey to toggle visibility (default Ctrl+Alt+M).
- A fixed margin (about 24 px) from the screen edge on the primary display, respecting the taskbar's work area.
- Widget is click-through by default.
- Settings (corner, visible) saved in a small JSON file in the app-data folder.
- When nothing is playing or the extension is not connected, the widget hides itself (builder may choose a dim idle state instead and note it).
- Blurred cover as panel background with a dark overlay; no color extraction in v1.
- Portable Windows build of the widget is enough for v1; the extension is loaded unpacked, with a short install guide.

## Left to the builder
- How the extension reads the player on music.youtube.com and keeps the connection alive across Opera's extension background lifecycle (for example content script versus service worker, and any page-policy limits on connecting out).
- Exact message format, port, reconnect behavior and how the token or origin check works.
- Exact dimensions, font loading, animation details.
- Packaging details and the install guide for the extension.
