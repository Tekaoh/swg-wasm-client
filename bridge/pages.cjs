'use strict';
// These files and the game module form one release. The server only serves
// paths from this set. Page URLs are kept stable for browser module imports.
const {join}=require('node:path');
const root=join(__dirname,'..');
const pages=new Map();
for(const name of ['index.html','client.js','worker.js','shelf.js','udp.js','audio.js','keys.js','profiles.js',
  'style.css','renderer.js','textures.js','shaders.js'])
  pages.set(name,join(root,'web',name));
module.exports=pages;
