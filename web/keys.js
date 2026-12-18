// Physical key locations map to DirectInput. Text commits use the browser's
// keyboard layout, so a character entry and a game key bind are independent.
const scans={
  Escape:1,Minus:12,Equal:13,Backspace:14,Tab:15,BracketLeft:26,BracketRight:27,
  Enter:28,ControlLeft:29,Semicolon:39,Quote:40,Backquote:41,ShiftLeft:42,Backslash:43,
  Comma:51,Period:52,Slash:53,ShiftRight:54,NumpadMultiply:55,AltLeft:56,Space:57,CapsLock:58,
  NumLock:69,ScrollLock:70,Numpad7:71,Numpad8:72,Numpad9:73,NumpadSubtract:74,Numpad4:75,
  Numpad5:76,Numpad6:77,NumpadAdd:78,Numpad1:79,Numpad2:80,Numpad3:81,Numpad0:82,NumpadDecimal:83,
  IntlBackslash:86,F11:87,F12:88,NumpadEnter:156,ControlRight:157,NumpadDivide:181,
  PrintScreen:183,AltRight:184,Pause:197,Home:199,ArrowUp:200,PageUp:201,ArrowLeft:203,ArrowRight:205,
  End:207,ArrowDown:208,PageDown:209,Insert:210,Delete:211,MetaLeft:219,MetaRight:220,ContextMenu:221
};
for(const [start,chars] of [[2,'1234567890'],[16,'QWERTYUIOP'],[30,'ASDFGHJKL'],[44,'ZXCVBNM']])
  [...chars].forEach((ch,i)=>scans[(start===2?'Digit':'Key')+ch]=start+i);
for(let n=1;n<=10;n++)scans['F'+n]=58+n;
const modifiers={ShiftLeft:160,ShiftRight:161,ControlLeft:162,ControlRight:163,AltLeft:164,AltRight:165};
export function inputs(canvas,send,{unlock,show,pointer,toggleCapture,extraEscape,escapeLocked,gameEscape,corner}){
  const keys=new Set(),buttons=new Set(),shortcuts=new Set();
  let last,pointMode,pendingEscape=false;
  const reset=()=>{
    keys.clear();buttons.clear();last=null;pendingEscape=false;
    corner(false);send({type:'reset'});
  };
  const down=e=>{
    if(e.target!==canvas&&e.target!==document.body)return;
    // Some platforms report autorepeat as fresh keydowns, even across a
    // lock change. Suppress the entire physical press until its keyup.
    if(shortcuts.has(e.code)){e.preventDefault();return}
    unlock();
    if(e.isComposing||e.metaKey||e.code==='F11')return;
    if(e.code==='F8'&&e.shiftKey&&!keys.has(e.code)){
      e.preventDefault();shortcuts.add(e.code);
      if(!e.repeat)toggleCapture();
      return;
    }
    // A held Escape belongs to the browser. Only commit a tap on keyup
    // if the same fullscreen session still owns the key. Autorepeat can
    // continue briefly after the browser has released both locks.
    if(e.code==='Escape'&&escapeLocked()&&!keys.has(e.code)){
      e.preventDefault();shortcuts.add(e.code);
      if(!e.repeat)pendingEscape=true;
      return;
    }
    if(e.code==='Escape'&&e.repeat){e.preventDefault();return}
    // The only optional alternate is plain F8. Preserve all typing keys.
    if(e.code==='F8'&&!e.shiftKey&&!e.altKey&&!e.ctrlKey&&extraEscape()&&!keys.has(e.code)){
      e.preventDefault();shortcuts.add(e.code);
      if(!e.repeat)gameEscape();
      return;
    }
    if(e.ctrlKey&&['KeyR','KeyL','KeyW','KeyT','Tab'].includes(e.code))return;
    const scan=scans[e.code];if(!scan)return;
    e.preventDefault();
    if(!keys.has(e.code)){
      send({type:'key',scan,vk:modifiers[e.code]||e.keyCode,down:true});
      keys.add(e.code);
    }
    if((!e.altKey&&!e.ctrlKey||e.getModifierState('AltGraph'))&&e.key?.length===1)
      send({type:'char',value:e.key});
  };
  const up=e=>{
    if(shortcuts.delete(e.code)){
      e.preventDefault();
      if(e.code==='Escape'){
        if(pendingEscape&&escapeLocked())gameEscape();
        pendingEscape=false;
      }
      return;
    }
    if(keys.delete(e.code)){
      e.preventDefault();send({type:'key',scan:scans[e.code],vk:modifiers[e.code]||e.keyCode,down:false});
    }
  };
  window.addEventListener('keydown',down);
  window.addEventListener('keyup',up);
  window.addEventListener('blur',()=>{shortcuts.clear();reset()});
  document.addEventListener('fullscreenchange',()=>{pendingEscape=false});
  window.addEventListener('compositionend',e=>{if(e.data&&e.target===canvas)send({type:'char',value:e.data})});
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){pendingEscape=false;shortcuts.clear();corner(false)}
    send({type:'hidden',value:document.hidden});
  });
  canvas.addEventListener('contextmenu',e=>e.preventDefault());
  const move=(e,scroll=0,button=false)=>{
    const box=canvas.getBoundingClientRect(),locked=document.pointerLockElement===canvas;
    const {width,height}=canvas;
    if(last&&(last.width!==width||last.height!==height)){last=null;corner(false)}
    let x=Math.max(0,Math.min(width-1,Math.floor(width*(e.clientX-box.left)/box.width)));
    let y=Math.max(0,Math.min(height-1,Math.floor(height*(e.clientY-box.top)/box.height)));
    if(!locked&&e.clientY<9&&e.clientX>innerWidth-500)show();
    let dx=locked?Math.round(e.movementX||0):last?x-last.x:0;
    let dy=locked?Math.round(e.movementY||0):last?y-last.y:0;
    if(button&&locked)dx=dy=0;
    // Pointer Lock freezes clientX/clientY. The original game's system
    // cursor still needs absolute coordinates as well as camera deltas.
    if(locked){
      if(!last||pointMode!==pointer())last={x:width/2,y:height/2};
      pointMode=pointer();
      x=Math.max(0,Math.min(width-1,last.x+dx));
      y=Math.max(0,Math.min(height-1,last.y+dy));
      // Use the same virtual position the game sees. Camera movement,
      // clicking a window's close button and dragging must never release.
      if(button||scroll)corner(false);
      else if(dx||dy)corner(pointMode&&!buttons.size&&x>=width*.975&&y<height*.035);
    }
    last={x,y,width,height};
    if(!locked||dx||dy||scroll)send({type:'mouse',x,y,width,height,dx,dy,wheel:scroll});
  };
  canvas.addEventListener('mousemove',e=>move(e));
  canvas.addEventListener('mousedown',e=>{
    unlock();e.preventDefault();canvas.focus({preventScroll:true});
    move(e,0,true);
    const button=[0,2,1,3,4][e.button];if(button===undefined)return;
    buttons.add(button);send({type:'button',button,down:true});
  });
  window.addEventListener('mouseup',e=>{
    const button=[0,2,1,3,4][e.button];if(!buttons.delete(button))return;
    e.preventDefault();move(e,0,true);send({type:'button',button,down:false});
  });
  canvas.addEventListener('wheel',e=>{
    e.preventDefault();move(e,-Math.sign(e.deltaY)*120);
  },{passive:false});
  document.addEventListener('pointerlockchange',reset);
}
