const fs=require('fs'),vm=require('vm'),assert=require('assert');const html=fs.readFileSync(require('path').join(__dirname,'..','index.html'),'utf8');
const storage=new Map([['rubiconHelpSeen','yes']]);const handlers={};
function element(id,dataset={}){return {id,dataset,hidden:false,textContent:'',style:{},width:460,height:460,children:[],append(...x){this.children.push(...x)},replaceChildren(...x){this.children=x},handlers:{},capture:new Set(),classList:{add(){},remove(){},toggle(){}},setAttribute(k,v){this[k]=v},getAttribute(k){return this[k]},addEventListener(k,f){(this.handlers[k]??=[]).push(f)},fire(k,attrs={}){for(const f of this.handlers[k]??[])f({pointerId:1,clientX:40,clientY:45,button:0,target:this,preventDefault(){},...attrs})},querySelector(){return this.span??=element('span')},setPointerCapture(n){this.capture.add(n)},hasPointerCapture(n){return this.capture.has(n)},releasePointerCapture(n){this.capture.delete(n)},getBoundingClientRect(){return id==='wheel-circle'?{width:80,height:80,left:10,top:0}:id==='scene'?{width:393,height:470,left:0,top:0}:id==='planning-map'?{width:460,height:460,left:0,top:0}:{width:64,height:100,left:10,top:0}},getContext(){return new Proxy({},{get(t,k){return t[k]??=(...args)=>{if(k==='createLinearGradient')return{addColorStop(){}}}},set(t,k,v){t[k]=v;return true}})}}}
const ids={};for(const m of html.matchAll(/id="([^"]+)"/g))ids[m[1]]=element(m[1]);
for(const id of ['monitor-panel','telemetry-panel'])ids[id].hidden=true;
const holds=['left','right','gas','brake'].map(x=>element('hold-'+x,{hold:x}));const drives=['2H','4H','4L'].map(x=>element('drive-'+x,{drive:x}));const choices=['arrows','wheel','slider','button'].map(x=>element('pref-'+x,{pref:(x==='wheel'||x==='arrows')?'steering':'throttle',value:x}));
const document={hidden:false,createElement:tag=>element(tag),getElementById:id=>{if(!ids[id])throw Error('Missing id: '+id);return ids[id]},querySelectorAll:s=>s==='[data-hold]'?holds:s==='[data-drive]'?drives:s==='[data-pref]'?choices:[],querySelector:s=>holds.find(b=>s.includes('"'+b.dataset.hold+'"')),addEventListener(k,f){(handlers[k]??=[]).push(f)}};
let rafRequests=0;const scope={requireGeometry:require('../gl-renderer.js').geometry,ExpeditionWorld:require('../expedition-world.js'),RubiconSpec:require('../vehicle-spec.js'),document,performance:{now:()=>0},localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},window:{addEventListener(){}},navigator:{},ResizeObserver:class{observe(){}},devicePixelRatio:1,fetch:async()=>({ok:true,json:async()=>({version:'0.3.1'})}),setTimeout:()=>0,clearTimeout(){},setInterval(){},requestAnimationFrame(){return ++rafRequests},cancelAnimationFrame(){},console,assert};
vm.createContext(scope);
vm.runInContext(fs.readFileSync(require('path').join(__dirname,'..','game.js'),'utf8')+`
 assert(EW&&profile.completed.length===0&&paused&&!$('expedition-dialog').hidden);
 assert($('exp-regions').children[1].disabled,'Only Falkental is unlocked initially');
 assert(EW.regions.length===2&&EW.regions.every(r=>r.size===500&&r.missions.length===3));
 for(const r of EW.regions){assert(r.rocks>25);for(const m of r.missions){assert(Number.isFinite(r.terrain(...m.goal)));assert(EW.routeLength([r.start,m.goal])>100)}}
 startExpedition('falk-wasser');assert(expeditionMode&&activeRegion.id==='falkental'&&paused&&!$('map-dialog').hidden);
 assert(S.x===62&&S.y===246&&gameMass()===2310);
 const m=activeMission,initialGuide=guide.length;
 assert(EW.regions.every(r=>r.roads.length===0&&r.trees.length>100),'No roads, with persistent forests');
 $('planning-map').fire('pointerdown',{clientX:135,clientY:240});$('planning-map').fire('pointerup',{clientX:135,clientY:240});assert(waypoints.length===1&&guide.length!==initialGuide);
 assert(Math.abs(waypoints[0][0]-135/460*500)<.01);$('map-undo').onclick();assert(!waypoints.length);
 $('map-jeep').onclick();assert(mapCamera.zoom===3);const p=mapWorld(230,230),xy=mapXY(...p);assert(Math.abs(xy[0]-230)<.01&&Math.abs(xy[1]-230)<.01);
 $('planning-map').fire('pointerdown',{clientX:230,clientY:230});$('planning-map').fire('pointermove',{clientX:165,clientY:230});$('planning-map').fire('pointerup',{clientX:165,clientY:230});assert(!waypoints.length,'Drag never places a waypoint');
 $('map-overview').onclick();assert(mapCamera.zoom===1);
 const t=activeRegion.trees[0];assert(activeRegion.trunkContact(t.x,t.y,0)===t&&activeRegion.trunkContact(...activeRegion.start,0)===null);
 
 $('map-close').onclick();assert(!paused);
 // Initial free heading in +Y: not constrained by the former road half-width.
 S.yaw=Math.PI/2;S.velocity=2;const y=S.y;for(let i=0;i<80;i++)step(.0125);assert(S.y>y+.8&&S.y>200);
 // Stored mission position/plan; no duplicate reward after resuming.
 waypoints=[[105,246],[125,273]];planStart=[62,246];rebuildGuide();saveExpedition();
 let stored=EW.load(localStorage.getItem('rubiconExpedition1'));assert(stored.active.id===m.id&&stored.active.waypoints.length===2&&stored.active.position[1]===S.y);
 // Real render and map switch; orientation and camera support remain working.
 prefs.graphics='classic';render();assert(faces.length>100);openMap();assert(!$('map-dialog').hidden);$('map-close').onclick();
 // Drive two genuine road itineraries under the actual wheel and payload model.
 function follow(points,maxSeconds=190){
   let index=0,steps=0;
   while(!S.finish&&!S.tipped&&steps<maxSeconds*40){
    const t=points[index],dx=t[0]-S.x,dy=t[1]-S.y,d=Math.hypot(dx,dy);
    if(d<5&&index<points.length-1){index++;continue}
    const angle=Math.atan2(Math.sin(Math.atan2(dy,dx)-S.yaw),Math.cos(Math.atan2(dy,dx)-S.yaw));
    prefs.steering='wheel';input.wheel=clamp(angle*1.7,-1,1);
    if(expeditionMode&&S.velocity<.65&&S.gas>.60&&(S.pitch>.10||S.slip>.15))applyDrive('4L');
    const target=index===points.length-1&&d<14?Math.max(.5,(d-3)*.65):Math.abs(angle)>.6?2.2:4.7;
    keys.brake=index===points.length-1&&d<4.6||Math.abs(S.velocity)>target+.4;
    input.gas=keys.brake?0:clamp(.24+(target-S.velocity)*.20,.04,.9);
    step(.025);steps++;
   }
   keys.brake=false;input.gas=0;console.log('Route challenge',activeMission.id,'end',S.x.toFixed(1),S.y.toFixed(1),'elapsed',S.elapsed.toFixed(1),'cargo',S.cargoIntegrity.toFixed(3),'finished',S.finish,'tip',S.tipped,'waypoint',index,'v',S.velocity.toFixed(2),'grade',S.pitch.toFixed(2),'support',S.contact.toFixed(2),'steer',S.steer.toFixed(2),'drive',S.drive,'gas',S.gas.toFixed(2),'yaw',S.yaw.toFixed(2),'grip',S.wheels.map(w=>w.N.toFixed(0)));
   assert(S.finish&&!S.tipped,'Reach actual spatial target over roadless terrain');
 }
 // Restart from true start while retaining mission, instead of teleporting to goal.
 S.x=62;S.y=246;S.yaw=0;S.velocity=0;S.elapsed=0;S.travel=0;S.started=false;S.checkpoint=62;S.checkpointY=246;
 follow([[106,246],[113,211],[141,184],[181,168],[212,166]]);
 assert(profile.completed.includes('falk-wasser')&&profile.credits>700&&profile.active===null);
 const credits=profile.credits;completeExpedition();assert(profile.credits===credits,'No duplicate completion payout');
 startExpedition('falk-instrumente');$('map-close').onclick();
 follow([[106,246],[125,273],[158,292],[196,306],[226,324]]);
 assert(profile.completed.includes('falk-instrumente'));
 openExpeditionBoard();assert(!$('exp-regions').children[1].disabled,'Two distinct contracts unlock Steinpass');
 // Upgrades are persisted and alter the actual chassis/traction equations.
 const cash=profile.credits;assert(EW.toggleEquipment(profile,'lift'));assert(profile.credits===cash-1450&&profile.equipped.includes('lift'));
 const restored=EW.load(JSON.stringify(profile));assert(restored.owned.includes('lift')&&restored.equipped.includes('lift'));
 startExpedition('stein-versorgung');assert(activeRegion.id==='steinpass'&&S.y===251);
 const lifted=sampleWheels();profile.equipped=[];const stock=sampleWheels();
 assert(Math.abs(lifted.clearance-stock.clearance-.08)<1e-8&&Math.abs(lifted.z-stock.z-.08)<1e-8,'Lift alters underbody contact and visual body height');
 profile.equipped=['lift'];assert(gameMass()===2200+activeMission.mass+14);
 const fail=EW.load(null),late=EW.finish(fail,EW.mission('falk-notfall'),1,200);
 assert(!late.success&&late.reward===0&&fail.completed.length===0,'deadline is meaningful');
 const broken=EW.finish(fail,EW.mission('falk-instrumente'),.6,20);
 assert(!broken.success&&broken.reward===0,'fragile cargo is meaningful');
 
 // Two-dimensional mesh matches collision terrain point-for-point.
 const geo=requireGeometry;const chunkMesh=geo.expeditionChunk({open:true,terrain:activeRegion.terrain,surface:activeRegion.surface,mudness:activeRegion.mudness},4,15);
 assert(chunkMesh.vertices.length>10000&&chunkMesh.vertices.every(Number.isFinite));for(let i=0;i<chunkMesh.vertices.length;i+=10){const [x,y,z]=chunkMesh.vertices.slice(i,i+3);assert(Math.abs(z-activeRegion.terrain(x,y))<1e-8)}
 const line=geo.routeMesh({guide});assert(line.indices.length>0&&line.vertices.every(Number.isFinite));
 $('map-close').onclick();follow([[105,251],[125,212],[167,183],[207,180],[248,190]]);
 assert(profile.completed.includes('stein-versorgung'));
 startExpedition('falk-notfall');$('map-close').onclick();
 follow([[106,246],[113,211],[141,184],[181,168],[212,166],[257,180],[292,210],[318,237],[349,250]],165);
 assert(profile.completed.includes('falk-notfall'),'Timed contract attainable');
 startExpedition('stein-sensor');$('map-close').onclick();
 follow([[105,251],[125,212],[167,183],[207,180],[248,190],[288,177],[329,197],[365,194],[381,223],[370,246],[359,252]],230);
 assert(profile.completed.includes('stein-sensor'));
 startExpedition('stein-notfall');$('map-close').onclick();
 follow([[105,251],[128,288],[175,312],[214,298],[238,276],[271,303],[310,308],[342,286]],185);
 assert(profile.completed.includes('stein-notfall')&&profile.completed.length===6);
 
  console.log('Expedition routes, persistent regions, waypoint geometry, unlocks, actual driving and both render paths passed');
`,scope);
