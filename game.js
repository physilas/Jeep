'use strict';
const VERSION='0.3.1', $=id=>document.getElementById(id), clamp=(n,a,b)=>Math.max(a,Math.min(b,n)), mix=(a,b,t)=>a+(b-a)*t, rad=Math.PI/180;
const canvas=$('scene'),mc=$('monitor'),mctx=mc.getContext('2d'),keys={left:false,right:false,gas:false,brake:false};
let ctx=canvas.getContext('2d',{alpha:false});
const JL=RubiconSpec,WB=JL.wheelbase,TRACK=JL.track,HALF_TRACK=JL.halfTrack,HALF_WB=JL.halfWheelbase;
const wheelPos=[[HALF_WB,-HALF_TRACK],[HALF_WB,HALF_TRACK],[-HALF_WB,-HALF_TRACK],[-HALF_WB,HALF_TRACK]];
const R=JL.tireRadius,M=2200,G=9.81,FINISH=92,ROAD_HALF=4.8,CG=.91;
const zones=[{x:0,name:'Anfahrt'},{x:6,name:'Felsgarten'},{x:22,name:'Schlammsenke'},{x:35,name:'Seitenhang'},{x:48,name:'Felsrampe'},{x:66,name:'Felskehre'},{x:86,name:'Ausfahrt'}];
// The course changes only on "Neue Route". Reset and recovery keep the same geology.
let routeSeed=1;
function makeCourse(seed){
 const serial=seed;if(seed!==1)seed=Math.imul(seed,0x9e3779b1)>>>0;
 let rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
 rnd();const mirror=serial%2?1:-1, mudSide=rnd()<.5?1:-1, slopeSide=rnd()<.5?1:-1;
 return {mirror,mudSide,slopeSide,rockHeight:.93+rnd()*.12,mudScale:.9+rnd()*.22,offset:(rnd()-.5)*.8,ledge:.50+rnd()*.12,
  rocks:[{x:12,y:0,rx:1.06,ry:.73,h:1.00},{x:15.8,y:-mirror*2.35,rx:1.45,ry:.95,h:.81},{x:18.4,y:mirror*3.1,rx:1.15,ry:.78,h:.46},{x:52.4,y:0,rx:1,ry:.92,h:.72},{x:57.5,y:-mudSide*2.65,rx:1.3,ry:.84,h:.54},{x:61.5,y:-mudSide*1.6,rx:1.18,ry:.84,h:.67}]};
}
let course=makeCourse(routeSeed);
const mudRuts=new Map();
const EW=typeof ExpeditionWorld!=='undefined'?ExpeditionWorld:null;
let profile=EW?EW.load((()=>{try{return localStorage.getItem('rubiconExpedition1')}catch(e){return null}})()):null;
let expeditionMode=false,activeMission=null,activeRegion=null,selectedRegion=EW?.regions[0]||null,planStart=null,waypoints=[],guide=[],guideRevision=0,lastSave=0;
const missionDistance=()=>activeMission?Math.hypot(activeMission.goal[0]-S.x,activeMission.goal[1]-S.y):0;
const equipped=id=>expeditionMode&&profile?.equipped.includes(id);
const gameMass=()=>M+(expeditionMode&&activeMission?activeMission.mass+EW.equipment.filter(e=>equipped(e.id)).reduce((n,e)=>n+e.mass,0):0);


const ZOOM_MIN=.52,ZOOM_MAX=1.35;
const prefs={steering:'arrows',throttle:'slider',graphics:'auto',zoom:1};
try{const saved=JSON.parse(localStorage.getItem('rubiconControls')||'{}');if(['arrows','wheel'].includes(saved.steering))prefs.steering=saved.steering;if(['slider','button'].includes(saved.throttle))prefs.throttle=saved.throttle;if(['auto','detail','classic'].includes(saved.graphics))prefs.graphics=saved.graphics;if(typeof saved.zoom==='number'&&Number.isFinite(saved.zoom))prefs.zoom=clamp(saved.zoom,ZOOM_MIN,ZOOM_MAX)}catch(e){}
const viewPointers=new Map();let pinchDistance=0,pinchLocked=false;
const input={gas:0,wheel:0,gasPointer:null,wheelPointer:null,wheelPrevAngle:0,wheelRotation:0};
const holdPointers=new Map();
const S={x:1.9,y:0,yaw:0,velocity:0,pitch:0,roll:0,z:.9,gas:0,steer:0,drive:'2H',rear:false,front:false,sway:false,direction:1,view:0,monitor:'route',wheels:[],elapsed:0,finish:false,started:false,travel:0,maxProgress:0,rotation:0,bind:0,wear:0,actualSteer:0,wheelAngle:0,turnLoss:0,scrub:0,lateral:0,sideLoad:0,wind:{center:0,front:0,rear:0},damage:{center:0,front:0,rear:0,tires:0},failed:{center:false,front:false,rear:false},rpm:700,contact:0,contactKind:'body',clearance:.40,sink:0,tipRisk:0,tipTime:0,tipped:false,stuckTime:0,stuck:false,lateralV:0,recoveries:0,checkpoint:1.9,checkpointY:0,checkpointYaw:0,pendingDrive:null,pendingDirection:null,cargoIntegrity:1,pressure:2.2,bite:0,bodyDamage:0,slip:0,wheelSpin:[0,0,0,0]};
let width=1,height=1,dpr=1,cameraAngle=-2.06,cameraElevation=.56,orbitAzimuth=-2.06,orbitElevation=.56,orbitPointer=null,orbitLastX=0,orbitLastY=0,orbitStartX=0,orbitStartY=0,orbitMoved=false,cameraLead=1.15,cameraZoom=prefs.zoom,noticeTimer, paused=false, last=performance.now(), uiLast=0, camX=1.9,camY=0,camZ=0, motorAudio=null;
const g=(x,c,w)=>Math.exp(-(((x-c)/w)**2)), sm=(a,b,x)=>{let t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)};
function band(x,a,b,c,d){return sm(a,b,x)*(1-sm(c,d,x))}
function mudness(x,y){
 if(expeditionMode)return activeRegion.mudness(x,y);
 if(x<=22||x>=35)return 0;
 const zone=band(x,22,25,32,35), center=-course.mudSide*.73+course.offset;
 // The firmer bank is gradual, not an invisible wall or an assigned lane.
 return clamp(zone*(.23+.82*g(y,center,2.1)-.14*g(y,course.mudSide*3.4,1.3))*course.mudScale,0,1);
}
// The dry, strong bedrock bench turns around a natural rock buttress. Its banks
// are geometry, not scripted gates. The entrance aligns with the preceding bank.
const bendCenter=x=>course.mudSide*2.35*(1-2*sm(68.0,83.0,x));
const bendRim=(x,y)=>Math.abs(y-bendCenter(x));
function terrain(x,y){
 if(expeditionMode)return activeRegion.terrain(x,y);
 let h=.035*Math.sin(x*.63)*Math.sin(y*1.31);
 // Split stone garden: a central high-centering rock and staggered rocks at the sides.
 h+=.25*band(x,6,9,19,22);
 h+=.24*g(x-y*.75,9.7,1.45)*g(y,course.mirror*1.0,1.0);
 h-=.26*g(x+y*.62,17.0,1.6)*g(y,-course.mirror*.84,.62);
 for(const r of course.rocks){
   if(Math.abs(x-r.x)>r.rx*1.59||Math.abs(y-r.y)>r.ry*1.59)continue;
   const q=((x-r.x)/r.rx)**2+((y-r.y)/r.ry)**2;
   // Rounded but steep natural outcrop; identical geometry in rendering and collisions.
   h+=r.h*course.rockHeight*Math.max(0,1-q/2.5)**2;
 }
 h+=.11*Math.sin(x*2.1+y*2.4)*band(x,7,9,19,22);
 // A deep, soft bowl with two longitudinal ruts and a sloping exit.
 const m=mudness(x,y),mc=-course.mudSide*.73+course.offset;
 h-=.52*m;
 h-=.27*m*(g(y,mc-.86,.37)+g(y,mc+.86,.37));
 h+=.22*band(x,30,34,35,38)*g(y,mc,2.6);
 // A side hill. Near the drop the outer wheels can lose support.
 const slope=band(x,34,40,44,50),t=course.slopeSide*y;
 h+=slope*(1.35*Math.tanh((t-.05)*1.12)-.39*g(t,-2.35,.67));
 h+=.12*slope*Math.sin(x*2.3+y*2.1);
 // Rocky climb; center is abrupt, outer lines have smoother grades.
 h+=1.35*band(x,48,54,60,66);
 h+=course.ledge*band(x,51.25,52.13,56.5,59)*g(y,0,1.52);
 h+=.09*Math.sin(x*2.4+y*2.8)*band(x,48,51,62,66);
 // The dry rock bench curves around a steep outcrop. The road surface itself
 // is almost flat; crossing its shoulder means climbing real rock.
 const bend=band(x,64.7,66.8,84.8,86.6),rim=bendRim(x,y);
 h+=bend*1.65*sm(1.75,2.38,rim);
 h+=bend*.15*Math.sin(x*2.0+y*2.8)*sm(1.9,2.75,rim);
 // Raised entry shoulders define the corridor; no hidden obstacles.
 h+=.52*sm(3.9,5.4,Math.abs(y))*band(x,6,9,64,67)+.18*sm(4.5,6.1,Math.abs(y))+.15*Math.sin(x*.34+y*.8)*sm(4.5,6.4,Math.abs(y));
 return h;
}
function surface(x,y){if(expeditionMode)return activeRegion.surface(x,y);if((x<6||x>=86.6)&&Math.abs(y)<ROAD_HALF)return 'road';
 if(x>=65&&x<86.6)return bendRim(x,y)<1.9?'slab':'rock';
 if(mudness(x,y)>.19)return 'mud';if(x>=6&&x<22||x>=48&&x<65)return 'rock';return 'dirt'}
