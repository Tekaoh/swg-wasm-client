#include "clientDirectInput/FirstClientDirectInput.h"
#include "clientDirectInput/DirectInput.h"
#include "clientDirectInput/ForceFeedbackEffectTemplate.h"
#include "sharedIoWin/IoWinManager.h"
#include "clientUserInterface/CuiManager.h"
#include <dinput.h>
namespace {
bool installed=false,paused=false,alt=false,winKey=false,fullKey=false;
bool keys[256]={};
float sx=1.f,sy=1.f,sz=1.f;
DirectInput::ScreenShotFunction shot=nullptr;
DirectInput::ToggleWindowedModeFunction toggle=nullptr;
}
short GetKeyState(int code){
    if(code==VK_CONTROL)return (keys[VK_LCONTROL]||keys[VK_RCONTROL])?-32768:0;
    if(code==VK_SHIFT)return (keys[VK_LSHIFT]||keys[VK_RSHIFT])?-32768:0;
    if(code==VK_MENU)return (keys[VK_LMENU]||keys[VK_RMENU])?-32768:0;
    return (unsigned(code)<256&&keys[code])?-32768:0;
}
extern "C" {
EMSCRIPTEN_KEEPALIVE void webKey(int scan,int vk,int down){
    if(!installed||paused||scan<=0||scan>255)return;
    if(vk>0&&vk<256)keys[vk]=!!down;
    if(alt&&scan==DIK_LALT)return;
    if(down&&scan==DIK_SYSRQ&&shot){shot();return;}
    if(down&&scan==DIK_RETURN&&GetKeyState(VK_MENU)&&toggle){toggle();return;}
    if(down)IoWinManager::queueKeyDown(0,scan);
    else IoWinManager::queueKeyUp(0,scan);
}
EMSCRIPTEN_KEEPALIVE void webButton(int button,int down){
    if(!installed||paused||button<0||button>7)return;
    if(button<3)keys[button==0?VK_LBUTTON:button==1?VK_RBUTTON:VK_MBUTTON]=!!down;
    if(down)IoWinManager::queueMouseButtonDown(0,button);
    else IoWinManager::queueMouseButtonUp(0,button);
}
EMSCRIPTEN_KEEPALIVE void webMouse(int x,int y,int dx,int dy,int wheel){
    if(!installed||paused)return;
    if(x>=0&&y>=0)IoWinManager::queueSetSystemMouseCursorPosition(x,y);
    if(dx)IoWinManager::queueMouseTranslateX(0,sx*dx);
    if(dy)IoWinManager::queueMouseTranslateY(0,sy*dy);
    if(wheel)IoWinManager::queueMouseTranslateZ(0,sz*wheel);
}
EMSCRIPTEN_KEEPALIVE int webPointer(){return installed&&CuiManager::getPointerInputActive();}
EMSCRIPTEN_KEEPALIVE void webReset(){
    if(!installed)return;
    memset(keys,0,sizeof(keys));
    IoWinManager::queueInputReset();
}
}
void DirectInput::install(HINSTANCE,HWND,DWORD,IsWindowedFunction){installed=true;}
void DirectInput::remove(){installed=false;}
bool DirectInput::isInstalled(){return installed;}
void DirectInput::suspendInput(){webReset();paused=true;}
void DirectInput::resumeInput(){paused=false;}
void DirectInput::unacquireAllDevices(){webReset();}
void DirectInput::inputLanguageChanged(){}
bool DirectInput::getFullscreenWindowsKeyEnabled(){return fullKey;}
void DirectInput::setFullscreenWindowsKeyEnabled(bool b){fullKey=b;}
bool DirectInput::getWindowedWindowsKeyEnabled(){return winKey;}
void DirectInput::setWindowedWindowsKeyEnabled(bool b){winKey=b;}
void DirectInput::setScreenShotFunction(ScreenShotFunction f){shot=f;}
void DirectInput::setToggleWindowedModeFunction(ToggleWindowedModeFunction f){toggle=f;}
void DirectInput::setRequestDebugMenuFunction(RequestDebugMenuFunction){}
void DirectInput::setIgnoreLAlt(bool ignore){alt=ignore;}
bool DirectInput::getScanCodeKeyName(uint8 scan,std::string& dest){
    static const char* names[256]={
#include "keynames.inc"
    };
    if(!names[scan])return false;
    dest=names[scan];return true;
}
void DirectInput::update(){ForceFeedbackEffectTemplate::update();}
bool DirectInput::isMouseAvailable(){return true;}
void DirectInput::setMouseScale(float x,bool fx,float y,bool fy,float z,bool fz){
    sx=(fx?-1.f:1.f)/(x?x:1);sy=(fy?-1.f:1.f)/(y?y:1);sz=(fz?-1.f:1.f)/(z?z:1);
}
DirectInput::ForceFeedbackEffect::ForceFeedbackEffect(){}
DirectInput::ForceFeedbackEffect::~ForceFeedbackEffect(){}
bool DirectInput::enumForceFeedbackEffectIntoTemplate(std::string const&,ForceFeedbackEffectTemplate*){return false;}
bool DirectInput::destroyForceFeedbackEffect(ForceFeedbackEffect* effect){delete effect;return true;}
int DirectInput::getMaximumNumberOfJoysticks(){return 4;}
int DirectInput::getMaximumNumberOfSlidersPerJoystick(){return 2;}
int DirectInput::getNumberOfJoysticksAvailable(){return 0;}
bool DirectInput::isJoystickAvailable(int){return false;}
bool DirectInput::isSliderAvailable(int,int){return false;}
void DirectInput::setJoystickTranslationRange(int,float,float,bool,float,float,bool,float,float,bool){}
void DirectInput::setJoystickTranslationDeadZone(int,float,float,float){}
void DirectInput::setJoystickTranslationSaturation(int,float,float,float){}
void DirectInput::setJoystickRotationRange(int,float,float,bool,float,float,bool,float,float,bool){}
void DirectInput::setJoystickRotationDeadZone(int,float,float,float){}
void DirectInput::setJoystickRotationSaturation(int,float,float,float){}
void DirectInput::setJoystickSliderRange(int,int,float,float,bool){}
void DirectInput::setJoystickSliderDeadZone(int,int,float){}
void DirectInput::setJoystickSliderSaturation(int,int,float){}
void DirectInput::reaquireJoystick(){}
