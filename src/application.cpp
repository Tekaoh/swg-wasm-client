#include <mss.h>
#include "sharedFoundation/FirstSharedFoundation.h"
#include "clientGame/Game.h"
#include "clientGame/GameNetwork.h"
#include "clientGraphics/Graphics.h"
#include "clientUserInterface/CuiIoWin.h"
#include "clientUserInterface/CuiLoadingManager.h"
#include "clientUserInterface/CuiManager.h"
#include "sharedObject/Object.h"
#include "sharedFoundation/Os.h"
#include "sharedFoundation/Clock.h"
#include "sharedFoundation/MemoryBlockManager.h"
extern int ClientMain(HINSTANCE,HINSTANCE,LPSTR,int);
void externalCommandHandler(const char*){}
namespace {
int screenWidth=1280,screenHeight=720;
bool running=false;
}
int GetSystemMetrics(int metric){
    if(metric==SM_CXSCREEN)return screenWidth;
    if(metric==SM_CYSCREEN)return screenHeight;
    return 0;
}
extern "C" {
// Before startup the native graphics config reads these metrics. Later
// changes must pass through the engine so its cameras, post-processing
// textures, interface and cursor bounds are all resized together.
EMSCRIPTEN_KEEPALIVE int webResize(int width,int height){
    if((height!=540&&height!=720&&height!=1080&&height!=1440)||width!=height*16/9)return 0;
    if(width==screenWidth&&height==screenHeight)return 1;
    int const oldWidth=screenWidth,oldHeight=screenHeight;
    screenWidth=width;
    screenHeight=height;
    if(running){
        auto &input=CuiManager::getIoWin();
        UIPoint cursor;
        input.getCursorLocation(cursor);
        Graphics::resize(width,height);
        CuiManager::setSize(width,height);
        // setSize repacks the HUD but leaves the old cursor position and
        // cached first-person/space aim centre in the previous pixel grid.
        input.resetScreenCenter();
        if(input.getPointerInputActive())
            input.warpCursor(cursor.x*width/oldWidth,cursor.y*height/oldHeight);
        else
            input.warpCursor(width/2,height/2);
    }
    return 1;
}
EMSCRIPTEN_KEEPALIVE int webInit(){
    char args[]="";
    running=ClientMain((HINSTANCE)1,nullptr,args,1)!=0;
    return running;
}
EMSCRIPTEN_KEEPALIVE int webFrame(){
    if(Game::isOver()||Os::isGameOver())return 0;
    Game::runGameLoopOnce(false,nullptr,0,0);
    AIL_serve();
    return !Game::isOver();
}
EMSCRIPTEN_KEEPALIVE void webDisconnect(){
    GameNetwork::disconnectLoginServer();
    GameNetwork::disconnectConnectionServer();
    GameNetwork::update();
}
// Local diagnostics used by the browser smoke test. Nothing goes to the relay.
EMSCRIPTEN_KEEPALIVE unsigned webServerTime(){
    return GameNetwork::getServerSyncStampLong();
}
EMSCRIPTEN_KEEPALIVE const char* webScene(){
    return Game::getSceneId().c_str();
}
EMSCRIPTEN_KEEPALIVE int webLoading(){
    return CuiLoadingManager::getFullscreenLoadingEnabled()||CuiLoadingManager::isLoadingScreenVisible();
}
EMSCRIPTEN_KEEPALIVE const float* webPosition(){
    Object* player=Game::getPlayer();
    if(!player||!player->isInWorld())return nullptr;
    static float point[3];
    const auto &p=player->getPosition_w();
    point[0]=p.x;point[1]=p.y;point[2]=p.z;
    return point;
}
}