const flotation=()=>clamp((2.2-S.pressure)/1.15,0,1);
function mu(x,y){const t=surface(x,y),m=mudness(x,y),f=flotation(),tire=equipped('mudtires')?(t==='mud'?1.29:t==='grass'?1.10:t==='road'||t==='slab'?.90:1.04):1;return (t==='mud'?mix(.61,.26,m)*(1+.46*f):t==='rock'?.78*(1+.11*f):t==='slab'?.90*(1-.08*f):t==='road'?.92*(1-.12*f):.65*(1+.10*f))*(1-.32*S.damage.tires)*tire}
const rutKey=(x,y)=>Math.round(x/.55)+':'+Math.round(y/.55);
function rutDepth(x,y){return mudRuts.get(rutKey(x,y))||0}
function rutSink(x,y,a=0){
 const m=mudness(x,y);if(m<=.19)return 0;
 let depth=rutDepth(x,y),f=flotation();
 // Working the steered front tires across the rut shoulders accesses firmer material.
 // This samples neighbouring cells, not a free reset of the player's dug-out rut.
 if(a>0&&S.bite>.02){
   const side=Math.sign(S.steer),d=(.25+.28*f)*Math.max(.35,Math.abs(S.steer))*side;
   const edge=rutDepth(x-Math.sin(S.yaw)*d,y+Math.cos(S.yaw)*d);
   depth=mix(depth,Math.min(edge,depth),clamp(S.bite*(.48+.38*f),0,.92));
 }
 return Math.min(.48,(.095*m+depth)*(1-.47*f));
}
// +Y is the vehicle's left when heading along +X.
const firmness=t=>t==='road'?1:t==='slab'?.96:t==='rock'?.48:t==='dirt'?.25:.035;
function coordinates(px,py){const c=Math.cos(S.yaw),s=Math.sin(S.yaw);return [S.x+c*px-s*py,S.y+s*px+c*py]}
function sampleWheels(){
 const mass=gameMass(),lift=equipped('lift')?.08:0,cg=CG+lift+(expeditionMode&&activeMission?activeMission.mass/mass*.25:0);
 const ws=wheelPos.map(([a,b])=>{const [x,y]=coordinates(a,b),sink=rutSink(x,y,a);return {a,b,x,y,sink,firm:firmness(surface(x,y)),h:terrain(x,y)-sink,mu:mu(x,y)*clamp(1-sink*1.1,.48,1)}});
 const f=(ws[0].h+ws[1].h)/2,r=(ws[2].h+ws[3].h)/2,l=(ws[0].h+ws[2].h)/2,rr=(ws[1].h+ws[3].h)/2;
 const mid=(f+r)/2,p=Math.atan2(f-r,WB),roll=Math.atan2(rr-l,TRACK),travel=(S.sway?.39:.22)+(lift?.055:0);
 // The belly has finite clearance; probe the entire skid plate and both bumpers.
 // A rock supporting the belly takes normal force off the tires.
 let clearance=2,contactGrade=0,contactKind='body';
 for(const a of [-2.30,-1.05,-.52,0,.52,1.05,2.26])for(const b of [-.68,0,.68]){
   const [x,y]=coordinates(a,b),base=mid+a*Math.tan(p)+b*Math.tan(roll);
   const free=base+(Math.abs(a)>2?.59:.41)+lift-terrain(x,y);
   if(free<clearance){
     clearance=free;contactKind=Math.abs(a)>2?'bumper':'body';
     const c=Math.cos(S.yaw),sn=Math.sin(S.yaw);
     contactGrade=clamp((terrain(x+.18*c,y+.18*sn)-terrain(x-.18*c,y-.18*sn))/.36,-1.2,1.2);
   }
 }
 const depth=Math.max(0,-clearance);
 const support=clamp(depth*3.6,0,.95);
 // Long-travel suspension and center-of-mass offset determine the loaded wheel forces.
 // The disconnected anti-roll bar permits more articulation but allows the
 // sprung body and its center of mass to lean farther toward the downhill wheels.
 const rollBias=clamp(Math.atan2(S.lateral,G)*(S.sway?.95:.23)+roll*(S.sway?.31:.045),-.39,.39);
 const moment=cg*(Math.tan(roll)+S.lateral/G)+cg*.9*Math.sin(rollBias);
 const risk=Math.abs(moment)/(TRACK/2);
 const lateralTransfer=clamp(moment/(TRACK/2),-.97,.97);
 let total=0;
 for(const w of ws){const plane=mid+w.a*Math.tan(p)+w.b*Math.tan(roll);const def=w.h-plane;w.air=def< -travel;w.load=w.air?0:Math.max(.025,(1+def/(travel*.78))*(1-Math.sign(w.b)*lateralTransfer)*(w.a>0?1.06:.94));w.centerZ=Math.max(w.h+R,plane-travel+R);w.def=def;total+=w.load}
 const normal=mass*G*Math.max(.15,Math.cos(p)*Math.cos(roll))*(1-support);
 for(const w of ws){w.N=normal*w.load/Math.max(.01,total);w.capacity=w.N*w.mu;w.radius=R*(1-.013*w.N/(mass*G/4)+(w.b<0?.0006:-.0006));w.slip=0}
 return {ws,p,roll,rollBias,risk,z:mid+JL.bodyDatum+lift+depth*.64,clearance,support,contactGrade,contactKind};
}
function reset(newRoute=false){
 releaseControls();
 if(newRoute){routeSeed++;course=makeCourse(routeSeed);terrainCache.clear()}
 mudRuts.clear();
 Object.assign(S,{x:1.9,y:0,yaw:0,velocity:0,pitch:0,roll:0,z:.8,gas:0,steer:0,drive:'2H',rear:false,front:false,sway:false,direction:1,elapsed:0,finish:false,started:false,travel:0,maxProgress:0,rotation:0,bind:0,wear:0,actualSteer:0,wheelAngle:0,turnLoss:0,scrub:0,lateral:0,sideLoad:0,wind:{center:0,front:0,rear:0},damage:{center:0,front:0,rear:0,tires:0},failed:{center:false,front:false,rear:false},rpm:700,contact:0,contactKind:'body',clearance:.41,sink:0,tipRisk:0,tipTime:0,tipped:false,stuckTime:0,stuck:false,lateralV:0,recoveries:0,checkpoint:1.9,checkpointY:0,checkpointYaw:0,pendingDrive:null,pendingDirection:null,cargoIntegrity:1,pressure:2.2,bite:0,bodyDamage:0,slip:0,wheelSpin:[0,0,0,0]});
 camX=S.x;camY=0;camZ=0;cameraAngle=S.yaw+(S.view===3?orbitAzimuth:S.view===1?Math.PI:S.view===2?-Math.PI/2:-2.06);S.wheels=sampleWheels().ws;$('finish').hidden=true;$('recover').hidden=true;updateUI();notice(newRoute?'Neue Route · verändertes Gelände':'Route neu gestartet');
}
function recover(){
 // Recovery is a costly return to previously passed, safe terrain; never forward.
 if(!S.tipped&&!S.stuck)return;
 releaseControls();S.recoveries++;S.bodyDamage=clamp(S.bodyDamage+.035,0,1);if(expeditionMode&&activeMission)S.cargoIntegrity=Math.max(0,S.cargoIntegrity-.025*activeMission.fragility);
 S.x=S.checkpoint;
 S.y=S.checkpointY||0;S.yaw=S.checkpointYaw||0;S.velocity=0;S.lateralV=0;S.lateral=0;S.steer=0;S.wheelAngle=0;S.actualSteer=0;S.turnLoss=0;S.scrub=0;
 S.direction=1;S.pendingDrive=null;S.pendingDirection=null;S.bite=0;S.tipRisk=0;S.tipTime=0;S.tipped=false;S.stuck=false;S.stuckTime=0;S.contact=0;S.sink=0;S.wheelSpin=[0,0,0,0];
 S.wind={center:0,front:0,rear:0};S.bind=0;
 const w=sampleWheels();S.wheels=w.ws;S.z=w.z;S.pitch=w.p;S.roll=w.roll;camX=S.x;camY=S.y;camZ=terrain(S.x,S.y);paused=false;updateUI();notice('Geborgen · Unterboden −4% · Verluste bleiben bestehen');
}
function applyDrive(next){
 S.drive=next;S.pendingDrive=null;
 if(S.drive!=='4L'){S.rear=false;S.front=false}
 if(S.drive==='2H')S.sway=false;
}
function requestDrive(next){
 if(S.failed.center&&next!=='2H'){notice('Verteilergetriebe defekt – nur 2H verfügbar.');return}
 if(next===S.drive){S.pendingDrive=null;return}
 const low=next==='4L'||S.drive==='4L';
 if(low&&Math.abs(S.velocity)>2.0){
   if(keys.brake){S.pendingDrive=next;notice(next+' wird beim Abbremsen eingelegt.')}
   else{notice('Zum Wechsel in oder aus 4L leicht abbremsen.')}
   return;
 }
 applyDrive(next);
}
// A request made while braking is retained until the Jeep is essentially
// stopped. Never engage the opposing direction against a moving drivetrain.
function applyDirection(next){
 S.direction=next;S.pendingDirection=null;
 if(keys.brake&&Math.abs(S.velocity)<=.38)S.velocity=0;
}
function requestDirection(){
 if(S.pendingDirection!==null){S.pendingDirection=null;notice('Richtungswechsel abgebrochen.');return}
 const next=-S.direction;
 if(Math.abs(S.velocity)<=.38){applyDirection(next);return}
 if(keys.brake){S.pendingDirection=next;notice((next===1?'D':'R')+' wird beim Anhalten eingelegt.')}
 else notice('Zum Richtungswechsel abbremsen oder die Bremse halten.');
}
function step(dt){
 if(S.finish||S.tipped)return;
 if(S.pendingDirection!==null){
  if(keys.brake&&Math.abs(S.velocity)<=.38){const next=S.pendingDirection;applyDirection(next);notice((next===1?'D':'R')+' eingelegt.')}
  else if(!keys.brake){S.pendingDirection=null;notice('Richtungswechsel abgebrochen. Bremse weiter halten.')}
 }
 if(S.pendingDrive&&Math.abs(S.velocity)<=2.0){const next=S.pendingDrive;applyDrive(next);notice(next+' eingelegt.')}
 const mass=gameMass(),oldX=S.x,oldY=S.y,priorPitch=S.pitch,priorRoll=S.roll,wdata=sampleWheels(),ws=wdata.ws,ground=surface(S.x,S.y);
 const speed=Math.abs(S.velocity),braking=keys.brake;
 const weightedFirm=(i,j)=>{const a=ws[i],b=ws[j];return (a.firm*a.N+b.firm*b.N)/Math.max(1,a.N+b.N)};
 const frontHard=weightedFirm(0,1),rearHard=weightedFirm(2,3),hard=(frontHard+rearHard)/2;
 const mud=mudness(S.x,S.y),sink=ws.reduce((a,w)=>a+w.sink,0)/4;
 // A spring-loaded accelerator controls torque only. Liftoff is not braking.
 if(braking){input.gas=0;S.gas=0;}
 else if(prefs.throttle==='slider'&&!keys.gas){S.gas=input.gas;}
 else if(keys.gas){S.gas=clamp(S.gas+dt*1.35,0,1)}
 else S.gas=0;
 const target=(keys.left?1:0)-(keys.right?1:0)+(prefs.steering==='wheel'?input.wheel:0);
 const previousSteer=S.steer;
 S.steer=mix(S.steer,clamp(target,-1,1),clamp(dt*9,0,1));
 S.bite=clamp(S.bite*Math.exp(-dt*.75)+(mud>.25&&speed<.85&&S.gas>.05&&S.gas<.46?Math.abs(S.steer-previousSteer)*.94:0),0,1);
 if(Math.abs(S.steer)<.004)S.steer=0;
 // The rear axle follows a circular path of radius 1/k. Front wheels follow
 // longer paths. Compute the free wheel rotation rates (normalized to rear-center speed).
 // Open axle differentials accept the left/right rate difference; a part-time transfer
 // case cannot accept a front/rear average difference.
 const four=S.drive!=='2H'&&!S.failed.center, rearLock=S.rear&&!S.failed.rear,frontLock=S.front&&four&&!S.failed.front;
 // Locking is not an arbitrary speed penalty. When both tires on an axle have
 // grip, their forced equal speeds resist different corner radii. If a wheel
 // hangs freely or is on mud, this lateral scrub largely disappears.
 const equalGrip=i=>2*Math.min(ws[i].capacity,ws[i+1].capacity)/Math.max(1,ws[i].capacity+ws[i+1].capacity);
 const frontPair=frontHard*equalGrip(0),rearPair=rearHard*equalGrip(2);
 const authority=1/(1+(four?.24*hard:0)+(rearLock?.72*rearPair:0)+(frontLock?(2.58+.58*S.gas)*frontPair:0)+.34*S.bind);
 S.wheelAngle=.50*S.steer;S.actualSteer=S.wheelAngle*authority;
 S.turnLoss=Math.abs(S.steer)>.09?1-authority:0;
 const curvature=Math.tan(S.actualSteer)/WB;
  const rates=ws.map(w=>Math.hypot(1-w.b*curvature,w.a>0?WB*curvature:0)*R/Math.max(.35,w.radius));
 const differences={center:(rates[0]+rates[1]-rates[2]-rates[3])*.5,front:rates[0]-rates[1],rear:rates[2]-rates[3]};
 const locked={center:four,front:frontLock,rear:rearLock};
 // Signed spring windup. Opposite steering or reversing can unwind an axle;
 // tire slip on loose surfaces relaxes the stored torsional strain.
 for(const k of ['center','front','rear']){
   const engaged=locked[k],firm=k==='front'?frontPair:k==='rear'?rearPair:hard,decay=engaged?(.065+2.55*(1-firm)**1.7):2.8;
   S.wind[k]=clamp(S.wind[k]*Math.exp(-dt*decay)+(engaged?S.velocity*dt*differences[k]*firm*3.2:0),-1,1);
 }
 S.bind=Math.max(...Object.values(S.wind).map(Math.abs));
 const mismatch=hard*Math.abs(differences.center)*(four?1:0)+frontPair*Math.abs(differences.front)*(frontLock?1:0)+rearPair*Math.abs(differences.rear)*(rearLock?1:0);
 // A steered, locked front axle drags sideways when effective path curvature is
 // below requested curvature. That uses traction otherwise available for propulsion.
 const scrub=(frontLock?frontPair*Math.abs(Math.tan(S.wheelAngle)-Math.tan(S.actualSteer)):0)+(rearLock?rearPair*Math.abs(curvature)*TRACK*.30:0);
 S.scrub=clamp(scrub*2.7,0,1);
 S.lateral=S.velocity*S.velocity/WB*Math.tan(S.actualSteer);
  S.tipRisk=wdata.risk;S.sideLoad=clamp(S.tipRisk,0,1);S.contact=wdata.support;S.contactKind=wdata.contactKind;S.clearance=wdata.clearance;S.sink=sink;
 S.pitch=mix(S.pitch,wdata.p,clamp(dt*7,0,1));S.roll=mix(S.roll,wdata.roll+wdata.rollBias,clamp(dt*7,0,1));S.z=mix(S.z,wdata.z,clamp(dt*10,0,1));
 S.tipTime=clamp(S.tipTime+(S.tipRisk>1.015?dt:-dt*2),0,1);
 if(S.tipTime>.31){
  if(expeditionMode)S.cargoIntegrity=Math.max(0,S.cargoIntegrity-.30*(activeMission?.fragility||1));
  S.tipped=true;S.bodyDamage=clamp(S.bodyDamage+.25,0,1);S.velocity=0;S.lateralV=0;S.roll=Math.sign(S.roll||1)*1.32;S.z=wdata.z+.25;releaseControls();notice('Umgekippt – Fahrzeug muss geborgen werden.');return;
 }
 let axle=(i,locked)=>locked?ws[i].capacity+ws[i+1].capacity:2*Math.min(ws[i].capacity,ws[i+1].capacity);
 const rear=S.failed.rear?0:axle(2,rearLock)*(1-.62*S.damage.rear),front=S.failed.front||!four?0:axle(0,frontLock)*(1-.62*S.damage.front)*(1-.5*S.damage.center),cap=rear+front;
 const maxV=S.drive==='4L'?3.4:S.drive==='4H'?6.9:7.8;
 const torqueForce=(S.drive==='4L'?27000: S.drive==='4H'?11000:9000)*S.gas*Math.max(.13,1-speed/maxV)*(1-.18*S.wear);
 const requestedSlip=torqueForce>800?clamp((torqueForce-cap)/torqueForce,0,1):0;
 // Spinning tires shear the soft ground, reducing usable thrust and digging in.
 const force=Math.min(torqueForce,cap)*(1-mud*.95*sm(.14,.66,requestedSlip))*(1-.24*S.scrub);
 const contactDrag=mass*G*wdata.support*.69;
 const basicResistance=(ground==='mud'?.028+.052*mud+sink*.73:(ground==='road'||ground==='slab')?.018+.012*flotation():.032)*mass*G+contactDrag;
 const scrubForce=mass*G*(.37*mismatch+.13*(Math.abs(S.wind.center)+.5*Math.abs(S.wind.rear)+.5*Math.abs(S.wind.front))*hard+.23*scrub);
 const resistance=basicResistance+scrubForce+(equipped('mudtires')?.004*mass*G:0);
 // Engine drag is stronger in low range, but releasing the accelerator neither
 // engages the service brakes nor freezes the car on a slope.
 const engineBrake=(1-S.gas)*(S.drive==='4L'?850:240)*clamp(speed/.8,0,1);
 const grade=mass*G*Math.sin(wdata.p)+mass*G*wdata.support*.32*wdata.contactGrade;
 const net=S.direction*force-grade;
 let a;
 if(speed>.035)a=(net-Math.sign(S.velocity)*(resistance+engineBrake)-S.velocity*(S.drive==='4L'?420:205))/mass;
 else if(Math.abs(net)<=resistance){a=0;S.velocity=0}
 else a=(net-Math.sign(net)*resistance)/mass;
 if(braking){
  // Separate, strong service brake; can hold the stopped vehicle on a slope.
  S.velocity*=Math.exp(-dt*13);if(Math.abs(S.velocity)<.09)S.velocity=0;
 }else{
  let next=clamp(S.velocity+a*dt,-maxV*1.1,maxV*1.1);
  // A solid leading rock face absorbs longitudinal kinetic energy.
  // Descending or backing off the contact does not suffer the same impact.
  if(wdata.support>.12&&wdata.contactGrade*Math.sign(next)>.11)next*=Math.exp(-dt*22*wdata.support);
  if(S.velocity*next<0&&Math.abs(net)<=resistance+engineBrake)next=0;
  S.velocity=next;
 }
 // Cross-slope sliding when the remaining lateral friction cannot hold the vehicle.
 const lateralGrip=ws.reduce((a,w)=>a+w.capacity,0)/mass*Math.sqrt(Math.max(.12,1-(force/Math.max(1,cap))**2));
 const sideDemand=-G*Math.sin(wdata.roll)-S.lateral;
 const slideAccel=Math.sign(sideDemand)*Math.max(0,Math.abs(sideDemand)-lateralGrip);
 S.lateralV=clamp((S.lateralV+slideAccel*dt)*Math.exp(-dt*(braking?4:1.5)),-1.8,1.8);
 const oldYaw=S.yaw;
 S.yaw+=S.velocity/WB*Math.tan(S.actualSteer)*dt;
 S.x+=(Math.cos(S.yaw)*S.velocity-Math.sin(S.yaw)*S.lateralV)*dt;S.y+=(Math.sin(S.yaw)*S.velocity+Math.cos(S.yaw)*S.lateralV)*dt;
 if(expeditionMode){
  const hit=activeRegion.trunkContact(S.x,S.y,S.yaw),previous=activeRegion.trunkContact(oldX,oldY,oldYaw);
  // On contact, stop the car at its previous valid pose. A restored car
  // already overlapping a new tree may drive away (never gets save-trapped).
  if(hit&&!previous){
   const impact=Math.abs(S.velocity);S.x=oldX;S.y=oldY;S.yaw=oldYaw;S.velocity=0;S.lateralV=0;
   if(impact>.75){S.bodyDamage=clamp(S.bodyDamage+.008*impact*impact,0,1);S.cargoIntegrity=clamp(S.cargoIntegrity-.005*impact*impact*(activeMission?.fragility||1),0,1);notice('Baumkontakt – rückwärts freifahren.')}
   S.treeContact=true;
  }else if(!hit)S.treeContact=false;
  const px=clamp(S.x,1,EW.SIZE-1),py=clamp(S.y,1,EW.SIZE-1);
  if(px!==S.x||py!==S.y){S.x=px;S.y=py;S.velocity=0;S.lateralV=0}
 }else{
  if(Math.abs(S.y)>ROAD_HALF){S.y=clamp(S.y,-ROAD_HALF,ROAD_HALF);S.velocity*=.70;S.lateralV=0}
  if(S.x<-.5){S.x=-.5;S.velocity=0}
  if(S.x>FINISH+4){S.x=FINISH+4;S.velocity=0}
 }
 const travelled=Math.hypot(S.x-oldX,S.y-oldY);
 // Separate, accumulated component damage; thresholds are deliberately game-scaled.
 // The component loses torque capacity as it wears, and can fail if repeatedly abused.
 for(const k of ['center','front','rear']){
   const strain=Math.abs(S.wind[k]),overload=Math.max(0,strain-.20);
   if(locked[k])S.damage[k]=clamp(S.damage[k]+travelled*hard*(overload**1.25*(.016+.012*S.gas)+(k==='front'&&frontLock?scrub*.018:0)),0,1);
   if(!S.failed[k]&&S.damage[k]>=.98){
     S.failed[k]=true;S.wind[k]=0;
     if(k==='center'){S.pendingDrive=null;S.drive='2H';S.front=false;S.rear=false;S.sway=false}
     if(k==='front')S.front=false;
     if(k==='rear'){S.rear=false;S.front=false}
     notice((k==='center'?'Verteilergetriebe':k==='front'?'Vorderachse':'Hinterachse')+' beschädigt – Antrieb eingeschränkt!')
   }
 }
 S.damage.tires=clamp(S.damage.tires+travelled*hard*(mismatch*.020+Math.max(0,S.bind-.18)*.015+scrub*.018+((ground==='road'||ground==='slab')?flotation()*.0025:0)),0,1);
 S.bodyDamage=clamp(S.bodyDamage+(travelled*wdata.support*(.014+.025*speed)+dt*wdata.support*S.gas*.002)*(equipped('skidplate')?.48:1),0,1);
 if(expeditionMode&&activeMission){
  const shock=Math.max(0,Math.abs(wdata.p-priorPitch)+Math.abs(wdata.roll-priorRoll)-.055);
  const loss=travelled*(.006*wdata.support*(1+speed)+.003*shock*Math.max(0,speed-1.6)+.002*Math.max(0,wdata.risk-.52));
  S.cargoIntegrity=clamp(S.cargoIntegrity-loss*activeMission.fragility,0,1)
 }
 S.wear=Math.max(S.damage.center,S.damage.front,S.damage.rear);
 S.rpm=Math.round(700+(S.drive==='4L'?4:1)*260*Math.abs(S.velocity)+S.gas*500);

 if(Math.abs(S.velocity)>.05||S.gas>.05) S.started=true;
 if(S.started)S.elapsed+=dt;
 S.travel+=travelled;S.rotation+=S.velocity*dt/R;
 for(let i=0;i<4;i++){const w=ws[i],driven=i>=2?!S.failed.rear:four&&!S.failed.front;const avail=i<2?front:rear; const req=torqueForce/(S.drive==='2H'?1:2);
   const slipping=driven&&S.gas>.06?clamp((req-avail)/Math.max(800,req),0,1):0,axleLocked=i<2?frontLock:rearLock;
   // An open differential spins its low-grip tire first rather than colouring
   // both the same. A locked axle shares the usable contact from both wheels.
   const weaker=w.capacity<=ws[i^1].capacity;
   w.slip=slipping*(axleLocked?(w.air?1:.92):(weaker?1:.18));
   w.scrub=driven&&axleLocked?clamp((i<2?frontPair:rearPair)*Math.abs(S.steer)*(i<2?1-authority:.22),0,1):0;
   const localMud=mudness(w.x,w.y);
   // Each rut is stored at a terrain cell, so moving to a fresh line or recovering
   // does not magically repair the churned-up patch the player just left.
   if(localMud>.19&&driven&&!w.air&&w.slip>.16&&S.gas>.12){
    const key=rutKey(w.x,w.y),depth=mudRuts.get(key)||0;
    mudRuts.set(key,clamp(depth+dt*localMud*w.slip*w.slip*(.12+1.23*S.gas)*(1-.44*flotation()),0,.41));
   }
   S.wheelSpin[i]+=(S.velocity/R+Math.sign(S.direction)*w.slip*S.gas*22)*dt;
 }
 S.slip=Math.max(...ws.map(w=>w.slip));S.wheels=ws;S.maxProgress=Math.max(S.maxProgress,S.x);
 const digging=mud>.32&&sink>.18;
 const obstructed=S.treeContact||wdata.support>.095||digging||S.slip>.28||S.scrub>.35;
 if(S.gas>.15&&speed<.16&&obstructed)S.stuckTime+=dt;
 else if(speed>.40)S.stuckTime=Math.max(0,S.stuckTime-dt*3);
 S.stuck=S.stuckTime>2;
 // Save only genuinely stable, previously reached terrain, not a bypass behind an obstacle.
 if((expeditionMode?Math.hypot(S.x-S.checkpoint,S.y-S.checkpointY)>7:S.x>S.checkpoint+2.5&&S.yaw>-1&&S.yaw<1)&&wdata.clearance>.31&&sink<.045&&S.tipRisk<.22&&Math.abs(wdata.p)<.12&&ws.every(w=>!w.air)&&speed<3){
    S.checkpoint=S.x;S.checkpointY=S.y;S.checkpointYaw=S.yaw;
 }
 if(expeditionMode){if(activeMission&&missionDistance()<=5&&Math.abs(S.velocity)<.4&&S.started)completeExpedition();}
 else if(S.x>=FINISH&&!S.finish){
  S.finish=true;paused=true;releaseControls();let best=null;
  const condition=Math.round((1-Math.max(S.wear,S.bodyDamage,S.damage.tires))*100);
  try{const id='rubiconBest021-'+routeSeed;best=Number(localStorage.getItem(id))||null;if(!S.recoveries&&(!best||S.elapsed<best))localStorage.setItem(id,S.elapsed)}catch(e){}
  $('again').hidden=false;
  $('result').textContent='Route '+routeSeed+' · '+Math.round(S.elapsed)+' s · Zustand '+condition+'% · Bergungen '+S.recoveries+(best?' · Bestzeit ohne Bergung '+Math.round(best)+' s':'');
  $('finish-title').textContent=S.recoveries?'Route bewältigt.':'Route selbst bezwungen.';
  $('finish').hidden=false
 }
}
// 3D world-space mesh rasterization using orthographic projection and depth sorting.
let faces=[], cam={right:[1,0,0],up:[0,0,1],toward:[0,-1,0],target:[0,0,0],scale:1};
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const norm=a=>{const n=Math.hypot(...a)||1;return a.map(v=>v/n)};
function project(v){const p=sub(v,cam.target);return [width*.5+dot(p,cam.right)*cam.scale,height*.55-dot(p,cam.up)*cam.scale,dot(p,cam.toward)]}
const colorCache=new Map();
function shade(hex,k){const v=Math.round(clamp(k,.4,1.4)*20)/20,key=hex+v;if(colorCache.has(key))return colorCache.get(key);const n=parseInt(hex.slice(1),16),c=[n>>16,(n>>8)&255,n&255].map(x=>Math.round(clamp(x*v,0,255)));const s='rgb('+c.join(',')+')';colorCache.set(key,s);return s}
const light=norm([-.6,-.6,1.1]);
function poly(verts,col,stroke=false,shading=true){if(verts.length<3)return;let p=verts.map(project);if(p.every(v=>v[0]<-100)||p.every(v=>v[0]>width+100)||p.every(v=>v[1]<-100)||p.every(v=>v[1]>height+100))return;let depth=p.reduce((a,v)=>a+v[2],0)/p.length;const n=norm(cross(sub(verts[1],verts[0]),sub(verts[2],verts[0])));let k=shading?.74+.30*Math.abs(dot(n,light)):1;faces.push({p,depth,c:shade(col,k),stroke})}
const boxFaces=[[0,1,2,3],[4,7,6,5],[0,4,5,1],[1,5,6,2],[2,6,7,3],[3,7,4,0]];
function box(x1,x2,y1,y2,z1,z2,col,transform=v=>v,edges=false){if(typeof transform==='boolean'){edges=transform;transform=v=>v}const pts=[[x1,y1,z1],[x2,y1,z1],[x2,y2,z1],[x1,y2,z1],[x1,y1,z2],[x2,y1,z2],[x2,y2,z2],[x1,y2,z2]].map(transform);for(const f of boxFaces)poly(f.map(i=>pts[i]),col,edges)}
function cylinder(center,length,radius,axis,color,wheel=false,steer=0,rotation=0){const n=wheel?18:12;let a=[],b=[];const cos=Math.cos(steer),sin=Math.sin(steer);function tr(v){let [x,y,z]=v; if(axis==='x')[x,y]=[y,x]; const qx=cos*x-sin*y,qy=sin*x+cos*y;return [center[0]+qx,center[1]+qy,center[2]+z]}
 for(let i=0;i<n;i++){let t=i*2*Math.PI/n+rotation; a.push(tr([radius*Math.cos(t),-length/2,radius*Math.sin(t)]));b.push(tr([radius*Math.cos(t),length/2,radius*Math.sin(t)]))}
 for(let i=0;i<n;i++)poly([a[i],a[(i+1)%n],b[(i+1)%n],b[i]],wheel&&i%2===0?'#39403e':color,true);
 poly(a,color,false);poly(b,color,false);
 if(wheel){for(const side of [-1,1]){const cy=side*(length/2+.006);const ring=(r,off=0)=>Array.from({length:n},(_,i)=>tr([r*Math.cos(i*2*Math.PI/n),cy+side*off,r*Math.sin(i*2*Math.PI/n)]));poly(ring(JL.rimDiameter/2+.004),'#929c9b',true);poly(ring(JL.rimDiameter/2-.022,.01),'#303d3f',false);for(let i=0;i<6;i++){let t=i*Math.PI/3+rotation; const pts=[[.06,t-.11],[JL.rimDiameter/2-.012,t-.08],[JL.rimDiameter/2-.012,t+.08],[.06,t+.11]].map(([r,v])=>tr([r*Math.cos(v),cy+side*.014,r*Math.sin(v)]));poly(pts,'#c7cecb',false)} poly(ring(radius*.19,.02),'#a0a9a8',true)}}
}
const terrainColors={grass:'#7e9263',dirt:'#c09f72',rock:'#aaa69c',mud:'#68503c',road:'#747f80',slab:'#9aaca9'};
const terrainCache=new Map(),terrainStep=.55,terrainLight=norm([-.85,-.54,1.05]);
/* Static heightfield: cache the geometry and directional lighting. This avoids
   thousands of fresh height samples and temporary vectors on every mobile frame. */
