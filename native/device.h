#pragma once
#include "bake.h"
static HRESULT capabilities(D3DCAPS9* c) {
    *c={};
    c->DeviceType=D3DDEVTYPE_HAL;
    c->DevCaps=D3DDEVCAPS_HWTRANSFORMANDLIGHT|D3DDEVCAPS_HWRASTERIZATION|D3DDEVCAPS_PUREDEVICE;
    c->DevCaps2=D3DDEVCAPS2_STREAMOFFSET;
    c->Caps2=D3DCAPS2_DYNAMICTEXTURES;
    c->RasterCaps=D3DPRASTERCAPS_SCISSORTEST|D3DPRASTERCAPS_DEPTHBIAS|D3DPRASTERCAPS_SLOPESCALEDEPTHBIAS;
    c->MaxTextureWidth=c->MaxTextureHeight=8192;
    c->MaxVolumeExtent=256;
    c->MaxStreams=16; c->MaxStreamStride=255;
    c->MaxAnisotropy=4;
    c->MaxTextureBlendStages=c->MaxSimultaneousTextures=8;
    c->MaxPrimitiveCount=1048575; c->MaxVertexIndex=0xffffff;
    c->CubeTextureFilterCaps=D3DPTFILTERCAPS_MIPFLINEAR|D3DPTFILTERCAPS_MIPFPOINT;
    c->StencilCaps=D3DSTENCILCAPS_TWOSIDED;
    c->VertexShaderVersion=D3DVS_VERSION(2,0);
    c->PixelShaderVersion=D3DPS_VERSION(2,0);
    c->MaxVertexShaderConst=256;
    c->NumSimultaneousRTs=1;
    return S_OK;
}
static HRESULT displayMode(D3DDISPLAYMODE* d) {
    *d={UINT(GetSystemMetrics(SM_CXSCREEN)),UINT(GetSystemMetrics(SM_CYSCREEN)),60,D3DFMT_X8R8G8B8};
    return S_OK;
}
template<Op opcode> struct State {
    DWORD values[256]{};
    bool set[256]{};
    bool begun=false;
    uint32_t pairs[512]{};
    unsigned count=0;
    void add(UINT n,DWORD val) {
        if(n>=256 || (set[n] && values[n]==val)) return;
        set[n]=true; values[n]=val;
        if(begun) {
            if(count>=512) flush();
            pairs[count++]=n; pairs[count++]=val;
        }
    }
    void flush() {
        if(!begun) {
            for(UINT i=0;i<256;i++) if(set[i]) {pairs[count++]=i; pairs[count++]=values[i];}
            begun=true;
        }
        if(count) wire.op(opcode,{count/2},pairs,4*count);
        count=0;
    }
    void reset() {begun=false;count=0;}
};
template<Op opcode,UINT N,UINT stride=4> struct Uniforms {
    uint32_t data[N*stride]{};
    UINT used=0;
    bool begun=false;
    HRESULT put(UINT reg,const void* src,UINT n) {
        if(reg>N || n>N-reg) return D3DERR_INVALIDCALL;
        uint32_t* p=data+reg*stride;
        used=std::max(used,reg+n);
        if(std::memcmp(p,src,n*stride*4)) {
            std::memcpy(p,src,n*stride*4);
            if(begun) wire.op(opcode,{reg,n},p,n*stride*4);
        }
        return S_OK;
    }
    void flush() {
        if(!begun&&used) wire.op(opcode,{0,used},data,used*stride*4);
        begun=true;
    }
};

