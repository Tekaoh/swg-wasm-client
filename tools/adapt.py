import re, os
def adapt(f,s):
    name=os.path.basename(f)
    if f.endswith('src/shared/StlForwardDeclaration.h') or f.endswith('src/win32/UIStlFwd.h'):
        pre=name.startswith('UI')
        return '#pragma once\n#define FORWARD_TYPENAME typename\n'+s[s.index('template <class _Tp, class _Alloc = std::allocator<_Tp> > struct '):s.rindex('#endif')].replace('FORWARD_TYPENAME ','typename ')
    if f.endswith('src/win32/FirstPlatform.h'):
        s=s[:s.index('#if COMPILE_DLL')]+'\n#define DLLEXPORT\n#include <windows.h>\n#include "PlatformGlue.h"\n#endif\n'
    if f.endswith('src/win32/PlatformGlue.h'):
        return '''#pragma once
#define UINT64_FORMAT_SPECIFIER "%llu"
#define INT64_FORMAT_SPECIFIER "%lli"
#define UINT64_LITERAL(a) a ## ull
#define INT64_LITERAL(a) a ## ll
'''
    if name.endswith(('.h','.cpp','.hpp','.inl')):
        s=re.sub(r'(#\s*(?:if|elif|ifndef|ifdef)\b[^\n]*?)\b_WIN32\b',r'\1WIN32',s)
        s=s.replace('I64u','llu').replace('I64i','lli').replace('I64d','lld').replace('I64x','llx')
    if name=='ClientMain.cpp':
        s=s.replace('LoadIcon(hInstance, MAKEINTRESOURCE(IDI_ICON1))','nullptr').replace('LoadIcon(hInstance, MAKEINTRESOURCE(IDI_ICON2))','nullptr')
        s=re.sub(r'\bSetLastError\(0\);.*?else\s*\n\s*{',r'{',s,flags=re.S)
        s=s.replace('SetupSharedFile::install(true','SetupSharedFile::install(false')
        s=s.replace('data.clockUsesSleep = true;', 'data.clockUsesSleep=false;data.clockUsesRecalibrationThread=false;')
        s=s.replace('data.frameRateLimit = 144.f;','data.frameRateLimit = 0.f;')
        s=s.replace('SetupClientBugReporting::install();','').replace('SwgCuiG15Lcd::initializeLcd();','')
        s=s.replace('VideoList::install(Audio::getMilesDigitalDriver());','')
        s=s.replace('SetupSharedFoundation::callbackWithExceptionHandling(Game::run);','Game::run();return 1;')
        s=s.replace('if (semaphore)\n\t\tCloseHandle(semaphore);','')
        s=re.sub(r'^(\s*)(Setup\w+::install\()',r'\1fprintf(stderr,"Starting \2\\n");\2',s,flags=re.M)
    if name=='Game.cpp' and '/core/' in f:
        # Use the actual chosen terrain to load just its archive ranges.
        # Untouched/offline hosts have no callback, so the file API suffices.
        assignment='ms_nextScene = &sc;'
        if s.count(assignment)!=1:raise ValueError('Scene creation changed')
        s=s.replace(assignment,assignment+'''
    EM_ASM({if (Module.enterTerrain && $0) Module.enterTerrain(UTF8ToString($0));},sc.m_terrainFilename);''')
        s=re.sub(r'\bwhile \(!isOver\(\)\)\s*{\s*runGameLoopOnce\(false, NULL, 0, 0\);\s*}',r'return; // webFrame owns the browser worker schedule',s)
    if name=='SetupSharedFoundation.cpp':
        s=s[:s.index('namespace FatalNamespace')]+s[s.index('static void setFatalVersionString'):]
        s=s.replace('ms_writeMiniDumps = data.writeMiniDumps;','').replace('SetUnhandledExceptionFilter(MyUnhandledExceptionFilter);','')
        s=s.replace('RegistryKey::install(data.productRegistryKey);','')
    if name=='Clock.cpp':
        s=s.replace('ms_timeZone = timezone;', 'ms_timeZone = 0;')
        s=s.replace('void Clock::limitFrameRate(void)\n{','void Clock::limitFrameRate(void)\n{\n\treturn;')
    if name=='FileStreamer.cpp':
        s=s.replace('ms_useThread = useThread;', 'ms_useThread=false;')
    if name=='OsNewDel.h' and '/src/'in f:
        return '#pragma once\nenum MemoryManagerNotALeak{MM_notALeak};\ninline void *operator new(size_t n,MemoryManagerNotALeak){return ::operator new(n);}\ninline void operator delete(void *p,MemoryManagerNotALeak){::operator delete(p);}\n'
    if name=='FloatMath.h':s=s.replace('#if _MSC_VER < 1300','#if 0')
    if name=='Misc.h':s=s.replace('inline void *memmove(', 'inline void *imemmove(').replace('source, static_cast<uint>(length)','source, static_cast<size_t>(length)')
    if name=='UnicodeUtils.h':s=re.sub(r'namespace std\s*\{\s*template [^}]+\}', '',s)

    if name=='ArrayList.h':s=s.replace('if (existsInList (newElement, index))','int index=0;\n\tif (existsInList (newElement, index))')
    if name=='DynamicVariable.h':
        s=s.replace('friend void Archive::get(ReadIterator','friend void Archive::get(Archive::ReadIterator').replace('friend void Archive::put(ByteStream','friend void Archive::put(Archive::ByteStream')
    if name=='AutoDeltaSet.h':s=s.replace('SetType::const_iterator i(find(value))','typename SetType::const_iterator i(find(value))')
    if name=='AutoDeltaMap.h':s=s.replace('inline std::pair<AutoDeltaMap<','inline std::pair<typename AutoDeltaMap<')
    if name=='AutoDeltaPackedMap.h':s=re.sub(r'inline void AutoDeltaPackedMap<(int|unsigned)',r'template<> inline void AutoDeltaPackedMap<\1',s)

    if name in ['OcclusionZoneSet.h','UniqueNameList.h']:
        s=re.sub(r'namespace boost\s*{\s*template [^}]+}', '#include <boost/smart_ptr.hpp>',s)
    if name=='UICanvasGenerator.h' and '/src/' in f:
        s=s[:s.index('template <class T> class UIStandardCanvasFactory')]+s[s.rindex('#endif'):]
    if name=='RenderWorldServices.cpp':
        s=re.sub(r'static __declspec\(naked\) void \* dpvsAllocate\(size_t\).*?\n}',r'static void* dpvsAllocate(size_t n){return MemoryManager::allocate(n,0,false,true);}',s,flags=re.S)
    if name in ['UIIMEManager.h','SwgCuiAvatarSelection.cpp','SwgCuiClusterSelection.cpp','SwgCuiSpaceFlyOutPage.cpp','UIText.cpp','SwgCuiGroup.cpp']:
        s=re.sub(r'\bL("(?:[^"\\]|\\.)*")',r'reinterpret_cast<const unsigned short*>(u\1)',s)
    if name=='CuiMenuInfoTypes.cpp':s=s.replace('::##','::')
    if name=='dpvsNew.hpp':s=re.sub(r'^DPVS_FORCE_INLINE void\*[^\n]*operator new\([^\n]*$','',s,flags=re.M)
    if name=='dpvsDebug.cpp':s=re.sub(r'vsprintf_s\s*\(string, format, argptr\)',r'vsnprintf(string, sizeof(string), format, argptr)',s)

    s=s.replace('#if DEBUG=0','#if 0')
    if name=='CuiWorkspace.h':s=s.replace('class type_info;', '')

    if name=='Direct3d9.cpp':
        s=re.sub(r'(void Direct3d9Namespace::_queryVideoMemory\(\)\s*\{).*?\n}',r'\1 ms_videoMemoryInMegabytes=512;\n}',s,flags=re.S)
        s=re.sub(r'(void Direct3d9Namespace::optimizeIndexBuffer\([^\n]+\)\s*\{).*?\n}',r'\1\n}',s,flags=re.S)
        s=s.replace('__declspec(dllexport) ','')
    if name=='Graphics.cpp' and '/clientGraphics/' in f:
        s=re.sub(r'if \(ConfigClientGraphics::getLoadGpa\(\)\).*?\n\t}', '',s,flags=re.S)
        s=re.sub(r'// load the graphics layer dll.*?ms_api = getApi\(\);','ms_api = ::GetApi();',s,flags=re.S)
        s=s.replace('bool Graphics::install()', 'extern "C" const Gl_api *GetApi();\nbool Graphics::install()')
        s=s.replace('FreeLibrary(ms_dll)','true')
    if name=='ConfigClientGraphics.cpp':
        # The packaged desktop options have a fixed screen size. Use the
        # browser's selected mode before the first Direct3D device is made.
        for axis,metric in (('Width','SM_CXSCREEN'),('Height','SM_CYSCREEN')):
            setting='screen'+axis
            old='return ms_'+setting+';'
            if s.count(old)!=1:raise ValueError('Missing graphics setting: '+setting)
            s=s.replace(old,'return GetSystemMetrics('+metric+');')
    if name=='Direct3d9_VertexShaderData.cpp':
        s=re.sub(r'(Direct3d9_VertexShaderData::createVertexShader\(uint32 textureCoordinateSetKey\) const\s*\{).*?\n}',lambda m:m[1]+'\n'+open('tools/vertex.inc').read()+'}',s,flags=re.S)
    if name=='Direct3d9.cpp':
        s=re.sub(r'(void Direct3d9Namespace::updateWindowSettings\(\)\s*\{).*?\n}',r'\1\n}',s,flags=re.S)
        s=re.sub(r'(bool Direct3d9Namespace::screenShot\([^\n]*\)\s*\{).*?\n}',r'\1 EM_ASM({if(Module.screenShot)Module.screenShot();});return true;\n}',s,flags=re.S)
        s=s.replace('WINUSERAPI BOOL WINAPI GetMonitorInfoA(HMONITOR hMonitor, LPMONITORINFO lpmi);','static BOOL GetMonitorInfoA(HMONITOR,LPMONITORINFO p){GetClientRect(nullptr,&p->rcMonitor);p->rcWork=p->rcMonitor;return 1;}')
        s=re.sub(r'WINUSERAPI BOOL WINAPI GetMonitorInfoW.*?;', '',s)
        s=re.sub(r'SetWindowPos\(ms_window, HWND_BOTTOM,.*?;',r'(void)0;',s)
    if name in ['SoftwareBlendSkeletalShaderPrimitive.cpp','Transform.cpp']:
        s=s.replace('#define TRY_FOR_SSE WIN32','#define TRY_FOR_SSE 0')
    if name=='RegexServices.cpp':
        s=re.sub(r'static __declspec\(naked\) void \* regexAllocate\(size_t\).*?\n}',r'static void* regexAllocate(size_t n){return localAllocate(n,0,false,true);}',s,flags=re.S)
    if name=='ProfilerTimer.cpp':
        s=re.sub(r'static __int64 __declspec\(naked\) __stdcall readTimeStampCounter\(\).*?\n}',r'static long long readTimeStampCounter(){return (long long)(emscripten_get_now()*1000);}',s,flags=re.S)
    if name=='Fatal.cpp':
        s=s.replace('__asm int 3;', '__builtin_trap();')
    if name=='ByteOrder.cpp':
        s=re.sub(r'__declspec\(naked\) (ulong|ushort) (\w+)\(\w+ (\w+)\).*?\n}',lambda m:f'{m[1]} {m[2]}({m[1]} {m[3]}){{return __builtin_bswap{32 if m[1]=="ulong" else 16}({m[3]});}}',s,flags=re.S)
    if name=='Thread.cpp' and '/sharedThread/src/win32/' in f:
        for fn in ('start','kill','suspend','resume','setPriority'):
            body=' fprintf(stderr,"Unsupported native thread %s\\n",name->c_str()); abort();' if fn=='start' else ''
            s=re.sub(r'(void Thread::'+fn+r'\([^\n]*\)\s*\{).*?\n}',lambda m:m[1]+body+'\n}',s,flags=re.S)
    if name=='DynamicVariable.cpp':
        s=re.sub(r'm_cachedValue\[1\] = (DynamicVariableNamespace::free\w+);',r'm_cachedValue[1] = reinterpret_cast<void*>(\1);',s)
    if name=='SwgCuiLoginScreen.cpp':
        s=re.sub(r'char szGUID\[255\];.*?RegCloseKey\(hKey\);',r'char const* guid=getenv("SWG_CLIENT_GUID");if(guid&&*guid)GameNetwork::setUserGuid(guid);',s,flags=re.S)
    if name=='SwgCuiHud.cpp':
        s=re.sub(r'^.*SwgCuiG15Lcd.*$','',s,flags=re.M)
    if name in ('SwgCuiCommandParserVoice.cpp','UIPaletteRegistrySetup.cpp'):
        s=s.replace('::##','::').replace(', ##a::',', a::')
    if name=='UITextBox.cpp':s=re.sub(r'const UIString::value_type \*\s*s = (m(?:Render)?LinePointers\[)',r'auto s = \1',s)
    if name=='UIPie.cpp':s=re.sub(r'(s_\w+ScratchBuf).begin \(\)',r'\1.data()',s)
    if name=='UIString.h':s=s.replace('(L##s)','(reinterpret_cast<const unsigned short*>(u##s))')
    if name=='UIEllipse.cpp':s=s.replace('unsigned char(', 'static_cast<unsigned char>(')
    if name=='UILoader.cpp':
        for what in ('(tickEnd - tickStart)','std::distance (data.begin (), p)'):s=s.replace('<< '+what,'<< int('+what+')')
    if name=='UITabbedPane.cpp':s=s.replace('_asm nop;', '')
    if name=='UIText.cpp':
        s=s.replace('UIString LinesRemaining( mLines->linePointers[LinesToRemove] );', 'UIString LinesRemaining( mLines->linePointers[LinesToRemove].base() );')
    if name=='SwgCuiOptBase.cpp':
        s=re.sub(r'template<> long SwgCuiOptBase::SliderData::ValueInt::convertToRaw.*?template<> int SwgCuiOptBase::SliderData::ValueInt::convertFromRaw.*?\n}', '',s,flags=re.S)
        s=s.replace('::convertToRaw(T v)\n{','::convertToRaw(T v)\n{\n\tif(std::is_same<T,int>::value)return long(v);')
        s=s.replace('::convertFromRaw(long v)\n{','::convertFromRaw(long v)\n{\n\tif(std::is_same<T,int>::value)return T(v);')
    if name=='AutoDeltaVector.h':
        s=s.replace('(const unsigned int, const ValueType &','(const size_t, const ValueType &').replace('::onSet(const unsigned int element','::onSet(const size_t element').replace('::onInsert(const unsigned int element','::onInsert(const size_t element').replace('::onErase(const unsigned int element','::onErase(const size_t element')
    if name=='ShaderPrimitiveSetTemplate.cpp':
        s=re.sub(r'm_drawFunction == (Graphics::draw\w+)',r'm_drawFunction == static_cast<DrawFunction>(\1)',s)
    if name=='ShaderPrimitiveSorter.cpp':s=s.replace('ms_sortPerformance = &sort_', 'ms_sortPerformance = &Phase::sort_')
    if name=='SwgCuiQuestHelper.cpp':
        s=re.sub(r'Location waypointLocation\(waypointLocation->(.*?setupWaypointForTask\(NULL, questHelperTask, )waypointLocation,',r'Location questLocation(waypointLocation->\1questLocation,',s,flags=re.S)
    if name=='SwgCuiToolbar.cpp':
        s=s.replace('DEFAULT_PANE_COUNT, DEFAULT_ITEM_COUNT_PER_PANE);','DEFAULT_PANE_COUNT, ToolbarItemPane(DEFAULT_ITEM_COUNT_PER_PANE));').replace('getToolbarItem (m_draggingPane, m_draggingSlot);','getToolbarItem (int(m_draggingPane), int(m_draggingSlot),false);').replace('CuiDragInfo * item = it;', 'CuiDragInfo * item = &*it;')
    if name in ['SwgCuiGalacticCivilWar.cpp','SwgCuiHyperspaceMap.cpp','SwgCuiQuestBuilder.cpp','SwgCuiTicketPurchase.cpp']:
        s=s.replace('std::make_pair<','std::pair<')
        s=s.replace('&m_regionButtons[buttonCounter];','m_regionButtons.begin()+buttonCounter;').replace('&m_regionTextLabels[textCounter];','m_regionTextLabels.begin()+textCounter;').replace('TaskPageMap::iterator pageIter = NULL;','TaskPageMap::iterator pageIter;')
    if name=='Direct3d9.cpp':
        s=s.replace('RedrawWindow( NULL, NULL, NULL, RDW_INVALIDATE | RDW_ALLCHILDREN );','(void)0;')
        s=re.sub(r'D3DXSaveTextureToFile\(.*?;','(void)0;',s)
    if name=='ChatLogManager.cpp':s=s.replace('_stat','stat')
    if name=='UIMessage.cpp':
        s=re.sub(r'(bool UIMessage::CreateFromWindowsMessage\([^\n]*\)\s*{).*?\n}',r'\1return false;\n}',s,flags=re.S)
    if name=='UITextBox.cpp':
        s=s.replace('s.assign( mRenderLinePointers[CaratLineNumber], realAmountToCopy );','s.assign( mRenderLinePointers[CaratLineNumber].base(), realAmountToCopy );')
        s=re.sub(r'\bL("(?:[^"\\]|\\.)*")',r'reinterpret_cast<const unsigned short*>(u\1)',s)
    if name=='UIManager.cpp':
        s=re.sub(r'unsigned short buf\[512\];\s*_snwprintf\(buf,.*?;',r'Unicode::String buf=Unicode::String(num)+Unicode::narrowToWide("\\\\>032")+str;',s,flags=re.S)
    if name=='UIText.cpp':s=s.replace('append( TextToRewrap )','append( TextToRewrap.base() )')
    if name in ('CreatureObject.h','CreatureObject.cpp'):
        s=re.sub(r'((?:[Ww]earables|skills)On(?:Insert|Erase|Set)\s*\(const )unsigned(?: int)?',r'\1size_t',s)
    if name in ('ClientInstallationSynchronizedUi.h','ClientInstallationSynchronizedUi.cpp'):
        s=re.sub(r'(on\w+(?:Inserted|Deleted)\(const )unsigned int',r'\1size_t',s)
    if name=='iterhash.h':s=s.replace('PadLastBlock(BLOCKSIZE - 2*sizeof(HashWordType));','this->PadLastBlock(BLOCKSIZE - 2*sizeof(HashWordType));')
    if name=='SwgCuiMediatorFactorySetup.cpp':
        s=s.replace('::##type','::type').replace('(##path','(path')
    if name=='SwgCuiHud.cpp':
        s=re.sub(r'^.*EZ_LCD.h.*$','',s,flags=re.M)
    if name=='SwgCuiLfg.cpp':s=s.replace('FILE_ATTRIBUTE_HIDDEN','2')
    if name=='UdpLibraryMT.cpp':s=s.replace('ms_useNetworkThread = ConfigSharedNetwork::getUseNetworkThread();','ms_useNetworkThread = false;')
    if name=='ClientProceduralTerrainAppearance.cpp':
        s=re.sub(r'// create the thread to build the terrain.*?m_requestThread->setPriority\(Thread::kNormal\);','// Terrain chunks are generated by the game worker.',s,flags=re.S)
        s=re.sub(r'// wait for the thread to die.*?m_requestThread->wait\(\);','',s,flags=re.S)
        s=s.replace('ms_multiThreadedTerrainGeneration = ConfigClientTerrain::getTerrainMultiThreaded ();','ms_multiThreadedTerrainGeneration = false;')
        s=s.replace('ms_multiThreadedTerrainGeneration = b;','ms_multiThreadedTerrainGeneration = false;')
    if name=='UdpLibrary.cpp':
        # GetTickCount starts at worker creation, often only seconds ago.
        # Request a sample immediately and seed the master's offset from
        # the first accepted echo. An uninitialized RTT of zero can never
        # be beaten, so otherwise the filters stay closed for 240 seconds.
        # A busy scene load can cause the library to reject the first echo.
        # Retry once per second until one is usable, then resume normal sync.
        for condition,initial in (
            ('elapsed > mUdpManager->mParams.clockSyncDelay',
             'mLastClockSyncTime == 0 || (mSyncStatCount == 0 && elapsed >= 1000)'),
            ('roundTime <= mSyncStatMasterRoundTime + 20','mSyncStatCount == 1'),
            ('roundTime < mSyncStatMasterRoundTime * 2','mSyncStatCount == 1'),
        ):
            old='if ('+condition
            if s.count(old)!=1:raise ValueError('UDP clock sync changed: '+condition)
            s=s.replace(old,'if ('+initial+' || '+condition)
        schedule='nextSchedule = udpMin(nextSchedule, mUdpManager->mParams.clockSyncDelay - elapsed);'
        if s.count(schedule)!=1:raise ValueError('UDP clock schedule changed')
        s=s.replace(schedule,schedule+'''
                if (mSyncStatCount == 0)
                    nextSchedule = udpMin(nextSchedule, 1000 - elapsed);''')
        # A browser may destroy its worker without a pagehide callback.
        # Keep one ordinary termination datagram for this specific session
        # on the relay until the socket closes. UDP is packet oriented.
        s,n=re.subn(r'(mConnectionConfig = config;\s*SetupEncryptModel\(\);\s*mStatus = cStatusConnected;)',r'''\1
                    EM_ASM({if(Module.udp)Module.udp.staging=true;});
                    SendTerminatePacket(mConnectCode,cDisconnectReasonApplication);
                    EM_ASM({if(Module.udp)Module.udp.staging=false;});''',s)
        if n!=1:raise ValueError('UDP client handshake changed')
    if name=='SwgCuiClusterSelection.cpp':
        # The 1024x768 skin takes its parent's change in height off a
        # 24px composite. At 1280x720 this clips the name and change button.
        label='getCodeDataObject (TUIText,       m_recommendedGalaxy, "recommendedGalaxy");'
        if label not in s:raise ValueError('Galaxy label missing')
        s=s.replace(label,label+'''
    if (UIWidget *row = m_recommendedGalaxy->GetParentWidget())
        row->SetMinimumSize(UISize(40,24));''')
        # A single LAN galaxy may have no population rank. Show its actual
        # name without changing the original availability checks.
        s=s.replace('Unicode::String name(Unicode::narrowToWide(smallestPopulationName));','''if(smallestPopulationName.empty() && civ.size()==1 && numRows==1)
                smallestPopulationName=civ.front().name;
            Unicode::String name(Unicode::narrowToWide(smallestPopulationName));''')
    if name in ('SwgCuiAvatarCreationHelper.cpp','SwgCuiAvatarSimple.cpp'):
        box='s_verifyMessageBox' if name=='SwgCuiAvatarSimple.cpp' else 's_messageBoxWaitingName'
        s=re.sub(r'('+box+r'->setRunner\s*\(true\);)',r'\1 EM_ASM({if(Module.waitingName)Module.waitingName(true);});',s)
        s=re.sub(r'(?m)^(\s*)('+box+r' = 0;)',r'\1\2 EM_ASM({if(Module.waitingName)Module.waitingName(false);});',s)
    return s
