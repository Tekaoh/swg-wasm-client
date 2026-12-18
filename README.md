# SWG WebAssembly client

Run the SWG Source game client in a desktop browser. A WebAssembly worker runs the C++ game loop, WebGL 2 renders the world on the player's GPU, and Web Audio plays the sound. The host serves the client and assets and forwards game packets to a local SWG server. Each tab has its own client. There is no per-player video stream.

**Want to play on a friend's server?** Ask the host for their player URL. Open it in a current 64-bit desktop browser with hardware acceleration. Only the host needs to build this project. The first visit downloads the game module and initial assets.

**Want to host your own player?** This repository contains the browser port, native adapters, build tools and network bridge. Supply your own compatible client source and game installation. Game archives, original executables, compiled client bundles, accounts and the game server are separate.

## Build and run

The tested host is x86-64 Linux with Docker Engine, Git, Bash, Python 3.10+, Node.js 24 with npm, FFmpeg with Bink decoding, VP9 and Opus, and Brave or Chromium for browser tests. See the [build guide](docs/build.md) for the exact inputs, tool checks and troubleshooting.

1. Clone this repository. Keep the [matching client-tools checkout](https://github.com/SWG-Source/client-tools/tree/cb613733d570ae65aeb98a237505d423bcbafa2e) and your SWG Source game installation outside it.
2. Replace the two input paths below. The setup command creates local links. It leaves the original installation alone.
3. Run the build and start the player.

```bash
git clone https://github.com/Tekaoh/swg-wasm-client.git
cd swg-wasm-client
npm ci --ignore-scripts
npm run configure -- /path/to/client-tools /path/to/SWG
npm run check
npm run build
npm start
```

Open [the local player](http://127.0.0.1:8910/wasm). You can test through the login screen without a running galaxy. Signing in requires a compatible game server on the host. Use the account policy of that server.

For another computer on your network, follow [LAN and HTTPS setup](docs/hosting.md). Keep game data and the relay on a trusted network. The standalone host has no web authentication. **Do not expose it directly to the internet.**

## Controls

| Control | Action |
| --- | --- |
| Click the game, then **WASD** | Focus and move |
| **Alt** | Switch between cursor and camera |
| **Shift + F8** | Capture or release the mouse |
| Top-right corner | Show the toolbar. During capture, hold the game cursor there for about one second to release. Press **Alt** first in camera mode. |
| **Fullscreen** in the toolbar | Enter player fullscreen and request keyboard access for Escape |
| **Game Esc** | Send Escape directly to the game |
| Resolution picker | Render at 540p, 720p, 1080p or 1440p |

When the toolbar says **Tap Esc for the game**, tap Esc for menus and hold Esc to leave fullscreen. For Brave on a LAN, use HTTPS and follow the [site-specific Keyboard setting](docs/hosting.md#escape-in-brave). The optional extra Esc key is off by default. Backtick and tilde pass through to the game.

Log out in-game before closing or refreshing a tab. Browser preferences are local to each origin. Changing between HTTP and HTTPS also changes the browser storage used for preferences.

## How it fits together

| Component | Responsibility |
| --- | --- |
| [Build tools](tools/prepare.py) | Read the Windows project definitions, apply compatibility changes in a scratch tree, compile and package the client |
| [Native adapters](src/) and [graphics device](native/) | Map Windows services, input, file reads and Direct3D commands into the browser |
| [Worker](web/worker.js) and [renderer](web/renderer.js) | Run the game, load assets on demand and submit WebGL 2 draws |
| [Host](bridge/) | Serve the player and game data, check the request origin and forward packets through a fixed set of local UDP ports |

This is an experimental, unofficial port. Lighting, sound, first-load time and browser shortcuts can differ from the Windows client. Embedded voice chat, the trading card game, head tracking, force feedback and native recording are unavailable. See [testing and limitations](docs/build.md#testing) before relying on a new build.

## Sharing and contributions

Run `npm test` to exercise the browser controls, renderer, storage, publication logic and host without game files. See the [build guide](docs/build.md) for the full test suite.

Share the repository link or source patches. Keep client checkouts, assets, generated packages, credentials, certificates and player information private. Use only software and game data you are authorized to use. This project is independent of the game’s publishers and the [SWG Source project](https://github.com/SWG-Source/client-tools).
