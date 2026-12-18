# Hosting a player

## Game server

Use an existing, compatible SWG Source server. Put the Node host on the same machine as the game services, or publish the corresponding game container ports to that machine's loopback interface.

The browser opens one WebSocket to `/wasm/udp` on the player origin. The [relay](../bridge/relay.mjs) connects only to `127.0.0.1` on UDP ports **44453, 44462, 44463 and 44464**. The [browser transport](../web/udp.js) uses the same list. The relay keeps per-tab socket state. Each browser runs the game loop and renders locally.

The player host has no web password or account management. Your galaxy controls account access. People who can reach this service can request data from the installed game archives and send game traffic to the relay. Keep access restricted to a trusted LAN. Do not forward this port on a public router, publish the generated files, or use GitHub Pages as the game host.

## First local test

After [building](build.md), run these commands in separate terminals.

```bash
npm start
```

```bash
curl -fsS http://127.0.0.1:8910/wasm/status
npm run test:browser
```

The status response includes the archive count, client, renderer and number of connected tabs. A tab at the login screen counts as connected. The smoke test does not sign in. Stop the server with **Ctrl+C**.

## Play over the LAN

Bind to a specific private IPv4 address on the host and identify the trusted subnet containing it. For example, if the host is `10.20.30.40` and the desktop is on `10.20.30.0/24`, run the following on the host.

```bash
SWG_BIND=10.20.30.40 SWG_LAN_CIDR=10.20.30.0/24 PORT=8910 npm start
```

Open `http://10.20.30.40:8910/wasm` on the desktop. Replace both example addresses with your network values. Use the **exact address and port printed on startup**. The host checks the HTTP Host header, the connecting address and the WebSocket origin. Restrict the firewall to the same trusted clients.

HTTP is unencrypted. For HTTPS, provide a certificate valid for the configured IP and its key. Keep the private key outside the repository. The following command starts an HTTPS-only server on the same port after you stop the HTTP process.

```bash
SWG_BIND=10.20.30.40 SWG_LAN_CIDR=10.20.30.0/24 PORT=8910 \
SWG_TLS_CERT=/path/to/server.crt SWG_TLS_KEY=/path/to/server.key npm start
```

Open `https://10.20.30.40:8910/wasm`. Use a certificate your desktops trust. If you use a private certificate, verify its SHA-256 fingerprint with the host through a trusted channel. Never send the private key to players.

## Escape in Brave

Over LAN HTTP the browser can reserve Escape for leaving fullscreen and releasing the pointer. To let the game use Escape, use the HTTPS player. The loopback address also works for local testing.

1. Log out of the game first. Changing Brave Shields reloads the tab. Wait for the player’s login screen.
2. Click the lion icon in Brave. Open **Advanced options** and click the arrow next to **Block fingerprinting**.
3. Turn off **Keyboard** for this site only. Leave the other protections enabled. If the entry is missing, enter and leave player fullscreen once and check again.
4. After reload, use the player's **Fullscreen** button and allow keyboard access if prompted. Look for **Tap Esc for the game**. F11 by itself does not request keyboard access.

If the browser keeps Escape, the toolbar has **Game Esc** and an optional **F8** shortcut. Use **Shift + F8** to release the mouse. You can also hold the in-game pointer in the top-right corner for about a second. If the camera is steering, press **Alt** first.

## Running a stable build

`npm start` serves the latest candidate under `cache/candidate/`. Stop it before rebuilding. To keep a stable copy while developing, install the candidate in `out/` and start that copy instead. These operations use local files. They never upload game data to GitHub.

```bash
python3 -B tools/publish.py --check
python3 -B tools/publish.py --offline
npm run start:release
```

Use `--offline` only while the host is stopped. The stable host accepts the same environment variables as the preview. For an update while running, close all player tabs and use `python3 -B tools/publish.py`. Set `SWG_LAN_URL` to the actual origin without `/wasm` if it differs from `http://127.0.0.1:8910`. The update checks `/wasm/status` before and after staging. Stop and restart the host when changing server code or the installed game archives.

The installer keeps the prior release in a named `cache/rollback-*` directory. To restore it with the server stopped, pass the exact saved directory to `python3 -B tools/publish.py --offline --rollback cache/rollback-XXXXXXXX`.

For an update limited to `web/index.html`, `web/style.css`, `web/client.js` and `web/keys.js`, `--controls-only` checks that all other runtime files are identical before swapping the releases. Existing tabs receive the new controls on the next load.
