"""Generate typed stubs for Direct3D calls that this client does not use."""
import re
from pathlib import Path
src=Path('/usr/i686-w64-mingw32/include/d3d9.h').read_text()
for name, body in re.findall(r'DECLARE_INTERFACE_\((IDirect3D\w*9),\s*\w+\)\s*\{(.*?)\n\};',src,re.S):
    print(f'struct Stub{name} : {name} {{')
    for ret, method, args in re.findall(r'STDMETHOD_?\((?:([\w ]+),\s*)?(\w+)\)\(THIS_?\s*(.*?)\)\s*PURE;',body,re.S):
        ret=ret or 'HRESULT'
        result='return E_NOTIMPL;' if ret=='HRESULT' else ('' if ret=='void' else 'return {};')
        print(f' {ret} WINAPI {method}({args}) override {{')
        print(f'   static bool once=false; if(!once){{ once=true; report("unused {name}::{method}"); }} {result} }}')
    print('};')
