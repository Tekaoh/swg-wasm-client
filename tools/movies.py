"""Convert the installed Bink clips for on-demand playback by the browser."""
import hashlib
import json
import os
import subprocess
import tempfile
from pathlib import Path
from archives import index, read, root

out=Path(os.environ.get('SWG_WASM_OUTPUT',root/'cache/candidate')).resolve()
out.mkdir(parents=True,exist_ok=True)
manifest=out/'cliplist.json'
old={row['source']:row for row in json.loads(manifest.read_text())} if manifest.exists() else {}
def digest(data):
    return hashlib.sha256(data).hexdigest()[:20]

def convert(name,source):
    target=out/Path(name).with_suffix('.webm').name
    signature=digest(source)
    row=old.get(name)
    if row and row.get('signature')==signature and target.exists() and digest(target.read_bytes())==row['key']:
        return row
    print('Converting',name,flush=True)
    with tempfile.TemporaryDirectory(dir=out) as tmp:
        orig=Path(tmp)/'source.bik'
        ready=Path(tmp)/'ready.webm'
        orig.write_bytes(source)
        subprocess.run(['ffmpeg','-nostdin','-loglevel','error','-y','-i',orig,
            '-map','0:v:0','-map','0:a:0?','-c:v','libvpx-vp9','-row-mt','1',
            '-threads','4','-deadline','realtime','-cpu-used','5','-crf','25','-b:v','0',
            '-pix_fmt','yuv420p','-g','100','-c:a','libopus','-b:a','128k','-ar','48000',ready],check=True)
        info=json.loads(subprocess.check_output(['ffprobe','-v','error','-of','json',
                '-show_entries','stream=width,height,codec_name:format=duration',ready]))
        video=info['streams'][0]
        duration=float(info['format']['duration'])
        if video['codec_name']!='vp9' or duration<=0:raise ValueError(name)
        row=dict(path=target.name,key=digest(ready.read_bytes()),source=name,signature=signature,
                 width=video['width'],height=video['height'],seconds=duration,bytes=ready.stat().st_size)
        ready.replace(target)
        return row

results=[]
for name,entry in sorted(index(r'^video/[a-z0-9_]+\.bik$').items()):
    results.append(convert(name,read(*entry)))
partial=manifest.with_suffix('.part')
partial.write_text(json.dumps(results))
partial.replace(manifest)
print(len(results),'clips prepared,',sum(r['bytes'] for r in results),'bytes on demand')
