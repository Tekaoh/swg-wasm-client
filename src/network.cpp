#include <winsock.h>
// A datagram is two little-endian words (virtual socket, server port)
// followed by the original encrypted or plain SWG transport bytes.
EM_JS(int, sendPacket,(int id,int port,unsigned ip,const char* data,int len),{
    return Module.udp ? Module.udp.send(id,port,ip>>>0,HEAPU8.subarray(data>>>0,(data+len)>>>0)) : -1;
});
EM_JS(int, readPacket,(int id,unsigned char* out,int size,unsigned short* port,unsigned long* ip),{
    if(!Module.udp)return -1;
    const packet=Module.udp.take(id);
    if(!packet||packet.data.length>size)return -1;
    HEAPU16[port>>>1]=packet.port;
    HEAPU32[ip>>>2]=packet.ip;
    HEAPU8.set(packet.data,out>>>0);
    return packet.data.length;
});
EM_JS(void, closePacket,(int id),{if(Module.udp)Module.udp.close(id);});
namespace {
    std::unordered_map<int,sockaddr_in>& openSockets(){
        static std::unordered_map<int,sockaddr_in> table;
        return table;
    }
}
SOCKET socket(int domain,int type,int){
    if(domain!=AF_INET||type!=SOCK_DGRAM)return INVALID_SOCKET;
    static unsigned counter=0;
    for(unsigned n=0;n<65535;++n){
        int id=1+(counter++%65535);
        if(openSockets().emplace(id,sockaddr_in{}).second)return id;
    }
    return INVALID_SOCKET;
}
int closesocket(SOCKET id){
    if(!openSockets().erase(id))return -1;
    closePacket(id);return 0;
}
int bind(SOCKET id,const sockaddr* name,int len){
    if(!openSockets().count(id)||len<sizeof(sockaddr_in))return -1;
    auto &addr=openSockets()[id];
    addr=*reinterpret_cast<const sockaddr_in*>(name);
    if(!addr.sin_port)addr.sin_port=htons(49152+(id%16383));
    if(!addr.sin_addr.s_addr)addr.sin_addr.s_addr=0x0100007f;
    return 0;
}
int getsockname(SOCKET id,sockaddr* dest,int* size){
    if(!openSockets().count(id)||*size<sizeof(sockaddr_in))return -1;
    *reinterpret_cast<sockaddr_in*>(dest)=openSockets()[id];
    *size=sizeof(sockaddr_in);return 0;
}
int sendto(SOCKET id,const char* data,int n,int,const sockaddr* addr,int len){
    if(!openSockets().count(id)||n<1||n>8192||len<sizeof(sockaddr_in))return -1;
    auto &a=*reinterpret_cast<const sockaddr_in*>(addr);
    return sendPacket(id,ntohs(a.sin_port),a.sin_addr.s_addr,data,n);
}
int recvfrom(SOCKET id,char* out,int size,int,sockaddr* from,int* len){
    if(!openSockets().count(id)||*len<sizeof(sockaddr_in))return -1;
    auto &a=*reinterpret_cast<sockaddr_in*>(from);
    a={};a.sin_family=AF_INET;
    int n=readPacket(id,reinterpret_cast<unsigned char*>(out),size,&a.sin_port,&a.sin_addr.s_addr);
    a.sin_port=htons(a.sin_port);*len=sizeof(sockaddr_in);
    return n;
}
