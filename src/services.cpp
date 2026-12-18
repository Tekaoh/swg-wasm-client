// External desktop services with no browser equivalent. None of these
// adapters loads a native library or connects to an external host.
#include "sharedFoundation/FirstSharedFoundation.h"
#include "clientUserInterface/FirstClientUserInterface.h"
#include "external/3rd/library/ui/src/win32/UIStlFwd.h"
#include "sharedFoundation/NetworkId.h"
#include "sharedDebug/DebugHelp.h"
#include "sharedFoundation/FloatingPointUnit.h"
#include "sharedRemoteDebugServer/SharedRemoteDebugServer.h"
#include "sharedSynchronization/RecursiveMutex.h"
#include "clientGame/ClientHeadTracking.h"
#include "clientGraphics/VideoList.h"
#include "clientBugReporting/ClientBugReporting.h"
#include "clientUserInterface/CuiVoiceChatManager.h"
#include "engine/client/library/clientUserInterface/src/shared/core/IMEManager.h"
#include "external/3rd/library/ui/src/win32/UIClipboard.h"
#include "external/3rd/library/libEverQuestTCG/src/win32/libEverQuestTCG.h"
extern "C" {
    void *(*pcre_malloc)(size_t)=malloc;
    void (*pcre_free)(void*)=free;
}
void SharedRemoteDebugServer::install(){}
void SharedRemoteDebugServer::remove(){}
void ClientHeadTracking::install(){}
bool ClientHeadTracking::isSupported(){return false;}
bool ClientHeadTracking::getEnabled(){return false;}
void ClientHeadTracking::setEnabled(bool){}
void ClientHeadTracking::getYawAndPitch(float& y,float& p){y=p=0;}
bool ClientBugReporting::sendMail(const std::string&,const std::string&,const std::string&,const std::string&,const std::vector<std::string>&,bool){return false;}
void DebugHelp::getCallStack(uint32* stack,int n){if(n>0)memset(stack,0,sizeof(*stack)*n);}
bool DebugHelp::lookupAddress(uint32,char*,char*,int,int&){return false;}
bool DebugHelp::writeMiniDump(const char*,PEXCEPTION_POINTERS){return false;}
WORD FloatingPointUnit::getControlWord(){return 0x37f;}
void FloatingPointUnit::setControlWord(WORD){}
namespace VideoListNamespace {
    RecursiveMutex s_criticalSection;
    void _onVideoDelete(const Video*){}
}
namespace {
    UIString localClipboard;
    UIWidget* imeContext=nullptr;
    bool consumeEnter=false;
}
UIClipboard* UIClipboard::gSingleton=nullptr;
UIClipboard::UIClipboard()=default;
UIClipboard::~UIClipboard()=default;
void UIClipboard::SetText(const UIString& text){localClipboard=text;}
void UIClipboard::GetText(UIString& text)const{text=localClipboard;}
void UIClipboard::EraseText(){localClipboard.clear();}
void IMEManager::install(bool){}
void IMEManager::remove(){}
Unicode::String& IMEManager::GetCompString(){static Unicode::String s;return s;}
unsigned char* IMEManager::GetCompStringAttrs(){static unsigned char empty=0;return &empty;}
unsigned int IMEManager::GetCompCaratIndex(){return 0;}
CandidateList_t& IMEManager::GetCandidateList(){static CandidateList_t candidates;return candidates;}
void IMEManager::SetEnabled(bool){}
bool IMEManager::GetEnabled(){return false;}
void IMEManager::SetContextWidget(UIWidget* w){imeContext=w;}
UIWidget* IMEManager::GetContextWidget(){return imeContext;}
int IMEManager::GetSelectedCandidateIndex(){return 0;}
int IMEManager::GetSelectedCandidate(){return 0;}
int IMEManager::GetNumCandidates(){return 0;}
void IMEManager::SetMaxCandidatesPerPage(unsigned){}
void IMEManager::ResendCharacter(unsigned short){}
void IMEManager::SetConsumeEnter(bool b){consumeEnter=b;}
bool IMEManager::GetConsumeEnter(){return consumeEnter;}
bool IMEManager::GetCandidateListOpen(){return false;}
void IMEManager::SetIMEOpenStatusNotifyFunction(IMEStatusFunctionPointer){}
void IMEManager::ClearCompositionString(){GetCompString().clear();}

using Voice=CuiVoiceChatManager;
Voice::CuiVoiceChatManager():m_callback(nullptr),m_eventHandler(nullptr),m_pushToTalkKeyDown(false),
    m_someoneWasSpeakingLastUpdate(false),m_disabledByServer(true),m_preventAutoLogin(true),
    m_localLogoutRequest(false),m_otherPlayer(false){}
