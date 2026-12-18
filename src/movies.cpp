// CutScene owns Video instances and keeps the normal playback/skip logic.
// The actual decoder is a video element on the browser's main thread.
#include "clientGraphics/FirstClientGraphics.h"
#include "clientGraphics/VideoList.h"
#include "clientGraphics/Video.h"
#include <emscripten.h>
EM_JS(int, webStartMovie, (const char* name), {
    return Module.movies ? Module.movies.play(UTF8ToString(name)) : 0;
});
EM_JS(int, webMovieStatus, (int id,int what), {
    var m=Module.movies;
    if(!m || m.current!==id)return what===0?1:0;
    return what===0?0:(what===1?m.clip.width:m.clip.height);
});
EM_JS(void, webStopMovie, (int id), {
    if(Module.movies)Module.movies.stop(id);
});
EM_JS(void, webMovieVolume, (int id,int value), {
    if(Module.movies)Module.movies.volume(id,Math.min(1,Math.max(0,value/32768)));
});
namespace {
    class BrowserVideo final: public Video {
        int id;
    public:
        BrowserVideo(const char* name,int handle): Video(name),id(handle) {}
        ~BrowserVideo() override { webStopMovie(id); }
        int getLoopCount() const override { return webMovieStatus(id,0); }
        int getWidth() const override { return webMovieStatus(id,1); }
        int getHeight() const override { return webMovieStatus(id,2); }
        bool canStretchBlt() const override { return true; }
        bool performDrawing(int,int,int,int) override { return true; }
        void setVolume(unsigned,int value) override { webMovieVolume(id,value); }
    };
}
Video* VideoList::fetch(const char* name) {
    if(!name || !*name)return nullptr;
    int handle=webStartMovie(name);
    if(!handle)return nullptr;
    auto* video=new BrowserVideo(name,handle);
    video->fetch();
    return video;
}
