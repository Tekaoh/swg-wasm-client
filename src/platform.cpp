#include "sharedFoundation/FirstSharedFoundation.h"
#include "sharedFoundation/Os.h"
#include "sharedFoundation/Clock.h"
#include "sharedMemoryManager/MemoryManager.h"
#include <malloc.h>
namespace {
int updates=0;
int memoryLimit=768;
bool stopped=false, focused=true;
Os::QueueCharacterHookFunction characters=nullptr;
Os::QueueKeyDownHookFunction keyDown=nullptr;
Os::LostFocusHookFunction loseFocus=nullptr;
Os::AcquiredFocusHookFunction gainFocus=nullptr, gainFocus2=nullptr;
Os::SetSystemMouseCursorPositionHookFunction moveCursor=nullptr,moveCursor2=nullptr;
}
extern "C" {
EMSCRIPTEN_KEEPALIVE void webChar(int c){if(characters)characters(0,c);}
EMSCRIPTEN_KEEPALIVE void webFocus(int next){
  if(focused==!!next)return;
  focused=!!next;
  if(!focused&&loseFocus)loseFocus();
  if(focused&&gainFocus)gainFocus();
  if(focused&&gainFocus2)gainFocus2();
}
EMSCRIPTEN_KEEPALIVE void webQuit(){stopped=true;}
}
void Os::install(HINSTANCE,const char*,HICON,HICON){install();}
void Os::install(HWND,bool){install();}
void Os::install(){updates=0;stopped=false;}
bool Os::isGameOver(){return stopped;}
bool Os::isMainThread(){return true;}
bool Os::wasFocusLost(){return !focused;}
void Os::checkChildThreads(){}
void Os::setProcessPriority(Priority){}
bool Os::update(){++updates;Clock::update();return !stopped;}
void Os::returnFromAbort(){}
void Os::abort(){stopped=true;::abort();}
void Os::enablePopupDebugMenu(){}
void Os::requestPopupDebugMenu(){}
bool Os::createDirectories(const char* name){
    std::string path=name?name:"";
    std::replace(path.begin(),path.end(),'\\','/');
    for(size_t i=1;i<=path.size();i++)if(i==path.size()||path[i]=='/'){
        if(::mkdir(path.substr(0,i).c_str(),0700)&&errno!=EEXIST)return false;
    }
    return true;
}
bool Os::writeFile(const char* name,const void* data,int length){
    FILE* f=fopen(name,"wb");if(!f)return false;
    bool ok=int(fwrite(data,1,length,f))==length;
    fclose(f);return ok;
}
HWND Os::getWindow(){return (HWND)1;}
bool Os::engineOwnsWindow(){return true;}
int Os::getNumberOfUpdates(){return updates;}
char* Os::getLastError(){const auto old=strerror(errno);auto out=new char[strlen(old)+1];return strcpy(out,old);}
const char* Os::getProgramName(){return "SwgClient";}
const char* Os::getShortProgramName(){return "SwgClient";}
const char* Os::getProgramStartupDirectory(){return "/game";}
void Os::setIsGdiVisibleHookFunction(IsGdiVisibleHookFunction){}
void Os::setLostFocusHookFunction(LostFocusHookFunction f){loseFocus=f;}
void Os::setQueueCharacterHookFunction(QueueCharacterHookFunction f){characters=f;}
void Os::setSetSystemMouseCursorPositionHookFunction(SetSystemMouseCursorPositionHookFunction f){moveCursor=f;}
void Os::setSetSystemMouseCursorPositionHookFunction2(SetSystemMouseCursorPositionHookFunction f){moveCursor2=f;}
void Os::setAcquiredFocusHookFunction(AcquiredFocusHookFunction f){gainFocus=f;}
void Os::setAcquiredFocusHookFunction2(AcquiredFocusHookFunction f){gainFocus2=f;}
void Os::setGetHardwareMouseCursorEnabled(GetHardwareMouseCursorEnabled){}
void Os::setGetOtherAdapterRectsHookFunction(GetOtherAdapterRectsHookFunction){}
void Os::setWindowPositionChangedHookFunction(WindowPositionChangedHookFunction){}
void Os::setDisplayModeChangedHookFunction(DisplayModeChangedHookFunction){}
void Os::setInputLanguageChangedHookFunction(InputLanguageChangedHookFunction){}
void Os::setIMEHookFunction(IMEHookFunction){}
void Os::setQueueKeyDownHookFunction(QueueKeyDownHookFunction f){keyDown=f;}
Os::ThreadId Os::getThreadId(){return 1;}
void Os::setThreadName(ThreadId,const char*){}
void Os::sleep(int){}
time_t Os::getRealSystemTime(){return time(nullptr);}
void Os::convertTimeToGMT(const time_t& t,tm& out){gmtime_r(&t,&out);}
time_t Os::convertGMTToTime(const tm& value){tm copy=value;return timegm(&copy);}
void Os::buildRelativePath(const char*base,const char*target,std::string& dest){dest=target;if(base&&dest.find(base)==0)dest.erase(0,strlen(base));}
bool Os::getAbsolutePath(const char*name,char*dest,int max){
    int n=snprintf(dest,max,"%s%s",name[0]=='/'?"":"/game/",name);
    return n>=0&&n<max;
}
bool Os::copyTextToClipboard(const char*){return false;}
bool Os::getUserName(char*buf,int&size){if(size<7)return false;strcpy(buf,"player");size=7;return true;}
Os::OsPID_t Os::getProcessId(){return 1;}
bool Os::isFocused(){return focused;}
bool Os::launchBrowser(std::string const&){return false;}
bool Os::isNumPadValue(unsigned char c){return c&&strchr("0123456789/*-+.",c);}
bool Os::isNumPadChar(unsigned char){return false;}

MemoryManager::MemoryManager(){}
MemoryManager::~MemoryManager(){}
void MemoryManager::setLimit(int mb,bool,bool){if(mb>=128)memoryLimit=mb;}
int MemoryManager::getLimit(){return memoryLimit;}
bool MemoryManager::isHardLimit(){return false;}
void MemoryManager::registerDebugFlags(){}
void MemoryManager::debugReport(){}
void MemoryManager::debugReportMap(){}
bool MemoryManager::reportToFile(const char*,bool){return false;}
int MemoryManager::getCurrentNumberOfAllocations(){return 0;}
unsigned long MemoryManager::getCurrentNumberOfBytesAllocated(int){return mallinfo().uordblks;}
unsigned long MemoryManager::getCurrentNumberOfBytesAllocatedNoLeakTest(){return getCurrentNumberOfBytesAllocated();}
int MemoryManager::getMaximumNumberOfAllocations(){return 0;}
unsigned long MemoryManager::getMaximumNumberOfBytesAllocated(){return emscripten_get_heap_size();}
int MemoryManager::getSystemMemoryAllocatedMegabytes(){return int(emscripten_get_heap_size()>>20);}
void* MemoryManager::allocate(size_t n,uint32,bool,bool){return ::malloc(n?n:1);}
void MemoryManager::free(void*p,bool){::free(p);}
void MemoryManager::own(void*){}
void* MemoryManager::reallocate(void*p,size_t n){return ::realloc(p,n);}
void MemoryManager::verify(bool,bool){}
void MemoryManager::setReportAllocations(bool){}
void MemoryManager::report(){}