function makeTerrainFace(verts,type,cx,cy){
 let n=norm(cross(sub(verts[1],verts[0]),sub(verts[2],verts[0])));if(n[2]<0)n=n.map(v=>-v);
 const z=verts.reduce((sum,v)=>sum+v[2],0)/3,lo=Math.min(...verts.map(v=>v[2])),hi=Math.max(...verts.map(v=>v[2]));
 let base=terrainColors[type],lighting=.48+.73*Math.max(0,dot(n,terrainLight));
 if(!expeditionMode&&Math.abs(cy)>ROAD_HALF+.15){base='#84967a';lighting=.72+.35*Math.max(0,dot(n,terrainLight))}
 else if(type==='slab'){base='#a4b4af';lighting=.74+.32*Math.max(0,dot(n,terrainLight))}
 else if(type==='rock'){base=n[2]<.76?'#938d83':z>.75?'#d0c4ae':'#b7b1a2';lighting*=.95+clamp(z,0,2)*.08}
 else if(type==='mud'){base=z<-.33?'#3e4a42':z<-.17?'#514137':'#8c7053';lighting=.66+.47*Math.max(0,dot(n,terrainLight))}
 else if(type==='road'){lighting=.86+.19*Math.max(0,dot(n,terrainLight))}
 else if(!expeditionMode&&cx>32&&cx<38){base='#ae8e62'}
 const noise=(Math.sin(cx*10.31+cy*9.53)+Math.sin(cx*4.5-cy*8.1))*.028;
 const lines=[];
 // Contour lines correspond exactly to heightfield intersections, only on
 // sloping obstacle surfaces (no visual bumps with different collision physics).
 if(type!=='road'&&(!expeditionMode||type==='rock')&&(expeditionMode||Math.abs(cy)<ROAD_HALF+.15)&&hi-lo>.07){
  const spacing=.18;
  for(let level=Math.ceil((lo+1e-5)/spacing)*spacing;level<hi-1e-5;level+=spacing){
   const points=[];
   for(let i=0;i<3;i++){const a=verts[i],b=verts[(i+1)%3];if((a[2]<level&&b[2]>=level)||(b[2]<level&&a[2]>=level)){let t=(level-a[2])/(b[2]-a[2]);points.push([mix(a[0],b[0],t),mix(a[1],b[1],t),level+.008])}}
   if(points.length>=2)lines.push(points.slice(0,2));
  }
 }
 return {verts,color:shade(base,lighting+noise),lines,contourColor:type==='mud'?'rgba(226,194,147,.42)':'rgba(59,51,43,.48)'};
}
function tile(ix,iy,d=terrainStep){
 const key=d+':'+ix+':'+iy;if(terrainCache.has(key))return terrainCache.get(key);
 const x=ix*d,y=iy*d,p=[[x,y,terrain(x,y)],[x+d,y,terrain(x+d,y)],[x+d,y+d,terrain(x+d,y+d)],[x,y+d,terrain(x,y+d)]],type=surface(x+d/2,y+d/2);
 const result=[makeTerrainFace([p[0],p[1],p[2]],type,x+d/2,y+d/2),makeTerrainFace([p[0],p[2],p[3]],type,x+d/2,y+d/2)];terrainCache.set(key,result);return result;
}
function emitTerrain(f){
 const p=f.verts.map(project);if(p.every(v=>v[0]<-50)||p.every(v=>v[0]>width+50)||p.every(v=>v[1]<-50)||p.every(v=>v[1]>height+50))return;
 faces.push({p,depth:(p[0][2]+p[1][2]+p[2][2])/3,c:f.color,stroke:false,lines:f.lines.map(line=>line.map(project)),contourColor:f.contourColor});
}
function terrainMesh(){
 if(expeditionMode){
  // Four-wheel contact terrain is rendered on a square, camera-local grid.
  // Cache is bounded as the Jeep travels across the region.
  const d=terrainStep,reach=clamp(Math.max(width,height)/Math.max(1,cam.scale)*.76,9,24),x0=Math.floor((cam.target[0]-reach)/d),x1=Math.ceil((cam.target[0]+reach)/d),y0=Math.floor((cam.target[1]-reach)/d),y1=Math.ceil((cam.target[1]+reach)/d);
  if(terrainCache.size>35000)terrainCache.clear();
  for(let ix=x0;ix<x1;ix++)for(let iy=y0;iy<y1;iy++)for(const f of tile(ix,iy))emitTerrain(f);
  for(const q of guide){const p=q.points.map(project);if(p.every(v=>v[0]<-15)||p.every(v=>v[0]>width+15)||p.every(v=>v[1]<-15)||p.every(v=>v[1]>height+15))continue;
    faces.push({p,depth:p.reduce((n,v)=>n+v[2],0)/p.length,c:q.color==='#e5af69'?'rgba(229,175,105,.65)':'rgba(239,242,190,.43)',stroke:false})}
  return
 }
 const d=terrainStep,extra=Math.max(0,1/cameraZoom-1),back=11+extra*18,ahead=21+extra*15;
 const x0=S.x-back,x1=S.x+ahead;
 // Keep the drivable course at its original resolution, but extend the
 // surrounding ground at a coarser resolution when zoomed out.
 const first=2*Math.floor(x0/(2*d)),end=2*Math.ceil(x1/(2*d));
 for(let ix=first;ix<end;ix++)for(let iy=-12;iy<12;iy++)for(const f of tile(ix,iy))emitTerrain(f);
 const shoulders=Math.ceil(6+extra*10);
 for(let ix=first/2;ix<end/2;ix++)for(let iy=-shoulders;iy<shoulders;iy++)if(iy< -6||iy>=6)for(const f of tile(ix,iy,2*d))emitTerrain(f);
 // Distinct white edge lines indicate firm hard ground; rock and mud are unmarked.
 for(const [a,b] of [[-2,6],[86.6,FINISH+3]]){for(let x=Math.max(a,Math.floor(S.x-12));x<Math.min(b,S.x+19);x+=1){for(const y of [-4.43,4.43]){const xx=Math.min(x+1,b),w=.035;poly([[x,y-w,terrain(x,y-w)+.018],[xx,y-w,terrain(xx,y-w)+.018],[xx,y+w,terrain(xx,y+w)+.018],[x,y+w,terrain(x,y+w)+.018]],'#deded0',false,false)}}}
 // markers, roadside rocks and shrubs, distributed deterministically.
 for(let k=0;k<45;k++){const x=k*1.85+1,side=k%2?-1:1,y=side*(5.25+.35*Math.sin(k*2.1));if(Math.abs(x-S.x)>22)continue;const z=terrain(x,y),r=.3+.3*(.5+.5*Math.sin(k*8.25));const p=[[x-r,y-r,z],[x+r,y-r*.6,z+.02],[x+r*.7,y+r,z],[x-r*.5,y+r,z],[x-r*.15,y+.06,z+r*.75]];for(let i=0;i<4;i++)poly([p[i],p[(i+1)%4],p[4]],'#8b8b7b',true)}
 // Small roadside stakes define the site boundary; there are no gates.
 for(const x of [6,22,35,48,66,86.6,FINISH])for(const y of [-4.62,4.62]){if(Math.abs(x-S.x)>25)continue;let z=terrain(x,y);box(x-.045,x+.045,y-.045,y+.045,z,z+.72,'#e1ddc2');box(x-.08,x+.08,y-.08,y+.08,z+.55,z+.72,x===FINISH?'#3d795c':'#d0a353')}
 // Actual churned-up mud cells show dark gouges. Wheel sink uses these cells too.
 for(const [key,depth] of mudRuts){if(depth<.035)continue;const [ix,iy]=key.split(':').map(Number),x=ix*.55,y=iy*.55;if(Math.abs(x-S.x)>20)continue;
  const r=.26,points=[[-r,-r],[r,-r],[r,r],[-r,r]].map(([dx,dy])=>[x+dx,y+dy,terrain(x+dx,y+dy)+.020]);poly(points,depth>.20?'#372f29':'#594b3b',false,false)
 }
 if(Math.abs(FINISH-S.x)<25){let x=FINISH;for(let i=0;i<24;i++){let y=-4.8+i*.4,z=terrain(x,y);poly([[x-.10,y,z+.035],[x+.17,y,z+.035],[x+.17,y+.4,z+.035],[x-.10,y+.4,z+.035]],i%2?'#383f3d':'#e9eadb',false,false)}}
}
function carTransform(v){let [x,y,z]=v;const p=S.pitch,r=S.roll;const zr=z*Math.cos(r)+y*Math.sin(r),yr=y*Math.cos(r)-z*Math.sin(r),xx=x*Math.cos(p)-zr*Math.sin(p),zz=x*Math.sin(p)+zr*Math.cos(p);const c=Math.cos(S.yaw),s=Math.sin(S.yaw);return [S.x+xx*c-yr*s,S.y+xx*s+yr*c,S.z+zz]}
function vehicle(){
 const white='#edf0ed',white2='#f5f7f3',dark='#292e31',window='#304751',trim='#252c2e';
 const shell=v=>carTransform(JL.bodyPoint(v));const B=(x1,x2,y1,y2,z1,z2,c,e=false,mirror=false)=>box(x1,x2,y1,y2,z1,z2,c,v=>carTransform(JL.bodyPoint(v,mirror)),e);
 const P=(p,c,e=true)=>poly(p.map(shell),c,e);
 const hoodShell=v=>shell(JL.hoodPoint(v));const HP=(p,c,e=true)=>poly(p.map(hoodShell),c,e);
 const HB=(x1,x2,y1,y2,z1,z2,c,e=false)=>box(x1,x2,y1,y2,z1,z2,c,hoodShell,e);
 // Low-poly reflection of the JL's revised silhouette; independently
 // rendered when WebGL is unavailable. Axles remain the simulation's.
 B(-2.10,1.96,-.54,.54,-.27,-.10,'#343a3b');
 B(-.91,.62,-.80,.80,-.23,.43,white,true);
 B(-2.12,-.91,-.76,.76,.19,.43,white,true);
 const station=[[.60,.775,.52],[1.10,.70,.51],[1.75,.65,.48],[1.94,.645,.44]];
 for(let i=0;i<station.length-1;i++){const [x0,y0,z0]=station[i],[x1,y1,z1]=station[i+1];
  HP([[x0,-y0+.02,z0],[x1,-y1+.02,z1],[x1,y1-.02,z1],[x0,y0-.02,z0]],white2);
  for(const s of [-1,1])HP([[x0,s*y0,-.08],[x1,s*y1,-.04],[x1,s*y1,z1-.035],[x0,s*y0,z0-.035]],white);
 }
 // Slanted front pillar and near-vertical rear of the hardtop.
 const yAt=z=>mix(.795,.748,clamp((z-.44)/.59,0,1));
 for(const s of [-1,1]){
  const win=(coords,col=window)=>P(coords.map(([x,z])=>[x,s*(yAt(z)+.008),z]),col);
  P([[-2.08,s*.794,.44],[-1.22,s*.794,.44],[-1.22,s*.748,1.035],[-1.99,s*.748,1.035]],dark);
  P([[-1.22,s*.794,.44],[.62,s*.794,.44],[.25,s*.748,1.035],[-1.22,s*.748,1.035]],white);
  win([[-1.95,.54],[-1.92,.94],[-1.30,.94],[-1.30,.54]]);
  win([[-1.18,.54],[-1.18,.95],[-.49,.95],[-.48,.54]]);
  win([[-.38,.54],[-.39,.95],[.20,.95],[.49,.54]]);
  for(const [lo,hi] of [[-1.22,-.46],[-.44,.55]]){
   const outline=lo< -1?[[-1.22,.42],[-.46,.42],[-.46,-.19],[-.90,-.19],[-1.12,.08]]:[[lo,.42],[hi,.42],[hi,-.19],[lo,-.19]];
   P(outline.map(([x,z])=>[x,s*.813,z]),white,true);
   const area=s<0?[-.835,-.815]:[.815,.835];
   B(lo+.12,lo+.28,area[0],area[1],.30,.35,trim);
   for(const z of [-.08,.32])B(hi-.09,hi+.02,area[0],area[1],z,z+.055,'#c8d0ce');
  }
  B(-.92,.55,s<0?- .93:.80,s<0?-.80:.93,-.273,-.193,trim);
  B(.44,.60,s<0?-1.052:.84,s<0?-.84:1.052,.54,.70,dark,true,true);
  // Flared wheel arches follow the straight crown and angled shoulders.
  for(const front of [true,false]){
   const x=front?1.49:-1.49,outer=front?[[-.80,-.20],[-.58,.13],[-.41,.295],[-.26,.322],[.25,.322],[.42,.294],[.56,.171],[.61,.045]]:[[-.63,-.075],[-.59,.094],[-.43,.235],[-.26,.259],[.24,.259],[.41,.233],[.55,.125],[.72,-.20]];
   const inner=front?[[-.66,-.20],[-.48,.085],[-.34,.20],[-.24,.226],[.22,.226],[.36,.203],[.46,.104],[.52,.012]]:[[-.53,-.075],[-.47,.05],[-.36,.145],[-.23,.179],[.21,.179],[.34,.155],[.46,.069],[.59,-.20]];
   if(front){for(const p of inner)p[0]=JL.flareOffset(p[0],false);for(const p of outer)p[0]=JL.flareOffset(p[0],true)}
   const pt=(q,y)=>[x+q[0],s*y,q[1]];
   for(let j=0;j<outer.length-1;j++){
    P([pt(inner[j],1.057),pt(inner[j+1],1.057),pt(outer[j+1],1.057),pt(outer[j],1.057)],trim,false);
    P([pt(outer[j],1.057),pt(outer[j+1],1.057),pt(outer[j+1],front?.65:.80),pt(outer[j],front?.65:.80)],dark,false);
   }
  }
  B(1.825,1.925,s<0?-1.00:.80,s<0?-.80:1.00,.10,.155,'#e1e8e7');
 }
 P([[.62,-.76,.44],[.62,.76,.44],[.25,.716,1.035],[.25,-.716,1.035]],white,true);
 P([[.589,-.68,.54],[.589,.68,.54],[.31,.64,.954],[.31,-.64,.954]],window,true);
 P([[-2.08,-.75,.44],[-2.08,.75,.44],[-1.99,.71,1.035],[-1.99,-.71,1.035]],dark,true);
 P([[-2.058,-.65,.55],[-2.058,.65,.55],[-2.003,.63,.94],[-2.003,-.63,.94]],window,true);
 B(-2.01,.27,-.77,.77,1.035,1.094,dark,true);
 // Tapered nose, vertical seven-slot grille and round lights.
 HB(1.93,1.96,-.70,.70,-.035,.446,white2,true);
 for(let i=-3;i<=3;i++){const y=i*.102;HB(1.962,1.971,y-.036,y+.036,.075,.425,trim,true)}
 for(const y of [-.518,.518]){const c=hoodShell([1.98,y,.285]);cylinder(c,.036,.16,'x','#d6e5e6',false,S.yaw)}
 B(1.755,2.191,-.65,.65,-.205,.008,dark,true);
 for(const s of [-1,1])B(1.765,2.165,s<0?-1.062:.65,s<0?-.65:1.062,-.21,.004,dark,true);
 B(-2.33,-2.05,-.96,.96,-.22,.002,dark,true);
 for(const y of [-.76,.76])B(-2.25,-2.12,y-.08,y+.08,.13,.36,'#b7352d',true);
 for(const x of [1.01,1.16])for(const y of [-.41,.41])HB(x,x+.09,y-.07,y+.07,.516,.536,'#303b3c');
 // Four independently articulated tire contacts and visible differentials.
 for(const axle of [0,2]){const a=S.wheels[axle],b=S.wheels[axle+1];if(a&&b){const c=[(a.x+b.x)/2,(a.y+b.y)/2,(a.centerZ+b.centerZ)/2];cylinder(c,TRACK,.062,'y','#3a4541',false,S.yaw);box(c[0]-.13,c[0]+.13,c[1]-.13,c[1]+.13,c[2]-(R-JL.groundClearance),c[2]+(R-JL.groundClearance),'#515a55')}}
 for(let i=0;i<4;i++){const w=S.wheels[i];if(!w)continue;cylinder([w.x,w.y,w.centerZ],JL.tireWidth,R,'y','#202b2b',true,S.yaw+(i<2?S.wheelAngle:0),S.wheelSpin[i]||0)}
 cylinder(carTransform([JL.spareX,0,JL.spareZ]),JL.tireWidth,R,'x','#26302f',true,S.yaw,0);
}
function background(){const grd=ctx.createLinearGradient(0,0,0,height);grd.addColorStop(0,'#9fb5bb');grd.addColorStop(.55,'#dfe0c9');grd.addColorStop(1,'#8f9986');ctx.fillStyle=grd;ctx.fillRect(0,0,width,height);
 // subtle distant ridge silhouette
 ctx.fillStyle='#84978f';ctx.beginPath();ctx.moveTo(0,height*.31);for(let i=0;i<=12;i++){const x=i*width/12;ctx.lineTo(x,height*(.20+.075*Math.sin(i*1.55+1)+.035*Math.cos(i*2.4)))}ctx.lineTo(width,height*.64);ctx.lineTo(0,height*.64);ctx.fill();
 ctx.fillStyle='#a5af99';ctx.beginPath();ctx.moveTo(0,height*.39);for(let i=0;i<=15;i++)ctx.lineTo(i*width/15,height*(.33+.045*Math.sin(i*1.3+2)+.025*Math.cos(i*2.7)));ctx.lineTo(width,height*.68);ctx.lineTo(0,height*.68);ctx.fill();
}
// The original Canvas renderer remains as an automatic safety net. The GPU
// canvas is separate so losing a graphics context can never halt simulation.
const glCanvas=$('scene-gl');
let gpu=null,gpuFailed=false,gpuLost=false,graphicsStatus='Standardgrafik';
function clearGPU(){
 if(gpu){try{gpu.dispose()}catch(e){}gpu=null}
 gpuFailed=false;graphicsStatus='Standardgrafik';
}
function fallbackGPU(){glCanvas.hidden=true;canvas.style.visibility='visible'}
function tryGPU(){
 if(prefs.graphics==='classic'||gpuFailed||gpuLost||typeof RubiconGL==='undefined'){fallbackGPU();return false}
 try{
   if(!gpu)gpu=RubiconGL.create(glCanvas);
   const world={terrain,surface,mudness,finish:FINISH,seed:expeditionMode?activeRegion.seed:routeSeed,ruts:mudRuts,open:expeditionMode,guide,guideRevision,region:activeRegion};
   const result=gpu.render(world,S,cam,width,height,prefs.graphics,devicePixelRatio||1);
   glCanvas.hidden=false;canvas.style.visibility='hidden';
   graphicsStatus='WebGL · '+result.ratio.toFixed(1)+'× · '+result.fps+' FPS';return true
 }catch(e){console.warn('WebGL-Fallback',e);gpuFailed=true;graphicsStatus='Standardgrafik (WebGL nicht verfügbar)';fallbackGPU();return false}
}
glCanvas.addEventListener('webglcontextlost',e=>{e.preventDefault();gpuLost=true;gpu=null;graphicsStatus='WebGL wird wiederhergestellt';fallbackGPU()});
glCanvas.addEventListener('webglcontextrestored',()=>{gpuLost=false;gpuFailed=false;gpu=null});
function render(){
 camX=mix(camX,S.x,.13);camY=mix(camY,S.y,.13);camZ=mix(camZ,terrain(S.x,S.y),.1);
 const free=S.view===3;
 const relative=free?orbitAzimuth:S.view===1?Math.PI:S.view===2?-Math.PI/2:-2.06;
 const goal=S.yaw+relative,diff=Math.atan2(Math.sin(goal-cameraAngle),Math.cos(goal-cameraAngle));cameraAngle+=diff*(orbitPointer!==null?.48:.12);
 const desiredElevation=free?orbitElevation:S.view===1?.73:S.view===2?.37:.56;
 cameraElevation=mix(cameraElevation,desiredElevation,orbitPointer!==null?.45:.13);
 const c=Math.cos(cameraAngle),s=Math.sin(cameraAngle),h=Math.cos(cameraElevation),v=Math.sin(cameraElevation);
 cam.toward=[c*h,s*h,v];cam.right=[-s,c,0];cam.up=[-c*v,-s*v,h];
 cameraZoom=mix(cameraZoom,prefs.zoom,viewPointers.size===2?.55:.18);
 cameraLead=mix(cameraLead,free?0:(S.view===1?1.8:1.15)/Math.sqrt(cameraZoom),.12);
 cam.target=[camX+Math.cos(S.yaw)*cameraLead,camY+Math.sin(S.yaw)*cameraLead,camZ+(free?.90:.63)];
 // More Jeep, less unused landscape. Preserve space around the four wheels.
 cam.scale=Math.min(width/(width<height*1.35?(free?6.6:9.6):(free?8.8:12.0)),height/(free?5.6:S.view===1?6.6:5.7))*cameraZoom;
 if(tryGPU())return;
 background();faces=[];terrainMesh();
 // shadow follows terrain beneath vehicle
 const shadow=[];for(let i=0;i<20;i++){const t=i*2*Math.PI/20,[x,y]=coordinates(2.2*Math.cos(t),.95*Math.sin(t));shadow.push([x,y,terrain(x,y)+.017])}poly(shadow,'#777765',false,false);
 vehicle();faces.sort((a,b)=>a.depth-b.depth);
 for(const f of faces){ctx.beginPath();ctx.moveTo(f.p[0][0],f.p[0][1]);for(let i=1;i<f.p.length;i++)ctx.lineTo(f.p[i][0],f.p[i][1]);ctx.closePath();ctx.fillStyle=f.c;ctx.fill();ctx.strokeStyle=f.stroke?'rgba(26,35,33,.25)':f.c;ctx.lineWidth=.65;ctx.stroke();if(f.lines?.length){ctx.strokeStyle=f.contourColor;ctx.lineWidth=1.05;ctx.beginPath();for(const line of f.lines){ctx.moveTo(line[0][0],line[0][1]);ctx.lineTo(line[1][0],line[1][1])}ctx.stroke()}}
 // small, projected hood lettering on the visible side of the body
 const side=Math.sin(cameraAngle-S.yaw)>0?1:-1;const a=project(carTransform(JL.bodyPoint(JL.hoodPoint([.825,side*.747,.411])))),b=project(carTransform(JL.bodyPoint(JL.hoodPoint([1.69,side*.665,.385]))));let angle=Math.atan2(b[1]-a[1],b[0]-a[0]);ctx.save();ctx.translate((a[0]+b[0])/2,(a[1]+b[1])/2);if(angle>Math.PI/2||angle<-Math.PI/2)angle+=Math.PI;ctx.rotate(angle);ctx.font='800 '+Math.max(4,cam.scale*.094)+'px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#874c45';ctx.fillText('RUBICON',0,0);ctx.restore();
}
function monitor(){const c=mctx,W=mc.width,H=mc.height;c.clearRect(0,0,W,H);c.font='15px system-ui';c.textAlign='center';
 if(S.monitor==='grip'){
  c.strokeStyle='#596e61';c.lineWidth=2;c.fillStyle='#35463e';c.beginPath();c.roundRect(86,12,78,139,15);c.fill();c.stroke();
  c.fillStyle='#9cb1a3';c.beginPath();c.moveTo(125,3);c.lineTo(115,11);c.lineTo(135,11);c.closePath();c.fill();
  c.fillStyle='#52675b';c.fillRect(102,34,46,87);c.strokeStyle=Math.abs(S.wind.center)>.65?'#e56d56':Math.abs(S.wind.center)>.25?'#e9b46b':'#788d79';c.lineWidth=4;c.beginPath();c.moveTo(125,35);c.lineTo(125,129);c.stroke();
  [[40,S.front],[121,S.rear]].forEach(([y,locked])=>{const strain=Math.abs(y===40?S.wind.front:S.wind.rear);c.strokeStyle=strain>.65?'#e56d56':strain>.25?'#e9b46b':locked?'#d4e4ae':'#869888';c.lineWidth=locked?6:3;c.beginPath();c.moveTo(60,y);c.lineTo(190,y);c.stroke();if(locked){c.fillStyle='#d4e4ae';c.fillRect(119,y-6,12,12)}});
  for(let i=0;i<4;i++){let w=S.wheels[i],x=i%2===0?173:49,y=i<2?23:104;let color=!w||w.air?'#647678':(w.slip>.16||w.scrub>.25)?'#e7a25b':'#a3c78c';c.fillStyle=color;c.beginPath();c.roundRect(x,y,28,34,6);c.fill();c.fillStyle='#192623';let load=w?Math.round(w.N/1000*10)/10:0;c.fillText(w&&w.air?'frei':load.toFixed(1),x+14,y+23);c.fillStyle='#b9c9b9';c.font='12px system-ui';c.fillText(i<2?(i%2?'VL':'VR'):(i%2?'HL':'HR'),x+14,y-4);c.font='15px system-ui'}
  c.fillStyle='#aebdad';c.font='11px system-ui';c.fillText('Radlast in kN',125,160);
 }else if(S.monitor==='profile'){
 const samples=[];let min=Infinity,max=-Infinity;
 for(let i=0;i<=40;i++){
  const d=10*i/40+.8,curvature=Math.tan(S.actualSteer)/WB,theta=curvature*d;
  const forward=Math.abs(curvature)<.001?d:Math.sin(theta)/curvature,side=Math.abs(curvature)<.001?0:(1-Math.cos(theta))/curvature;
  const [x,y]=coordinates(forward,side);
  const c=Math.cos(S.yaw+theta),sn=Math.sin(S.yaw+theta);
  let left=terrain(x-sn*HALF_TRACK,y+c*HALF_TRACK),right=terrain(x+sn*HALF_TRACK,y-c*HALF_TRACK);samples.push([i,left,right]);min=Math.min(min,left,right);max=Math.max(max,left,right)
 }
 const span=Math.max(.65,max-min+.2),bottom=H-28,top=22;const Y=z=>bottom-(z-min+.1)/span*(bottom-top),X=i=>22+i/40*(W-34);
 c.fillStyle='#283631';c.fillRect(0,0,W,H);c.font='11px system-ui';c.fillStyle='#d5dfd3';c.textAlign='left';c.fillText('Höhe · 10 m voraus',10,14);
 for(let i=0;i<=4;i++){let yy=top+i*(bottom-top)/4;c.strokeStyle='#435348';c.beginPath();c.moveTo(20,yy);c.lineTo(W-11,yy);c.stroke()}
 for(const [j,color] of [[1,'#e1bd78'],[2,'#9ccfcd']]){c.strokeStyle=color;c.lineWidth=3;c.beginPath();samples.forEach((v,i)=>i?c.lineTo(X(v[0]),Y(v[j])):c.moveTo(X(v[0]),Y(v[j])));c.stroke()}
 c.font='11px system-ui';c.fillStyle='#e1bd78';c.fillText('Links',25,H-10);c.fillStyle='#9ccfcd';c.fillText('Rechts',91,H-10);c.fillStyle='#d2dbcd';c.fillText((max-min).toFixed(2)+' m ΔH',154,H-10);
 }else{
 const scale=expeditionMode?8.2:13,cx=W/2,cy=H-23;c.fillStyle='#49574b';c.fillRect(0,0,W,H);
 const co=Math.cos(S.yaw),si=Math.sin(S.yaw),toWorld=(long,lat)=>[S.x+co*long-si*lat,S.y+si*long+co*lat],toLocal=(x,y)=>[cx-(-(x-S.x)*si+(y-S.y)*co)*scale,cy-((x-S.x)*co+(y-S.y)*si)*scale];
 const step=expeditionMode?.7:.45,side=W/2/scale,front=cy/scale;
 for(let l=-3;l<front;l+=step)for(let a=-side;a<side;a+=step){
  let [x,y]=toWorld(l,a);const typ=surface(x,y),z=terrain(x,y),dx=(terrain(x+.5,y)-terrain(x-.5,y)),dy=(terrain(x,y+.5)-terrain(x,y-.5));
  const m=mudness(x,y),slope=Math.hypot(dx,dy),base=typ==='mud'?(m>.72?'#69432e':'#ac8254'):typ==='rock'?(slope>.65?'#847865':'#c3baaa'):typ==='slab'?'#a1b6b2':typ==='road'?'#747f80':typ==='grass'?'#82996b':'#b8a47a';
  c.fillStyle=shade(base,clamp(.97+.9*dx+.64*dy,.53,1.38));
  if(!expeditionMode&&Math.abs(y)>ROAD_HALF)c.fillStyle='#657662';if(rutDepth(x,y)>.10)c.fillStyle='#42342e';
  c.fillRect(cx-(a+step)*scale,cy-(l+step)*scale,step*scale+.6,step*scale+.6)
 }
 if(expeditionMode){
  for(const t of activeRegion.treesNear(S.x,S.y,28)){const [px,py]=toLocal(t.x,t.y);c.fillStyle='#213b2d';c.beginPath();c.arc(px,py,Math.max(3,t.spread*scale*.72),0,Math.PI*2);c.fill();c.fillStyle='#d5c6a7';c.fillRect(px-1.6,py-1.6,3.2,3.2)}
  const pts=[planStart,...waypoints,activeMission.goal];
  c.lineWidth=5;c.strokeStyle='#25382a';c.beginPath();pts.forEach((p,i)=>{const [px,py]=toLocal(...p);i?c.lineTo(px,py):c.moveTo(px,py)});c.stroke();
  c.lineWidth=2.8;c.strokeStyle='#f8df8e';c.setLineDash([6,4]);c.stroke();c.setLineDash([]);
  const [gx,gy]=toLocal(...activeMission.goal);c.strokeStyle='#ffcb70';c.lineWidth=3;c.beginPath();c.arc(gx,gy,5*scale,0,Math.PI*2);c.stroke();
 }
 // Predicted left and right tire lines follow the actual steering curvature.
 c.strokeStyle=S.turnLoss>.35?'#f0b970':'#e7e8d2';c.lineWidth=1.8;c.setLineDash([6,4]);
 const curvature=Math.tan(S.actualSteer)/WB;
 for(const b of [-HALF_TRACK,HALF_TRACK]){c.beginPath();for(let i=0;i<=30;i++){const d=HALF_WB+i*.28,theta=curvature*d;
 const long=Math.abs(curvature)<.001?d:Math.sin(theta)/curvature,side=Math.abs(curvature)<.001?0:(1-Math.cos(theta))/curvature;
 const px=cx-(side+b*Math.cos(theta))*scale,py=cy-(long-b*Math.sin(theta))*scale;i?c.lineTo(px,py):c.moveTo(px,py)}c.stroke()}c.setLineDash([]);
 const carWidth=scale*1.89,carLength=scale*4.88;c.fillStyle='#e9eee1';c.beginPath();c.roundRect(cx-carWidth/2,cy-carLength/2,carWidth,carLength,3);c.fill();c.fillStyle='#38453f';c.fillRect(cx-carWidth*.38,cy-carLength*.22,carWidth*.76,carLength*.47);c.fillStyle='#f0f3db';c.beginPath();c.moveTo(cx,cy-32);c.lineTo(cx-7,cy-20);c.lineTo(cx+7,cy-20);c.closePath();c.fill();
 }
}
function resize(force=false){
 const r=canvas.getBoundingClientRect();width=Math.max(1,r.width);height=Math.max(1,r.height);dpr=Math.min(devicePixelRatio||1,width<height?1.15:1.3);
 const w=Math.round(width*dpr),h=Math.round(height*dpr);
 if(force===true||canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;ctx=canvas.getContext('2d',{alpha:false})}
 ctx?.setTransform(dpr,0,0,dpr,0,0)
}
window.addEventListener('resize',resize);new ResizeObserver(resize).observe(canvas);resize();
function notice(msg){$('notice').textContent=msg;$('notice').hidden=false;clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>$('notice').hidden=true,2600)}
function updateUI(){
 $('speed').textContent=Math.round(Math.abs(S.velocity)*3.6);$('gear').textContent=S.direction===1?'D':'R';$('hud-drive').textContent=S.drive;$('pitch').textContent=(S.pitch/rad).toFixed(0)+'°';const throttlePercent=Math.round(S.gas*100);$('gas-percent').textContent=throttlePercent+'%';$('slider-percent').textContent=throttlePercent+'%';$('throttle-fill').style.width=throttlePercent+'%';
 $('gas-rail-fill').style.height=(input.gas*100)+'%';$('gas-thumb').style.bottom='calc('+input.gas*100+'% + '+(12-24*input.gas)+'px)';$('gas-track').setAttribute('aria-valuenow',String(Math.round(input.gas*100)));
 $('wheel-circle').style.transform='rotate('+(-S.steer*120)+'deg)';$('wheel-control').setAttribute('aria-valuenow',String(Math.round(-S.steer*100)));
 $('condition').textContent=Math.round((1-S.wear)*100)+'%';$('condition').style.color=S.wear>.2?'#eea673':'#e0e9c9';
 const stress=Math.round(S.bind*100);$('stress-fill').style.width=stress+'%';$('stress-fill').style.background=stress>65?'#d3664d':stress>25?'#e1ac68':'#a4bf89';const dominant=Object.entries(S.wind).sort((a,b)=>Math.abs(b[1])-Math.abs(a[1]))[0][0];$('stress-text').textContent=stress>4?({center:'VTG',front:'VA',rear:'HA'}[dominant])+' Spannung '+stress+'%':'Keine Verspannung';
 for(const [k,id] of [['center','health-center'],['front','health-front'],['rear','health-rear'],['tires','health-tires']]){const e=$(id);if(e)e.textContent=Math.round((1-S.damage[k])*100)+'%'}
 $('rpm').textContent=S.rpm+' rpm';
 const risk=$('terrain-risk');risk.textContent=S.tipped?'Umgekippt':S.contact>.04?(S.contactKind==='bumper'?'Felskontakt · ':'Aufgesetzt · ')+Math.round(-Math.min(0,S.clearance)*100)+' cm':S.sink>.10?'Einsinken '+Math.round(S.sink*100)+' cm':'Bauchfrei '+Math.max(0,Math.round(S.clearance*100))+' cm · '+Math.round(S.roll/rad)+'°';
 const danger=S.contact>.12||S.tipRisk>.75||S.sink>.20||S.tipped;
 risk.classList.toggle('danger',danger);$('status-toggle').classList.toggle('danger',danger||S.bind>.33||S.wear>.20);$('hint').classList.toggle('danger',danger||S.stuck||S.bind>.33);
 $('health-body').textContent=Math.round((1-S.bodyDamage)*100)+'%';
 $('pressure-open').textContent='Reifen '+S.pressure.toFixed(1).replace('.',',')+' bar';
 $('pressure-value').textContent=S.pressure.toFixed(1).replace('.',',')+' bar';
 $('pressure-slider').value=String(S.pressure);$('pressure-slider').disabled=Math.abs(S.velocity)>.25;
 $('graphics-status').textContent=graphicsStatus;
 $('pressure-note').textContent=Math.abs(S.velocity)>.25?'Zum Einstellen erst anhalten.':'Weniger Druck: mehr Traktion im Schlamm, mehr Verschleiß auf Hartboden. (Spielmodell)';
 $('route-number').textContent=expeditionMode?activeRegion.name.toUpperCase():'TRAINING '+routeSeed;
 $('recover').hidden=!S.stuck&&!S.tipped;
 $('traction-key').hidden=S.monitor!=='grip';
 if(expeditionMode&&activeMission){
  const d=missionDistance(),initial=Math.max(1,Math.hypot(activeMission.goal[0]-activeRegion.start[0],activeMission.goal[1]-activeRegion.start[1]));
  $('distance').textContent=Math.round(d)+' m · Fracht '+Math.round(S.cargoIntegrity*100)+'%';
  $('nav-arrow').hidden=false;
  const direction=Math.atan2(activeMission.goal[1]-S.y,activeMission.goal[0]-S.x)-S.yaw;
  $('nav-arrow').style.transform='rotate('+(-direction/rad)+'deg)';
  $('nav-arrow').title='Richtung zum Auftragsziel relativ zur Fahrzeugfront';
  $('progress').style.width=clamp((1-d/initial)*100,0,100)+'%';
 }else{$('nav-arrow').hidden=true;$('distance').textContent=Math.max(0,Math.round(S.x))+' / '+FINISH+' m';$('progress').style.width=clamp(S.maxProgress/FINISH*100,0,100)+'%'}
 const gearLabel=S.direction===1?'D':'R';$('reverse').textContent=S.pendingDirection!==null?gearLabel+'→'+(S.pendingDirection===1?'D':'R'):gearLabel;$('reverse').classList.toggle('pending',S.pendingDirection!==null);
 document.querySelectorAll('[data-drive]').forEach(b=>{b.classList.toggle('selected',b.dataset.drive===S.drive);b.classList.toggle('pending',b.dataset.drive===S.pendingDrive);b.disabled=S.failed.center&&b.dataset.drive!=='2H'});
 $('drive-info').textContent=S.turnLoss>.30?'Lenkwirkung '+Math.round((1-S.turnLoss)*100)+'%':S.drive==='2H'?'Hinterrad':S.drive==='4H'?'Allrad':'Untersetzung';
 $('drive-info').classList.toggle('steer-loss',S.turnLoss>.30);
 $('sway-label').textContent=S.sway?'STABI AUS':'STABI AN';
 for(const [id,key] of [['rear','rear'],['front','front'],['sway','sway']]){$(id).classList.toggle('selected',S[key]);$(id).querySelector('span').textContent=S[key]?'●':'○';$(id).setAttribute('aria-pressed',String(S[key]))}
 $('front').disabled=!S.rear||S.drive!=='4L'||S.failed.front;$('rear').disabled=S.drive!=='4L'||S.failed.rear;$('sway').disabled=S.drive==='2H';
 const x=S.x;const stage=zones.filter(z=>x>=z.x).at(-1)||zones[0];
 $('stage').textContent=expeditionMode?(activeMission?.goalName||activeRegion.name):stage.name;
 const air=S.wheels.some(v=>v.air),slip=S.wheels.some(v=>v.slip>.3),firm=['road','slab'].includes(surface(x,S.y));
 const fLoad=S.wheels.slice(0,2).map(w=>w.N),rLoad=S.wheels.slice(2).map(w=>w.N);
 const unequal=a=>a.length===2&&Math.min(...a)<.40*Math.max(...a);
 $('hint').textContent=
 S.tipped?'Umgekippt. Bergung zum letzten sicheren Stand möglich.':
 S.treeContact?'Baumstamm – zurücksetzen und vorbeifahren.':
 S.stuck?(S.contact>.15?(S.front?'Felskontakt: VA-Sperre öffnen und zurücksetzen.':'Felskontakt: zurücksetzen oder bergen.'):S.sink>.15?'Eingegraben: Druck reduzieren, dosiert lenken und Gas geben.':'Festgefahren: andere Fahrlinie versuchen.'):
 S.contact>.12?(S.contactKind==='bumper'?'Stoßfänger am Fels – zurück, andere Linie wählen.':'Unterboden auf Fels – nicht mit Gewalt weiter.'):
 S.tipRisk>.78?'Kippgefahr! Sofort Tempo reduzieren und Hanglinie prüfen.':
 S.sink>.16&&slip?'Die Reifen graben sich ein. Gas reduzieren!':
 S.failed.center?'VTG defekt: nur Hinterradantrieb verfügbar.':
 S.failed.front||S.failed.rear?'Achsschaden – Antrieb eingeschränkt.':
 S.front&&S.turnLoss>.42?'VA-Sperre: Jeep schiebt geradeaus. Zum Lenken öffnen.':
 S.bind>.33?'Verspannung! Sperren öffnen, auf Hartboden 2H.':
 S.sway&&S.tipRisk>.46?'Stabi AUS: mehr Karosserieneigung. Verbinden!':
 unequal(rLoad)&&!S.rear&&S.drive==='4L'?'Hinterrad entlastet. HA-Sperre kann helfen.':
 unequal(fLoad)&&S.rear&&!S.front&&S.drive==='4L'?'Vorderrad entlastet. VA-Sperre bei Bedarf.':
 air&&!S.sway&&S.drive!=='2H'?'Rad frei: Stabi trennen für mehr Verschränkung.':
 slip&&surface(x,S.y)==='mud'?'Schlupf – dosieren, nicht eingraben.':
 firm&&S.drive!=='2H'?'Fester Boden: 2H, Sperren aus, Stabi verbinden.':
 expeditionMode?(missionDistance()<5?'Im Zielbereich anhalten, um die Fracht abzuliefern.':activeMission?.deadline?'Restzeit '+Math.max(0,Math.ceil(activeMission.deadline-S.elapsed))+' s · '+Math.round(missionDistance())+' m Luftlinie.':'Ziel '+Math.round(missionDistance())+' m · Karte antippen, um deine Route zu ändern.'):
 x<6?'Felsgarten voraus: wähle deine Linie in der Routensicht.':
 x<22?'Zwischen den Felsen: Radspuren und Bodenfreiheit prüfen.':
 x<35?'Tiefe Schlammsenke: wähle festeren Boden oder dosiere den Schwung.':
 x<48?'Seitenhang: Neigung und Radlasten beobachten.':
 x<66?'Felsrampe: sanfte Linie finden, kontrolliert klettern.':x<86?'Trockene Felskehre: offene Achsen lenken besser.':'Ausfahrt: bring den Jeep heil ins Ziel.';
 if(!$('monitor-panel').hidden)monitor();
}
function setHold(key,value){
 keys[key]=value;
 const b=document.querySelector('[data-hold="'+key+'"]');if(b)b.classList.toggle('active',value);
 if(key==='brake'&&value){releaseGas();keys.gas=false;S.gas=0;}
 if(key==='gas'&&!value&&prefs.throttle==='button')S.gas=0;
}
function releaseGas(){
 const track=$('gas-track');const pointer=input.gasPointer;input.gasPointer=null;input.gas=0;S.gas=0;
 track.classList.remove('active');if(pointer!==null&&track.hasPointerCapture?.(pointer))try{track.releasePointerCapture(pointer)}catch(e){}
 $('gas-rail-fill').style.height='0%';$('gas-thumb').style.bottom='12px';$('slider-percent').textContent='0%';track.setAttribute('aria-valuenow','0');
}
function releaseWheel(){
 const wheel=$('wheel-control'),pointer=input.wheelPointer;input.wheelPointer=null;input.wheel=0;input.wheelRotation=0;wheel.classList.remove('active');
 if(pointer!==null&&wheel.hasPointerCapture?.(pointer))try{wheel.releasePointerCapture(pointer)}catch(e){}
}
function releaseControls(){
 for(const [b,id] of holdPointers){holdPointers.delete(b);if(b.hasPointerCapture?.(id))try{b.releasePointerCapture(id)}catch(e){}}
 for(const k in keys)setHold(k,false);releaseGas();releaseWheel();
 clearViewPointers();S.gas=0;
}
for(const b of document.querySelectorAll('[data-hold]')){
 const k=b.dataset.hold;
 b.addEventListener('pointerdown',e=>{
  if(paused||S.tipped||holdPointers.has(b)||(e.button!==undefined&&e.button!==0))return;
  e.preventDefault();holdPointers.set(b,e.pointerId);b.setPointerCapture?.(e.pointerId);setHold(k,true)
 });
 for(const type of ['pointerup','pointercancel','lostpointercapture'])b.addEventListener(type,e=>{
  if(holdPointers.get(b)!==e.pointerId)return;holdPointers.delete(b);setHold(k,false);
 });
}
// iOS may omit a compatibility click for a non-primary touch while another
// finger is on the brake. Handle each pointer independently; clicks remain
// available for keyboard activation and accessibility, without double toggles.
function bindTap(b,action){
 let active=null,lastActivation=-Infinity;
 b.addEventListener('pointerdown',e=>{
  if(b.disabled||active!==null||(e.button!==undefined&&e.button!==0))return;
  e.preventDefault();active=e.pointerId;b.setPointerCapture?.(active)
 });
 b.addEventListener('pointerup',e=>{
  if(active!==e.pointerId)return;active=null;
  const r=b.getBoundingClientRect();lastActivation=performance.now();
  if(!b.disabled&&e.clientX>=r.left-7&&e.clientX<=r.left+r.width+7&&e.clientY>=r.top-7&&e.clientY<=r.top+r.height+7)action()
 });
 for(const type of ['pointercancel','lostpointercapture'])b.addEventListener(type,e=>{if(active===e.pointerId){active=null;lastActivation=performance.now()}});
 b.onclick=e=>{if(b.disabled)return;if(e&&performance.now()-lastActivation<650)return;action()};
}
const gasTrack=$('gas-track');
function setSliderFromPointer(e){
 const r=gasTrack.getBoundingClientRect();
 input.gas=clamp((r.top+r.height-12-e.clientY)/Math.max(1,r.height-24),0,1);
 if(keys.brake) input.gas=0;
 S.gas=input.gas;const pct=Math.round(input.gas*100);$('gas-rail-fill').style.height=pct+'%';$('gas-thumb').style.bottom='calc('+input.gas*100+'% + '+(12-24*input.gas)+'px)';$('slider-percent').textContent=pct+'%';gasTrack.setAttribute('aria-valuenow',String(pct));
}
gasTrack.addEventListener('pointerdown',e=>{if(paused||S.tipped||keys.brake||input.gasPointer!==null)return;e.preventDefault();input.gasPointer=e.pointerId;gasTrack.setPointerCapture(e.pointerId);gasTrack.classList.add('active');setSliderFromPointer(e)});
gasTrack.addEventListener('pointermove',e=>{if(e.pointerId===input.gasPointer){e.preventDefault();setSliderFromPointer(e)}});
for(const event of ['pointerup','pointercancel','lostpointercapture'])gasTrack.addEventListener(event,e=>{if(e.pointerId===input.gasPointer)releaseGas()});
const wheelCtrl=$('wheel-control');
const WHEEL_MAX=2.1;
function wheelAngle(e){const r=$('wheel-circle').getBoundingClientRect();return Math.atan2(e.clientY-r.top-r.height/2,e.clientX-r.left-r.width/2)}
wheelCtrl.addEventListener('pointerdown',e=>{
 if(paused||S.tipped||input.wheelPointer!==null)return;
 const r=$('wheel-circle').getBoundingClientRect(),dx=e.clientX-r.left-r.width/2,dy=e.clientY-r.top-r.height/2;
 if(Math.hypot(dx,dy)>r.width*.62||Math.hypot(dx,dy)<r.width*.13)return;
 e.preventDefault();input.wheelPointer=e.pointerId;input.wheelPrevAngle=wheelAngle(e);input.wheelRotation=-S.steer*WHEEL_MAX;input.wheel=-input.wheelRotation/WHEEL_MAX;
 wheelCtrl.setPointerCapture(e.pointerId);wheelCtrl.classList.add('active')
});
wheelCtrl.addEventListener('pointermove',e=>{
 if(e.pointerId!==input.wheelPointer)return;e.preventDefault();
 const r=$('wheel-circle').getBoundingClientRect(),dx=e.clientX-r.left-r.width/2,dy=e.clientY-r.top-r.height/2;
 if(Math.hypot(dx,dy)<r.width*.13)return;
 const ang=wheelAngle(e),delta=Math.atan2(Math.sin(ang-input.wheelPrevAngle),Math.cos(ang-input.wheelPrevAngle));
 input.wheelPrevAngle=ang;input.wheelRotation=clamp(input.wheelRotation+delta,-WHEEL_MAX,WHEEL_MAX);input.wheel=-input.wheelRotation/WHEEL_MAX
});
for(const event of ['pointerup','pointercancel','lostpointercapture'])wheelCtrl.addEventListener(event,e=>{if(e.pointerId===input.wheelPointer)releaseWheel()});
const km={w:'gas',ArrowUp:'gas',s:'brake',ArrowDown:'brake',a:'left',ArrowLeft:'left',d:'right',ArrowRight:'right'};
document.addEventListener('keydown',e=>{if(km[e.key]&&!paused){e.preventDefault();setHold(km[e.key],true)}});
document.addEventListener('keyup',e=>{if(km[e.key]){setHold(km[e.key],false);if(km[e.key]==='gas'&&input.gasPointer===null)S.gas=0}});
window.addEventListener('blur',()=>{releaseControls();saveExpedition()});
document.addEventListener('visibilitychange',()=>{if(document.hidden){releaseControls();saveExpedition()}});
function syncPrefs(){
 $('arrow-control').hidden=prefs.steering!=='arrows';$('wheel-control').hidden=prefs.steering!=='wheel';$('gas-slider').hidden=prefs.throttle!=='slider';$('gas-button').hidden=prefs.throttle!=='button';
 document.querySelectorAll('[data-pref]').forEach(b=>{const selected=prefs[b.dataset.pref]===b.dataset.value;b.classList.toggle('selected',selected);b.setAttribute('aria-pressed',String(selected))});
 try{localStorage.setItem('rubiconControls',JSON.stringify(prefs))}catch(e){}
}
document.querySelectorAll('[data-pref]').forEach(b=>b.onclick=()=>{releaseControls();prefs[b.dataset.pref]=b.dataset.value;if(b.dataset.pref==='graphics'){if(b.dataset.value==='classic'){fallbackGPU();graphicsStatus='Standardgrafik'}else if(gpuFailed){clearGPU()}}syncPrefs()});
$('pressure-slider').oninput=e=>{if(Math.abs(S.velocity)>.25)return;S.pressure=clamp(Number(e.target.value)||2.2,1.1,2.6);updateUI()};
 $('pressure-open').onclick=$('settings').onclick=()=>{paused=true;releaseControls();$('settings-dialog').hidden=false;updateUI()};
