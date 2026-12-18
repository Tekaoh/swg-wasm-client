#pragma once
// Wire values are kept in the same byte order used by the Windows game.
// Hosts are virtual. The relay only accepts known game ports on loopback.
#include <windows.h>
typedef unsigned SOCKET;
typedef HANDLE WSAEVENT;
struct WSABUF{unsigned long len;char *buf;};
struct OVERLAPPED{};
struct WSADATA{WORD wVersion;};
struct in_addr{unsigned long s_addr;};
struct sockaddr{unsigned short sa_family;char sa_data[14];};
struct sockaddr_in{unsigned short sin_family,sin_port;in_addr sin_addr;char sin_zero[8];};
struct hostent{char* h_name;char** h_aliases;short h_addrtype,h_length;char** h_addr_list;char* h_addr;};
unsigned long ntohl(unsigned long);
unsigned long htonl(unsigned long);
unsigned short ntohs(unsigned short);
unsigned short htons(unsigned short);
#define INADDR_NONE 0xffffffffUL
#define INADDR_ANY 0
#define INVALID_SOCKET (-1)
#define SOCKET_ERROR (-1)
#define MAKEWORD(a,b) ((a)|((b)<<8))
enum {AF_INET=2,PF_INET=2,SOCK_DGRAM=2,SOL_SOCKET=65535,FIONBIO=1,SO_SNDBUF=2,SO_RCVBUF=3,IPPROTO_IP=0,IP_TTL=4,WSAECONNRESET=10054,WSAEWOULDBLOCK=10035};
inline int WSAStartup(WORD,WSADATA*){return 0;}
inline int WSACleanup(){return 0;}
inline int WSAGetLastError(){return WSAEWOULDBLOCK;}
inline int ioctlsocket(SOCKET,long,unsigned long*){return 0;}
inline int setsockopt(SOCKET,int,int,const char*,int){return 0;}
inline int getsockopt(SOCKET,int,int,char* dst,int* size){if(*size>=4) *reinterpret_cast<int*>(dst)=64;return 0;}
inline unsigned long inet_addr(const char* s){
    unsigned a,b,c,d;
    if(sscanf(s,"%u.%u.%u.%u",&a,&b,&c,&d)!=4||(a|b|c|d)>255)return INADDR_NONE;
    return a|(b<<8)|(c<<16)|(d<<24);
}
inline char* inet_ntoa(in_addr addr){
    static char value[18];
    unsigned long n=addr.s_addr;
    snprintf(value,sizeof(value),"%lu.%lu.%lu.%lu",n&255,(n>>8)&255,(n>>16)&255,n>>24);
    return value;
}
inline hostent* gethostbyname(const char*){
    static unsigned long ip=0x0100007f;
    static char *addresses[]={reinterpret_cast<char*>(&ip),nullptr};
    static char name[]="localhost";
    static hostent host{name,nullptr,AF_INET,4,addresses,addresses[0]};
    return &host;
}
SOCKET socket(int,int,int);
int closesocket(SOCKET);
int bind(SOCKET,const sockaddr*,int);
int getsockname(SOCKET,sockaddr*,int*);
int sendto(SOCKET,const char*,int,int,const sockaddr*,int);
int recvfrom(SOCKET,char*,int,int,sockaddr*,int*);
using HOSTENT=hostent;
