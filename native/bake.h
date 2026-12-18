#pragma once
// Character faces combine several material layers into a private texture.
// Keep the short drawing pass with its inputs so a new tab connection can
// regenerate it and the game never waits for a readback across the LAN.
struct BakePass {
    std::weak_ptr<Storage> destination;
    UINT level=0;
    std::unordered_map<uint32_t,std::shared_ptr<Asset>> inputs;
    std::vector<uint32_t> commands;
    template<class T> void hold(T* obj) {
        if(!obj) return;
        Asset* a=dynamic_cast<Asset*>(obj);
        if(!a||inputs.count(a->id)) return;
        obj->AddRef();
        inputs.emplace(a->id,std::shared_ptr<Asset>(a,[obj](Asset*){obj->Release();}));
    }
    void image(const Store& value) {
        if(!value || value->baked || value==destination.lock()) return;
        inputs.emplace(value->id,value);
    }
    void replay(const Store& dest) {
        for(const auto& kv:inputs) kv.second->sync();
        dest->sync();
        wire.replay(commands);
    }
};
