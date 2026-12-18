#pragma once
#include <algorithm>
#include <array>
#include <atomic>
#include <cassert>
#include <cerrno>
#include <cmath>
#include <complex>
#include <cstdlib>
#include <cfloat>
#include <climits>
#include <cctype>
#include <cstddef>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <cstdarg>
#include <ctime>
#include <cwchar>
#include <cwctype>
#include <deque>
#include <functional>
#include <fstream>
#include <iomanip>
#include <iterator>
#include <limits>
#include <list>
#include <map>
#include <memory>
#include <new>
#include <numeric>
#include <queue>
#include <random>
#include <set>
#include <sstream>
#include <stack>
#include <stdexcept>
#include <string>
#include <bitset>
#include <iostream>
#include <type_traits>
#include <unordered_set>
#include <unordered_map>
#include <utility>
#include <vector>
#include <strings.h>
#include <math.h>
#include <stdlib.h>
#include <stdio.h>
#include <string.h>
#include <time.h>
#include <emscripten.h>
#include <emscripten/heap.h>
#include <sys/stat.h>
#include <sys/time.h>
#include <unistd.h>
namespace std {
template<typename ... T> using hash_map=unordered_map<T...>;
template<typename ... T> using hash_set=unordered_set<T...>;
}
#define WIN32 1
#define _MBCS 1
#define STRICT 1
#define NOMINMAX 1
#define DLLEXPORT
#define _stricmp strcasecmp
#define _strnicmp strncasecmp
#define stricmp strcasecmp
#define strnicmp strncasecmp
#define _snprintf snprintf
#define _vsnprintf vsnprintf
#define _strdup strdup
#define _alloca __builtin_alloca
#define _finite(x) std::isfinite(x)
#define _isnan(x) std::isnan(x)
#define _atoi64 atoll
#define __cdecl
#define __fastcall
#define __stdcall
#define __forceinline inline
#define __thiscall
#define _cdecl
#define _MAX_PATH 260
#define MAX_PATH 260
#define _MAX_DRIVE 4
#define _MAX_DIR 256
#define _MAX_FNAME 256
#define _MAX_EXT 256
#include "windows.h"
class Sound2;
namespace std {
template<typename ... T> using hash_multimap=unordered_multimap<T...>;
template<typename ... T> using hash_multiset=unordered_multiset<T...>;
}
template<class T,class V> inline int _wcsnicmp(const T*a,const V*b,size_t n){
    while(n--){auto x=towlower(*a++),y=towlower(*b++);if(x!=y)return x>y?1:-1;if(!x)return 0;}
    return 0;
}
template<class T,class V> inline int _wcsicmp(const T*a,const V*b){return _wcsnicmp(a,b,SIZE_MAX);}

// Standard C++ requires declaration before a friend is used in member types.
class LightsaberAppearanceTemplate;
class CompressedKeyframeAnimationTemplate;
class KeyframeSkeletalAnimationTemplate;
class ArcTargetActionTemplate;
class FireProjectileActionTemplate;
class HardpointTargetActionTemplate;
class HomingTargetActionTemplate;
class CustomizationData;
class ProxyLocalShaderPrimitive;
class Portal;
class PortalPropertyTemplate;
class StaticShader;
class UdpManagerHandlerMT;
using std::type_info;
