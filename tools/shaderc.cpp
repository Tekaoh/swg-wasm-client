// Offline only. Compile the user's own shader inputs with the matching SDK.
#include <windows.h>
#include <d3dx9.h>
#include <cstdint>
#include <cstdio>
#include <vector>
int main(){
    HMODULE dll=LoadLibraryA("d3dx9d.dll");
    if(!dll){fprintf(stderr,"D3DX initialization failed %lu\n",GetLastError());return 2;}
    auto compile=reinterpret_cast<decltype(&D3DXCompileShader)>(GetProcAddress(dll,"D3DXCompileShader"));
    auto assemble=reinterpret_cast<decltype(&D3DXAssembleShader)>(GetProcAddress(dll,"D3DXAssembleShader"));
    if(!compile||!assemble)return 3;
    auto src=fopen("inputs","rb");
    auto dst=fopen("outputs","wb");
    if(!src||!dst)return 4;
    char name[512];
    int count=0,failed=0;
    while(fgets(name,sizeof(name),src)){
        name[strcspn(name,"\r\n")]=0;
        uint32_t size;
        if(fread(&size,4,1,src)!=1||!size||size>4*1024*1024)return 5;
        std::vector<char> text(size+1);
        if(fread(text.data(),size,1,src)!=1)return 6;
        ID3DXBuffer *code=nullptr,*error=nullptr;
        HRESULT r=name[0]=='H'?compile(text.data(),size,nullptr,nullptr,"main","vs_2_0",0,&code,&error,nullptr):
                                  assemble(text.data(),size,nullptr,nullptr,0,&code,&error);
        if(FAILED(r)||!code){
            fprintf(stderr,"%s failed (%lx) %.600s\n",name+1,r,error?(char*)error->GetBufferPointer():"");
            failed++;
            size=0;
        }else size=code->GetBufferSize();
        fwrite(&size,4,1,dst);
        if(size)fwrite(code->GetBufferPointer(),size,1,dst);
        if(code)code->Release();
        if(error)error->Release();
        count++;
    }
    fclose(src);fclose(dst);
    printf("%d programs, %d errors\n",count,failed);
    return failed!=0;
}
