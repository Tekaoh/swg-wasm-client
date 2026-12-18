#pragma once
// Minimal Windows ABI types used by the game's public headers. All functions
// which interact with the platform are implemented by the browser build.
#define WINAPI
#define STDMETHODCALLTYPE
#define CALLBACK
#define FAR
#define CONST const
#define APIENTRY
#define TRUE 1
#define FALSE 0
#define TEXT(x) x
#define SUCCEEDED(x) ((x)>=0)
#define FAILED(x) ((x)<0)
#define S_OK 0
#define S_FALSE 1
#define E_FAIL ((HRESULT)0x80004005L)
#define E_NOTIMPL ((HRESULT)0x80004001L)
#define HRESULT_CODE(v) ((v) & 0xffff)
typedef int BOOL,INT,LONG,HRESULT;
typedef unsigned int UINT,ULONG;
typedef unsigned long DWORD, COLORREF;
typedef unsigned short WORD,USHORT;
typedef unsigned char BYTE,UCHAR;
typedef long long LONGLONG;
typedef unsigned long long ULONGLONG;
typedef void VOID,*HANDLE,*PVOID,*LPVOID;
typedef const void *LPCVOID;
typedef const char *LPCSTR,*LPCTSTR;
typedef char CHAR,*LPSTR,*LPTSTR;
typedef wchar_t WCHAR;
typedef const WCHAR *LPCWSTR;
typedef DWORD *LPDWORD;
typedef BYTE *LPBYTE;
typedef unsigned int WPARAM,UINT_PTR;
typedef int LPARAM,LRESULT,LONG_PTR;
typedef unsigned char BOOLEAN;
struct HICON__; struct HINSTANCE__;struct HWND__;
using HINSTANCE=HINSTANCE__*;using HMODULE=HINSTANCE;
using HICON=HICON__*;using HCURSOR=HICON;using HWND=HWND__*;
using HBRUSH=void*;using HDC=void*;using HMONITOR=void*;
struct POINT {LONG x,y;};
struct RECT {LONG left,top,right,bottom;};
using LPRECT=RECT*;using LPPOINT=POINT*;using LPBOOL=BOOL*;
union LARGE_INTEGER {struct {DWORD LowPart;LONG HighPart;};LONGLONG QuadPart;};
struct GUID {DWORD Data1;WORD Data2,Data3;BYTE Data4[8];};
using REFGUID=const GUID&;using REFIID=const GUID&;
inline DWORD GetTickCount(){return static_cast<DWORD>(emscripten_get_now());}
inline DWORD timeGetTime(){return GetTickCount();}
inline BOOL QueryPerformanceCounter(LARGE_INTEGER* n){n->QuadPart=(LONGLONG)(emscripten_get_now()*1000);return 1;}
inline BOOL QueryPerformanceFrequency(LARGE_INTEGER* n){n->QuadPart=1000000;return 1;}
inline void OutputDebugStringA(const char* s){if(s)fputs(s,stderr);}
#define OutputDebugString OutputDebugStringA
inline DWORD GetCurrentThreadId(){return 1;}
inline DWORD GetCurrentProcessId(){return 1;}
inline DWORD GetLastError(){return errno;}
inline void Sleep(DWORD){}

