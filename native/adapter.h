#pragma once
struct Adapter final: Ref<StubIDirect3D9> {
    UINT WINAPI GetAdapterCount() override {return 1;}
    HR GetAdapterIdentifier(UINT,DWORD,D3DADAPTER_IDENTIFIER9* a) override {
        *a={};
        std::strcpy(a->Driver,"webdraw");
        std::strcpy(a->Description,"LAN WebGL 2");
        std::strcpy(a->DeviceName,"\\\\.\\DISPLAY1");
        a->DriverVersion.QuadPart=1ull<<48;
        return S_OK;
    }
    HMONITOR WINAPI GetAdapterMonitor(UINT) override {
        return (HMONITOR)1;
    }
    HR GetDeviceCaps(UINT,D3DDEVTYPE,D3DCAPS9* c) override {return capabilities(c);}
    HR GetAdapterDisplayMode(UINT,D3DDISPLAYMODE* d) override {return displayMode(d);}
    UINT WINAPI GetAdapterModeCount(UINT,D3DFORMAT f) override {return f==D3DFMT_X8R8G8B8?1:0;}
    HR EnumAdapterModes(UINT,D3DFORMAT f,UINT i,D3DDISPLAYMODE* out) override {
        if(i) return D3DERR_INVALIDCALL;
        displayMode(out); out->Format=f; return S_OK;
    }
    HR CheckDeviceType(UINT,D3DDEVTYPE,D3DFORMAT,D3DFORMAT,BOOL) override {return S_OK;}
    HR CheckDeviceFormat(UINT,D3DDEVTYPE,D3DFORMAT,DWORD,D3DRESOURCETYPE,D3DFORMAT f) override {
        if(f==D3DFMT_P8 || f==D3DFMT_UNKNOWN) return D3DERR_NOTAVAILABLE;
        return S_OK;
    }
    HR CheckDepthStencilMatch(UINT,D3DDEVTYPE,D3DFORMAT,D3DFORMAT,D3DFORMAT) override {return S_OK;}
    HR CheckDeviceMultiSampleType(UINT,D3DDEVTYPE,D3DFORMAT,BOOL,D3DMULTISAMPLE_TYPE m,DWORD* n) override {
        if(n) *n=1;
        return m==D3DMULTISAMPLE_NONE?S_OK:D3DERR_NOTAVAILABLE;
    }
    HR CreateDevice(UINT,D3DDEVTYPE,HWND hwnd,DWORD,D3DPRESENT_PARAMETERS* p,IDirect3DDevice9** out) override {
        if(!p||!out) return D3DERR_INVALIDCALL;
        *out=new Device(p);
        return S_OK;
    }
};
