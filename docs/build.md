# Building and testing

## Inputs

Use a case-sensitive filesystem on Linux x86-64. Keep the client source, game installation and this port in separate directories. The build reads the original files and prepares a scratch tree under `/tmp`. Keep space free for Docker layers, the scratch tree and generated bundles. On the reference installation the packaged candidate is about 1.1 GiB, in addition to the game data.

| Input | What the build uses |
| --- | --- |
| [SWG Source client-tools](https://github.com/SWG-Source/client-tools/tree/cb613733d570ae65aeb98a237505d423bcbafa2e) | The checkout root with `src/`, Visual C++ projects, libxml and the DirectX SDK files. The tested revision is `cb613733d570ae65aeb98a237505d423bcbafa2e`. |
| SWG Source game installation | The directory containing `client.cfg`, `live.cfg`, `preload.cfg`, `sku0_client.toc` through `sku3_client.toc`, the referenced TREs, `swgsource_3.0.tre`, `disable_wayfar_dearic_snow.tre`, `defaultLights.iff` and loose asset folders |
| Host tools | Docker Engine with a local daemon and BuildKit, Bash, Git, Python 3.10+, Node.js 24, npm, `flock`, `ffmpeg` and `ffprobe`. The FFmpeg build must support Bink video and audio, libvpx-vp9 and libopus. |
| Browser checks | Brave, Chromium or Google Chrome. Set `BROWSER_PATH` to the full executable path if installed elsewhere. |

Use a compatible installation you are authorized to use. A base game directory without the SWG Source data updates will be missing required files. The [configuration check](../tools/configure.py) reports missing inputs before the long compile.

## First build

From the repository root, supply paths to **your** existing directories. Paths containing spaces must be quoted.

```bash
npm ci --ignore-scripts
npm run configure -- "/absolute/path/to/client-tools" "/absolute/path/to/SWG"
npm run check
BUILD_JOBS=6 npm run build
npm start
```

The configuration step creates ignored symlinks `local/client-tools` and `local/game`. Running it again with the same paths is safe. If you need different paths, verify the links with `ls -l local` and remove just the corresponding symlinks with `unlink` before reconfiguring. Keep local files, generated packages and personal settings out of pull requests.

The included [configuration defaults](../config/) are browser-visible. The build also bundles the installation's `client.cfg`, `live.cfg` and `preload.cfg`. Review those files for credentials, private addresses or custom settings before serving. The port does not import personal login files or the existing desktop profile.

## What happens during a build

1. Docker prepares the Linux Emscripten and MinGW toolchains. [Source preparation](../tools/prepare.py) resolves Windows-style includes and translates selected Visual C++ projects. [Compatibility changes](../tools/adapt.py) run on the scratch copy.
2. Clang 19 and Emscripten 3.1.69 compile the client and browser adapters with Wasm exceptions. The linker produces `swg.wasm` and `swg.js`. The [network clock test](../tests/clock.sh) checks timing and packet loss offline.
3. A separate, network-isolated Wine container compiles legacy vertex programs with the DirectX library from the supplied checkout. Wine is only needed during the build.
4. A local boot trace identifies startup asset ranges. FFmpeg converts Bink movie clips for on-demand playback. [The packer](../tools/bundle.cjs) writes versioned files and a manifest to `cache/candidate/`. The numeric range plans in `build/areas-*.json` contain offsets and lengths. If the archive layout differs, the player can request ranges directly.
5. Tests check the release files, relay, browser controls, rendering and shader translation. `npm start` serves that candidate at [127.0.0.1:8910/wasm](http://127.0.0.1:8910/wasm) by default.

The first build can take a while. In another terminal, follow compilation with this command once Ninja starts.

```bash
tail -f "$(cat cache/build-dir)/full"
```

Use fewer jobs on a memory-constrained machine. When finished with build and terrain checks, stop the idle build container with `docker stop "$(cat cache/builder)"`. It is created again on the next build. After changing the checkout, compiler or source layout, use `FRESH_BUILD=1 npm run build` to create a new scratch tree. Existing releases remain in place.

## Testing

After installing npm dependencies, the basic suite uses synthetic input and a real Chromium-based browser. It needs neither installation nor game credentials.

```bash
npm test
```

After a full build, leave `npm start` running and use another terminal in the repository root for these additional checks. The smoke test renders the login screen, exercises the four resolutions and checks input scaling and movie playback. The concurrent test uses two isolated browser contexts. The revisit test uses a disposable profile to check caching and local settings.

```bash
export SWG_WASM_OUTPUT=cache/candidate
npm run test:built
npm run test:shaders
npm run test:browser
node tests/concurrent.mjs
node tests/revisit.mjs
```

For the matching archive range plan, run `node tests/zone-load.mjs`. The optional `node tests/firefox.mjs` check uses Firefox and Weston on a temporary display. These checks stop before game login. Performance on a player's GPU and live activities such as combat, travel and multiplayer gameplay require separate testing.

For changes confined to browser code, stop the preview, then run `node tools/bundle.cjs --wasm` against a completed candidate. Run `python3 -B tools/publish.py --check` before starting it again. Run the full build for native, configuration or asset changes.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Missing source or installation files | Point to the checkout root and the directory containing the TOCs. Check filename case and the tested source revision. |
| Docker mount or permission errors | Use a local Docker daemon with access to the repository and scratch directory. Check that `docker version` reports a server. |
| Compile failure | Read `"$(cat cache/build-dir)/full"`. Run `python3 tools/diagnose.py full` for a summary. Lower `BUILD_JOBS` if the compiler ran out of memory. |
| Browser checks cannot start | Set `BROWSER_PATH` and verify the executable can run as your normal user. |
| Archive set changed or stale bootstrap | Rebuild against the same installation the server will read at runtime. |
| Login screen loads but sign-in fails | Check the local game server and the [relay ports](hosting.md#game-server). The browser host alone cannot run the galaxy. |