$('settings-close').onclick=$('settings-done').onclick=()=>{$('settings-dialog').hidden=true;paused=false};
for(const b of document.querySelectorAll('[data-drive]'))bindTap(b,()=>{requestDrive(b.dataset.drive);updateUI()});
bindTap($('reverse'),()=>{requestDirection();updateUI()});
bindTap($('rear'),()=>{S.rear=!S.rear;if(!S.rear)S.front=false;updateUI()});
bindTap($('front'),()=>{S.front=!S.front;updateUI()});
bindTap($('sway'),()=>{S.sway=!S.sway;updateUI()});
const viewSurface=$('view');
function setView(next){
 if(next===3&&S.view!==3){orbitAzimuth=cameraAngle-S.yaw;orbitElevation=cameraElevation}
 S.view=next;$('camera').querySelector('span').textContent=['Schräg','Hinten','Seite','360°'][next];$('camera').classList.toggle('free-view',next===3);
}
function setZoom(value,save=false){
 if(!Number.isFinite(value))return;
 prefs.zoom=clamp(value,ZOOM_MIN,ZOOM_MAX);
 $('zoom-out').disabled=prefs.zoom<=ZOOM_MIN+.001;
 $('zoom-in').disabled=prefs.zoom>=ZOOM_MAX-.001;
 if(save){try{localStorage.setItem('rubiconControls',JSON.stringify(prefs))}catch(e){}}
}
function sceneDistance(){
 const [a,b]=viewPointers.values();return a&&b?Math.max(8,Math.hypot(a.x-b.x,a.y-b.y)):0;
}
function endOrbit(id){
 if(!viewPointers.has(id))return;
 viewPointers.delete(id);
 if(id===orbitPointer)orbitPointer=null;
 if(viewSurface.hasPointerCapture?.(id))try{viewSurface.releasePointerCapture(id)}catch(e){}
 if(viewPointers.size===0){
  if(pinchLocked)setZoom(prefs.zoom,true);
  pinchLocked=false;pinchDistance=0;orbitPointer=null;viewSurface.classList.remove('orbit-dragging')
 }else{pinchDistance=0}
}
function clearViewPointers(){
 for(const id of [...viewPointers.keys()])endOrbit(id);
 pinchLocked=false;pinchDistance=0;orbitPointer=null;
}
viewSurface.addEventListener('pointerdown',e=>{
 if(viewPointers.size>=2||viewPointers.has(e.pointerId)||(e.button!==undefined&&e.button!==0)||!(e.target===viewSurface||e.target===canvas||e.target===glCanvas))return;
 // Only fingers originating in the scene participate. The brake, wheel
 // and throttle use independent pointers and never become zoom fingers.
 e.preventDefault();viewPointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
 viewSurface.setPointerCapture?.(e.pointerId);
 if(viewPointers.size===2){pinchLocked=true;pinchDistance=sceneDistance();orbitPointer=null;viewSurface.classList.remove('orbit-dragging');return}
 if(!pinchLocked){orbitPointer=e.pointerId;orbitStartX=orbitLastX=e.clientX;orbitStartY=orbitLastY=e.clientY;orbitMoved=false}
});
viewSurface.addEventListener('pointermove',e=>{
 if(!viewPointers.has(e.pointerId))return;e.preventDefault();
 viewPointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
 if(viewPointers.size===2){
  const distance=sceneDistance();if(pinchDistance>0)setZoom(prefs.zoom*distance/pinchDistance);pinchDistance=distance;return
 }
 // Once a pinch has occurred, wait for both fingers to lift; otherwise
 // the remaining finger would unexpectedly rotate the view.
 if(pinchLocked||e.pointerId!==orbitPointer)return;
 if(!orbitMoved&&Math.hypot(e.clientX-orbitStartX,e.clientY-orbitStartY)<5)return;
 if(!orbitMoved){orbitMoved=true;setView(3);viewSurface.classList.add('orbit-dragging')}
 orbitAzimuth-= (e.clientX-orbitLastX)*Math.PI*2/Math.max(260,width);
 orbitAzimuth=Math.atan2(Math.sin(orbitAzimuth),Math.cos(orbitAzimuth));
 orbitElevation=clamp(orbitElevation+(e.clientY-orbitLastY)*.005,.13,1.30);
 orbitLastX=e.clientX;orbitLastY=e.clientY;
});
for(const event of ['pointerup','pointercancel','lostpointercapture'])viewSurface.addEventListener(event,e=>endOrbit(e.pointerId));
viewSurface.addEventListener('wheel',e=>{if(!Number.isFinite(e.deltaY))return;e.preventDefault();setZoom(prefs.zoom*Math.exp(-clamp(e.deltaY,-150,150)*.002),true)},{passive:false});
bindTap($('zoom-out'),()=>setZoom(prefs.zoom/1.23,true));
bindTap($('zoom-in'),()=>setZoom(prefs.zoom*1.23,true));
bindTap($('camera'),()=>{setView((S.view+1)%4);if(S.view===3)notice('360° · Ziehen zum Drehen, zwei Finger zum Zoomen.')});
function panelToggle(button,panel,label){
 const show=panel.hidden;panel.hidden=!show;button.setAttribute('aria-expanded',String(show));if(label)button.textContent=label+(show?' ▴':' ▾');
 // Prevent two large overlapping panels from obscuring the vehicle.
 if(show&&panel===$('monitor-panel')){$('telemetry-panel').hidden=true;$('status-toggle').setAttribute('aria-expanded','false');monitor()}
 else if(show&&panel===$('telemetry-panel')){$('monitor-panel').hidden=true;$('monitor-open').setAttribute('aria-expanded','false');$('monitor-open').textContent='Offroad ▾'}
}
bindTap($('monitor-open'),()=>panelToggle($('monitor-open'),$('monitor-panel'),'Offroad'));
bindTap($('status-toggle'),()=>panelToggle($('status-toggle'),$('telemetry-panel')));
bindTap($('monitor-toggle'),()=>{S.monitor=S.monitor==='grip'?'route':S.monitor==='route'?'profile':'grip';$('monitor-toggle').textContent=S.monitor==='grip'?'Route':S.monitor==='route'?'Profil':'Traktion';monitor()});
$('reset').onclick=()=>{if(EW){openExpeditionBoard();return}reset();physicsFault=false;paused=false;nextRetry=0;resize(true);resumeLoop()};$('again').onclick=()=>{if(EW&&expeditionMode){$('finish').hidden=true;openExpeditionBoard();return}reset();physicsFault=false;paused=false;nextRetry=0;resumeLoop()};$('settings-new-route').onclick=$('new-route').onclick=()=>{$('settings-dialog').hidden=true;if(EW){$('finish').hidden=true;openExpeditionBoard();return}reset(true);physicsFault=false;paused=false;nextRetry=0;resumeLoop()};$('recover').onclick=()=>recover();
$('help').onclick=()=>{paused=true;releaseControls();$('dialog').hidden=false};$('close').onclick=$('start').onclick=()=>{$('dialog').hidden=true;paused=false;try{localStorage.setItem('rubiconHelpSeen','yes')}catch(e){}};
let rafId=0,lastCallback=performance.now(),renderFailures=0,nextRetry=0,contextLost=false,physicsFault=false;
/* Independent, resilient simulation and graphics. Schedule the successor first,
   so even a Safari canvas exception cannot permanently strand the game. */
