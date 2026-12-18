// Preserve TreeFile's offset lookup and decompression. Archive byte ranges are
// supplied by the worker. Preferences live in the private per-tab filesystem.
#include "sharedFile/FirstSharedFile.h"
#include "sharedFile/OsFile.h"
EM_JS(int, packageSize, (const char *file), {
    const r=Module.packages && Module.packages.get(UTF8ToString(file));
    return r ? r.size : -1;
});
EM_JS(int, packageRead, (const char *file,int start,int count,void *out), {
    const bytes=Module.readPackage(UTF8ToString(file),start,count);
    if(!bytes||bytes.byteLength!==count)return -1;
    HEAPU8.set(bytes,out>>>0);
    return count;
});
namespace {
double fileTime=0;
struct File {
    std::string name;
    FILE *fp=nullptr;
    int size=-1;
    File(const char* raw,bool reading){
        name=raw;
        std::replace(name.begin(),name.end(),'\\','/');
        while(name.find("./")==0)name.erase(0,2);
        if(name.find("/game/")==0)name.erase(0,6);
        if(name.find("game/")==0)name.erase(0,5);
        if(name.empty())return;
        struct stat info;
        if(stat(name.c_str(),&info)||!S_ISREG(info.st_mode)){
            std::transform(name.begin(),name.end(),name.begin(),[](unsigned char c){return std::tolower(c);});
            if(stat(name.c_str(),&info)||!S_ISREG(info.st_mode)){
                size=packageSize(name.c_str());
                return;
            }
        }
        size=info.st_size;
        if(reading && !(fp=fopen(name.c_str(),"rb")))size=-1;
    }
    ~File(){if(fp)fclose(fp);}
};
}
void OsFile::install(){}
float OsFile::getSpentTime(){double t=fileTime;fileTime=0;return float(t/1000.);}
bool OsFile::exists(const char* file){return File(file,false).size>=0;}
int OsFile::getFileSize(const char* file){return File(file,false).size;}
OsFile *OsFile::open(const char* name,bool){
    std::unique_ptr<File> f(new File(name,true));
    if(f->size<0)return nullptr;
    return new OsFile(static_cast<HANDLE>(f.release()));
}
OsFile::OsFile(HANDLE handle):m_handle(handle),m_offset(0){}
OsFile::~OsFile(){delete static_cast<File*>(m_handle);}
int OsFile::length()const{return static_cast<File*>(m_handle)->size;}
int OsFile::tell()const{return m_offset;}
void OsFile::seek(int n){m_offset=n;}
int OsFile::read(void *out,int n){
    auto& f=*static_cast<File*>(m_handle);
    if(n<=0||m_offset<0||m_offset>=f.size)return 0;
    const double before=emscripten_get_now();
    n=std::min(n,f.size-m_offset);
    if(f.fp){fseek(f.fp,m_offset,SEEK_SET);n=fread(out,1,n,f.fp);}
    else n=packageRead(f.name.c_str(),m_offset,n,out);
    if(n<0){fprintf(stderr,"Failed to read %s at %d\n",f.name.c_str(),m_offset);return 0;}
    m_offset+=n;
    fileTime+=emscripten_get_now()-before;
    return n;
}
