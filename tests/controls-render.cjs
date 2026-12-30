const fs=require('fs'),vm=require('vm'),assert=require('assert');const html=fs.readFileSync(require('path').join(__dirname,'..','index.html'),'utf8');
const storage=new Map([['rubiconHelpSeen','yes']]);const handlers={};
function element(id,dataset={}){return {id,dataset,hidden:false,textContent:'',style:{},handlers:{},capture:new Set(),classList:{add(){},remove(){},toggle(){}},setAttribute(k,v){this[k]=v},getAttribute(k){return this[k]},addEventListener(k,f){(this.handlers[k]??=[]).push(f)},fire(k,attrs={}){for(const f of this.handlers[k]??[])f({pointerId:1,clientX:70,preventDefault(){},...attrs})},querySelector(){return this.span??=element('span')},setPointerCapture(n){this.capture.add(n)},hasPointerCapture(n){return this.capture.has(n)},releasePointerCapture(n){this.capture.delete(n)},getBoundingClientRect(){return id==='wheel-circle'?{width:80,height:80,left:10,top:0}:id==='scene'?{width:393,height:470,left:0,top:0}:{width:64,height:100,left:10,top:0}},getContext(){return new Proxy({},{get(t,k){return t[k]??=(...args)=>{if(k==='createLinearGradient')return{addColorStop(){}}}},set(t,k,v){t[k]=v;return true}})}}}
const ids={};for(const m of html.matchAll(/id="([^"]+)"/g))ids[m[1]]=element(m[1]);
const holds=['left','right','gas','brake'].map(x=>element('hold-'+x,{hold:x}));const drives=['2H','4H','4L'].map(x=>element('drive-'+x,{drive:x}));const choices=['arrows','wheel','slider','button'].map(x=>element('pref-'+x,{pref:(x==='wheel'||x==='arrows')?'steering':'throttle',value:x}));
const document={hidden:false,getElementById:id=>{if(!ids[id])throw Error('Missing id: '+id);return ids[id]},querySelectorAll:s=>s==='[data-hold]'?holds:s==='[data-drive]'?drives:s==='[data-pref]'?choices:[],querySelector:s=>holds.find(b=>s.includes('"'+b.dataset.hold+'"')),addEventListener(k,f){(handlers[k]??=[]).push(f)}};
let rafRequests=0;const scope={RubiconSpec:require('../vehicle-spec.js'),document,performance:{now:()=>0},localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},window:{addEventListener(){}},navigator:{},ResizeObserver:class{observe(){}},devicePixelRatio:1,fetch:async()=>({ok:true,json:async()=>({version:'0.2.5'})}),setTimeout:()=>0,clearTimeout(){},setInterval(){},requestAnimationFrame(){return ++rafRequests},cancelAnimationFrame(){},console,assert};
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
