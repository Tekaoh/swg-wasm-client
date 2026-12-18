from pathlib import Path
import re
src=Path('local/client-tools/src/external/3rd/library/directx9/include/dinput.h').read_text(encoding='latin1')
keys=re.findall(r'^\s*#define\s+(DIK_\w+)\s+(\w+)',src,re.M)
out=Path(Path('cache/build-dir').read_text().strip())/'dx/dinput.h'
data='#pragma once\n'+''.join(f'#define {a} {b}\n' for a,b in keys)
if not out.exists() or out.read_text()!=data:out.write_text(data)
names=['nullptr']*256
for key,val in keys:
    if re.fullmatch(r'0[xX]\w+',val):names[int(val,16)]='"'+key[4:]+'"'
f=out.with_name("keynames.inc")
data=','.join(names)+'\n'
if not f.exists() or f.read_text()!=data:f.write_text(data)
