"""Read selected assets from an installed client. Never overwrite game data."""
import struct,zlib,os,re
from pathlib import Path
root=Path(__file__).resolve().parents[1]
game=(root/'local/game').resolve()
def path(b):return b.decode('latin1').replace('\\','/').lower().strip('\0')
def clean(name):
    if not re.fullmatch(r'[a-z0-9._ -]+\.tre',name) or name.startswith('.'):raise ValueError(name)
    return name
def decode(data,method,size):
    if not size:return b''
    if method==2:
        data=zlib.decompress(data)
    elif method:raise ValueError(f'Unknown compression {method}')
    if len(data)!=size:raise ValueError((len(data),size))
    return data
def toc(f):
    data=f.read_bytes()
    if data[:8]!=b' COT1000' or data[8:10]!=b'\0\0':raise ValueError(f)
    count,packed,nbytes,ns,nfiles,ntrees=struct.unpack_from('<6I',data,12)
    end=36+ntrees
    trees=[clean(path(b)) for b in data[36:end].split(b'\0') if b]
    table=memoryview(data)[end:end+24*count]
    names=data[end+24*count:].split(b'\0')
    for name,(codec,index,crc,namelen,offset,size,compressed) in zip(names,struct.iter_unpack('<BxH5I',table)):
        if size:yield path(name),(trees[index],offset,size,codec,compressed)
def tre(f):
    with f.open('rb') as fd:
        header=fd.read(36)
        if header[:8]!=b'EERT5000':raise ValueError(f)
        n,off,c1,size1,c2,size2,ns=struct.unpack_from('<7I',header,8)
        fd.seek(off)
        table=decode(fd.read(size1),c1,24*n)
        names=decode(fd.read(size2),c2,ns)
    for crc,size,offset,codec,packed,at in struct.iter_unpack('<6I',table):
        yield path(names[at:names.index(0,at)]),(f.name,offset,size,codec,packed)
def index(pattern):
    match=re.compile(pattern)
    entries={}
    for f in sorted(game.glob('sku*_client.toc')):
        for name,entry in toc(f):
            if match.search(name):entries[name]=entry
    for f in ('disable_wayfar_dearic_snow.tre','swgsource_3.0.tre'):
        for name,entry in tre(game/f):
            if not match.search(name):continue
            if entry[2]:entries[name]=entry
            else:entries.pop(name,None)
    return entries
def read(archive,offset,size,codec,packed):
    with (game/clean(archive)).open('rb') as fd:
        fd.seek(offset)
        return decode(fd.read(packed or size),codec,size)
if __name__=='__main__':
    import collections
    entries=index(r'^vertex_program/|\.vsh$')
    print('Programs',collections.Counter((Path(n).suffix,read(*e)[:6]) for n,e in entries.items()).most_common(10))
    print([n for n in entries if not n.endswith('.vsh')][:18])
    for kind in (b'//asm',b'//hlsl'):
        name,body=next((n,read(*e))for n,e in entries.items()if read(*e).startswith(kind))
        print(name,body[:480].decode('latin1'))