function fallbackRender(){
 fallbackGPU();
 if(!ctx||ctx.isContextLost?.())return;
 ctx.setTransform(dpr,0,0,dpr,0,0);ctx.fillStyle='#48574e';ctx.fillRect(0,0,width,height);
 const scale=Math.min(width/12,height/16),cx=width/2,cy=height*.65;
 for(let d=-4;d<13;d+=.65)for(let lat=-6;lat<6;lat+=.65){
  const [x,y]=coordinates(d,lat),z=terrain(x,y),type=surface(x,y);
  ctx.fillStyle=shade(terrainColors[type],.8+clamp(z,-.5,1.5)*.25);ctx.fillRect(cx-(lat+.65)*scale,cy-(d+.65)*scale,scale*.65+.5,scale*.65+.5)
 }
 ctx.fillStyle='#f1f3eb';ctx.fillRect(cx-14,cy-26,28,52);ctx.fillStyle='#40524c';ctx.fillRect(cx-10,cy-13,20,20);
 ctx.fillStyle='#f1f3eb';ctx.textAlign='center';ctx.font='12px system-ui';ctx.fillText('Grafik wird wiederhergestellt',cx,height*.91);
}
function resumeLoop(){
 if(rafId)cancelAnimationFrame(rafId);last=performance.now();lastCallback=last;rafId=requestAnimationFrame(frame)
}
function frame(t){
 lastCallback=performance.now();rafId=requestAnimationFrame(frame);
 let dt=clamp(Number.isFinite(t-last)?(t-last)/1000:0,0,.18);last=t;
 try{
  if(!paused){let n=Math.max(1,Math.ceil(dt/.012));for(let i=0;i<n;i++)step(dt/n)}else if(!S.wheels.length){S.wheels=sampleWheels().ws}
 }catch(e){if(!physicsFault){console.error('Simulation error',e);physicsFault=true;paused=true;releaseControls();notice('Simulation angehalten. Bitte Parcours neu starten.');}}
 try{
  if((prefs.graphics==='classic'||gpuFailed||gpuLost||typeof RubiconGL==='undefined')&&(contextLost||!ctx||ctx.isContextLost?.()))throw Error('Canvas-Kontext verloren');
  if(t>=nextRetry){render();renderFailures=0;nextRetry=0;$('render-warning').hidden=true}else fallbackRender();
 }catch(e){
  if(renderFailures===0)console.warn('Graphics recovery',e);
  renderFailures++;$('render-warning').hidden=false;nextRetry=t+Math.min(1800,300*renderFailures);
  try{if(!contextLost)resize(true);fallbackRender()}catch(err){}
 }
 if(expeditionMode&&activeMission&&!S.finish&&t-lastSave>2500){lastSave=t;saveExpedition()}
 if(t-uiLast>85){try{updateUI()}catch(e){console.warn('HUD recovery',e)}uiLast=t}
}
canvas.addEventListener('contextlost',e=>{e.preventDefault();contextLost=true;$('render-warning').hidden=false;releaseControls()});
canvas.addEventListener('contextrestored',()=>{contextLost=false;nextRetry=0;renderFailures=0;resize(true);resumeLoop()});
window.addEventListener('pageshow',()=>{nextRetry=0;resumeLoop()});
document.addEventListener('visibilitychange',()=>{if(!document.hidden){nextRetry=0;resumeLoop()}});
setInterval(()=>{if(!document.hidden&&performance.now()-lastCallback>1500)resumeLoop()},1000);
$('render-recover').onclick=()=>{try{contextLost=false;if(gpuFailed)clearGPU();resize(true);nextRetry=0;resumeLoop()}catch(e){notice('Bitte die App einmal schließen und erneut öffnen.')}};

