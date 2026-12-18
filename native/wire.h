#pragma once
#include <cstdint>
#include <vector>
#include <cstring>
#include <initializer_list>

// All words are unsigned, little endian. Headers and payloads are word aligned.
enum Op : uint32_t {
    Define=1, Upload, Image, Drop, States, Samplers, Viewport, Scissor, Bind,
    Stream, TextureSlot, VertexFloats, PixelFloats, VertexBools, PixelBools,
    ClearView, Draw, Target, CopyTarget, BeginBake
};
enum Kind : uint32_t { Vertex=1, Index, VertexShader, PixelShader, Layout, Texture2D, Cube, Volume };
using Words=std::initializer_list<uint32_t>;
using Bytes=std::vector<unsigned char>;
static uint32_t bits(float f) { uint32_t n; std::memcpy(&n,&f,4); return n; }

EM_JS(void, webSubmitFrame, (const void* data,unsigned size), {
    Module.drawFrame(HEAPU8.buffer.slice(data>>>0,(data+size)>>>0));
});
class Wire {
    uint32_t frame=0;
    std::vector<uint32_t> data;
public:
    uint32_t epoch=1;
    bool active=true,accepting=true;
    bool capturing=false;
    void start(uint32_t w,uint32_t h) {
        // Device::Reset can follow Present's start() before the next draw.
        // Keep the Drop commands emitted by the device-lost callbacks so
        // the browser frees the previous framebuffers and depth storage.
        if(data.size()>=5&&data[0]==0x31425704){
            data[2]=w;
            data[3]=h;
            return;
        }
        data={0x31425704,++frame,w,h,GetTickCount()};
        active=accepting=true;
    }
    void capture(bool) {}
    std::vector<uint32_t> finishCapture(){return {};}
    void replay(const std::vector<uint32_t>&) {}
    void close(){active=accepting=false;data.clear();}
    void op(Op code,Words args,const void* payload=nullptr,size_t len=0){
        if(!active)return;
        const size_t words=args.size()+((len+3)>>2);
        const auto at=data.size();
        if(at+2+words>32*1024*1024){report("Frame too large");abort();}
        data.resize(at+2+words);
        auto p=data.data()+at;
        p[0]=code;
        p[1]=words;
        std::memcpy(p+2,args.begin(),args.size()*4);
        if(len)std::memcpy(p+2+args.size(),payload,len);
    }
    void flush(){
        if(active&&data.size()>5)webSubmitFrame(data.data(),data.size()*4);
        data.clear();
    }
};
static Wire wire;
