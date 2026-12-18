#!/usr/bin/env python3
"""Validate and exchange a private build with the current LAN release."""
import argparse
import ctypes
import fcntl
import filecmp
import gzip
import hashlib
import json
import os
import re
import shutil
import subprocess
import tempfile
import urllib.request
from pathlib import Path

root=Path(__file__).resolve().parent.parent
os.chdir(root)
os.umask(0o077)
cache=root/'cache'
current=root/'out'
origin=os.environ.get('SWG_LAN_URL','http://127.0.0.1:8910').rstrip('/')

def require(value,reason):
    if not value:raise SystemExit(reason)

def idle():
    try:
        with urllib.request.urlopen(origin+'/wasm/status',timeout=6) as response:
            info=json.load(response)
    except OSError as error:
        raise SystemExit(f'Cannot check the running player at {origin}. Set SWG_LAN_URL, or use --offline with the player stopped. {error}')
    require(info.get('players')==0,'Browser game sessions are connected. Leave the current release active.')

def signature(file,opener=open):
    sha=hashlib.sha256()
    with opener(file,'rb') as stream:
        for block in iter(lambda:stream.read(1024*1024),b''):sha.update(block)
    return sha.hexdigest()[:20]

def validate(src):
    meta=json.loads((src/'manifest.json').read_bytes())
    env={**os.environ,'SWG_WASM_OUTPUT':str(src)}
    expected=json.loads(subprocess.check_output(['node','-e',
        "const a=require('./bridge/assets.cjs');process.stdout.write(JSON.stringify({version:a.version,archives:a.manifest,pages:[...require('./bridge/pages.cjs').keys()]}))"],env=env))
    require(meta['version']==expected['version'] and meta['archives']==expected['archives'],'Archive index changed. Rebuild the client.')
    files={'manifest.json','vertex.pack'}
    for name in ('wasm','loader','core','startup'):
        require(meta[name]['bytes']>0 and meta[name]['key'],'Missing '+name)
    compressed=0
    bundles=[meta[k] for k in ['wasm','loader','core','startup']]+meta.get('additional',[])+meta.get('movies',[])
    for group in meta.get('zones',{}).values():
        require(sum(a['bytes'] for a in group)<=96*1024*1024,'Oversized zone')
        bundles+=group
    for asset in bundles:
        name=asset['path']
        require(re.fullmatch(r'(swg\.(js|wasm)|[a-z][a-z0-9_]{0,46}\.(bin|webm))',name) and name not in files,'Invalid asset '+name)
        file=src/name
        require(file.is_file() and not file.is_symlink() and file.stat().st_size==asset['bytes'] and signature(file)==asset['key'],'Invalid data for '+name)
        files.add(name)
        if asset.get('gzip'):
            gz=name+'.gz'
            require(not (src/gz).is_symlink() and signature(src/gz,gzip.open)==asset['key'],'Stale compressed file '+gz)
            files.add(gz)
        if asset in bundles[:4]:
            compressed+=(src/(name+'.gz' if asset.get('gzip') else name)).stat().st_size
    if 'pages' in meta:
        require(set(meta['pages'])==set(expected['pages']),'Incomplete browser files')
        for name,key in meta['pages'].items():
            file=src/'web'/name
            require(not file.is_symlink() and signature(file)==key,'Stale browser file '+name)
            files.add('web/'+name)
    print('Verified module',meta['wasm']['key'],len(bundles),'assets,',compressed,'initial bytes',flush=True)
    return files

def check_controls(src,files):
    # Existing tabs have already loaded these four files. They can still
    # request anything else in the release, including movies and zone packs.
    controls={'index.html','style.css','client.js','keys.js'}
    def fixed_metadata(directory):
        manifest=json.loads((directory/'manifest.json').read_bytes())
        pages=manifest.get('pages',{})
        require(controls<=pages.keys(),'Both releases must have packaged controls.')
        for name in controls:del pages[name]
        return manifest
    require(current.is_dir() and fixed_metadata(src)==fixed_metadata(current),
            'The game or its manifest changed. Publish normally with the players idle.')
    unchanged=files-{'manifest.json'}-{'web/'+name for name in controls}
    for name in sorted(unchanged):
        old,new=current/name,src/name
        require(all(p.is_file() and not p.is_symlink() for p in (old,new))
                and filecmp.cmp(old,new,shallow=False),'Not a controls-only change: '+name)
    print('Verified',len(unchanged),'unchanged runtime files for existing tabs.',flush=True)

def swap(a,b):
    rename=ctypes.CDLL(None,use_errno=True).renameat2
    rename.argtypes=[ctypes.c_int,ctypes.c_char_p,ctypes.c_int,ctypes.c_char_p,ctypes.c_uint]
    rename.restype=ctypes.c_int
    # Linux RENAME_EXCHANGE. No interval where either release is missing.
    if rename(-100,os.fsencode(a),-100,os.fsencode(b),2):
        code=ctypes.get_errno()
        raise OSError(code,os.strerror(code))

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--check',action='store_true',help='verify the release without publishing')
    parser.add_argument('--offline',action='store_true',help='install while the server is stopped, including the first install')
    parser.add_argument('--rollback',metavar='DIR',help='restore a prior cache/rollback-* release')
    parser.add_argument('--controls-only',action='store_true',
                        help='allow connected tabs only if all data and runtime files are byte-identical')
    args=parser.parse_args()
    def ready(src,files):
        if args.controls_only:check_controls(src,files)
        elif not args.check and not args.offline:idle()
    require(cache.is_dir(),'No build found. Run npm run build first.')
    with (cache/'build.lock').open('a') as lock:
        fcntl.flock(lock,fcntl.LOCK_NB|fcntl.LOCK_EX)
        if args.rollback:
            previous=Path(args.rollback).resolve()
            require(previous.parent==cache and previous.name.startswith('rollback-') and previous.is_dir(),'Use a saved rollback directory')
            ready(previous,validate(previous))
            if args.check:return
            swap(current,previous)
            print('Restored previous release. The replaced version is at',previous)
            return
        candidate=cache/'candidate'
        require((candidate/'manifest.json').is_file(),'No complete candidate. Run npm run build first.')
        files=validate(candidate)
        require((candidate/'web').is_dir(),'Build the packaged browser files before publishing')
        ready(candidate,files)
        if args.check:return
        pending=Path(tempfile.mkdtemp(dir=cache,prefix='rollback-'))
        try:
            (pending/'web').mkdir()
            # Never hardlink candidate files that a later incremental build may overwrite.
            for name in sorted(files):
                subprocess.run(['cp','--reflink=auto',candidate/name,pending/name],check=True)
            ready(pending,validate(pending))
        except BaseException:
            shutil.rmtree(pending,ignore_errors=True)
            raise
        if current.exists():swap(current,pending)
        else:pending.replace(current)
        print('Published',current)
        if pending.exists():print('Saved previous release at',pending)
if __name__=='__main__':main()