// update installation: monitor the version source and SW state independently.
let registration=null,waiting=null,isReloading=false,remoteVersion=null;
const updateBtn=$('update');
function setUpdate(v){remoteVersion=v;updateBtn.classList.add('available');updateBtn.innerHTML='↻<span> Update bereit</span>';updateBtn.setAttribute('aria-label','Update installieren')}
function wire(reg){registration=reg;if(reg.waiting){waiting=reg.waiting;setUpdate(remoteVersion||'neu')};reg.addEventListener('updatefound',()=>{let worker=reg.installing;if(!worker)return;worker.addEventListener('statechange',()=>{if(worker.state==='installed'&&navigator.serviceWorker.controller){waiting=reg.waiting||worker;setUpdate(remoteVersion||'neu')}})})}
async function checkUpdate(manual=false){
 try{let res=await fetch('./version.json?t='+Date.now(),{cache:'no-store'});if(!res.ok)throw Error('version');let data=await res.json();if(data.version&&data.version!==VERSION){setUpdate(data.version)}if(registration){await registration.update();if(registration.waiting){waiting=registration.waiting;setUpdate(remoteVersion||'neu')}}if(manual&&!remoteVersion&&!waiting)notice('Du hast die aktuelle Version '+VERSION+'.')}catch(e){if(manual)notice('Keine Verbindung zum Update-Server.')}
}
if('serviceWorker' in navigator){navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).then(wire).catch(()=>{});navigator.serviceWorker.addEventListener('controllerchange',()=>{if(isReloading)location.reload()})}
updateBtn.onclick=async()=>{if(!remoteVersion&&!waiting){await checkUpdate(true);return;}releaseControls();saveExpedition();notice('Update wird geladen …');isReloading=true;if(waiting){waiting.postMessage('SKIP_WAITING')}else{await checkUpdate();if(registration?.waiting)registration.waiting.postMessage('SKIP_WAITING');else if(!registration){location.reload()}else{isReloading=false;notice('Neue Version wird vorbereitet. Bitte gleich erneut tippen.')}}};
window.addEventListener('online',()=>checkUpdate());document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkUpdate()});setInterval(checkUpdate,60000);checkUpdate();
// Expedition board, saved mission and route planner. No server or network
// navigation: positions are actual world coordinates in the same heightfield.
let mapCache=null,mapCacheRegion='',pendingFinish=null,mapCamera={x:250,y:250,zoom:1},mapPointers=new Map(),mapGesture=null;
function saveExpedition(){
 if(!EW||!profile||!expeditionMode||!activeMission||S.finish)return;
 profile.health={center:S.damage.center,front:S.damage.front,rear:S.damage.rear,tires:S.damage.tires,body:S.bodyDamage};
 profile.active={id:activeMission.id,region:activeRegion.id,position:[S.x,S.y],yaw:S.yaw,elapsed:S.elapsed,cargo:S.cargoIntegrity,travel:S.travel,recoveries:S.recoveries,start:planStart,waypoints:[...waypoints],pressure:S.pressure,tipped:S.tipped,started:S.started,drive:S.drive,rear:S.rear,front:S.front,sway:S.sway,direction:S.direction,checkpoint:[S.checkpoint,S.checkpointY],checkpointYaw:S.checkpointYaw,ruts:[...mudRuts].slice(-2000),stuckTime:S.stuckTime};
 persistProfile()
}
function persistProfile(){try{localStorage.setItem('rubiconExpedition1',JSON.stringify(profile))}catch(e){if(EW)notice('Spielstand konnte nicht gespeichert werden. Speicher prüfen.')}}
function rebuildGuide(){
 if(!expeditionMode||!activeMission){guide=[];guideRevision++;return}
 guide=EW.guideQuads(activeRegion,[planStart,...waypoints,activeMission.goal],activeMission.goal);guideRevision++;
}
function applySavedHealth(){
 for(const k of ['center','front','rear','tires'])S.damage[k]=profile.health[k];
 for(const k of ['center','front','rear'])S.failed[k]=S.damage[k]>=.98;
 S.wear=Math.max(S.damage.center,S.damage.front,S.damage.rear);S.bodyDamage=profile.health.body
}
function startExpedition(id,resume=false){
 const m=EW.mission(id);if(!m)return;
 const r=EW.region(m.region);if(!EW.unlocked(r,profile.completed))return;
 const saved=resume?profile.active:null;
 if(profile.active&&!resume)return;
 releaseControls();expeditionMode=true;activeRegion=r;selectedRegion=r;activeMission=m;
 terrainCache.clear();mudRuts.clear();
 Object.assign(S,{x:saved?.position[0]??r.start[0],y:saved?.position[1]??r.start[1],yaw:saved?.yaw??0,velocity:0,pitch:0,roll:0,gas:0,steer:0,drive:saved?.drive??'2H',rear:!!saved?.rear,front:!!saved?.front,sway:!!saved?.sway,direction:saved?.direction??1,elapsed:saved?.elapsed??0,finish:false,started:!!saved?.started,travel:saved?.travel??0,maxProgress:0,rotation:0,bind:0,wear:0,actualSteer:0,wheelAngle:0,turnLoss:0,scrub:0,lateral:0,sideLoad:0,wind:{center:0,front:0,rear:0},damage:{center:0,front:0,rear:0,tires:0},failed:{center:false,front:false,rear:false},rpm:700,contact:0,contactKind:'body',clearance:.41,sink:0,tipRisk:0,tipTime:0,tipped:saved?.tipped??false,stuckTime:saved?.stuckTime??0,stuck:(saved?.stuckTime??0)>2,lateralV:0,recoveries:saved?.recoveries??0,checkpoint:saved?.checkpoint?.[0]??r.start[0],checkpointY:saved?.checkpoint?.[1]??r.start[1],checkpointYaw:saved?.checkpointYaw??0,pendingDrive:null,pendingDirection:null,cargoIntegrity:saved?.cargo??1,treeContact:false,pressure:saved?.pressure??2.2,bite:0,bodyDamage:0,slip:0,wheelSpin:[0,0,0,0]});
 // A restored tipped Jeep is recoverable: its checkpoint must be safe.
 if(saved?.ruts)for(const [key,depth] of saved.ruts)mudRuts.set(key,depth)
 applySavedHealth();if(S.failed.center)applyDrive('2H');else if(S.drive!=='4L'){S.rear=false;S.front=false}if(S.failed.rear){S.rear=false;S.front=false}if(S.failed.front)S.front=false;const w=sampleWheels();S.wheels=w.ws;S.z=w.z;S.pitch=w.p;S.roll=S.tipped?1.32:w.roll;camX=S.x;camY=S.y;camZ=terrain(S.x,S.y);cameraAngle=S.yaw-2.06;setView(0);
 mapCamera={x:250,y:250,zoom:1};planStart=saved?.start??[S.x,S.y];waypoints=saved?.waypoints??[];rebuildGuide();S.finish=false;physicsFault=false;nextRetry=0;
 $('expedition-dialog').hidden=true;$('finish').hidden=true;$('map-open').hidden=false;$('map-dialog').hidden=true;
 saveExpedition();updateUI();
 if(resume){paused=false;notice('Gespeicherten Auftrag fortgesetzt.')}else openMap();
}
function completeExpedition(){
 if(!activeMission||S.finish)return;
 const m=activeMission,prior=profile.completed.length;S.finish=true;paused=true;releaseControls();
 profile.health={center:S.damage.center,front:S.damage.front,rear:S.damage.rear,tires:S.damage.tires,body:S.bodyDamage};
 const result=EW.finish(profile,m,S.cargoIntegrity,S.elapsed);persistProfile();
 const unlocked=EW.regions.some(r=>prior<r.unlock&&profile.completed.length>=r.unlock);
 $('finish-title').textContent=result.success?'Auftrag erfüllt.':'Auftrag nicht erfüllt.';
 $('result').textContent=m.goalName+' · Fracht '+Math.round(S.cargoIntegrity*100)+'% · '+Math.round(S.elapsed)+' s · '+result.reward+' €'+(unlocked?' · Neue Region: Steinpass!':'')+(result.success?'':m.deadline&&S.elapsed>m.deadline?' · Zeitlimit überschritten':' · Fracht zu stark beschädigt');
 $('new-route').textContent='Zu den Aufträgen';$('again').hidden=true;$('finish').hidden=false;
}
const euro=n=>Math.round(n).toLocaleString('de-DE')+' €';
function criticalHealth(){const h=profile.health;return Math.max(h.center,h.front,h.rear)>=.98}
function repairPrice(){const h=profile.health;return Math.ceil(h.center*1300+h.front*1000+h.rear*900+h.tires*650+h.body*900)}
function openExpeditionBoard(){
 if(!EW)return;
 releaseControls();saveExpedition();paused=true;$('settings-dialog').hidden=true;$('map-dialog').hidden=true;$('finish').hidden=true;$('expedition-dialog').hidden=false;
 if(profile.active)selectedRegion=EW.region(profile.active.region);
 renderExpeditionBoard();
}
function renderExpeditionBoard(){
 $('exp-credits').textContent=euro(profile.credits);$('exp-completed').textContent=profile.completed.length+' / '+EW.regions.reduce((n,r)=>n+r.missions.length,0)+' Aufträge';
 const active=!!profile.active;
 $('exp-resume').hidden=!active;$('exp-abort').hidden=!active;$('exp-training').hidden=active;
 $('exp-resume').textContent=active?'Auftrag fortsetzen: '+EW.mission(profile.active.id).goalName:'Auftrag fortsetzen';
 const regions=$('exp-regions');regions.replaceChildren();
 for(const r of EW.regions){const b=document.createElement('button');const available=EW.unlocked(r,profile.completed);b.className='region-choice'+(selectedRegion.id===r.id?' selected':'');b.disabled=!available;b.textContent=r.name+(available?'':' · '+r.unlock+' Aufträge nötig');b.onclick=()=>{selectedRegion=r;renderExpeditionBoard()};regions.append(b)}
 $('exp-region-description').textContent=selectedRegion.subtitle;
 const list=$('exp-missions');list.replaceChildren();
 for(const m of selectedRegion.missions){const b=document.createElement('button');b.className='exp-mission';b.disabled=active;
  const title=document.createElement('strong');title.textContent=m.name+(profile.completed.includes(m.id)?' ✓':'');
  const details=document.createElement('span');details.textContent=m.difficulty+' · '+m.mass+' kg · '+euro(m.reward)+(m.deadline?' · '+Math.floor(m.deadline/60)+':'+String(m.deadline%60).padStart(2,'0')+' min':'');
  const desc=document.createElement('small');desc.textContent=m.description;b.append(title,details,desc);b.onclick=()=>startExpedition(m.id);list.append(b)
 }
 const price=repairPrice();$('exp-repair').disabled=active||price===0||(profile.credits<price&&!criticalHealth());$('exp-repair').textContent=price?(profile.credits<price&&criticalHealth()?'Notservice auf Rechnung · ':'Jeep reparieren · ')+euro(price):'Jeep in Ordnung';
 $('exp-health').textContent='Zustand '+Math.round((1-Math.max(...Object.values(profile.health)))*100)+'%'+(active?' · Reparaturen zwischen Aufträgen':'');
 const equipmentList=$('exp-equipment');equipmentList.replaceChildren();
 for(const e of EW.equipment){const b=document.createElement('button');const owned=profile.owned.includes(e.id),on=profile.equipped.includes(e.id);
   b.className='equipment-option'+(on?' selected':'');b.disabled=active||(!owned&&profile.credits<e.price);
   const name=document.createElement('strong');name.textContent=e.name+' · '+(on?'Montiert':owned?'Montieren':euro(e.price));
   const desc=document.createElement('small');desc.textContent=e.description+(on?' · Tippen zum Demontieren.':'');b.append(name,desc);
   b.onclick=()=>{if(EW.toggleEquipment(profile,e.id)){persistProfile();renderExpeditionBoard()}};equipmentList.append(b)
 }
}
function openMap(){
 if(!expeditionMode||!activeMission||S.finish)return;
 releaseControls();paused=true;$('map-dialog').hidden=false;$('map-title').textContent=activeRegion.name+' · '+activeMission.goalName;drawMap();saveExpedition();
}
function mapClamp(){const half=EW.SIZE/(2*mapCamera.zoom);mapCamera.x=clamp(mapCamera.x,half,EW.SIZE-half);mapCamera.y=clamp(mapCamera.y,half,EW.SIZE-half)}
function mapXY(x,y,W=460,H=460){return [W/2+(x-mapCamera.x)*W/EW.SIZE*mapCamera.zoom,H/2-(y-mapCamera.y)*H/EW.SIZE*mapCamera.zoom]}
function mapWorld(px,py,W=460,H=460){return [clamp(mapCamera.x+(px-W/2)*EW.SIZE/(W*mapCamera.zoom),0,EW.SIZE),clamp(mapCamera.y-(py-H/2)*EW.SIZE/(H*mapCamera.zoom),0,EW.SIZE)]}
function mapZoom(factor,center=null){if(!activeRegion)return;mapCamera.zoom=clamp(mapCamera.zoom*factor,1,6);if(center){mapCamera.x=center[0];mapCamera.y=center[1]}mapClamp();drawMap()}
function makeMapBase(r){
 // A continuous elevation model rather than rectangular surface tiles.
 // Sample each height once, derive hillshade and both contour directions.
 const n=320,step=EW.SIZE/n,canvas=document.createElement('canvas');canvas.width=n;canvas.height=n;
 const g=canvas.getContext('2d'),h=new Float32Array(n*n),mat=new Uint8Array(n*n),wet=new Float32Array(n*n);
 const palette=[[125,153,100],[179,166,131],[138,97,64],[161,155,145]];
 for(let j=0;j<n;j++)for(let i=0;i<n;i++){const x=(i+.5)*step,y=EW.SIZE-(j+.5)*step,k=j*n+i;h[k]=r.terrain(x,y);mat[k]=({grass:0,dirt:1,mud:2,rock:3})[r.surface(x,y)]??0;wet[k]=r.mudness(x,y)}
 const get=(i,j)=>h[clamp(j,0,n-1)*n+clamp(i,0,n-1)],im=g.createImageData?.(n,n);
 const px=im?.data||null;
 for(let j=0;j<n;j++)for(let i=0;i<n;i++){
  const k=j*n+i,z=h[k],dx=(get(i+1,j)-get(i-1,j))/(2*step),dy=(get(i,j-1)-get(i,j+1))/(2*step),normalZ=1/Math.hypot(dx,dy,1);
  const relief=clamp(.54+.56*(.76+.47*dx+.47*dy)*normalZ,.45,1.28);
  const contour=Math.floor(z/3)!==Math.floor(get(i+1,j)/3)||Math.floor(z/3)!==Math.floor(get(i,j+1)/3);
  const major=Math.floor(z/15)!==Math.floor(get(i+1,j)/15)||Math.floor(z/15)!==Math.floor(get(i,j+1)/15);
  const steep=clamp((Math.hypot(dx,dy)-.25)*1.5,0,.60),col=palette[mat[k]],v=relief*(contour?(major?.62:.79):1)*(1-.13*wet[k]);
  const rgb=col.map((c,m)=>Math.round(clamp(c*v+(m===0?steep*28:0),0,255)));
  if(px){px[k*4]=rgb[0];px[k*4+1]=rgb[1];px[k*4+2]=rgb[2];px[k*4+3]=255}
  else {g.fillStyle='rgb('+rgb.join(',')+')';g.fillRect(i,j,1,1)}
 }
 if(im)g.putImageData(im,0,0);
 return canvas
}
function drawMap(){
 if(!activeRegion)return;
 const c=$('planning-map'),W=c.width,H=c.height,cc=c.getContext('2d'),size=EW.SIZE,X=x=>mapXY(x,mapCamera.y,W,H)[0],Y=y=>mapXY(mapCamera.x,y,W,H)[1],scale=W/size*mapCamera.zoom,ui=W/460;
 if(!mapCache||mapCacheRegion!==activeRegion.id){mapCache=makeMapBase(activeRegion);mapCacheRegion=activeRegion.id}
 const zoom=mapCamera.zoom,span=mapCache.width/zoom,sx=(mapCamera.x/size-.5/zoom)*mapCache.width,sy=((size-mapCamera.y)/size-.5/zoom)*mapCache.height;
 cc.clearRect(0,0,W,H);cc.imageSmoothingEnabled=true;cc.drawImage(mapCache,sx,sy,span,span,0,0,W,H);cc.lineCap='round';cc.lineJoin='round';
 // North-up grid provides distance and orientation even when zoomed.
 const grid=zoom>=3?25:50;cc.lineWidth=ui;cc.strokeStyle='rgba(236,245,219,.16)';cc.beginPath();
 for(let i=0;i<=size;i+=grid){cc.moveTo(X(i),0);cc.lineTo(X(i),H);cc.moveTo(0,Y(i));cc.lineTo(W,Y(i))}cc.stroke();
 // Actual trunk locations. Canopies show the grove without hiding route markers.
 for(const t of activeRegion.trees){const x=X(t.x),y=Y(t.y);if(x<-10||x>W+10||y<-10||y>H+10)continue;cc.fillStyle='#294c37';cc.beginPath();cc.arc(x,y,Math.max(1.7*ui,t.spread*scale),0,Math.PI*2);cc.fill();if(zoom>=2.4){cc.fillStyle='#d0c3a0';cc.beginPath();cc.arc(x,y,Math.max(1.1*ui,t.radius*scale),0,Math.PI*2);cc.fill()}}
 const points=[planStart,...waypoints,activeMission.goal];
 cc.beginPath();points.forEach((p,i)=>i?cc.lineTo(X(p[0]),Y(p[1])):cc.moveTo(X(p[0]),Y(p[1])));cc.lineWidth=5.8*ui;cc.strokeStyle='rgba(25,34,25,.86)';cc.stroke();cc.strokeStyle='#ffe2a0';cc.lineWidth=3.0*ui;cc.setLineDash([8*ui,5*ui]);cc.stroke();cc.setLineDash([]);
 function label(text,x,y,color='#f2f2df',align='left'){
  if(x<-10||y<-10||x>W+10||y>H+10)return;
  cc.font='600 '+(13*ui)+'px system-ui';cc.textAlign=align;cc.textBaseline='middle';cc.strokeStyle='#233229';cc.lineWidth=4.2*ui;cc.strokeText(text,x,y);cc.fillStyle=color;cc.fillText(text,x,y)
 }
 for(const site of activeRegion.sites){if(site.name===activeMission.goalName)continue;const x=X(site.point[0]),y=Y(site.point[1]);cc.fillStyle='#ecebd1';cc.strokeStyle='#253429';cc.lineWidth=2*ui;cc.fillRect(x-3.5*ui,y-3.5*ui,7*ui,7*ui);cc.strokeRect(x-3.5*ui,y-3.5*ui,7*ui,7*ui);if(zoom>1.3||site.name==='Basis')label(site.name,x+7*ui,y-10*ui)}
 for(let i=0;i<waypoints.length;i++){const p=waypoints[i],x=X(p[0]),y=Y(p[1]);cc.fillStyle='#ffe2a0';cc.strokeStyle='#333e30';cc.lineWidth=2*ui;cc.beginPath();cc.arc(x,y,8*ui,0,Math.PI*2);cc.fill();cc.stroke();cc.fillStyle='#29352c';cc.font='700 '+11*ui+'px system-ui';cc.textAlign='center';cc.textBaseline='middle';cc.fillText(String(i+1),x,y)}
 const goal=activeMission.goal,gx=X(goal[0]),gy=Y(goal[1]);cc.strokeStyle='#242d23';cc.lineWidth=5*ui;cc.beginPath();cc.arc(gx,gy,Math.max(11*ui,5*scale),0,Math.PI*2);cc.stroke();cc.strokeStyle='#ffcb78';cc.lineWidth=3*ui;cc.stroke();
 cc.fillStyle='#ffcb78';cc.beginPath();cc.arc(gx,gy,3.5*ui,0,Math.PI*2);cc.fill();label(activeMission.goalName,gx+(gx>W*.66?-15:15)*ui,gy-14*ui,'#ffe9b5',gx>W*.66?'right':'left');
 const x=X(S.x),y=Y(S.y),co=Math.cos(S.yaw),si=-Math.sin(S.yaw),u=12*ui;
 cc.fillStyle='#6ce2f9';cc.strokeStyle='#17343b';cc.lineWidth=2.5*ui;cc.beginPath();cc.moveTo(x+co*u,y+si*u);cc.lineTo(x-co*u*.72-si*u*.55,y-si*u*.72+co*u*.55);cc.lineTo(x-co*u*.40,y-si*u*.40);cc.lineTo(x-co*u*.72+si*u*.55,y-si*u*.72-co*u*.55);cc.closePath();cc.fill();cc.stroke();label('Jeep',x+(x>W*.66?-14:14)*ui,y+15*ui,'#a8f4ff',x>W*.66?'right':'left');
 // If the destination is outside the zoomed viewport, place a directional label at its edge.
 if(gx<12*ui||gx>W-12*ui||gy<12*ui||gy>H-12*ui){
  const ex=clamp(gx,26*ui,W-26*ui),ey=clamp(gy,32*ui,H-27*ui);label('Ziel '+Math.round(missionDistance())+' m',clamp(ex,65*ui,W-65*ui),ey,'#ffe5a0','center')
 }
 cc.fillStyle='rgba(24,41,31,.85)';cc.fillRect(8*ui,8*ui,40*ui,43*ui);label('N',28*ui,18*ui,'#fff7dd','center');
 cc.fillStyle='#f3e7c4';cc.beginPath();cc.moveTo(28*ui,25*ui);cc.lineTo(22*ui,42*ui);cc.lineTo(34*ui,42*ui);cc.closePath();cc.fill();
 const bar=zoom>=3?25:50,by=H-15*ui;cc.strokeStyle='#20332a';cc.lineWidth=5*ui;cc.beginPath();cc.moveTo(12*ui,by);cc.lineTo(12*ui+bar*scale,by);cc.stroke();cc.strokeStyle='#f6f0d7';cc.lineWidth=2*ui;cc.stroke();label(bar+' m',12*ui,by-9*ui,'#f6f0d7');
 const risk=EW.routeRisk(activeRegion,points);$('map-info').textContent=(waypoints.length?'Plan: ':'Direktlinie: ')+Math.round(risk.length)+' m · Schlamm '+Math.round(risk.mud)+' m · Fels '+Math.round(risk.rock)+' m · Wald '+Math.round(risk.wood)+' m · bis '+Math.round(risk.grade)+'° Neigung (Schätzung)';
 $('map-undo').disabled=!waypoints.length;$('map-minus').disabled=zoom<=1;$('map-plus').disabled=zoom>=6;
}
function mapClient(e){const c=$('planning-map'),r=c.getBoundingClientRect();return [(e.clientX-r.left)/r.width*c.width,(e.clientY-r.top)/r.height*c.height]}
function mapEnd(e,cancel=false){
 const p=mapPointers.get(e.pointerId),tap=p&&!cancel&&mapPointers.size===1&&!mapGesture?.moved;
 mapPointers.delete(e.pointerId);
 if(tap){if(waypoints.length>=20){notice('Maximal 20 Wegpunkte.')}else{const c=$('planning-map');waypoints.push(mapWorld(...mapClient(e),c.width,c.height));rebuildGuide();drawMap();saveExpedition()}}
 if(!mapPointers.size)mapGesture=null;else if(mapGesture)mapGesture.moved=true
}

