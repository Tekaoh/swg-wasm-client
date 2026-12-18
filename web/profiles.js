'use strict';
// The server holds the character. These are the original client's small local
// appearance, HUD, controls and inventory layout files. No chat logs, account
// credentials, server settings, inboxes or general filesystem access.
class BrowserProfiles {
  constructor(){
    this.known=new Map();
    this.count=0;
    this.saved=0;
  }
  permitted(path){
    return /^\/game\/profiles\/[a-z0-9_ .-]{1,80}\/[a-z0-9_ .-]{1,80}\/\d{1,22}(?:_[a-z0-9_-]+)?\.(ca|uis|opt|inp|inv|wpg|cut)$/i.test(path)
      &&!path.split('/').some(part=>part==='.'||part==='..');
  }
  open(){
    // Private browsing, storage quotas and cookie policies must not prevent play.
    return new Promise(resolve=>{
      const timer=setTimeout(()=>{this.expired=true;resolve([])},4000);
      const done=rows=>{clearTimeout(timer);resolve(rows)};
      try{
        const request=indexedDB.open('swg-client-profiles',1);
        request.onupgradeneeded=()=>request.result.createObjectStore('files',{keyPath:'path'});
        request.onerror=request.onblocked=()=>{this.expired=true;done([])};
        request.onsuccess=()=>{
          const db=request.result;
          if(this.expired){db.close();return}
          db.onversionchange=()=>{db.close();this.db=null};
          const fetch=db.transaction('files').objectStore('files').getAll(null,512);
          fetch.onsuccess=()=>{
            if(this.expired){db.close();return}
            this.db=db;done(fetch.result);
          };
          fetch.onerror=()=>{db.close();done([])};
        };
      }catch{done([])}
    });
  }
  stamp(fs,path){
    const s=fs.stat(path);
    return s.size+':'+s.mtime.getTime();
  }
  restore(fs,rows){
    this.fs=fs;
    fs.mkdirTree('/game/profiles');
    let total=0;
    for(const row of rows){
      if(!row||typeof row.path!=='string'||!this.permitted(row.path)||
        !(row.bytes instanceof Uint8Array)||!row.bytes.length||row.bytes.length>2097152)continue;
      if((total+=row.bytes.length)>16777216)break;
      const parent=row.path.slice(0,row.path.lastIndexOf('/'));
      fs.mkdirTree(parent);
      fs.writeFile(row.path,row.bytes);
      this.known.set(row.path,this.stamp(fs,row.path));
    }
    this.count=this.known.size;
  }
  async flush(){
    if(!this.db||!this.fs||this.busy)return;
    const fs=this.fs,files=[];
    const visit=(base,depth)=>{
      for(const leaf of fs.readdir(base)){
        if(leaf==='.'||leaf==='..')continue;
        const path=base+'/'+leaf,stat=fs.lstat(path);
        if(fs.isDir(stat.mode)&&depth<2)visit(path,depth+1);
        if(!fs.isFile(stat.mode)||!this.permitted(path)||stat.size<1||stat.size>2097152)continue;
        const stamp=this.stamp(fs,path);
        if(this.known.get(path)!==stamp)files.push({path,stamp,bytes:fs.readFile(path)});
      }
    };
    try{
      visit('/game/profiles',0);
      if(!files.length)return;
      this.busy=true;
      const tx=this.db.transaction('files','readwrite');
      const store=tx.objectStore('files');
      for(const {path,bytes} of files)store.put({path,bytes});
      await new Promise((yes,no)=>{tx.oncomplete=yes;tx.onabort=no});
      for(const {path,stamp} of files)this.known.set(path,stamp);
      this.saved+=files.length;
    }catch{
      this.db?.close();this.db=null;
    }finally{this.busy=false}
  }
}
