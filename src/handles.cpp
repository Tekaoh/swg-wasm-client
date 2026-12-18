#include <windows.h>
namespace {
struct Handle {
    FILE *stream=nullptr;
    int count=0,max=1;
    bool manual=false;
};
inline Handle* handle(HANDLE h){return (uintptr_t)h>2 && h!=INVALID_HANDLE_VALUE?(Handle*)h:nullptr;}
Handle standardOut;
}
HANDLE GetStdHandle(int){standardOut.stream=stderr;return &standardOut;}
BOOL CloseHandle(HANDLE h){
    auto a=handle(h);
    if(a&&a!=&standardOut){
        if(a->stream)fclose(a->stream);
        delete a;
    }
    return 1;
}
HANDLE CreateFile(const char *file,DWORD access,DWORD,void*,DWORD disposition,DWORD,HANDLE){
    std::string path(file);
    std::replace(path.begin(),path.end(),'\\','/');
    const char* mode=(access&GENERIC_WRITE)?(disposition==OPEN_EXISTING?"rb+":"wb+"):"rb";
    FILE* f=fopen(path.c_str(),mode);
    if(!f){
        for(char& ch:path)ch=tolower((unsigned char)ch);
        f=fopen(path.c_str(),mode);
    }
    if(!f)return INVALID_HANDLE_VALUE;
    return new Handle{f};
}
DWORD GetFileSize(HANDLE h,DWORD*){return _filelength(fileno(handle(h)->stream));}
BOOL WriteFile(HANDLE h,const void* src,DWORD n,DWORD* done,void*){
    auto f=handle(h)->stream;*done=fwrite(src,1,n,f);return !ferror(f);
}
BOOL ReadFile(HANDLE h,void* dst,DWORD n,DWORD* done,void*){
    auto f=handle(h)->stream;*done=fread(dst,1,n,f);return !ferror(f);
}
DWORD SetFilePointer(HANDLE h,LONG pos,LONG*,DWORD dir){
    auto f=handle(h)->stream;
    if(fseek(f,pos,dir))return 0xffffffffU;
    return ftell(f);
}
DWORD WaitForSingleObject(HANDLE h,DWORD timeout){
    auto a=handle(h);
    if(!a)return WAIT_TIMEOUT;
    if(!a->count){
        if(timeout==INFINITE){fprintf(stderr,"Blocking wait on browser worker\n");abort();}
        return WAIT_TIMEOUT;
    }
    if(!a->manual)--a->count;
    return WAIT_OBJECT_0;
}
HANDLE CreateEvent(void*,BOOL manual,BOOL open,const char*){return new Handle{nullptr,!!open,1,!!manual};}
HANDLE CreateSemaphore(void*,long initial,long max,const char*){return new Handle{nullptr,(int)initial,(int)max,false};}
BOOL ResetEvent(HANDLE h){handle(h)->count=0;return 1;}
BOOL SetEvent(HANDLE h){handle(h)->count=1;return 1;}
BOOL ReleaseSemaphore(HANDLE h,LONG n,LONG* before){
    auto a=handle(h);
    if(before)*before=a->count;
    if(n>a->max-a->count)return 0;
    a->count+=n;return 1;
}
