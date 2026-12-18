#pragma once
#include <windows.h>
#define THIS_
#define THIS void
#define PURE =0
#define STDMETHOD_(ret,method) virtual ret method
#define STDMETHOD(method) virtual HRESULT method
#define DECLARE_INTERFACE_(x,y) struct x : public y
#define DECLARE_INTERFACE(x) struct x
#define __MSABI_LONG(x) static_cast<DWORD>(x)
#define DEFINE_GUID(n,...) static constexpr GUID n={__VA_ARGS__}
#define E_POINTER ((HRESULT)0x80004003)
#define MAKE_HRESULT(s,f,c) ((HRESULT)(((unsigned)(s)<<31)|((unsigned)(f)<<16)|(unsigned)(c)))
#define MAKEFOURCC(a,b,c,d) ((DWORD)(a)|((DWORD)(b)<<8)|((DWORD)(c)<<16)|((DWORD)(d)<<24))
#define HRESULT_FROM_WIN32(x) ((HRESULT)(x))
#define DECLSPEC_NOVTABLE
#define DECLSPEC_UUID(...)
#define D3D_DISABLE_9EX
using D3DVALUE=float;
using FLOAT=float;
using INT32=int;
using UINT32=unsigned;
using UINT64=unsigned long long;
using INT64=long long;
using LONG64=long long;
using LONG32=int;
using DWORD_PTR=unsigned;
using PVOID=void*;
using LPUNKNOWN=struct IUnknown*;
using IID=GUID;
struct PALETTEENTRY{BYTE peRed,peGreen,peBlue,peFlags;};
struct RGNDATA;
struct IUnknown{
 virtual HRESULT QueryInterface(REFIID,void**)=0;
 virtual ULONG AddRef()=0;
 virtual ULONG Release()=0;
};
typedef int WINBOOL;
inline bool IsBadWritePtr(const void* p, size_t){return p==nullptr;}

#define DUMMYSTRUCTNAME
#define DUMMYUNIONNAME
