"""Link an existing client checkout and installation, or check a configured build."""
import argparse
import os
from pathlib import Path
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
LOCAL = ROOT / "local"
REVISION = "cb613733d570ae65aeb98a237505d423bcbafa2e"
SOURCE = (
    "src/game/client/application/SwgClient/build/win32/SwgClient.vcxproj",
    "src/external/3rd/library/directx9/include/dinput.h",
    "src/external/3rd/library/directx9/lib/d3dx9d.dll",
    "src/external/3rd/library/libxml/config.h",
)
GAME = (
    "client.cfg", "live.cfg", "preload.cfg", "defaultLights.iff",
    "disable_wayfar_dearic_snow.tre", "swgsource_3.0.tre",
    "ui/ui_hud_space.inc", "misc/object_template_crc_string_table.iff",
    *(f"sku{i}_client.toc" for i in range(4)),
)

def require_files(path, names):
    missing = [name for name in names if not (path / name).is_file()]
    if missing:
        raise SystemExit(f"Missing under {path}\n  " + "\n  ".join(missing))

def configure(source, game):
    if LOCAL.is_symlink():
        raise SystemExit("Expected local/ to be a directory.")
    paths = {"client-tools": source.resolve(), "game": game.resolve()}
    require_files(paths["client-tools"], SOURCE)
    require_files(paths["game"], GAME)
    LOCAL.mkdir(mode=0o700, exist_ok=True)
    for name, path in paths.items():
        link = LOCAL / name
        if link.is_symlink() or link.exists():
            if link.resolve() != path:
                raise SystemExit(f"{link} already points elsewhere. Check it before changing the link.")
        elif path.is_relative_to(ROOT) or ROOT.is_relative_to(path):
            raise SystemExit("Use input folders outside this repository.")
    for name, path in paths.items():
        link = LOCAL / name
        if not link.exists():
            link.symlink_to(path, target_is_directory=True)
    print("Linked local inputs. No original files were copied or modified.")

def check():
    if not (LOCAL / "client-tools").is_dir() or not (LOCAL / "game").is_dir():
        raise SystemExit("Run npm run configure -- /path/to/client-tools /path/to/game first.")
    require_files(LOCAL / "client-tools", SOURCE)
    require_files(LOCAL / "game", GAME)
    missing = [n for n in ("docker","git","node","npm","ffmpeg","ffprobe","flock") if not shutil.which(n)]
    if missing:
        raise SystemExit("Missing build tools: " + ", ".join(missing))
    browsers = [os.environ.get("BROWSER_PATH"), "/opt/brave.com/brave/brave",
                "/usr/bin/chromium", "/usr/bin/google-chrome"]
    if not any(p and os.access(p, os.X_OK) for p in browsers):
        raise SystemExit("Install Chromium, Chrome or Brave, or set BROWSER_PATH to its executable.")
    if subprocess.call(["docker","version","--format","{{.Server.Version}}"],stdout=subprocess.DEVNULL):
        raise SystemExit("Docker must be running and available to this user.")
    for flag, names in (("-encoders", ["libvpx-vp9","libopus"]), ("-decoders", ["binkvideo","binkaudio"])):
        codecs = subprocess.check_output(["ffmpeg","-hide_banner",flag],text=True)
        for name in names:
            if name not in codecs:
                raise SystemExit("The installed ffmpeg is missing " + name)
    if (LOCAL / "client-tools" / ".git").exists():
        rev = subprocess.check_output(["git","-C",str(LOCAL/"client-tools"),"rev-parse","HEAD"], text=True).strip()
        if rev != REVISION:
            print(f"Warning: tested client-tools revision is {REVISION}, found {rev}.",file=sys.stderr)
    subprocess.run(["node","-e","const a=require('./bridge/assets.cjs'); "
                    "console.log('Checked',a.archives.length,'game archives and',a.overrides().length,'loose assets.')"],
                   check=True, cwd=ROOT)
    print("Build prerequisites passed.")

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Check paths, archives, browser and toolchain")
    parser.add_argument("client_tools", type=Path, nargs="?")
    parser.add_argument("game", type=Path, nargs="?")
    args = parser.parse_args()
    if args.check and not (args.client_tools or args.game):
        check()
    elif not args.check and args.client_tools and args.game:
        configure(args.client_tools,args.game)
    else:
        parser.error("Supply both directories or use --check.")