class Device final:public Ref<StubIDirect3DDevice9> {
    D3DPRESENT_PARAMETERS settings{};
    D3DVIEWPORT9 vp{};
    RECT scissor{};
    IDirect3DSurface9* back=nullptr;
    IDirect3DSurface9* target=nullptr;
    IDirect3DSurface9* depth=nullptr;
    IDirect3DVertexShader9* vs=nullptr;
    IDirect3DPixelShader9* ps=nullptr;
    IDirect3DIndexBuffer9* ib=nullptr;
    IDirect3DVertexDeclaration9* decl=nullptr;
    struct Source {
        IDirect3DVertexBuffer9* buffer=nullptr;
        UINT offset=0,stride=0,sent=0,sentOffset=0,sentStride=0;
    } streams[16];
    State<States> rs;
    State<Samplers> ss;
    Uniforms<VertexFloats,256> vc;
    Uniforms<PixelFloats,224> pc;
    Uniforms<VertexBools,16,1> vb;
    Uniforms<PixelBools,16,1> pb;
    Store tex[16];
    UINT texSent[16]{};
    bool viewportDirty=true,clipDirty=true,bindingsDirty=true,targetDirty=true;
    std::unordered_map<UINT,BakePass> passes;
    std::unique_ptr<BakePass> recording;
    unsigned tick=0;
    void startFrame() {
        const UINT prior=wire.epoch;
        wire.start(settings.BackBufferWidth,settings.BackBufferHeight);
        if(wire.epoch!=prior || (++tick%60)==0) {
            for(auto it=passes.begin();it!=passes.end();) {
                auto dest=it->second.destination.lock();
                if(!dest) it=passes.erase(it);
                else {
                    if(wire.epoch!=prior) it->second.replay(dest);
                    ++it;
                }
            }
        }
        resetState();
    }
    void resetState() {
        rs.reset(); ss.reset();
        vc.begun=pc.begun=vb.begun=pb.begun=false;
        viewportDirty=clipDirty=bindingsDirty=targetDirty=true;
        for(auto& source:streams) source.sent=0;
        for(auto& n:texSent) n=0;
    }
    void view() {
        if(targetDirty){
            auto s=static_cast<Surface*>(target);
            UINT name=0,level=0;
            if(s&&s!=back) {
                s->s->sync();
                name=s->s->id;
                level=s->level;
            }
            wire.op(Target,{name,level,depth!=nullptr});
            targetDirty=false;
        }
        if(viewportDirty) {
            wire.op(Viewport,{vp.X,vp.Y,vp.Width,vp.Height,bits(vp.MinZ),bits(vp.MaxZ)});
            viewportDirty=false;
        }
        if(clipDirty) {
            wire.op(Scissor,{UINT(scissor.left),UINT(scissor.top),UINT(scissor.right),UINT(scissor.bottom)});
            clipDirty=false;
        }
    }
    static UINT elements(D3DPRIMITIVETYPE mode,UINT n) {
        if(mode==D3DPT_POINTLIST) return n;
        if(mode==D3DPT_LINELIST) return n*2;
        if(mode==D3DPT_LINESTRIP) return n+1;
        if(mode==D3DPT_TRIANGLELIST) return n*3;
        return n+2;
    }
    void prepare(UINT first,UINT vertices,UINT index=0,UINT indices=0) {
        view();
        if(recording) {
            recording->hold(vs); recording->hold(ps); recording->hold(ib); recording->hold(decl);
            for(const auto& stream:streams) recording->hold(stream.buffer);
            for(const auto& texture:tex) recording->image(texture);
        }
        if(bindingsDirty) {
            UINT v=syncId(vs),p=syncId(ps),d=syncId(decl),i=syncId(ib);
            wire.op(Bind,{v,p,d,i});
            bindingsDirty=false;
        } else if(ib) syncId(ib);
        if(ib && indices) {
            auto* b=static_cast<Buffer<StubIDirect3DIndexBuffer9>*>(ib);
            UINT size=b->fmt==D3DFMT_INDEX32?4:2;
            b->range(index*size,indices*size);
        }
        for(UINT i=0;i<16;i++) {
            auto& s=streams[i];
            if(s.buffer||s.sent) {
                auto id=syncId(s.buffer);
                if(s.buffer) static_cast<Buffer<StubIDirect3DVertexBuffer9>*>(s.buffer)->range(s.offset+s.stride*first,s.stride*vertices);
                if(id!=s.sent||s.offset!=s.sentOffset||s.stride!=s.sentStride) {
                    wire.op(Stream,{i,id,s.offset,s.stride});
                    s.sent=id; s.sentOffset=s.offset; s.sentStride=s.stride;
                }
            }
            if(tex[i]||texSent[i]) {
                UINT id=0;
                if(tex[i]) {tex[i]->sync(); id=tex[i]->id;}
                if(id!=texSent[i]) wire.op(TextureSlot,{i,id});
                texSent[i]=id;
            }
        }
        rs.flush(); ss.flush(); vc.flush(); pc.flush(); vb.flush(); pb.flush();
    }
public:
    Device(D3DPRESENT_PARAMETERS* params) {
        device=this;
        Reset(params);
    }
    ~Device() override {
        wire.capture(false);
        wire.close();
        for(auto& s:streams) if(s.buffer) s.buffer->Release();
        if(ib) ib->Release();
        if(decl) decl->Release();
        if(vs) vs->Release();
        if(ps) ps->Release();
        if(back) back->Release();
        if(target) target->Release();
        if(depth) depth->Release();
        device=nullptr;

    }
    HR Reset(D3DPRESENT_PARAMETERS* params) override {
        settings=*params;
        if(!settings.BackBufferWidth) settings.BackBufferWidth=GetSystemMetrics(SM_CXSCREEN);
        if(!settings.BackBufferHeight) settings.BackBufferHeight=GetSystemMetrics(SM_CYSCREEN);
        UINT w=settings.BackBufferWidth,h=settings.BackBufferHeight;
        report("Reset %ux%u color %d depth %d",w,h,settings.BackBufferFormat,settings.AutoDepthStencilFormat);
        if(back) back->Release();
        if(depth) depth->Release();
        back=new Surface(surfaceStore(w,h,settings.BackBufferFormat,D3DUSAGE_RENDERTARGET));
        depth=new Surface(surfaceStore(w,h,settings.AutoDepthStencilFormat,D3DUSAGE_DEPTHSTENCIL));
        replaceRef(target,back);
        vp={0,0,w,h,0,1}; scissor={0,0,LONG(w),LONG(h)};
        startFrame();
        return S_OK;
    }
    HR GetDeviceCaps(D3DCAPS9* c) override {return capabilities(c);}
    HR GetDisplayMode(UINT,D3DDISPLAYMODE* d) override {return displayMode(d);}
    HR TestCooperativeLevel() override {return S_OK;}
    HR EvictManagedResources() override {return S_OK;}
    UINT WINAPI GetAvailableTextureMem() override {return 512u<<20;}
    BOOL WINAPI ShowCursor(BOOL b) override {return b;}
    HR SetCursorProperties(UINT,UINT,IDirect3DSurface9*) override {return S_OK;}
    void WINAPI SetGammaRamp(UINT,DWORD,const D3DGAMMARAMP*) override {}
    HR GetBackBuffer(UINT,UINT,D3DBACKBUFFER_TYPE,IDirect3DSurface9** out) override {return give(back,out);}
    HR GetRenderTarget(DWORD,IDirect3DSurface9** out) override {return give(target,out);}
    HR GetDepthStencilSurface(IDirect3DSurface9** out) override {return give(depth,out);}
    HR SetRenderTarget(DWORD,IDirect3DSurface9* surface) override {
        if(!surface) return D3DERR_INVALIDCALL;
        replaceRef(target,surface);
        wire.capture(false);
        recording.reset();
        auto& source=static_cast<Surface*>(surface)->s;
        if(surface!=back && source->format==D3DFMT_X8R8G8B8 && source->images.front().w==512) {
            if(auto dest=userDestination.lock()) {
                recording=std::make_unique<BakePass>();
                recording->destination=dest;
                recording->level=userLevel;
                wire.capture(true);
                recording->image(source);
                wire.op(BeginBake,{dest->id});
                resetState();
            }
        }
        D3DSURFACE_DESC d{}; target->GetDesc(&d);
        vp={0,0,d.Width,d.Height,0,1}; targetDirty=viewportDirty=true;
        return S_OK;
    }
    HR SetDepthStencilSurface(IDirect3DSurface9* s) override {replaceRef(depth,s);targetDirty=true;return S_OK;}
    HR GetRenderTargetData(IDirect3DSurface9* src,IDirect3DSurface9* dst) override {
        auto a=static_cast<Surface*>(src);
        auto destination=recording?recording->destination.lock():Store{};
        if(!destination) {
            static bool first=true;
            if(first){report("Unmapped render target %u",a->s->id);first=false;}
            return D3DERR_INVALIDCALL;
        }
        destination->baked=true;
        destination->sync();
        const auto level=recording->level;
        auto& plane=destination->images[level];
        wire.op(CopyTarget,{a->s->id,a->level,destination->id,level,plane.w,plane.h});
        recording->commands=wire.finishCapture();
        static unsigned logged=0;
        if(logged++<12) report("Baked %ux%u from %u/%u to %u/%u (%u words)",plane.w,plane.h,a->s->id,a->level,destination->id,level,(UINT)recording->commands.size());
        passes[destination->id]=std::move(*recording);
        recording.reset();
        return S_OK;
    }
    HR StretchRect(IDirect3DSurface9* src,const RECT*,IDirect3DSurface9* dst,const RECT*,D3DTEXTUREFILTERTYPE) override {
        auto a=static_cast<Surface*>(src), b=static_cast<Surface*>(dst);
        if(src!=back) a->s->sync();
        if(dst!=back) b->s->sync();
        wire.op(CopyTarget,{src==back?0:a->s->id,a->level,dst==back?0:b->s->id,b->level});
        return S_OK;
    }
    HR CreateOffscreenPlainSurface(UINT w,UINT h,D3DFORMAT f,D3DPOOL pool,IDirect3DSurface9** out,HANDLE*) override {
        *out=new Surface(surfaceStore(w,h,f,0,pool));return S_OK;
    }
    HR CreateRenderTarget(UINT w,UINT h,D3DFORMAT f,D3DMULTISAMPLE_TYPE,DWORD,BOOL,IDirect3DSurface9** out,HANDLE*) override {
        *out=new Surface(surfaceStore(w,h,f,D3DUSAGE_RENDERTARGET));return S_OK;
    }
    HR CreateTexture(UINT w,UINT h,UINT l,DWORD u,D3DFORMAT f,D3DPOOL pool,IDirect3DTexture9** out,HANDLE*) override {
        *out=new Texture<StubIDirect3DTexture9>(std::make_shared<Storage>(Texture2D,w,h,1,l,u,f,pool));return S_OK;
    }
    HR CreateCubeTexture(UINT n,UINT l,DWORD u,D3DFORMAT f,D3DPOOL pool,IDirect3DCubeTexture9** out,HANDLE*) override {
        *out=new Texture<StubIDirect3DCubeTexture9>(std::make_shared<Storage>(Cube,n,n,1,l,u,f,pool));return S_OK;
    }
    HR CreateVolumeTexture(UINT w,UINT h,UINT d,UINT l,DWORD u,D3DFORMAT f,D3DPOOL pool,IDirect3DVolumeTexture9** out,HANDLE*) override {
        *out=new Texture<StubIDirect3DVolumeTexture9>(std::make_shared<Storage>(Volume,w,h,d,l,u,f,pool));return S_OK;
    }
    HR CreateVertexBuffer(UINT size,DWORD u,DWORD f,D3DPOOL,IDirect3DVertexBuffer9** out,HANDLE*) override {
        *out=new Buffer<StubIDirect3DVertexBuffer9>(Vertex,size,f,u);return S_OK;
    }
    HR CreateIndexBuffer(UINT size,DWORD u,D3DFORMAT f,D3DPOOL,IDirect3DIndexBuffer9** out,HANDLE*) override {
        *out=new Buffer<StubIDirect3DIndexBuffer9>(Index,size,f,u);return S_OK;
    }
    HR CreateVertexDeclaration(const D3DVERTEXELEMENT9* e,IDirect3DVertexDeclaration9** out) override {
        UINT n=0; while(n<64&&e[n].Stream!=0xff) n++;
        *out=new Immutable<StubIDirect3DVertexDeclaration9>(Layout,e,sizeof(*e)*n);return S_OK;
    }
    HR CreateVertexShader(const DWORD* code,IDirect3DVertexShader9** out) override {
        auto data=shaderCode(code);
        *out=new Immutable<StubIDirect3DVertexShader9>(VertexShader,data.data(),data.size());return S_OK;
    }
    HR CreatePixelShader(const DWORD* code,IDirect3DPixelShader9** out) override {
        auto data=shaderCode(code);
        *out=new Immutable<StubIDirect3DPixelShader9>(PixelShader,data.data(),data.size());return S_OK;
    }
    HR SetViewport(const D3DVIEWPORT9* v) override {vp=*v;viewportDirty=true;return S_OK;}
    HR SetScissorRect(const RECT* r) override {scissor=*r;clipDirty=true;return S_OK;}
    HR SetRenderState(D3DRENDERSTATETYPE n,DWORD x) override {rs.add(n,x);return S_OK;}
    HR SetSamplerState(DWORD i,D3DSAMPLERSTATETYPE n,DWORD x) override {ss.add(i*16+n,x);return S_OK;}
    HR SetTextureStageState(DWORD,D3DTEXTURESTAGESTATETYPE,DWORD) override {return S_OK;}
    HR SetTexture(DWORD i,IDirect3DBaseTexture9* obj) override {
        if(i>=16) return D3DERR_INVALIDCALL;
        if(obj) tex[i]=dynamic_cast<ImageSource*>(obj)->s;
        else tex[i].reset();
        return S_OK;
    }
    HR SetStreamSource(UINT i,IDirect3DVertexBuffer9* v,UINT off,UINT stride) override {
        if(i>=16) return D3DERR_INVALIDCALL;
        replaceRef(streams[i].buffer,v); streams[i].offset=off; streams[i].stride=stride;
        return S_OK;
    }
    HR SetVertexDeclaration(IDirect3DVertexDeclaration9* d) override {replaceRef(decl,d);bindingsDirty=true;return S_OK;}
    HR SetVertexShader(IDirect3DVertexShader9* v) override {replaceRef(vs,v);bindingsDirty=true;return S_OK;}
    HR SetPixelShader(IDirect3DPixelShader9* p) override {replaceRef(ps,p);bindingsDirty=true;return S_OK;}
    HR SetIndices(IDirect3DIndexBuffer9* i) override {replaceRef(ib,i);bindingsDirty=true;return S_OK;}
    HR SetVertexShaderConstantF(UINT i,const float* p,UINT n) override {return vc.put(i,p,n);}
    HR SetPixelShaderConstantF(UINT i,const float* p,UINT n) override {return pc.put(i,p,n);}
    HR SetVertexShaderConstantB(UINT i,const BOOL* p,UINT n) override {return vb.put(i,p,n);}
    HR SetPixelShaderConstantB(UINT i,const BOOL* p,UINT n) override {return pb.put(i,p,n);}
    HR BeginScene() override {return S_OK;}
    HR EndScene() override {return S_OK;}
    HR Clear(DWORD n,const D3DRECT* r,DWORD flags,D3DCOLOR color,float z,DWORD stencil) override {
        if(recording || (wire.active && (wire.accepting || target!=back))) {view();wire.op(ClearView,{flags,color,bits(z),stencil,n},r,n*sizeof(*r));}
        return S_OK;
    }
    HR DrawPrimitive(D3DPRIMITIVETYPE mode,UINT start,UINT count) override {
        if(recording || (wire.active && (wire.accepting || target!=back))) {prepare(start,elements(mode,count));wire.op(Draw,{mode,0,0,start,count,0,0});}
        return S_OK;
    }
    HR DrawIndexedPrimitive(D3DPRIMITIVETYPE mode,INT base,UINT min,UINT num,UINT start,UINT count) override {
        if(recording || (wire.active && (wire.accepting || target!=back))) {prepare(base+min,num,start,elements(mode,count));wire.op(Draw,{mode,1,UINT(base),start,count,min,num});}
        return S_OK;
    }
    HR Present(const RECT*,const RECT*,HWND,const RGNDATA*) override {
        wire.flush();
        startFrame();
        return S_OK;
    }
};
