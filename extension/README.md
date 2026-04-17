# ALREADY — Browser Extension

Chrome Manifest V3 extension that brings ALREADY to every tab.

## Features

- **Side panel** (`Cmd+Shift+A`): pending approvals + recently handled
- **Quick command** (`Cmd+Shift+Space`): ask ALREADY anything from the popup
- **Content scripts**: watches Gmail + Google Calendar to send context signals to the server
- **Desktop notifications**: displays YELLOW-zone actions with inline Approve / Dismiss buttons

## Install (unpacked, dev mode)

1. `chrome://extensions`
2. Toggle **Developer mode** in the top right
3. **Load unpacked** → select `extension/`
4. Pin the ALREADY icon

## Requirements

- Local ALREADY server running at `http://localhost:3001`
- For production, edit `API_BASE` in `background.js` and `sidepanel.js`

## Icons

The manifest references `icons/icon-16.png`, `icon-48.png`, `icon-128.png`.
Drop any PNGs at those paths. Any 3 square PNGs work — the gradient "A" from
the app logo is the intended artwork.