Voice::~CuiVoiceChatManager()=default;
void Voice::receiveMessage(MessageDispatch::Emitter const&,MessageDispatch::MessageBase const&){}
void Voice::install(){}
void Voice::remove(){}
void Voice::update(float){}
bool Voice::getVoiceChatEnabled(){return false;}
bool Voice::getVoiceChatDisabledByServer(){return true;}
void Voice::setVoiceChatEnabled(bool){}
void Voice::setUseAdvancedChannelSelection(bool){}
Voice::UserInfo const& Voice::getUserInfo(){static UserInfo empty;return empty;}
bool Voice::isLoggedIn(){return false;}
void Voice::shortlistRemoveChannel(std::string const&){}
std::set<std::string> const & Voice::getShortlistedChannels(){static std::set<std::string> empty;return empty;}
bool Voice::canChannelBeRemovedFromShortlist(std::string const&){return false;}
bool Voice::doIHaveModeratorPowersInChannel(std::string const&){return false;}
void Voice::requestLeaveChannel(std::string const&){}
bool Voice::getChannelDisplayName(std::string const&,std::string&){return false;}
std::string const& Voice::getSpeakingToChannel(){static std::string empty;return empty;}
void Voice::setChannelSimpleMode(std::string const&){}
bool Voice::findChannelData(std::string const&,VoiceChatChannelData&){return false;}
bool Voice::eraseChannelData(std::string const&){return false;}
bool Voice::isParticipantMe(ParticipantId const&){return false;}
bool Voice::isThisObjectSpeaking(NetworkId const&){return false;}
void Voice::channelInvite(NetworkId const&,std::string const&,std::string const&){}
void Voice::channelKick(NetworkId const&,std::string const&,std::string const&){}
std::string Voice::getMyPrivateChannelName(){return {};}
void Voice::setLocalParticipantVolume(ParticipantId const&,float){}
bool Voice::setLocalParticipantMute(ParticipantId const&,bool){return false;}
void Voice::setShowFlybar(bool){}
void Voice::setUsePushToTalkForceUpdate(bool){}
bool Voice::getUsePushToTalk(){return false;}
void Voice::pushToTalkKeyPressed(bool){}
bool Voice::getPushToTalkKeyPressed(){return false;}
void Voice::getAllParticipants(std::list<ActiveSpeaker>& out){out.clear();}
bool Voice::getParticipantData(ParticipantId const&,ActiveSpeaker&){return false;}
bool Voice::getCurrentSpeakerInfo(ActiveSpeaker&){return false;}
Voice::ParticipantId const& Voice::getCurrentActiveSpeakerId(){static ParticipantId empty;return empty;}
std::string Voice::getCsReportString(){return {};}
void Voice::forceLogin(){}
bool Voice::isOtherPlayer(){return false;}

namespace libEverQuestTCG {
bool init(const char*,HostProcessType,RealmType){return false;}
void setDesktopWindow(HWND){}
void setNavigateCallback(NavigateProc){}
void setNavigateWithPostDataCallback(NavigateWithPostDataProc){}
void setPlaySoundCallback(PlaySoundProc){}
void setPlayMusicCallback(PlayMusicProc){}
void setSetSoundVolumeCallback(SetSoundVolumeProc){}
void setSetMusicVolumeCallback(SetMusicVolumeProc){}
void setStopAllSoundsCallback(StopAllSoundsProc){}
void setSetWindowStateCallback(SetWindowStateProc){}
bool isLaunched(){return false;}
unsigned getWindows(Window**,unsigned){return 0;}
void release(){}
void update(){}
bool Window::canGetFocus()const{return false;}
bool Window::getWindowSurfaceData(void**,unsigned*,unsigned*,unsigned*){return false;}
void Window::setFocus(bool){}
void Window::setLocation(int,int){}
void Window::setSize(unsigned,unsigned){}
void Window::close(){}
#define WEB_MOUSE_FN(name) void Window::on##name(int,int,int,int,unsigned){}
WEB_MOUSE_FN(LeftMouseDown) WEB_MOUSE_FN(LeftMouseUp) WEB_MOUSE_FN(LeftMouseDoubleClick)
WEB_MOUSE_FN(MiddleMouseDown) WEB_MOUSE_FN(MiddleMouseUp) WEB_MOUSE_FN(MiddleMouseDoubleClick)
WEB_MOUSE_FN(RightMouseDown) WEB_MOUSE_FN(RightMouseUp) WEB_MOUSE_FN(RightMouseDoubleClick)
WEB_MOUSE_FN(MouseMove)
#undef WEB_MOUSE_FN
void Window::onMouseWheel(int,int,int,int,int,unsigned){}
bool Window::onKeyDown(int,unsigned,int,int,int){return false;}
bool Window::onKeyUp(int,unsigned,int,int,int){return false;}
}
