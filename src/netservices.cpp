#include "sharedNetwork/FirstSharedNetwork.h"
#include <winsock.h>
#include "sharedNetwork/UdpSock.h"
#include "engine/shared/library/sharedNetwork/src/win32/TcpServer.h"
#include "engine/shared/library/sharedNetwork/src/win32/TcpClient.h"
// This game cluster uses SOE's UDP transport. TCP listeners and chat service
// TCP clients are not exposed to the in-browser application.
void TcpServer::update(){}
TcpClient::TcpClient(const std::string&,unsigned short):
    m_connectEvent(nullptr),m_socket(INVALID_SOCKET),m_tcpServer(nullptr),m_localIOCP(nullptr),
    m_connection(nullptr),m_refCount(0),m_connected(false),m_ownHandle(false),m_lastSendTime(0),m_bindPort(0),m_rawTCP(false){}
TcpClient::~TcpClient()=default;
void TcpClient::install(){}
void TcpClient::remove(){}
void TcpClient::send(const unsigned char*,int){}
void TcpClient::flushPendingWrites(){}
unsigned short TcpClient::getBindPort()const{return 0;}
void TcpClient::setConnection(Connection* c){m_connection=c;}
void TcpClient::update(){}
void TcpClient::checkKeepalive(){}
void TcpClient::addRef(){++m_refCount;}
void TcpClient::release(){if(--m_refCount<=0)delete this;}
// Cluster status pings use a second, independent socket.
EM_JS(int, udpHasData,(int id),{return Module.udp&&Module.udp.pending(id)?1:0;});
Sock::Sock():handle(-1),lastError(SOCK_NO_ERROR){}
Sock::~Sock(){if(handle>=0)closesocket(handle);}
bool Sock::bind(){
    sockaddr_in a{};a.sin_family=AF_INET;
    return ::bind(handle,reinterpret_cast<sockaddr*>(&a),sizeof(a))==0;
}
bool Sock::canRecv()const{return udpHasData(handle);}
UdpSock::UdpSock(){handle=socket(AF_INET,SOCK_DGRAM,0);}
UdpSock::~UdpSock()=default;
const unsigned int UdpSock::recvFrom(Address& from,void* buffer,unsigned n)const{
    sockaddr_in a{};int len=sizeof(a);
    const int result=::recvfrom(handle,(char*)buffer,n,0,(sockaddr*)&a,&len);
    if(result>0)from=a;
    return result;
}
const unsigned int UdpSock::sendTo(const Address& addr,const void* buffer,unsigned n)const{
    return ::sendto(handle,(const char*)buffer,n,0,(const sockaddr*)&addr.getSockAddr4(),sizeof(sockaddr_in));
}