if(EW){
 $('reset').textContent='☰';$('reset').setAttribute('aria-label','Aufträge und Regionen');$('settings-new-route').textContent='Aufträge und Regionen';$('map-open').hidden=false;
 $('map-open').onclick=()=>{if(expeditionMode&&activeMission&&!S.finish)openMap();else openExpeditionBoard()};
 $('map-close').onclick=$('map-drive').onclick=()=>{$('map-dialog').hidden=true;paused=false;saveExpedition()};
 $('map-undo').onclick=()=>{waypoints.pop();rebuildGuide();drawMap();saveExpedition()};
 $('map-clear').onclick=()=>{planStart=[S.x,S.y];waypoints=[];rebuildGuide();drawMap();saveExpedition()};
 $('nav-arrow').onclick=()=>openMap();
 $('map-plus').onclick=()=>mapZoom(1.5);$('map-minus').onclick=()=>mapZoom(1/1.5);
 $('map-overview').onclick=()=>{mapCamera={x:250,y:250,zoom:1};drawMap()};
 $('map-jeep').onclick=()=>{mapCamera={x:S.x,y:S.y,zoom:3};mapClamp();drawMap()};
 const map=$('planning-map');
 map.addEventListener('pointerdown',e=>{if(e.button!==0)return;e.preventDefault();const p=mapClient(e);mapPointers.set(e.pointerId,{p,start:p});map.setPointerCapture(e.pointerId);
  if(mapPointers.size===1)mapGesture={moved:false};else mapGesture={moved:true};
 });
 map.addEventListener('pointermove',e=>{const p=mapPointers.get(e.pointerId);if(!p)return;const next=mapClient(e),old=p.p;const was=mapPointers.size;
  if(was===2){const other=[...mapPointers].find(([id])=>id!==e.pointerId)[1].p;const d0=Math.hypot(old[0]-other[0],old[1]-other[1]),d1=Math.hypot(next[0]-other[0],next[1]-other[1]);if(d0>3&&d1>3){const anchor=mapWorld((old[0]+other[0])/2,(old[1]+other[1])/2,map.width,map.height);
   mapCamera.zoom=clamp(mapCamera.zoom*d1/d0,1,6);
   const shift=mapWorld((next[0]+other[0])/2,(next[1]+other[1])/2,map.width,map.height);mapCamera.x+=anchor[0]-shift[0];mapCamera.y+=anchor[1]-shift[1];mapClamp();drawMap()}}
  else if(was===1){if(Math.hypot(next[0]-p.start[0],next[1]-p.start[1])>7*map.width/460)mapGesture.moved=true;
   if(mapGesture.moved){mapCamera.x-=(next[0]-old[0])*EW.SIZE/(map.width*mapCamera.zoom);mapCamera.y+=(next[1]-old[1])*EW.SIZE/(map.height*mapCamera.zoom);mapClamp();drawMap()}}
  p.p=next;
 });
 map.addEventListener('pointerup',e=>mapEnd(e));map.addEventListener('pointercancel',e=>mapEnd(e,true));map.addEventListener('lostpointercapture',e=>mapEnd(e,true));map.addEventListener('wheel',e=>{e.preventDefault();mapZoom(Math.exp(-e.deltaY*.002))},{passive:false});
 $('exp-resume').onclick=()=>{if(!profile.active)return;if(expeditionMode&&activeMission?.id===profile.active.id&&!S.finish){$('expedition-dialog').hidden=true;paused=false}else startExpedition(profile.active.id,true)};
 $('exp-abort').onclick=()=>{if(!profile.active)return;saveExpedition();profile.active=null;activeMission=null;activeRegion=null;expeditionMode=false;guide=[];guideRevision++;terrainCache.clear();persistProfile();reset();paused=true;renderExpeditionBoard()};
 $('exp-repair').onclick=()=>{if(profile.active)return;const price=repairPrice();if(price&&(profile.credits>=price||criticalHealth())){profile.credits-=price;for(const k in profile.health)profile.health[k]=0;persistProfile();renderExpeditionBoard()}};
 $('exp-training').onclick=()=>{if(profile.active)return;expeditionMode=false;activeMission=null;activeRegion=null;guide=[];guideRevision++;terrainCache.clear();$('expedition-dialog').hidden=true;$('map-open').hidden=false;$('new-route').textContent='Zu den Aufträgen';$('again').hidden=false;reset();paused=false;physicsFault=false};
 document.addEventListener('visibilitychange',()=>{if(document.hidden)saveExpedition()});window.addEventListener('pagehide',saveExpedition);
 if(profile.active){startExpedition(profile.active.id,true)}else openExpeditionBoard();
}
try{if(!EW&&!localStorage.getItem('rubiconHelpSeen')){$('dialog').hidden=false;paused=true}}catch(e){}
$('monitor-toggle').textContent=S.monitor==='route'?'Profil':S.monitor==='grip'?'Route':'Traktion';S.wheels=sampleWheels().ws;S.z=sampleWheels().z;cameraAngle=-2.06;setView(S.view);setZoom(prefs.zoom);syncPrefs();updateUI();resumeLoop();
