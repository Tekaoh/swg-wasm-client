// The game still manages its mix, spatial sound buckets, fades, stream
// selection and notifications. The browser owns decoding and audio output.
#include <mss.h>
EM_JS(void, audioBegin,(unsigned id,const void* data,unsigned n,float offset,float start,float end,int loop,float l,float r,float rate),{
    if(Module.audio)Module.audio.begin(id,data>>>0,n>>>0,offset,start,end,loop,l,r,rate,HEAPU8);
});
EM_JS(void,audioParams,(unsigned id,float l,float r,float rate),{
    if(Module.audio)Module.audio.params(id,l,r,rate);
});
EM_JS(void,audioStop,(unsigned id),{if(Module.audio)Module.audio.stop(id);});
struct WebDriver{
    int room=ENVIRONMENT_GENERIC;
    float x=0,y=0,z=0,rx=1,ry=0,rz=0;
};
struct WebSample{
    unsigned id=0;
    const U8* data=nullptr;
    unsigned size=0;
    int baseRate=44100,rate=44100,duration=0;
    double time=0,offset=0;
    bool playing=false,spatial=false;
    float left=1,right=1,dry=1,wet=0,occlusion=0,obstruction=0;
    float x=0,y=0,z=0,minDist=0,maxDist=0;
    float lastLeft=-1,lastRight=-1,lastRate=-1;
    int loops=1,loopStart=0,loopEnd=-1;
    AILSAMPLECB callback=nullptr;
    WebStream* stream=nullptr;
};
struct WebStream{
    WebSample sample;
    AILSTREAMCB callback=nullptr;
    std::vector<U8> bytes;
};
namespace {
WebDriver driver;
unsigned nextId=1;
std::unordered_map<unsigned,WebSample*>& voices(){static std::unordered_map<unsigned,WebSample*> map;return map;}
AILFILEOPENCB openFile=nullptr;
AILFILECLOSECB closeFile=nullptr;
AILFILESEEKCB seekFile=nullptr;
AILFILEREADCB readFile=nullptr;
inline unsigned le16(const U8* p){return p[0]|(p[1]<<8);}
inline unsigned le32(const U8* p){return le16(p)|(le16(p+2)<<16);}
bool wave(const U8* p,unsigned n,AILSOUNDINFO& out){
    if(!p||n<44||memcmp(p,"RIFF",4)||memcmp(p+8,"WAVE",4))return false;
    unsigned bytesPerSec=0;
    out={};
    for(unsigned i=12;i<=n-8;){
        unsigned len=le32(p+i+4);
        if(len>n-i-8)return false;
        auto data=p+i+8;
        if(!memcmp(p+i,"fmt ",4)&&len>=16){
            out.format=le16(data);
            out.channels=le16(data+2);
            out.rate=le32(data+4);
            bytesPerSec=le32(data+8);
            out.block_size=le16(data+12);
            out.bits=le16(data+14);
        }else if(!memcmp(p+i,"data",4))out.data_len=len;
        else if(!memcmp(p+i,"fact",4)&&len>=4)out.samples=le32(data);
        i+=8+len+(len&1);
    }
    if(!bytesPerSec||!out.rate||!out.data_len)return false;
    if(!out.samples)out.samples=static_cast<U32>(uint64_t(out.data_len)*out.rate/bytesPerSec);
    return true;
}
void describe(WebSample& s){
    AILSOUNDINFO wav{};
    auto p=s.data;unsigned n=s.size;
    if(wave(p,n,wav)){
        s.rate=s.baseRate=wav.rate;
        s.duration=std::max(1,int(1000.0*wav.samples/wav.rate));return;
    }
    // Estimate MP3 duration until decodeAudioData reports the final value.
    unsigned start=0;
    if(n>10&&!memcmp(p,"ID3",3))start=10+((p[6]&127)<<21)+((p[7]&127)<<14)+((p[8]&127)<<7)+(p[9]&127);
    s.duration=std::max(1,int(n/16));
    const int rates[]={44100,48000,32000};
    const int mpeg1[]={0,32,40,48,56,64,80,96,112,128,160,192,224,256,320};
    const int mpeg2[]={0,8,16,24,32,40,48,56,64,80,96,112,128,144,160};
    for(unsigned i=start;i+4<n&&i<start+4096;++i){
        if(p[i]!=0xff||(p[i+1]&0xe6)!=0xe2)continue;
        int ver=(p[i+1]>>3)&3,bit=p[i+2]>>4,sr=(p[i+2]>>2)&3;
        if(!bit||bit==15||sr==3||ver==1)continue;
        s.rate=s.baseRate=rates[sr]/(ver==3?1:ver==2?2:4);
        s.duration=std::max(1,int(8.0*(n-i)/(ver==3?mpeg1[bit]:mpeg2[bit])));
        break;
    }
}
float speed(HSAMPLE s){return float(s->rate)/s->baseRate;}
double position(HSAMPLE s){
    double ms=s->offset+(s->playing?(emscripten_get_now()-s->time)*speed(s):0);
    if(!s->loops&&s->duration>0&&ms>=s->duration)ms=fmod(ms,s->duration);
    return std::min(std::max(ms,0.0),double(s->duration));
}
void publish(HSAMPLE s,bool begin){
    if(!s||!s->playing)return;
    float l=s->left,r=s->right;
    if(s->spatial){
        float dx=s->x-driver.x,dy=s->y-driver.y,dz=s->z-driver.z;
        float d=sqrt(dx*dx+dy*dy+dz*dz);
        float pan=d>.01f?(dx*driver.rx+dy*driver.ry+dz*driver.rz)/d:0.f;
        float gain=(1-.7f*s->occlusion)*(1-.5f*s->obstruction);
        if(s->maxDist>s->minDist&&d>s->minDist)gain*=std::max(0.f,1-(d-s->minDist)/(s->maxDist-s->minDist));
        l*=gain*sqrt(std::max(0.f,1-pan));r*=gain*sqrt(std::max(0.f,1+pan));
    }
    l=std::max(0.f,std::min(l,1.f));r=std::max(0.f,std::min(r,1.f));
    float rate=speed(s);
    if(begin){
        float ratio=s->size?s->duration/(1000.f*s->size):0;
        audioBegin(s->id,s->data,s->size,s->offset/1000.,s->loopStart*ratio,s->loopEnd*ratio,!s->loops,l,r,rate);
    }else if(std::abs(l-s->lastLeft)>.002f||std::abs(r-s->lastRight)>.002f||rate!=s->lastRate)
        audioParams(s->id,l,r,rate);
    s->lastLeft=l;s->lastRight=r;s->lastRate=rate;
}
void complete(HSAMPLE s){
    if(!s||!s->playing)return;
    s->offset=s->duration;s->playing=false;
    if(s->callback)s->callback(s);
    else if(s->stream&&s->stream->callback)s->stream->callback(s->stream);
}
}
HDIGDRIVER AIL_open_digital_driver(int,int,int,int){return &driver;}
void AIL_set_file_callbacks(AILFILEOPENCB o,AILFILECLOSECB c,AILFILESEEKCB s,AILFILEREADCB r){
    openFile=o;closeFile=c;seekFile=s;readFile=r;
}
void AIL_set_room_type(HDIGDRIVER d,int room){if(d)d->room=room;}
int AIL_room_type(HDIGDRIVER d){return d?d->room:0;}
void AIL_set_listener_3D_position(HDIGDRIVER d,float x,float y,float z){if(d){d->x=x;d->y=y;d->z=z;}}
void AIL_set_listener_3D_orientation(HDIGDRIVER d,float x,float y,float z,float u,float v,float w){
    if(d){d->rx=v*z-w*y;d->ry=w*x-u*z;d->rz=u*y-v*x;}
}
void AIL_set_sample_3D_position(HSAMPLE s,float x,float y,float z){s->spatial=true;s->x=x;s->y=y;s->z=z;}
void AIL_set_sample_3D_distances(HSAMPLE s,float max,float min,int){s->maxDist=max;s->minDist=min;}
void AIL_set_sample_obstruction(HSAMPLE s,float level){s->obstruction=level;}
void AIL_set_sample_occlusion(HSAMPLE s,float level){s->occlusion=level;}
int AIL_file_type(const void* p,U32 n){
    AILSOUNDINFO info{};
    if(wave((const U8*)p,n,info))return info.format==1?AILFILETYPE_PCM_WAV:AILFILETYPE_ADPCM_WAV;
    return n>4?AILFILETYPE_MPEG_L3_AUDIO:AILFILETYPE_UNKNOWN;
}
int AIL_WAV_info(const void* raw,AILSOUNDINFO* info){
    if(!raw||!info)return 0;
    auto p=(const U8*)raw;
    if(memcmp(p,"RIFF",4))return 0;
    unsigned len=le32(p+4);
    return len<32*1024*1024&&wave(p,len+8,*info);
}
HSAMPLE AIL_allocate_sample_handle(HDIGDRIVER){return new WebSample;}
void AIL_release_sample_handle(HSAMPLE s){if(s){AIL_stop_sample(s);delete s;}}
int AIL_active_sample_count(HDIGDRIVER){return voices().size();}
int AIL_set_named_sample_file(HSAMPLE s,const char*,const void* data,U32 len,int){
    if(!s||!data||!len)return 0;
    AIL_stop_sample(s);
    s->data=(const U8*)data;s->size=len;s->offset=0;
    describe(*s);
    return 1;
}
void AIL_set_sample_loop_block(HSAMPLE s,S32 start,S32 end){s->loopStart=std::max(start,0);s->loopEnd=end;}
void AIL_set_sample_loop_count(HSAMPLE s,int n){s->loops=n;}
void AIL_register_EOS_callback(HSAMPLE s,AILSAMPLECB cb){s->callback=cb;}
void AIL_start_sample(HSAMPLE s){
    if(!s||!s->size)return;
    if(s->playing)AIL_stop_sample(s);
    if(s->offset>=s->duration)s->offset=0;
    s->time=emscripten_get_now();s->playing=true;
    s->id=nextId++;voices()[s->id]=s;
    publish(s,true);
}
void AIL_stop_sample(HSAMPLE s){
    if(!s||!s->id)return;
    if(s->playing)audioStop(s->id);
    s->offset=position(s);
    s->playing=false;
    voices().erase(s->id);s->id=0;
}
void AIL_end_sample(HSAMPLE s){AIL_stop_sample(s);if(s)s->offset=0;}
int AIL_sample_status(HSAMPLE s){return s&&s->playing?SMP_PLAYING:SMP_DONE;}
int AIL_sample_position(HSAMPLE s){return s->duration?s->size*position(s)/s->duration:0;}
void AIL_set_sample_position(HSAMPLE s,int bytes){if(s->size)AIL_set_sample_ms_position(s,int(double(bytes)*s->duration/s->size));}
void AIL_sample_ms_position(HSAMPLE s,S32* total,S32* now){
    if(total)*total=s?s->duration:0;
    if(now)*now=s?int(position(s)):0;
}
void AIL_set_sample_ms_position(HSAMPLE s,int ms){
    bool play=s->playing;
    if(play)AIL_stop_sample(s);
    s->offset=std::min(s->duration,std::max(0,ms));
    if(play)AIL_start_sample(s);
}
void AIL_set_sample_playback_rate(HSAMPLE s,int rate){
    if(rate==s->rate||rate<=0)return;
    s->offset=position(s);s->time=emscripten_get_now();s->rate=rate;
}
int AIL_sample_playback_rate(HSAMPLE s){return s->rate;}
void AIL_set_sample_volume_levels(HSAMPLE s,float l,float r){if(s){s->left=l;s->right=r;}}
void AIL_sample_volume_levels(HSAMPLE s,float* l,float* r){*l=s->left;*r=s->right;}
void AIL_set_sample_reverb_levels(HSAMPLE s,float a,float b){s->dry=a;s->wet=b;}
void AIL_sample_reverb_levels(HSAMPLE s,float* a,float* b){*a=s->dry;*b=s->wet;}
HSTREAM AIL_open_stream(HDIGDRIVER,const char* name,int){
    U32 fd=0;
    if(!openFile||!openFile(name,&fd))return nullptr;
    int size=seekFile(fd,0,AIL_FILE_SEEK_END);
    if(size<=0||size>48*1024*1024){closeFile(fd);return nullptr;}
    seekFile(fd,0,AIL_FILE_SEEK_BEGIN);
    std::unique_ptr<WebStream> stream(new WebStream);
    stream->bytes.resize(size);
    const U32 n=readFile(fd,stream->bytes.data(),size);
    closeFile(fd);
    if(n!=size)return nullptr;
    stream->sample.stream=stream.get();
    AIL_set_named_sample_file(&stream->sample,name,stream->bytes.data(),n,0);
    return stream.release();
}
void AIL_set_stream_loop_block(HSTREAM s,int a,int b){AIL_set_sample_loop_block(&s->sample,a,b);}
void AIL_set_stream_loop_count(HSTREAM s,int n){AIL_set_sample_loop_count(&s->sample,n);}
void AIL_register_stream_callback(HSTREAM s,AILSTREAMCB cb){s->callback=cb;}
void AIL_start_stream(HSTREAM s){AIL_start_sample(&s->sample);}
void AIL_close_stream(HSTREAM s){if(s){AIL_stop_sample(&s->sample);delete s;}}
void AIL_stream_ms_position(HSTREAM s,S32* total,S32* now){AIL_sample_ms_position(&s->sample,total,now);}
void AIL_set_stream_ms_position(HSTREAM s,int ms){AIL_set_sample_ms_position(&s->sample,ms);}
int AIL_stream_status(HSTREAM s){return AIL_sample_status(&s->sample);}
HSAMPLE AIL_stream_sample_handle(HSTREAM s){return &s->sample;}
void AIL_shutdown(){while(!voices().empty())AIL_stop_sample(voices().begin()->second);}
extern "C" EMSCRIPTEN_KEEPALIVE void webAudioLength(unsigned id,int ms){
    auto it=voices().find(id);
    if(it!=voices().end()&&ms>0)it->second->duration=ms;
}
extern "C" EMSCRIPTEN_KEEPALIVE void webAudioDone(unsigned id){
    auto it=voices().find(id);if(it==voices().end())return;
    auto s=it->second;voices().erase(it);s->id=0;complete(s);
}
void AIL_serve(){
    std::vector<unsigned> ended;
    for(auto& entry:voices()){
        auto s=entry.second;
        if(s->playing&&s->loops&&position(s)>=s->duration)ended.push_back(s->id);
        else publish(s,false);
    }
    for(auto id:ended){audioStop(id);webAudioDone(id);}
}
