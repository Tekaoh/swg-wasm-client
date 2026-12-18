// Only linked into the private single-player test module. ShipObject supplies
// the stock test craft and equipment when Game::getSinglePlayer() is true.
#include "clientGame/FirstClientGame.h"
#include "clientGame/Game.h"
#include "clientGame/CockpitCamera.h"
#include "clientGame/ContainerInterface.h"
#include "clientGame/CreatureObject.h"
#include "clientGame/GroundScene.h"
#include "clientGame/PlayerShipController.h"
#include "clientGame/ShipObject.h"
#include "clientGraphics/RenderWorld.h"
#include "sharedGame/ShipSlotIdManager.h"
#include "sharedObject/ObjectTemplate.h"
#include "sharedObject/SlottedContainmentProperty.h"
#include "sharedObject/SlotId.h"

extern "C" {
EMSCRIPTEN_KEEPALIVE int testMount(){
    if(!Game::getSinglePlayer()||!Game::isSpace())return -1;
    CreatureObject *pilot=Game::getPlayerCreature();
    if(!pilot||!pilot->isInWorld()||pilot->getPilotedShip())return -2;
    ShipObject *ship=dynamic_cast<ShipObject*>(
        ObjectTemplate::createObject("object/ship/player/shared_player_xwing.iff"));
    if(!ship)return -3;
    ship->setPosition_p(pilot->getPosition_w());
    RenderWorld::addObjectNotifications(*ship);
    ship->endBaselines();
    if(!ship->isInWorld())ship->addToWorld();
    const auto property=ContainerInterface::getSlottedContainmentProperty(*pilot);
    if(!property)return -4;
    const int index=property->getBestArrangementForSlot(ShipSlotIdManager::getShipPilotSlotId());
    if(index<0)return -5;
    if(!ContainerInterface::transferItemToSlottedContainer(*ship,*pilot,index))return -6;
    return 1;
}
EMSCRIPTEN_KEEPALIVE int testThrottle(float level){
    if(!Game::getSinglePlayer())return -1;
    ShipObject *ship=Game::getPlayerPilotedShip();
    if(!ship)return -2;
    auto controller=dynamic_cast<PlayerShipController*>(ship->getController());
    if(!controller)return -3;
    controller->setThrottlePosition(level,true);
    return 1;
}
EMSCRIPTEN_KEEPALIVE float testSpeed(){
    ShipObject *ship=Game::getPlayerPilotedShip();
    return ship?ship->getCurrentSpeed():-1.0f;
}
EMSCRIPTEN_KEEPALIVE int testView(){
    if(!Game::getSinglePlayer()||!Game::getPlayerPilotedShip())return 0;
    auto scene=dynamic_cast<GroundScene*>(Game::getScene());
    if(!scene||scene->getCurrentView()!=GroundScene::CI_cockpit)return -1;
    auto camera=dynamic_cast<CockpitCamera*>(scene->getCurrentCamera());
    if(!camera||!Game::getPlayerPilotedShip()->getCockpitFrame())return -2;
    if(!camera->isZoomWithinFirstPersonDistance())return 2;
    if(!CockpitCamera::getShowCockpit())return -3;
    return 1;
}
}
