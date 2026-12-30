const fs=require('fs'),vm=require('vm'),assert=require('assert');const html=fs.readFileSync(require('path').join(__dirname,'..','index.html'),'utf8');
const storage=new Map([['rubiconHelpSeen','yes']]);const handlers={};
function element(id,dataset={}){return {id,dataset,hidden:false,textContent:'',style:{},handlers:{},capture:new Set(),classList:{add(){},remove(){},toggle(){}},setAttribute(k,v){this[k]=v},getAttribute(k){return this[k]},addEventListener(k,f){(this.handlers[k]??=[]).push(f)},fire(k,attrs={}){for(const f of this.handlers[k]??[])f({pointerId:1,clientX:40,clientY:45,button:0,target:this,preventDefault(){},...attrs})},querySelector(){return this.span??=element('span')},setPointerCapture(n){this.capture.add(n)},hasPointerCapture(n){return this.capture.has(n)},releasePointerCapture(n){this.capture.delete(n)},getBoundingClientRect(){return id==='wheel-circle'?{width:80,height:80,left:10,top:0}:id==='scene'?{width:393,height:470,left:0,top:0}:{width:64,height:100,left:10,top:0}},getContext(){return new Proxy({},{get(t,k){return t[k]??=(...args)=>{if(k==='createLinearGradient')return{addColorStop(){}}}},set(t,k,v){t[k]=v;return true}})}}}
const ids={};for(const m of html.matchAll(/id="([^"]+)"/g))ids[m[1]]=element(m[1]);
for(const id of ['monitor-panel','telemetry-panel'])ids[id].hidden=true;
const holds=['left','right','gas','brake'].map(x=>element('hold-'+x,{hold:x}));const drives=['2H','4H','4L'].map(x=>element('drive-'+x,{drive:x}));const choices=['arrows','wheel','slider','button'].map(x=>element('pref-'+x,{pref:(x==='wheel'||x==='arrows')?'steering':'throttle',value:x}));
const document={hidden:false,getElementById:id=>{if(!ids[id])throw Error('Missing id: '+id);return ids[id]},querySelectorAll:s=>s==='[data-hold]'?holds:s==='[data-drive]'?drives:s==='[data-pref]'?choices:[],querySelector:s=>holds.find(b=>s.includes('"'+b.dataset.hold+'"')),addEventListener(k,f){(handlers[k]??=[]).push(f)}};
let rafRequests=0;const scope={RubiconSpec:require('../vehicle-spec.js'),document,performance:{now:()=>0},localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},window:{addEventListener(){}},navigator:{},ResizeObserver:class{observe(){}},devicePixelRatio:1,fetch:async()=>({ok:true,json:async()=>({version:'0.3.0'})}),setTimeout:()=>0,clearTimeout(){},setInterval(){},requestAnimationFrame(){return ++rafRequests},cancelAnimationFrame(){},console,assert};
vm.createContext(scope);
vm.runInContext(fs.readFileSync(require('path').join(__dirname,'..','game.js'),'utf8')+`
 assert(!document.getElementById('gas-slider').hidden);
 assert(document.getElementById('gas-button').hidden);
 gasTrack.fire('pointerdown',{clientY:45});assert(input.gas>.5&&input.gas<.7);step(.01);assert(S.gas>0);
 gasTrack.fire('pointerup');assert(S.gas===0&&input.gas===0);assert(document.getElementById('slider-percent').textContent==='0%');
 gasTrack.fire('pointerdown',{clientY:18});assert(input.gas>.8);setHold('brake',true);assert(S.gas===0&&input.gas===0);setHold('brake',false);
 document.getElementById('settings').onclick();assert(paused);
 document.querySelectorAll('[data-pref]').find(b=>b.dataset.value==='wheel').onclick();
 document.getElementById('settings-done').onclick();assert(!paused);assert(!document.getElementById('wheel-control').hidden);assert(document.getElementById('arrow-control').hidden);
 wheelCtrl.fire('pointerdown',{clientX:50,clientY:10});wheelCtrl.fire('pointermove',{clientX:20,clientY:40});assert(input.wheel>.5);wheelCtrl.fire('pointerup');assert(input.wheel===0);
 S.velocity=0;document.getElementById('pressure-open').onclick();assert(paused);document.getElementById('pressure-slider').oninput({target:{value:'1.4'}});assert(S.pressure===1.4);document.getElementById('settings-done').onclick();assert(!paused);
 S.velocity=3.1;setHold('brake',true);{document.querySelectorAll('[data-drive]').find(b=>b.dataset.drive==='4L').onclick();assert(S.pendingDrive==='4L');for(let i=0;i<40;i++)step(.01);assert(S.drive==='4L')};setHold('brake',false);
 // Independent touch IDs: hold the brake, then tap with non-primary fingers.
 const brakeButton=document.querySelectorAll('[data-hold]').find(b=>b.dataset.hold==='brake'),rev=$('reverse'),driveLow=document.querySelectorAll('[data-drive]').find(b=>b.dataset.drive==='4L');
 const tap=(b,id)=>{b.fire('pointerdown',{pointerId:id,pointerType:'touch',isPrimary:false});b.fire('pointerup',{pointerId:id,pointerType:'touch',isPrimary:false});b.onclick({detail:1,pointerType:'touch'})};
 S.velocity=2.7;S.direction=1;applyDrive('2H');brakeButton.fire('pointerdown',{pointerId:10,isPrimary:true,pointerType:'touch'});
 assert(keys.brake);tap(rev,11);assert(keys.brake&&S.pendingDirection===-1&&S.direction===1);
 tap(driveLow,12);assert(keys.brake&&S.pendingDrive==='4L');
 for(let i=0;i<60;i++)step(.01);updateUI();
 assert(keys.brake&&S.direction===-1&&S.pendingDirection===null&&S.drive==='4L'&&S.velocity===0);
 for(const [id,p] of [['rear',13],['front',14],['sway',15]])tap($(id),p);
 assert(keys.brake&&S.rear&&S.front&&S.sway);
 brakeButton.fire('pointerup',{pointerId:99});assert(keys.brake);
 tap(rev,16);assert(keys.brake&&S.direction===1,'D/R on stationary brake');
 brakeButton.fire('pointerup',{pointerId:10});assert(!keys.brake);
 S.velocity=2;requestDirection();assert(!S.pendingDirection&&S.direction===1,'Do not shift direction at speed without brake');
 setHold('brake',true);requestDirection();assert(S.pendingDirection===-1);setHold('brake',false);step(.01);assert(!S.pendingDirection&&S.direction===1,'Cancel when brake released too early');
 S.velocity=0;
 // Compact HUD panels are mutually exclusive; camera can orbit while braking.
 assert($('monitor-panel').hidden&&$('telemetry-panel').hidden);
 tap($('monitor-open'),20);assert(!$('monitor-panel').hidden);
 tap($('status-toggle'),21);assert($('monitor-panel').hidden&&!$('telemetry-panel').hidden);
 tap($('monitor-open'),22);assert(!$('monitor-panel').hidden&&$('telemetry-panel').hidden);
 tap($('monitor-open'),23);assert($('monitor-panel').hidden);
 setView(0);cameraAngle=-2.06;cameraElevation=.56;
 brakeButton.fire('pointerdown',{pointerId:30,pointerType:'touch',isPrimary:true});
 viewSurface.fire('pointerdown',{pointerId:31,clientX:50,clientY:100,pointerType:'touch',isPrimary:false,target:canvas});
 viewSurface.fire('pointermove',{pointerId:31,clientX:50+width/4,clientY:140});
 assert(S.view===3&&orbitElevation>.56&&keys.brake);
 const quarter=orbitAzimuth;
 viewSurface.fire('pointermove',{pointerId:31,clientX:50+width*.50,clientY:140});
 const delta=Math.atan2(Math.sin(orbitAzimuth-quarter),Math.cos(orbitAzimuth-quarter));
 assert(Math.abs(delta+Math.PI/2)<.01,'90 degree orbit on quarter viewport swipe');
 viewSurface.fire('pointerup',{pointerId:31});assert(orbitPointer===null&&keys.brake);
 brakeButton.fire('pointercancel',{pointerId:30});assert(!keys.brake);
 // All four sides and above view use the actual render pipeline and maintain a finite projection.
 for(const a of [-Math.PI,-Math.PI/2,0,Math.PI/2,Math.PI]){orbitAzimuth=a;cameraAngle=S.yaw+a;render();assert(cam.toward.every(Number.isFinite)&&faces.length>30)}
 tap($('camera'),32);assert(S.view===0);
 // Pinch changes only zoom in a fixed view; lifting one finger must not
 // make the camera orbit and a concurrent brake remains held.
 setZoom(1);const originalAngle=orbitAzimuth;
 brakeButton.fire('pointerdown',{pointerId:40,pointerType:'touch'});
 viewSurface.fire('pointerdown',{pointerId:41,clientX:80,clientY:120,target:canvas});
 viewSurface.fire('pointerdown',{pointerId:42,clientX:280,clientY:120,target:canvas});
 viewSurface.fire('pointermove',{pointerId:42,clientX:200,clientY:120});
 assert(Math.abs(prefs.zoom-.60)<.01&&S.view===0&&keys.brake&&Math.abs(orbitAzimuth-originalAngle)<.001);
 viewSurface.fire('pointerup',{pointerId:42});
 viewSurface.fire('pointermove',{pointerId:41,clientX:120,clientY:140});
 assert(S.view===0&&Math.abs(prefs.zoom-.60)<.01&&keys.brake);
 viewSurface.fire('pointerup',{pointerId:41});
 assert(viewPointers.size===0&&!pinchLocked&&JSON.parse(localStorage.getItem('rubiconControls')).zoom<.61);
 brakeButton.fire('pointerup',{pointerId:40});assert(!keys.brake);
 tap($('zoom-out'),43);assert(prefs.zoom===ZOOM_MIN&&$('zoom-out').disabled);
 const oldZoom=prefs.zoom;tap($('zoom-in'),44);assert(prefs.zoom>oldZoom&&!$('zoom-out').disabled);
 setZoom(10);assert(prefs.zoom===ZOOM_MAX&&$('zoom-in').disabled);
 setZoom(ZOOM_MIN);cameraZoom=ZOOM_MIN;render();const zoomedOut=cam.scale;setZoom(1);cameraZoom=1;render();assert(cam.scale>zoomedOut*1.8);
 viewSurface.fire('wheel',{deltaY:100});assert(prefs.zoom<1);setZoom(1);cameraZoom=1;
 console.log('Pinch, +/- and wheel zoom, persistence, independent brake and no accidental orbit passed');

 console.log('Non-primary touch gear and drivetrain switches with friction brake, pending/cancel direction, independent HUD and free 360 camera passed');
  console.log('DOM wiring, pressure, braking mode shift, vertical throttle and rotating wheel passed');
 for(const x of [2,10,17,24,27,35,41,49,60,67,72,80,85,91]){S.x=x;S.y=.43;S.yaw=.3;const v=sampleWheels();S.wheels=v.ws;S.z=v.z;S.pitch=v.p;S.roll=v.roll;camX=x;camY=S.y;camZ=terrain(S.x,S.y);render();assert(faces.length>30)}
 S.monitor='profile';monitor();S.monitor='route';monitor();S.monitor='grip';monitor();
 console.log('Renderer checked at all obstacle locations and all three monitors');
 globalThis.RubiconGL={create:()=>({render:()=>({ratio:1.9,fps:60}),dispose(){}})};
 prefs.graphics='auto';render();assert(!glCanvas.hidden&&canvas.style.visibility==='hidden');
 prefs.graphics='classic';render();assert(glCanvas.hidden&&canvas.style.visibility==='visible');
 prefs.graphics='auto';render();assert(!glCanvas.hidden);
 glCanvas.fire('webglcontextlost');assert(gpuLost&&glCanvas.hidden);render();assert(glCanvas.hidden);
 glCanvas.fire('webglcontextrestored');render();assert(!gpuLost&&!glCanvas.hidden);
 clearGPU();globalThis.RubiconGL={create:()=>{throw Error('GPU not available')}};
 render();assert(gpuFailed&&glCanvas.hidden);prefs.graphics='classic';render();assert(glCanvas.hidden);
 console.log('WebGL mode selection, context loss, restore and standard fallback passed');

 S.x=24;S.velocity=2;S.gas=0;input.gas=0;last=0;let previousRAF=rafId;let originalRender=render;render=()=>{throw Error('injected canvas error')};frame(16);assert(rafId>previousRAF);assert(!document.getElementById('render-warning').hidden);let moved=S.x;render=originalRender;nextRetry=0;frame(32);assert(S.x!==moved);assert(document.getElementById('render-warning').hidden);assert(!paused);console.log('Injected renderer error: simulation continued and graphics recovered');

`,scope);
