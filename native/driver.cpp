// Direct3D 9 commands recorded in the WebAssembly worker for WebGL 2.
#define WIN32_LEAN_AND_MEAN
#define NOMINMAX

#include <windows.h>
#include <d3d9.h>
#include <cstdio>
#include <cstdarg>
#include <algorithm>
#include <array>
#include <memory>
#include <atomic>
#include <utility>
#include <unordered_map>
#include <vector>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <limits>

static void report(const char* fmt,...) {
    va_list ap;
    va_start(ap,fmt);
    std::vfprintf(stderr,fmt,ap);
    std::fprintf(stderr,"\n");
    va_end(ap);
}
#define HR HRESULT WINAPI
#include "generated.h"
#include "wire.h"
static std::atomic<uint32_t> nextId{1};
static IDirect3DDevice9* device=nullptr;

template<class Stub> class Ref: public Stub {
    std::atomic<ULONG> refs{1};
public:
    virtual ~Ref()=default;
    HR QueryInterface(REFIID iid,void** to) override {
        if(!to) return E_POINTER;
        *to=static_cast<Stub*>(this);
        this->AddRef();
        return S_OK;
    }
    ULONG WINAPI AddRef() override {return ++refs;}
    ULONG WINAPI Release() override {
        auto n=--refs;
        if(!n) delete this;
        return n;
    }
    HR GetDevice(IDirect3DDevice9** out) {
        if(!out||!device) return D3DERR_INVALIDCALL;
        device->AddRef(); *out=device; return S_OK;
    }
};
template<class T> static void replaceRef(T*& old,T* val) {
    if(val) val->AddRef();
    if(old) old->Release();
    old=val;
}
template<class T> static HRESULT give(T* ptr,T** out) {
    if(!ptr || !out) return D3DERR_NOTFOUND;
    ptr->AddRef(); *out=ptr; return S_OK;
}

struct Asset {
    const uint32_t id=nextId++;
    uint32_t sent=0;
    Kind kind;
    Asset(Kind k):kind(k) {}
    virtual ~Asset() {
        if(sent && sent==wire.epoch) wire.op(Drop,{id});
    }
    virtual void sync()=0;
};
template<class T> static uint32_t syncId(T* obj) {
    if(!obj) return 0;
    Asset* a=dynamic_cast<Asset*>(obj);
    if(!a) return 0;
    a->sync();
    return a->id;
}
template<class T> struct Buffer: Ref<T>,Asset {
    Bytes bytes;
    uint32_t start=UINT_MAX, end=0, fmt, usage;
    Buffer(Kind k,uint32_t len,uint32_t f,uint32_t u):Asset(k),bytes(len),fmt(f),usage(u) {}
    HR Lock(UINT off,UINT len,void** data,DWORD flags) override {
        if(off>bytes.size() || len>bytes.size()-off) return D3DERR_INVALIDCALL;
        if(!len) len=bytes.size()-off;
        if(!(flags&D3DLOCK_READONLY)) {
            start=std::min(off,start);
            end=std::max(off+len,end);
        }
        *data=bytes.data()+off;
        return S_OK;
    }
    HR Unlock() override {return S_OK;}
    // The game can reserve an entire ring then use just one quad. Send
    // the draw range, never the unused tail or an unrelated ring region.
    void range(uint32_t off,uint32_t len) {
        if(!(usage&D3DUSAGE_DYNAMIC) || !len || off>bytes.size() || len>bytes.size()-off) return;
        wire.op(Upload,{id,off,len},bytes.data()+off,len);
    }
    D3DRESOURCETYPE WINAPI GetType() override {return kind==Index?D3DRTYPE_INDEXBUFFER:D3DRTYPE_VERTEXBUFFER;}
    void sync() override {
        if(sent!=wire.epoch) {
            wire.op(Define,{id,kind,(uint32_t)bytes.size(),fmt,usage});
            start=0; end=bytes.size();
            sent=wire.epoch;
        }
        if(usage&D3DUSAGE_DYNAMIC) return;
        if(start<end) {
            wire.op(Upload,{id,start,end-start},bytes.data()+start,end-start);
            start=UINT_MAX; end=0;
        }
    }
};
template<class T> struct Immutable: Ref<T>,Asset {
    Bytes data;
    Immutable(Kind k,const void* p,size_t size):Asset(k),data((const BYTE*)p,(const BYTE*)p+size) {}
    void sync() override {
        if(sent==wire.epoch) return;
        wire.op(Define,{id,kind,(uint32_t)data.size(),0,0},data.data(),data.size());
        sent=wire.epoch;
    }
};
// Shader version, instructions (including literal operands) and END. Debug
// comment tables have no execution semantics and stay in the game process.
static Bytes shaderCode(const DWORD* src) {
    Bytes out;
    auto push=[&](DWORD w) {
        auto i=out.size(); out.resize(i+4);
        std::memcpy(&out[i],&w,4);
    };
    push(src[0]);
    const bool sm2=(src[0]&0xff00)>=0x200;
    for(unsigned i=1;i<65536;) {
        DWORD tok=src[i++];
        if((tok&0xffff)==D3DSIO_COMMENT) { i+=(tok>>16)&0x7fff; continue; }
        push(tok);
        if(tok==D3DSIO_END) break;
        if(sm2) {
            unsigned n=(tok>>24)&15;
            while(n--) push(src[i++]);
        } else if((tok&0xffff)==D3DSIO_DEF) {
            for(int n=0;n<5;n++) push(src[i++]);
        }
    }
    return out;
}

#include "texture.h"
#include "device.h"
#include "adapter.h"

extern "C" IDirect3D9* WINAPI Direct3DCreate9(UINT sdk) {

    report("Starting web draw device, SDK %u",sdk);
    return new Adapter;
}
extern "C" int WINAPI D3DPERF_BeginEvent(D3DCOLOR,const WCHAR*) {return 0;}
extern "C" int WINAPI D3DPERF_EndEvent() {return 0;}
extern "C" void WINAPI D3DPERF_SetMarker(D3DCOLOR,const WCHAR*) {}
