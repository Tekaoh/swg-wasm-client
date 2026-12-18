#include <driver.cpp>
#include <d3dx9.h>
// The in-browser device performs its render-target copies entirely on the GPU.
// Surface locks for matching CPU textures also support sub-rectangles and DXT.
HRESULT D3DXLoadSurfaceFromSurface(IDirect3DSurface9* dest,const PALETTEENTRY*,const RECT* rDest,
    IDirect3DSurface9* src,const PALETTEENTRY*,const RECT* rSrc,DWORD,DWORD){
    if(!dest||!src)return D3DERR_INVALIDCALL;
    auto dst=static_cast<Surface*>(dest);
    auto source=static_cast<Surface*>(src);
    if(dst->s->baked)return S_OK;
    Plane &a=dst->s->images[dst->level], &b=source->s->images[source->level];
    RECT da={0,0,int(a.w),int(a.h)},db={0,0,int(b.w),int(b.h)};
    if(rDest)da=*rDest;
    if(rSrc)db=*rSrc;
    if((source->s->usage&D3DUSAGE_RENDERTARGET)&&(dst->s->usage&D3DUSAGE_RENDERTARGET)){
        // Heat compositing copies a *region* from one GPU surface to
        // another. Their CPU lock buffers do not contain the drawn image.
        auto valid=[](const RECT& r,const Plane& plane){
            return r.left>=0&&r.top>=0&&r.right>r.left&&r.bottom>r.top&&
                UINT(r.right)<=plane.w&&UINT(r.bottom)<=plane.h;
        };
        if(source->s==dst->s||!valid(da,a)||!valid(db,b))return D3DERR_INVALIDCALL;
        source->s->sync();dst->s->sync();
        wire.op(CopyTarget,{source->s->id,source->level,dst->s->id,dst->level,
            UINT(db.left),UINT(db.top),UINT(db.right),UINT(db.bottom),
            UINT(da.left),UINT(da.top),UINT(da.right),UINT(da.bottom)});
        return S_OK;
    }
    const int w=da.right-da.left,h=da.bottom-da.top;
    if(a.unit!=b.unit||a.block!=b.block||w!=db.right-db.left||h!=db.bottom-db.top||w<1||h<1||
       da.left<0||db.left<0||da.top<0||db.top<0||da.right>a.w||db.right>b.w||da.bottom>a.h||db.bottom>b.h||
       da.left%a.block||da.top%a.block||db.left%a.block||db.top%a.block)return D3DERR_INVALIDCALL;
    BYTE* to=a.access(da.left,da.top,0,0);
    const BYTE* from=b.access(db.left,db.top,0,D3DLOCK_READONLY);
    for(int i=0;i<(h+a.block-1)/a.block;++i)
        memmove(to+a.pitch*i,from+b.pitch*i,((w+a.block-1)/a.block)*a.unit);
    dst->s->changed=true;
    return S_OK;
}
