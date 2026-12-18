#pragma once
#include <d3d9.h>
#define D3DX_FILTER_NONE 1
#define D3DXIFF_BMP 0
#define STG_E_FILENOTFOUND ((HRESULT)0x80030002)
struct D3DXMACRO { const char* Name; const char* Definition; };
enum D3DXINCLUDE_TYPE {D3DXINC_LOCAL, D3DXINC_SYSTEM};
struct ID3DXInclude {
    virtual HRESULT Open(D3DXINCLUDE_TYPE,LPCSTR,LPCVOID,LPCVOID*,UINT*)=0;
    virtual HRESULT Close(LPCVOID)=0;
};
struct D3DXMATRIX : public D3DMATRIX {
    operator float*(){return &m[0][0];}
    operator const float*() const{return &m[0][0];}
    float& operator()(UINT row,UINT col){return m[row][col];}
    const float& operator()(UINT row,UINT col)const{return m[row][col];}
};
inline D3DXMATRIX* D3DXMatrixMultiply(D3DXMATRIX* dst,const D3DXMATRIX* a,const D3DXMATRIX* b){
    D3DXMATRIX tmp;
    for(int i=0;i<4;++i)for(int j=0;j<4;++j){
        tmp(i,j)=(*a)(i,0)*(*b)(0,j)+(*a)(i,1)*(*b)(1,j)+(*a)(i,2)*(*b)(2,j)+(*a)(i,3)*(*b)(3,j);
    }
    *dst=tmp; return dst;
}
inline D3DXMATRIX* D3DXMatrixTranspose(D3DXMATRIX* dst,const D3DXMATRIX* src){
    D3DXMATRIX tmp;
    for(int i=0;i<4;++i)for(int j=0;j<4;++j)tmp(i,j)=(*src)(j,i);
    *dst=tmp; return dst;
}
inline D3DXMATRIX* D3DXMatrixMultiplyTranspose(D3DXMATRIX* dst,const D3DXMATRIX* a,const D3DXMATRIX* b){
    D3DXMATRIX tmp;
    return D3DXMatrixTranspose(dst,D3DXMatrixMultiply(&tmp,a,b));
}
inline HRESULT D3DXSaveSurfaceToFile(const char*,int,IDirect3DSurface9*,const PALETTEENTRY*,const RECT*){return E_NOTIMPL;}
HRESULT D3DXLoadSurfaceFromSurface(IDirect3DSurface9*,const PALETTEENTRY*,const RECT*,
    IDirect3DSurface9*,const PALETTEENTRY*,const RECT*,DWORD,DWORD);
