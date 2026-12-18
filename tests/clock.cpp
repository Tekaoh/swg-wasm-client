// Two test-only instances of the compiled game transport exchange packets
// through in-memory queues. No game files, accounts or external sockets.
#include "external/3rd/library/udplibrary/UdpLibrary.hpp"

namespace {
double now=0;
UdpManager *manager=nullptr;
UdpConnection *peer=nullptr;
struct Listener : UdpManagerHandler {
    void OnConnectRequest(UdpConnection *c) override {
        c->AddRef();
        peer=c;
    }
} listener;
}
extern "C" {
double __wrap_emscripten_get_now(){return now;}
EMSCRIPTEN_KEEPALIVE void startClock(int client,double time){
    now=time;
    UdpManager::Params options;
    options.port=client?50001:50002;
    options.clockSyncDelay=client?45000:0;
    if(!client)options.handler=&listener;
    manager=new UdpManager(&options);
    if(client)peer=manager->EstablishConnection("127.0.0.1",50002);
}
EMSCRIPTEN_KEEPALIVE unsigned pollClock(double time){
    now=time;
    manager->GiveTime();
    return peer&&peer->GetStatus()==UdpConnection::cStatusConnected?peer->ServerSyncStampLong():0;
}
}
