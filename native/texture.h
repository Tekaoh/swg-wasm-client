#pragma once
// D3D texture and surface views share the same backing store.
static unsigned unitSize(D3DFORMAT f) {
    switch(f) {
    case D3DFMT_DXT1:return 8;
    case D3DFMT_DXT2:case D3DFMT_DXT3:case D3DFMT_DXT4:case D3DFMT_DXT5:return 16;
    case D3DFMT_A8:case D3DFMT_L8:case D3DFMT_P8:return 1;
    case D3DFMT_A4R4G4B4:case D3DFMT_X1R5G5B5:case D3DFMT_A1R5G5B5:case D3DFMT_R5G6B5:case D3DFMT_A8L8:return 2;
    case D3DFMT_R8G8B8:return 3;
    case D3DFMT_A16B16G16R16F:return 8;
    case D3DFMT_A32B32G32R32F:return 16;
    default:return 4;
    }
}
struct Plane {
    UINT w=0,h=0,d=0,pitch=0,slice=0,unit=0,block=1;
    Bytes pixels;
    bool dirty=false;
    void init(UINT width,UINT height,UINT depth,D3DFORMAT format) {
        w=width; h=height; d=depth;
        unit=unitSize(format);
        block=(format>=D3DFMT_DXT1 && format<=D3DFMT_DXT5)?4:1;
        pitch=unit*((w+block-1)/block);
        slice=pitch*((h+block-1)/block);
    }
    BYTE* access(UINT x,UINT y,UINT z,DWORD flags) {
        if(x>=w || y>=h || z>=d) return nullptr;
        if(pixels.empty()) pixels.resize(size_t(slice)*d);
        dirty|=!(flags&D3DLOCK_READONLY);
        return pixels.data()+z*slice+(y/block)*pitch+(x/block)*unit;
    }
    HRESULT lock(D3DLOCKED_RECT* rect,const RECT* r,DWORD flags) {
        rect->Pitch=pitch;
        rect->pBits=access(r?r->left:0,r?r->top:0,0,flags);
        return rect->pBits?S_OK:D3DERR_INVALIDCALL;
    }
};
struct Storage:Asset {
    UINT levels,faces;
    D3DFORMAT format;
    DWORD usage;
    D3DPOOL pool;
    std::vector<Plane> images;
    bool changed=false,baked=false;
    Storage(Kind k,UINT w,UINT h,UINT d,UINT count,DWORD u,D3DFORMAT f,D3DPOOL p):
        Asset(k),levels(count),faces(k==Cube?6:1),format(f),usage(u),pool(p) {
        if(!levels) {
            for(UINT n=std::max(w,std::max(h,d));n;n>>=1) levels++;
        }
        images.resize(levels*faces);
        for(UINT i=0;i<images.size();i++) {
            UINT m=i%levels;
            images[i].init(std::max(w>>m,1u),std::max(h>>m,1u),std::max(d>>m,1u),f);
        }
    }
    HRESULT desc(UINT n,D3DSURFACE_DESC* out) const {
        if(n>=images.size()) return D3DERR_INVALIDCALL;
        *out={format,D3DRTYPE_SURFACE,usage,pool,D3DMULTISAMPLE_NONE,0,images[n].w,images[n].h};
        return S_OK;
    }
    HRESULT lock(UINT n,D3DLOCKED_RECT* rect,const RECT* r,DWORD flags) {
        if(n>=images.size()) return D3DERR_INVALIDCALL;
        changed|=!(flags&D3DLOCK_READONLY);
        return images[n].lock(rect,r,flags);
    }
    void sync() override {
        bool fresh=sent!=wire.epoch;
        if(!fresh && !changed) return;
        if(fresh) {
            auto& p=images.front();
            wire.op(Define,{id,kind,p.w,(UINT)format,usage,p.h,p.d,levels});
            sent=wire.epoch;
        }
        if(baked){changed=false;return;}
        for(UINT i=0;i<images.size();i++) {
            auto& p=images[i];
            if((fresh||p.dirty)&&!p.pixels.empty()) {
                wire.op(Image,{id,i,(UINT)p.pixels.size()},p.pixels.data(),p.pixels.size());
                p.dirty=false;
            }
        }
        changed=false;
    }
};
using Store=std::shared_ptr<Storage>;
// The client acquires its destination surface before the matching scratch
// and staging surfaces. Only the former is a non-target game texture.
static std::weak_ptr<Storage> userDestination;
static UINT userLevel=0;
struct Surface:Ref<StubIDirect3DSurface9> {
    Store s;
    UINT level;
    Surface(Store store,UINT m=0):s(std::move(store)),level(m) {}
    HR GetDesc(D3DSURFACE_DESC* out) override {return s->desc(level,out);}
    D3DRESOURCETYPE WINAPI GetType() override {return D3DRTYPE_SURFACE;}
    HR LockRect(D3DLOCKED_RECT* rect,const RECT* r,DWORD f) override {return s->lock(level,rect,r,f);}
    HR UnlockRect() override {return S_OK;}
};
struct ImageSource {
    Store s;
    ImageSource(Store src):s(std::move(src)) {}
    virtual ~ImageSource()=default;
};
template<class T> struct Texture: Ref<T>,ImageSource {
    Texture(Store src):ImageSource(std::move(src)) {}
    DWORD WINAPI GetLevelCount() override {return s->levels;}
    D3DRESOURCETYPE WINAPI GetType() override {
        return s->kind==Cube?D3DRTYPE_CUBETEXTURE:(s->kind==Volume?D3DRTYPE_VOLUMETEXTURE:D3DRTYPE_TEXTURE);
    }
    HR GetLevelDesc(UINT n,D3DSURFACE_DESC* out) {return s->desc(n,out);}
    HR GetLevelDesc(UINT n,D3DVOLUME_DESC* out) {
        if(n>=s->levels) return D3DERR_INVALIDCALL;
        auto& p=s->images[n];
        *out={s->format,D3DRTYPE_VOLUME,s->usage,s->pool,p.w,p.h,p.d};
        return S_OK;
    }
    HR GetSurfaceLevel(UINT n,IDirect3DSurface9** out) {
        if(n>=s->images.size()) return D3DERR_INVALIDCALL;
        if(!(s->usage&D3DUSAGE_RENDERTARGET) && s->pool!=D3DPOOL_SYSTEMMEM && s->pool!=D3DPOOL_SCRATCH) {
            userDestination=s;
            userLevel=n;
        }
        *out=new Surface(s,n); return S_OK;
    }
    HR LockRect(UINT n,D3DLOCKED_RECT* out,const RECT* r,DWORD f) {return s->lock(n,out,r,f);}
    HR UnlockRect(UINT n) {return S_OK;}
    HR GetCubeMapSurface(D3DCUBEMAP_FACES face,UINT n,IDirect3DSurface9** out) {
        return GetSurfaceLevel(s->levels*face+n,out);
    }
    HR LockRect(D3DCUBEMAP_FACES face,UINT n,D3DLOCKED_RECT* out,const RECT* r,DWORD f) {
        return s->lock(s->levels*face+n,out,r,f);
    }
    HR UnlockRect(D3DCUBEMAP_FACES face,UINT n) {return S_OK;}
    HR LockBox(UINT n,D3DLOCKED_BOX* box,const D3DBOX* r,DWORD f) {
        if(n>=s->levels) return D3DERR_INVALIDCALL;
        auto& p=s->images[n];
        box->RowPitch=p.pitch;
        box->SlicePitch=p.slice;
        box->pBits=p.access(r?r->Left:0,r?r->Top:0,r?r->Front:0,f);
        s->changed=true;
        return box->pBits?S_OK:D3DERR_INVALIDCALL;
    }
    HR UnlockBox(UINT n) {return S_OK;}
};
static Store surfaceStore(UINT w,UINT h,D3DFORMAT f,DWORD flags=0,D3DPOOL pool=D3DPOOL_DEFAULT){
    return std::make_shared<Storage>(Texture2D,w,h,1,1,flags,f,pool);
}