using SHORT=short;using LONGLONG_PTR=long long;
struct CRITICAL_SECTION {int depth;};
inline void InitializeCriticalSection(CRITICAL_SECTION *c){c->depth=0;}
inline void DeleteCriticalSection(CRITICAL_SECTION*){}
inline void EnterCriticalSection(CRITICAL_SECTION *c){c->depth++;}
inline void LeaveCriticalSection(CRITICAL_SECTION *c){c->depth--;}
inline long InterlockedExchange(volatile long*p,long val){long old=*p;*p=val;return old;}
inline long InterlockedIncrement(volatile long*p){return ++*p;}
inline long InterlockedDecrement(volatile long*p){return --*p;}
inline long InterlockedCompareExchange(volatile long*p,long val,long old){long n=*p;if(n==old)*p=val;return n;}
inline void* InterlockedExchangePointer(void*volatile*p,void*v){auto old=*p;*p=v;return old;}
inline void* InterlockedCompareExchangePointer(void*volatile*p,void*v,void*old){auto n=*p;if(n==old)*p=v;return n;}
inline void** wasmTLS(){static void* table[64]={};return table;}
inline DWORD TlsAlloc(){static unsigned n=0;if(n==64)abort();return n++;}
inline BOOL TlsFree(DWORD n){wasmTLS()[n]=nullptr;return 1;}
inline BOOL TlsSetValue(DWORD n,void* value){wasmTLS()[n]=value;return 1;}
inline void* TlsGetValue(DWORD n){return wasmTLS()[n];}
#define TLS_OUT_OF_INDEXES 0xffffffffUL
#define INFINITE 0xffffffffUL
#define INVALID_HANDLE_VALUE ((HANDLE)-1)
#define WAIT_OBJECT_0 0
#define WAIT_TIMEOUT 258
inline HANDLE GetCurrentProcess(){return (HANDLE)1;}
inline HANDLE GetCurrentThread(){return (HANDLE)2;}
BOOL CloseHandle(HANDLE);
inline int MessageBoxA(HWND,const char* message,const char* title,unsigned){fprintf(stderr,"%s %s\n",title?title:"",message?message:"");return 1;}
#define MessageBox MessageBoxA
#define MB_OK 0
#define MB_ICONSTOP 0
#define MB_ICONERROR 0
#define MB_ICONWARNING 0
#define MB_TASKMODAL 0
#define MB_ICONINFORMATION 0
#define MB_TOPMOST 0
#define IDOK 1
int GetSystemMetrics(int k);
#define SM_CXSCREEN 0
#define SM_CYSCREEN 1
inline BOOL IsDebuggerPresent(){return 0;}
inline void DebugBreak(){__builtin_trap();}
inline void ExitProcess(UINT code){exit(code);}
inline HWND GetForegroundWindow(){return (HWND)1;}
inline HWND GetFocus(){return (HWND)1;}
inline BOOL GetClientRect(HWND,RECT* r){*r={0,0,GetSystemMetrics(SM_CXSCREEN),GetSystemMetrics(SM_CYSCREEN)};return 1;}
inline BOOL GetWindowRect(HWND w,RECT* r){return GetClientRect(w,r);}
inline BOOL ClientToScreen(HWND,POINT*){return 1;}
inline BOOL ScreenToClient(HWND,POINT*){return 1;}
inline int ShowCursor(BOOL show){return show?1:-1;}
inline BOOL SetCursorPos(int,int){return 1;}
inline HCURSOR SetCursor(HCURSOR c){return c;}
inline BOOL GetCursorPos(POINT*r){*r={GetSystemMetrics(SM_CXSCREEN)/2,GetSystemMetrics(SM_CYSCREEN)/2};return 1;}
short GetKeyState(int);
inline short GetAsyncKeyState(int k){return GetKeyState(k);}
inline int MulDiv(int a,int b,int c){return int(1LL*a*b/c);}
inline char* _itoa(int v,char* out,int radix){sprintf(out,radix==16?"%x":"%d",v);return out;}
inline char* _strlwr(char* s){for(char*p=s;*p;p++)*p=tolower((unsigned char)*p);return s;}
inline char* _strupr(char* s){for(char*p=s;*p;p++)*p=toupper((unsigned char)*p);return s;}
#define itoa _itoa
#define strlwr _strlwr
#define strupr _strupr

using PEXCEPTION_POINTERS=void*;using LPEXCEPTION_POINTERS=void*;
using boolean=unsigned char;
using HKEY=void*; using HKL=void*;
struct FILETIME{DWORD dwLowDateTime,dwHighDateTime;};
inline BOOL ClipCursor(const RECT*){return 1;}
inline HWND GetActiveWindow(){return (HWND)1;}

// Single-worker Win32 compatibility. No native OS handles leave this process.
#define HIWORD(x) ((WORD)(((DWORD)(x)>>16)&65535))
#define LOWORD(x) ((WORD)((DWORD)(x)&65535))
#define MB_ICONEXCLAMATION 0
#define REG_BINARY 3
#define SPI_GETMOUSE 3
inline BOOL SystemParametersInfo(UINT what,UINT,void* data,UINT){
    if(what!=SPI_GETMOUSE)return 0;
    int *p=(int*)data;p[0]=p[1]=p[2]=0;return 1;
}
#define _fileno fileno
#define _unlink unlink
#define _hypot hypot
#define _gcvt gcvt
inline long _filelength(int fd){struct stat info;return fstat(fd,&info)?-1:info.st_size;}
struct _timeb{time_t time;unsigned short millitm;short timezone;short dstflag;};
inline int _ftime(_timeb* p){p->time=time(nullptr);tm t{};localtime_r(&p->time,&t);p->timezone=-t.tm_gmtoff/60;p->dstflag=t.tm_isdst;p->millitm=0;return 0;}
#define GENERIC_READ 1
#define GENERIC_WRITE 2
#define OPEN_EXISTING 1
#define TRUNCATE_EXISTING 2
#define CREATE_ALWAYS 3
#define FILE_ATTRIBUTE_NORMAL 0
#define FILE_SHARE_READ 0
#define STD_OUTPUT_HANDLE -11
#define FILE_CURRENT SEEK_CUR
#define ERROR_FILE_NOT_FOUND 2
#define ERROR_ACCESS_DENIED 13
#define DUPLICATE_SAME_ACCESS 2
inline BOOL DuplicateHandle(HANDLE,HANDLE h,HANDLE,HANDLE* out,DWORD,BOOL,DWORD){*out=h;return TRUE;}
HANDLE CreateFile(const char*,DWORD,DWORD,void*,DWORD,DWORD,HANDLE);
HANDLE GetStdHandle(int);
DWORD GetFileSize(HANDLE,DWORD*);
BOOL WriteFile(HANDLE,const void*,DWORD,DWORD*,void*);
BOOL ReadFile(HANDLE,void*,DWORD,DWORD*,void*);
DWORD SetFilePointer(HANDLE,LONG,LONG*,DWORD);
DWORD WaitForSingleObject(HANDLE,DWORD);
HANDLE CreateEvent(void*,BOOL,BOOL,const char*);
HANDLE CreateSemaphore(void*,long,long,const char*);
BOOL ReleaseSemaphore(HANDLE,LONG,LONG*);
BOOL ResetEvent(HANDLE);
BOOL SetEvent(HANDLE);
struct WIN32_FIND_DATA {char cFileName[260];DWORD dwFileAttributes;};
#define FILE_ATTRIBUTE_DIRECTORY 16
inline HANDLE FindFirstFile(const char*,WIN32_FIND_DATA*){return INVALID_HANDLE_VALUE;}
inline BOOL FindNextFile(HANDLE,WIN32_FIND_DATA*){return 0;}
inline BOOL FindClose(HANDLE){return 1;}
inline HWND GetCapture(){return nullptr;}
inline BOOL ReleaseCapture(){return 1;}
inline UINT GetCaretBlinkTime(){return 500;}
inline UINT timeBeginPeriod(UINT){return 0;}
inline UINT timeEndPeriod(UINT){return 0;}
#define KEYEVENTF_KEYUP 2
inline void keybd_event(BYTE,BYTE,DWORD,DWORD){}
enum {
 VK_LBUTTON=1,VK_RBUTTON=2,VK_MBUTTON=4,VK_BACK=8,VK_TAB=9,VK_RETURN=13,VK_SHIFT=16,
 VK_CONTROL=17,VK_MENU=18,VK_PAUSE=19,VK_CAPITAL=20,VK_ESCAPE=27,VK_SPACE=32,VK_PRIOR=33,VK_NEXT=34,
 VK_END=35,VK_HOME=36,VK_LEFT=37,VK_UP=38,VK_RIGHT=39,VK_DOWN=40,VK_INSERT=45,VK_DELETE=46,
 VK_F1=112,VK_F2,VK_F3,VK_F4,VK_F5,VK_F6,VK_F7,VK_F8,VK_F9,VK_F10,VK_F11,VK_F12,
 VK_LSHIFT=160,VK_RSHIFT,VK_LCONTROL,VK_RCONTROL,VK_LMENU,VK_RMENU
};
class Iff;
