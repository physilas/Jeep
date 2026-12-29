'use strict';
const VERSION='0.1.1', $=id=>document.getElementById(id), clamp=(n,a,b)=>Math.max(a,Math.min(b,n)), mix=(a,b,t)=>a+(b-a)*t, rad=Math.PI/180;
const canvas=$('scene'),ctx=canvas.getContext('2d',{alpha:false}),mc=$('monitor'),mctx=mc.getContext('2d'),keys={left:false,right:false,gas:false,brake:false};
const wheelPos=[[1.49,-.86],[1.49,.86],[-1.49,-.86],[-1.49,.86]];
const R=.415,M=2200,G=9.81,FINISH=72;
const gates=[{x:49.0,y:1.4},{x:58.0,y:-1.4},{x:67.0,y:1.4}], GATE_CLEARANCE=1.05, GATE_HALF=2.02;
const prefs={steering:'arrows',throttle:'slider'};
try{const saved=JSON.parse(localStorage.getItem('rubiconControls')||'{}');if(['arrows','wheel'].includes(saved.steering))prefs.steering=saved.steering;if(['slider','button'].includes(saved.throttle))prefs.throttle=saved.throttle}catch(e){}
const input={gas:0,wheel:0,gasPointer:null,wheelPointer:null,wheelOrigin:0,wheelStart:0};
const S={x:1.9,y:0,yaw:0,velocity:0,pitch:0,roll:0,z:.9,gas:0,steer:0,drive:'2H',rear:false,front:false,sway:false,direction:1,view:0,monitor:'grip',wheels:[],elapsed:0,finish:false,started:false,travel:0,maxProgress:0,rotation:0,bind:0,wear:0,gateIndex:0,gateMisses:0,slalomEntered:false,actualSteer:0,lateral:0,sideLoad:0};
let width=1,height=1,dpr=1,cameraAngle=0,noticeTimer, paused=false, last=performance.now(), uiLast=0, camX=1.9,camY=0,camZ=0, motorAudio=null;
const g=(x,c,w)=>Math.exp(-(((x-c)/w)**2)), sm=(a,b,x)=>{let t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)};
function terrain(x,y){
 let h=.045*Math.sin(x*.65)*Math.sin(y*1.1);
 // Diagonal ruts and a transverse rock ledge.
 h+=1.02*g(x-(y*.95),10.5,1.50)*g(y,-.85,1.1);
 h+=1.02*g(x+(y*.85),12.8,1.55)*g(y,.85,1.05);
 h+=1.25*sm(7.5,13.4,x)-1.25*sm(13.8,16,x);
 h-=.53*g(x,11.3,1.5)*g(y,.82,.62);
 h-=.53*g(x,13.2,1.5)*g(y,-.8,.65);
 h+=.56*sm(15.7,16.9,x)-.56*sm(19,22,x);
 h+=.34*g(x,17.4,.8)*g(y,1.6,1);
 h+=.17*Math.sin(x*3.1)*g(x,19,3)*Math.cos(y*2);
 // Deep ruts through a soft, muddy bowl.
 h-=.23*g(x,27,3.8);h-=.25*g(x,27,3.2)*(g(y,-.88,.42)+g(y,.88,.42));
 // Cross slope, steep climb and descent.
 h+=clamp(y,-2,2)*.22*g(x,35,3.1);
 h+=1.35*sm(36,41,x)-1.35*sm(42,47,x);
 h+=.13*Math.sin(x*2.7+y*2.8)*g(x,39.5,3);
 // Soft shoulders keep the defined driving corridor visible.
 h+=.16*sm(3.1,5,Math.abs(y))+.25*Math.sin(x*.34+y*.8)*sm(3.1,5.8,Math.abs(y));
 return h;
}
function surface(x,y){if((x<6.9||x>=47)&&Math.abs(y)<3.7)return 'road';if(x>23&&x<31.8&&Math.abs(y)<2.1)return 'mud';if(x>7.5&&x<22||x>36&&x<43)return 'rock';return 'dirt'}
function mu(x,y){const t=surface(x,y);return t==='mud'?.37:t==='rock'?.78:t==='road'?.92:.67}
// +Y is the vehicle's left when heading along +X.
const firmness=t=>t==='road'?1:t==='rock'?.40:t==='dirt'?.25:.035;
function coordinates(px,py){const c=Math.cos(S.yaw),s=Math.sin(S.yaw);return [S.x+c*px-s*py,S.y+s*px+c*py]}
function sampleWheels(){
 const ws=wheelPos.map(([a,b])=>{const [x,y]=coordinates(a,b);return {a,b,x,y,h:terrain(x,y),mu:mu(x,y)}});
 const f=(ws[0].h+ws[1].h)/2,r=(ws[2].h+ws[3].h)/2,l=(ws[0].h+ws[2].h)/2,rr=(ws[1].h+ws[3].h)/2;
 const mid=(f+r)/2, p=Math.atan2(f-r,2.98), roll=Math.atan2(rr-l,1.72), travel=S.sway?.37:.22;
 let total=0;
 // Approximate lateral load transfer: positive lateral acceleration unloads the left wheels.
 const lateralTransfer=clamp((S.lateral/G+Math.sin(roll)*.24)*(S.sway?1.12:.72),-.62,.62);
 for(const w of ws){const plane=mid+w.a*Math.tan(p)+w.b*Math.tan(roll); const def=w.h-plane;w.air=def< -travel;w.load=w.air?0:Math.max(.05,(1+def/(travel*.78))*(1-Math.sign(w.b)*lateralTransfer));w.centerZ=Math.max(w.h+R,plane-travel+R);w.def=def;total+=w.load}
 const normal=M*G*Math.cos(p)*Math.cos(roll);
 for(const w of ws){w.N=normal*w.load/Math.max(.01,total);w.capacity=w.N*w.mu;w.slip=0}
 return {ws,p,roll,z:mid+R+.36};
}
function reset(){
 releaseControls();
 Object.assign(S,{x:1.9,y:0,yaw:0,velocity:0,pitch:0,roll:0,z:.8,gas:0,steer:0,drive:'2H',rear:false,front:false,sway:false,direction:1,elapsed:0,finish:false,started:false,travel:0,maxProgress:0,rotation:0,bind:0,wear:0,gateIndex:0,gateMisses:0,slalomEntered:false,actualSteer:0,lateral:0,sideLoad:0});
 camX=S.x;camY=0;camZ=0;cameraAngle=-2.06;S.wheels=sampleWheels().ws;$('finish').hidden=true;updateUI();notice('Parcours neu gestartet');
}
function step(dt){
 if(S.finish)return;
 const oldX=S.x,oldY=S.y,wdata=sampleWheels(),ws=wdata.ws,ground=surface(S.x,S.y);
 const hard=firmness(ground),speed=Math.abs(S.velocity), braking=keys.brake;
 // A spring-loaded accelerator controls torque only. Liftoff is not braking.
 if(braking){input.gas=0;S.gas=0;}
 else if(prefs.throttle==='slider'&&!keys.gas){S.gas=input.gas;}
 else if(keys.gas){S.gas=clamp(S.gas+dt*1.35,0,1)}
 else S.gas=0;
 const target=(keys.left?1:0)-(keys.right?1:0)+(prefs.steering==='wheel'?input.wheel:0);
 S.steer=mix(S.steer,clamp(target,-1,1),clamp(dt*9,0,1));
 if(Math.abs(S.steer)<.004)S.steer=0;
 // A part-time transfer case has no centre differential. On high-grip turns, front/
 // rear and left/right wheel speed differences must be absorbed by tire scrub or wind-up.
 const turn=Math.abs(Math.tan(.50*S.steer))/Math.tan(.50);
 const constraint=(S.drive!=='2H'?.32:0)+(S.rear?.44:0)+(S.front?.74:0);
 const mismatch=hard*turn*constraint;
 if(speed>.04){S.bind=clamp(S.bind+dt*(speed*.23*mismatch-(.12+.65*(1-hard)+(!constraint?1.15:0))*S.bind),0,1)}
 else S.bind=clamp(S.bind-dt*(!constraint?.64:.06)*S.bind,0,1);
 // A genuine trade-off: locked axles resist turning and scrub the tires; sustained
 // high wind-up wears the driveline. Low range alone does not incur artificial damage.
 const steeringAuthority=1/(1+hard*((S.drive!=='2H'?.20:0)+(S.rear?.35:0)+(S.front?1.55:0))+.38*S.bind+(S.front?.16:0));
 S.actualSteer=.50*S.steer*steeringAuthority;
 S.lateral=S.velocity*S.velocity/2.98*Math.tan(S.actualSteer);
 const rollBias=clamp(-Math.atan2(S.lateral,G)*(S.sway?.70:.24)+wdata.roll*(S.sway?.18:.04),-.26,.26);
 S.sideLoad=clamp(Math.abs(wdata.roll+rollBias)/(.58),0,1);
 S.pitch=mix(S.pitch,wdata.p,clamp(dt*7,0,1));S.roll=mix(S.roll,wdata.roll+rollBias,clamp(dt*7,0,1));S.z=mix(S.z,wdata.z,clamp(dt*10,0,1));
 let axle=(i,locked)=>locked?ws[i].capacity+ws[i+1].capacity:2*Math.min(ws[i].capacity,ws[i+1].capacity);
 const rear=axle(2,S.rear), front=axle(0,S.front), cap=rear+(S.drive==='2H'?0:front);
 const maxV=S.drive==='4L'?3.4:S.drive==='4H'?6.9:7.8;
 const torqueForce=(S.drive==='4L'?27000: S.drive==='4H'?11000:9000)*S.gas*Math.max(.13,1-speed/maxV)*(1-.28*S.wear);
 const force=Math.min(torqueForce,cap);
 const basicResistance=(ground==='mud'?.105:ground==='road'?.018:.032)*M*G;
 const scrubForce=speed>.035?M*G*(.14*mismatch+.12*S.bind*hard):0;
 const resistance=basicResistance+scrubForce;
 // Engine drag is stronger in low range, but releasing the accelerator neither
 // engages the service brakes nor freezes the car on a slope.
 const engineBrake=(1-S.gas)*(S.drive==='4L'?850:240)*clamp(speed/.8,0,1);
 const grade=M*G*Math.sin(wdata.p);
 const net=S.direction*force-grade;
 let a;
 if(speed>.035)a=(net-Math.sign(S.velocity)*(resistance+engineBrake)-S.velocity*(S.drive==='4L'?420:205))/M;
 else if(Math.abs(net)<=basicResistance){a=0;S.velocity=0}
 else a=(net-Math.sign(net)*basicResistance)/M;
 if(braking){
  // Separate, strong service brake; can hold the stopped vehicle on a slope.
  S.velocity*=Math.exp(-dt*13);if(Math.abs(S.velocity)<.09)S.velocity=0;
 }else{
  let next=clamp(S.velocity+a*dt,-maxV*1.1,maxV*1.1);
  if(S.velocity*next<0&&Math.abs(net)<=resistance+engineBrake)next=0;
  S.velocity=next;
 }
 S.yaw+=S.velocity/2.98*Math.tan(S.actualSteer)*dt;
 S.x+=Math.cos(S.yaw)*S.velocity*dt;S.y+=Math.sin(S.yaw)*S.velocity*dt;
 if(Math.abs(S.y)>4.2){S.y=clamp(S.y,-4.2,4.2);S.velocity*=.70}
 if(S.x<-.5){S.x=-.5;S.velocity=0}
 if(S.x>78){S.x=78;S.velocity=0}
 const travelled=Math.hypot(S.x-oldX,S.y-oldY);
 // Only loaded driveline motion produces irreversible condition loss, never idling.
 S.wear=clamp(S.wear+travelled*hard*Math.max(0,S.bind-.24)*(.006+.005*(S.front?1:0)),0,1);
 if(Math.abs(S.velocity)>.05||S.gas>.05) S.started=true;
 if(S.started)S.elapsed+=dt;
 S.travel+=travelled;S.rotation+=S.velocity*dt/R;
 for(let i=0;i<4;i++){const w=ws[i],driven=i>=2||S.drive!=='2H';const avail=i<2?front:rear; const req=torqueForce/(S.drive==='2H'?1:2);
 w.slip=driven&&S.gas>.12?clamp((req-avail)/Math.max(800,req),0,1)*(w.air?1:w.load<.5?1:.75):0;}
 S.wheels=ws;S.maxProgress=Math.max(S.maxProgress,S.x);
 const gate=gates[S.gateIndex];
 if(gate&&oldX<gate.x&&S.x>=gate.x){
   const t=(gate.x-oldX)/Math.max(.0001,S.x-oldX),crossY=mix(oldY,S.y,t);
   if(Math.abs(crossY-gate.y)<=GATE_CLEARANCE){S.gateIndex++;notice('Slalomtor '+S.gateIndex+' / '+gates.length+' geschafft')}
   else{S.gateMisses++;notice('Tor verfehlt – vor das Tor zurücksetzen.')}
 }
 if(!S.slalomEntered&&S.x>=46){S.slalomEntered=true;S.monitor='route';$('monitor-toggle').textContent='Traktion';notice('Hartboden-Slalom: Tore nacheinander durchfahren.')}
 if(S.x>=FINISH&&S.gateIndex===gates.length&&!S.finish){
  S.finish=true;paused=true;releaseControls();let best=null;
  try{best=Number(localStorage.getItem('rubiconBest011'))||null;if(!best||S.elapsed<best)localStorage.setItem('rubiconBest011',S.elapsed)}catch(e){}
  $('result').textContent='Strecke: '+Math.round(S.travel)+' m · Fahrzeit: '+Math.round(S.elapsed)+' s · Antrieb: '+Math.round((1-S.wear)*100)+'% Zustand'+(best?' · Bestzeit: '+Math.round(best)+' s':'');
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
function box(x1,x2,y1,y2,z1,z2,col,transform=v=>v,edges=false){const pts=[[x1,y1,z1],[x2,y1,z1],[x2,y2,z1],[x1,y2,z1],[x1,y1,z2],[x2,y1,z2],[x2,y2,z2],[x1,y2,z2]].map(transform);for(const f of boxFaces)poly(f.map(i=>pts[i]),col,edges)}
function cylinder(center,length,radius,axis,color,wheel=false,steer=0,rotation=0){const n=wheel?18:12;let a=[],b=[];const cos=Math.cos(steer),sin=Math.sin(steer);function tr(v){let [x,y,z]=v; if(axis==='x')[x,y]=[y,x]; const qx=cos*x-sin*y,qy=sin*x+cos*y;return [center[0]+qx,center[1]+qy,center[2]+z]}
 for(let i=0;i<n;i++){let t=i*2*Math.PI/n+rotation; a.push(tr([radius*Math.cos(t),-length/2,radius*Math.sin(t)]));b.push(tr([radius*Math.cos(t),length/2,radius*Math.sin(t)]))}
 for(let i=0;i<n;i++)poly([a[i],a[(i+1)%n],b[(i+1)%n],b[i]],wheel&&i%2===0?'#39403e':color,true);
 poly(a,color,false);poly(b,color,false);
 if(wheel){for(const side of [-1,1]){const cy=side*(length/2+.006);const ring=(r,off=0)=>Array.from({length:n},(_,i)=>tr([r*Math.cos(i*2*Math.PI/n),cy+side*off,r*Math.sin(i*2*Math.PI/n)]));poly(ring(radius*.61),'#929c9b',true);poly(ring(radius*.49,.01),'#303d3f',false);for(let i=0;i<6;i++){let t=i*Math.PI/3+rotation; const pts=[[.16,t-.11],[radius*.55,t-.08],[radius*.55,t+.08],[.16,t+.11]].map(([r,v])=>tr([r*Math.cos(v),cy+side*.014,r*Math.sin(v)]));poly(pts,'#c7cecb',false)} poly(ring(radius*.19,.02),'#a0a9a8',true)}}
}
const terrainColors={dirt:'#aa9678',rock:'#b0a694',mud:'#786e58',road:'#8f9790'};
function terrainMesh(){const step=.78,x0=Math.max(-7,Math.floor((S.x-13)/step)*step),x1=Math.min(86,S.x+23);
 for(let x=x0;x<x1;x+=step)for(let y=-6.24;y<6.24;y+=step){const pts=[[x,y,terrain(x,y)],[x+step,y,terrain(x+step,y)],[x+step,y+step,terrain(x+step,y+step)],[x,y+step,terrain(x,y+step)]];const type=surface(x+step/2,y+step/2);let col=terrainColors[type];if(Math.abs(y)>3) col='#8f9982';else if(type==='dirt'&&Math.abs(y)<2)col='#bdad8e';
 const noise=(Math.sin(x*10.31+y*9.53)+Math.sin(x*4.5-y*8.1))*.025;poly([pts[0],pts[1],pts[2]],col,false);poly([pts[0],pts[2],pts[3]],col,false);
 }
 // markers, roadside rocks and shrubs, distributed deterministically.
 for(let k=0;k<43;k++){const x=k*1.85+1,side=k%2?-1:1,y=side*(3.25+.35*Math.sin(k*2.1));if(Math.abs(x-S.x)>22)continue;const z=terrain(x,y),r=.3+.3*(.5+.5*Math.sin(k*8.25));const p=[[x-r,y-r,z],[x+r,y-r*.6,z+.02],[x+r*.7,y+r,z],[x-r*.5,y+r,z],[x-r*.15,y+.06,z+r*.75]];for(let i=0;i<4;i++)poly([p[i],p[(i+1)%4],p[4]],'#8b8b7b',true)}
 // course endpoints and roadside directional stakes.
 for(const x of [6,14,23,32,39,47,FINISH])for(const y of [-2.7,2.7]){if(Math.abs(x-S.x)>25)continue;let z=terrain(x,y);box(x-.045,x+.045,y-.045,y+.045,z,z+.72,'#e1ddc2');box(x-.08,x+.08,y-.08,y+.08,z+.55,z+.72,x===FINISH?'#3d795c':'#d0a353')}
 // Slalom markings: low flexible posts, no invisible walls. Coloured stripes mark the gate.
 for(let i=0;i<gates.length;i++){const gate=gates[i],x=gate.x;if(Math.abs(x-S.x)>25)continue;
 const gateColor=i<S.gateIndex?'#81ba85':i===S.gateIndex?'#e7b45b':'#bcbdb3';
 for(let j=0;j<9;j++){let y=gate.y-GATE_HALF+j*GATE_HALF*2/9,y2=y+GATE_HALF*2/9;
 poly([[x-.10,y,terrain(x-.10,y)+.027],[x+.10,y,terrain(x+.10,y)+.027],[x+.10,y2,terrain(x+.10,y2)+.027],[x-.10,y2,terrain(x-.10,y2)+.027]],j%2?gateColor:'#e8e8d8',false,false)}
 for(const y of [gate.y-GATE_HALF,gate.y+GATE_HALF]){let z=terrain(x,y);box(x-.07,x+.07,y-.07,y+.07,z,z+.88,gateColor);box(x-.15,x+.15,y-.15,y+.15,z+.62,z+.80,'#f1ecdb',true)}
 }
 if(Math.abs(FINISH-S.x)<25){let x=FINISH;for(let i=0;i<12;i++){let y=-2.4+i*.4,z=terrain(x,y);poly([[x-.10,y,z+.035],[x+.17,y,z+.035],[x+.17,y+.4,z+.035],[x-.10,y+.4,z+.035]],i%2?'#383f3d':'#e9eadb',false,false)}}
}
function carTransform(v){let [x,y,z]=v;const p=S.pitch,r=S.roll;const zr=z*Math.cos(r)+y*Math.sin(r),yr=y*Math.cos(r)-z*Math.sin(r),xx=x*Math.cos(p)-zr*Math.sin(p),zz=x*Math.sin(p)+zr*Math.cos(p);const c=Math.cos(S.yaw),s=Math.sin(S.yaw);return [S.x+xx*c-yr*s,S.y+xx*s+yr*c,S.z+zz]}
function vehicle(){
 const white='#e9edeb',white2='#f5f7f2',dark='#293332',glass='#43565b',window='#536d76',trim='#252e2f';
 const B=(x1,x2,y1,y2,z1,z2,c,e=false)=>box(x1,x2,y1,y2,z1,z2,c,carTransform,e);
 const P=(p,c,e=true)=>poly(p.map(carTransform),c,e);
 // chassis, body, hood and passenger compartment.
 B(-2.16,2.05,-.76,.76,-.24,.13,'#333b38');
 B(-2.14,2.10,-.91,.91,.01,.58,white,true);
 B(.63,2.05,-.87,.87,.57,.73,white2,true);
 B(-2.04,.67,-.88,.88,.56,.63,white2);
 B(-2.03,.59,-.84,.84,.64,1.12,dark,true);
 B(-2.09,.61,-.87,.87,1.12,1.23,'#242c2f',true);
 // sloping windscreen and side glazing
 P([[.60,-.79,.65],[.60,.79,.65],[.36,.79,1.14],[.36,-.79,1.14]],window,true);
 for(const sy of [-1,1]){const y=sy*.892,yg=sy*.855;for(const seg of [[-1.91,-1.34],[-1.25,-.53],[-.44,.36]]){
 P([[seg[0],yg,.70],[seg[1],yg,.70],[seg[1],yg,1.08],[seg[0],yg,1.08]],glass,true);
 P([[seg[0]+.045,yg+sy*.003,.75],[seg[1]-.045,yg+sy*.003,.75],[seg[1]-.045,yg+sy*.003,1.03],[seg[0]+.045,yg+sy*.003,1.03]],window,false)}
 for(const seg of [[-1.32,-.52],[-.50,.50]]){
 P([[seg[0],y,.07],[seg[1],y,.07],[seg[1],y,.57],[seg[0],y,.57]],white,true);B(seg[0]+.13,seg[0]+.29,y-.012,y+.012,.46,.49,trim)}
 B(-1.28,.97,sy<0?-1.005:.88,sy<0?-.88:1.005,-.05,.03,trim);
 B(.45,.63,sy<0?-1.13:.88,sy<0?-.88:1.13,.77,.88,dark,true);
 // Fender tops and flares over each wheel
 for(const x of [-1.49,1.49]){B(x-.48,x+.48,sy<0?-1.08:.81,sy<0?-.81:1.08,.32,.44,trim,true);B(x-.53,x-.38,sy<0?-1.06:.86,sy<0?-.86:1.06,.02,.37,trim);B(x+.38,x+.53,sy<0?-1.06:.86,sy<0?-.86:1.06,.02,.37,trim)}

 }
 // front grille, seven slots, headlights, bumpers
 B(2.10,2.16,-.81,.81,.13,.69,white2,true);
 for(let i=0;i<7;i++){let y=(i-3)*.125;B(2.163,2.178,y-.042,y+.042,.24,.63,trim,true)}
 for(const y of [-.67,.67]){const c=carTransform([2.18,y,.48]);cylinder(c,.045,.147,'x','#dce9e7',false,S.yaw);B(2.15,2.19,y-.11,y+.11,.12,.19,'#d7aa68')}
 B(2.04,2.30,-.99,.99,-.06,.13,dark,true);
 B(-2.30,-2.06,-.95,.95,-.06,.13,dark,true);
 B(-2.17,-2.05,-.75,.75,.66,1.08,glass,true);
 for(const y of [-.78,.78])B(-2.18,-2.147,y-.09,y+.09,.26,.49,'#ac4340',true);
 // live axle housings; visible cylinders and four wheels follow independent contacts
 for(const axle of [0,2]){const a=S.wheels[axle],b=S.wheels[axle+1];if(a&&b){const c=[(a.x+b.x)/2,(a.y+b.y)/2,(a.centerZ+b.centerZ)/2];cylinder(c,1.69,.062,'y','#3a4541',false,S.yaw);box(c[0]-.13,c[0]+.13,c[1]-.13,c[1]+.13,c[2]-.1,c[2]+.1,'#515a55')}}
 for(let i=0;i<4;i++){const w=S.wheels[i];if(!w)continue;cylinder([w.x,w.y,w.centerZ],.28,R,'y','#202b2b',true,S.yaw+(i<2?S.actualSteer:0),S.rotation)}
 cylinder(carTransform([-2.28,0,.62]),.27,R*.99,'x','#26302f',true,S.yaw,0);
}
function background(){const grd=ctx.createLinearGradient(0,0,0,height);grd.addColorStop(0,'#9fb5bb');grd.addColorStop(.55,'#dfe0c9');grd.addColorStop(1,'#8f9986');ctx.fillStyle=grd;ctx.fillRect(0,0,width,height);
 // subtle distant ridge silhouette
 ctx.fillStyle='#84978f';ctx.beginPath();ctx.moveTo(0,height*.31);for(let i=0;i<=12;i++){const x=i*width/12;ctx.lineTo(x,height*(.20+.075*Math.sin(i*1.55+1)+.035*Math.cos(i*2.4)))}ctx.lineTo(width,height*.64);ctx.lineTo(0,height*.64);ctx.fill();
 ctx.fillStyle='#a5af99';ctx.beginPath();ctx.moveTo(0,height*.39);for(let i=0;i<=15;i++)ctx.lineTo(i*width/15,height*(.33+.045*Math.sin(i*1.3+2)+.025*Math.cos(i*2.7)));ctx.lineTo(width,height*.68);ctx.lineTo(0,height*.68);ctx.fill();
}
function render(){
 camX=mix(camX,S.x,.13);camY=mix(camY,S.y,.13);camZ=mix(camZ,terrain(S.x,S.y),.1);
 let desired=S.view===0?-.97:S.view===1?-Math.PI/2+.03:-.16; // camera angle relative to vehicle: side/back, chase, side
 const goal= S.yaw + (S.view===1?Math.PI: S.view===2?-Math.PI/2:-2.06);
 const diff=Math.atan2(Math.sin(goal-cameraAngle),Math.cos(goal-cameraAngle));cameraAngle+=diff*.095;
 let elevation=S.view===1?.88:S.view===2?.42:.62;const c=Math.cos(cameraAngle),s=Math.sin(cameraAngle),h=Math.cos(elevation),v=Math.sin(elevation);
 cam.toward=[c*h,s*h,v];cam.right=[-s,c,0];cam.up=[-c*v,-s*v,h];
 cam.target=[camX+Math.cos(S.yaw)*1.8,camY+Math.sin(S.yaw)*1.8,camZ+.25];cam.scale=Math.min(width/15,height/7.7)*(S.view===1?.91:1.07);
 background();faces=[];terrainMesh();
 // shadow follows terrain beneath vehicle
 const shadow=[];for(let i=0;i<20;i++){const t=i*2*Math.PI/20,[x,y]=coordinates(2.2*Math.cos(t),.95*Math.sin(t));shadow.push([x,y,terrain(x,y)+.017])}poly(shadow,'#777765',false,false);
 vehicle();faces.sort((a,b)=>a.depth-b.depth);
 for(const f of faces){ctx.beginPath();ctx.moveTo(f.p[0][0],f.p[0][1]);for(let i=1;i<f.p.length;i++)ctx.lineTo(f.p[i][0],f.p[i][1]);ctx.closePath();ctx.fillStyle=f.c;ctx.fill();ctx.strokeStyle=f.stroke?'rgba(26,35,33,.25)':f.c;ctx.lineWidth=f.stroke?.65:.65;ctx.stroke()}
 // small, projected hood lettering on the visible side of the body
 const side=Math.sin(cameraAngle-S.yaw)>0?1:-1;const a=project(carTransform([.78,side*.925,.62])),b=project(carTransform([1.98,side*.925,.62]));let angle=Math.atan2(b[1]-a[1],b[0]-a[0]);ctx.save();ctx.translate((a[0]+b[0])/2,(a[1]+b[1])/2);if(angle>Math.PI/2||angle<-Math.PI/2)angle+=Math.PI;ctx.rotate(angle);ctx.font='800 '+Math.max(4,cam.scale*.094)+'px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#874c45';ctx.fillText('RUBICON',0,0);ctx.restore();
}
function monitor(){const c=mctx,W=mc.width,H=mc.height;c.clearRect(0,0,W,H);c.font='15px system-ui';c.textAlign='center';
 if(S.monitor==='grip'){
  c.strokeStyle='#596e61';c.lineWidth=2;c.fillStyle='#35463e';c.beginPath();c.roundRect(86,12,78,139,15);c.fill();c.stroke();
  c.fillStyle='#9cb1a3';c.beginPath();c.moveTo(125,3);c.lineTo(115,11);c.lineTo(135,11);c.closePath();c.fill();
  c.fillStyle='#52675b';c.fillRect(102,34,46,87);c.strokeStyle='#788d79';c.lineWidth=4;c.beginPath();c.moveTo(125,35);c.lineTo(125,129);c.stroke();
  [[40,S.front],[121,S.rear]].forEach(([y,locked])=>{c.strokeStyle=locked?'#d4e4ae':'#869888';c.lineWidth=locked?6:3;c.beginPath();c.moveTo(60,y);c.lineTo(190,y);c.stroke();if(locked){c.fillStyle='#d4e4ae';c.fillRect(119,y-6,12,12)}});
  for(let i=0;i<4;i++){let w=S.wheels[i],x=i%2===0?173:49,y=i<2?23:104;let color=!w||w.air?'#647678':w.slip>.16?'#e7a25b':'#a3c78c';c.fillStyle=color;c.beginPath();c.roundRect(x,y,28,34,6);c.fill();c.fillStyle='#192623';let load=w?Math.round(w.N/1000*10)/10:0;c.fillText(w&&w.air?'frei':load.toFixed(1),x+14,y+23);c.fillStyle='#b9c9b9';c.font='12px system-ui';c.fillText(i<2?(i%2?'VL':'VR'):(i%2?'HL':'HR'),x+14,y-4);c.font='15px system-ui'}
  c.fillStyle='#aebdad';c.font='11px system-ui';c.fillText('Radlast in kN',125,160);
 }else{
 const scale=15,cx=W/2,cy=H-24;c.fillStyle='#49574b';c.fillRect(0,0,W,H);
 const toWorld=(long,lat)=>[S.x+Math.cos(S.yaw)*long-Math.sin(S.yaw)*lat,S.y+Math.sin(S.yaw)*long+Math.cos(S.yaw)*lat];
 for(let l=-1;l<10;l+=.5)for(let a=-8;a<8;a+=.5){let [x,y]=toWorld(l,a);let h=terrain(x,y);let typ=surface(x,y);c.fillStyle=shade(typ==='mud'?'#77705c':typ==='rock'?'#a29b86':typ==='road'?'#8f9790':'#b8aa89',.91+clamp(h,-.7,1.5)*.12);if(Math.abs(y)>3.1)c.fillStyle='#657662';c.fillRect(cx-(a+.5)*scale,cy-l*scale,8,8)}
 // Overlay the same gates in the forward, vehicle-relative view.
 const mpos=(x,y)=>{const dx=x-S.x,dy=y-S.y;return [cx-(-Math.sin(S.yaw)*dx+Math.cos(S.yaw)*dy)*scale,cy-(Math.cos(S.yaw)*dx+Math.sin(S.yaw)*dy)*scale]};
 for(let i=0;i<gates.length;i++){const gate=gates[i],a=mpos(gate.x,gate.y-GATE_HALF),b=mpos(gate.x,gate.y+GATE_HALF);c.strokeStyle=i<S.gateIndex?'#81ba85':i===S.gateIndex?'#f0c46d':'#bfc4b9';c.lineWidth=3;c.beginPath();c.moveTo(...a);c.lineTo(...b);c.stroke();for(const p of [a,b]){c.fillStyle=c.strokeStyle;c.fillRect(p[0]-3,p[1]-3,6,6)}}
 c.strokeStyle='#e7e8d2';c.lineWidth=1;c.setLineDash([6,5]);for(const y of [-.86,.86]){c.beginPath();c.moveTo(cx+y*scale,cy);c.lineTo(cx+y*scale-(S.steer*32),15);c.stroke()}c.setLineDash([]);
 c.fillStyle='#e9eee1';c.beginPath();c.roundRect(cx-14,cy-14,28,40,4);c.fill();c.fillStyle='#38453f';c.fillRect(cx-10,cy-7,20,20);c.fillStyle='#f0f3db';c.beginPath();c.moveTo(cx,cy-32);c.lineTo(cx-7,cy-20);c.lineTo(cx+7,cy-20);c.closePath();c.fill();
 }
}
function resize(){const r=canvas.getBoundingClientRect();width=Math.max(1,r.width);height=Math.max(1,r.height);dpr=Math.min(devicePixelRatio||1,1.4);canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);ctx.setTransform(dpr,0,0,dpr,0,0)}
window.addEventListener('resize',resize);new ResizeObserver(resize).observe(canvas);resize();
function notice(msg){$('notice').textContent=msg;$('notice').hidden=false;clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>$('notice').hidden=true,2600)}
function updateUI(){
 $('speed').textContent=Math.round(Math.abs(S.velocity)*3.6);$('gear').textContent=S.direction===1?'D':'R';$('hud-drive').textContent=S.drive;$('pitch').textContent=(S.pitch/rad).toFixed(0)+'°';const throttlePercent=Math.round(S.gas*100);$('gas-percent').textContent=throttlePercent+'%';$('slider-percent').textContent=throttlePercent+'%';$('throttle-fill').style.width=throttlePercent+'%';
 $('gas-rail-fill').style.width=(input.gas*100)+'%';$('gas-thumb').style.left='calc('+input.gas*100+'% + '+(12-24*input.gas)+'px)';$('gas-track').setAttribute('aria-valuenow',String(Math.round(input.gas*100)));
 $('wheel-circle').style.transform='rotate('+(-S.steer*120)+'deg)';$('wheel-control').setAttribute('aria-valuenow',String(Math.round(-S.steer*100)));
 $('condition').textContent=Math.round((1-S.wear)*100)+'%';$('condition').style.color=S.wear>.2?'#eea673':'#e0e9c9';
 const stress=Math.round(S.bind*100);$('stress-fill').style.width=stress+'%';$('stress-fill').style.background=stress>65?'#d3664d':stress>25?'#e1ac68':'#a4bf89';$('stress-text').textContent=stress>4?'Verspannung '+stress+'%':'Keine Verspannung';
 $('distance').textContent=Math.max(0,Math.round(S.x))+' / '+FINISH+' m';$('progress').style.width=clamp(S.maxProgress/FINISH*100,0,100)+'%';$('reverse').textContent=S.direction===1?'D':'R';
 document.querySelectorAll('[data-drive]').forEach(b=>b.classList.toggle('selected',b.dataset.drive===S.drive));
 $('drive-info').textContent=S.drive==='2H'?'Hinterrad':S.drive==='4H'?'Allrad':'Untersetzung';
 for(const [id,key] of [['rear','rear'],['front','front'],['sway','sway']]){$(id).classList.toggle('selected',S[key]);$(id).querySelector('span').textContent=S[key]?'●':'○';$(id).setAttribute('aria-pressed',String(S[key]))}
 $('front').disabled=!S.rear||S.drive!=='4L';$('rear').disabled=S.drive!=='4L';$('sway').disabled=S.drive==='2H';
 const x=S.x; let stage=x<7?'Anfahrt':x<15?'Verschränkung':x<23?'Felsstufe':x<32?'Schlamm':x<38?'Seitenhang':x<47?'Steigung':S.gateIndex<gates.length?'Slalom '+S.gateIndex+'/'+gates.length:'Ziel';
 $('stage').textContent=stage;
 let w=S.wheels,air=w.some(v=>v.air),slip=w.some(v=>v.slip>.2);
 const nextGate=gates[S.gateIndex],firm=surface(x,S.y)==='road';
 $('hint').textContent=nextGate&&x>nextGate.x+.7?'Tor '+(S.gateIndex+1)+' verfehlt – vor das Tor zurücksetzen.':
 S.bind>.35?'Verspannung! Sperren lösen und auf festem Boden 2H wählen.':
 air&&!S.rear&&x<47?'Rad entlastet. 4L wählen, HA-Sperre testen.':
 S.sway&&S.sideLoad>.44?'Stabilisator verbinden: starke Seitenneigung.':
 slip?'Schlupf – weniger Gas oder eine andere Fahrlinie.':
 firm&&S.drive!=='2H'?'Fester Boden: 2H, Sperren aus, Stabi verbinden.':
 x<7?'Fahre geradeaus zum Verschränkungshindernis.':
 x<15?'Verschränkung: Radlasten und Sperren beobachten.':
 x<23?'Felsstufe: Untersetzung und dosiertes Gas.':
 x<32?'Schlamm: Schlupf kontrollieren.':
 x<38?'Seitenhang: Linie halten.':
 x<47?'Steigung: langsam und kontrolliert klettern.':
 nextGate?'Slalomtor '+(S.gateIndex+1)+' / '+gates.length+' durchfahren – Route beachten.':'Alle Tore geschafft. Jetzt ins Ziel.';
 monitor();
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
 $('gas-rail-fill').style.width='0%';$('gas-thumb').style.left='12px';$('slider-percent').textContent='0%';track.setAttribute('aria-valuenow','0');
}
function releaseWheel(){
 const wheel=$('wheel-control'),pointer=input.wheelPointer;input.wheelPointer=null;input.wheel=0;wheel.classList.remove('active');
 if(pointer!==null&&wheel.hasPointerCapture?.(pointer))try{wheel.releasePointerCapture(pointer)}catch(e){}
}
function releaseControls(){for(const k in keys)setHold(k,false);releaseGas();releaseWheel();S.gas=0}
for(const b of document.querySelectorAll('[data-hold]')){const k=b.dataset.hold; b.addEventListener('pointerdown',e=>{if(paused)return;e.preventDefault();b.setPointerCapture(e.pointerId);setHold(k,true)});for(const type of ['pointerup','pointercancel','lostpointercapture'])b.addEventListener(type,()=>setHold(k,false))}
const gasTrack=$('gas-track');
function setSliderFromPointer(e){
 const r=gasTrack.getBoundingClientRect();
 input.gas=clamp((e.clientX-r.left-12)/Math.max(1,r.width-24),0,1);
 if(keys.brake) input.gas=0;
 S.gas=input.gas;const pct=Math.round(input.gas*100);$('gas-rail-fill').style.width=pct+'%';$('gas-thumb').style.left='calc('+input.gas*100+'% + '+(12-24*input.gas)+'px)';$('slider-percent').textContent=pct+'%';gasTrack.setAttribute('aria-valuenow',String(pct));
}
gasTrack.addEventListener('pointerdown',e=>{if(paused||keys.brake||input.gasPointer!==null)return;e.preventDefault();input.gasPointer=e.pointerId;gasTrack.setPointerCapture(e.pointerId);gasTrack.classList.add('active');setSliderFromPointer(e)});
gasTrack.addEventListener('pointermove',e=>{if(e.pointerId===input.gasPointer){e.preventDefault();setSliderFromPointer(e)}});
for(const event of ['pointerup','pointercancel','lostpointercapture'])gasTrack.addEventListener(event,e=>{if(e.pointerId===input.gasPointer)releaseGas()});
const wheelCtrl=$('wheel-control');
wheelCtrl.addEventListener('pointerdown',e=>{if(paused||input.wheelPointer!==null)return;e.preventDefault();input.wheelPointer=e.pointerId;input.wheelOrigin=e.clientX;const r=$('wheel-circle').getBoundingClientRect();input.wheelStart=clamp((r.left+r.width*.5-e.clientX)/Math.max(25,r.width*.50),-1,1)*.65;input.wheel=input.wheelStart;wheelCtrl.setPointerCapture(e.pointerId);wheelCtrl.classList.add('active')});
wheelCtrl.addEventListener('pointermove',e=>{if(e.pointerId!==input.wheelPointer)return;e.preventDefault();const w=wheelCtrl.getBoundingClientRect().width;input.wheel=clamp(input.wheelStart+(input.wheelOrigin-e.clientX)/Math.max(45,w*.38),-1,1)});
for(const event of ['pointerup','pointercancel','lostpointercapture'])wheelCtrl.addEventListener(event,e=>{if(e.pointerId===input.wheelPointer)releaseWheel()});
const km={w:'gas',ArrowUp:'gas',s:'brake',ArrowDown:'brake',a:'left',ArrowLeft:'left',d:'right',ArrowRight:'right'};
document.addEventListener('keydown',e=>{if(km[e.key]&&!paused){e.preventDefault();setHold(km[e.key],true)}});
document.addEventListener('keyup',e=>{if(km[e.key]){setHold(km[e.key],false);if(km[e.key]==='gas'&&input.gasPointer===null)S.gas=0}});
window.addEventListener('blur',releaseControls);
document.addEventListener('visibilitychange',()=>{if(document.hidden)releaseControls()});
function syncPrefs(){
 $('arrow-control').hidden=prefs.steering!=='arrows';$('wheel-control').hidden=prefs.steering!=='wheel';$('gas-slider').hidden=prefs.throttle!=='slider';$('gas-button').hidden=prefs.throttle!=='button';
 document.querySelectorAll('[data-pref]').forEach(b=>{const selected=prefs[b.dataset.pref]===b.dataset.value;b.classList.toggle('selected',selected);b.setAttribute('aria-pressed',String(selected))});
 try{localStorage.setItem('rubiconControls',JSON.stringify(prefs))}catch(e){}
}
document.querySelectorAll('[data-pref]').forEach(b=>b.onclick=()=>{releaseControls();prefs[b.dataset.pref]=b.dataset.value;syncPrefs()});
$('settings').onclick=()=>{paused=true;releaseControls();$('settings-dialog').hidden=false};
$('settings-close').onclick=$('settings-done').onclick=()=>{$('settings-dialog').hidden=true;paused=false};
for(const b of document.querySelectorAll('[data-drive]'))b.onclick=()=>{const next=b.dataset.drive;if((next==='4L'||S.drive==='4L')&&next!==S.drive&&Math.abs(S.velocity)>1.2){notice('Für 4L langsam fahren oder anhalten.');return}S.drive=next;if(S.drive!=='4L'){S.rear=false;S.front=false}if(S.drive==='2H')S.sway=false;updateUI()};
$('reverse').onclick=()=>{if(Math.abs(S.velocity)>.2){notice('Zum Richtungswechsel anhalten.');return}S.direction*=-1;updateUI()};
$('rear').onclick=()=>{S.rear=!S.rear;if(!S.rear)S.front=false;updateUI()};
$('front').onclick=()=>{S.front=!S.front;updateUI()};
$('sway').onclick=()=>{S.sway=!S.sway;updateUI()};
$('camera').onclick=()=>{S.view=(S.view+1)%3;$('camera').querySelector('span').textContent=['Schräg','Von hinten','Seite'][S.view]};
$('monitor-toggle').onclick=()=>{S.monitor=S.monitor==='grip'?'route':'grip';$('monitor-toggle').textContent=S.monitor==='grip'?'Route':'Traktion';monitor()};
$('reset').onclick=()=>{reset();paused=false};$('again').onclick=()=>{reset();paused=false};
$('help').onclick=()=>{paused=true;releaseControls();$('dialog').hidden=false};$('close').onclick=$('start').onclick=()=>{$('dialog').hidden=true;paused=false;try{localStorage.setItem('rubiconHelpSeen','yes')}catch(e){}};
function frame(t){let dt=Math.min(.18,(t-last)/1000);last=t;if(!paused){let n=Math.max(1,Math.ceil(dt/.012));for(let i=0;i<n;i++)step(dt/n)}else if(!S.wheels.length){S.wheels=sampleWheels().ws}render();if(t-uiLast>85){updateUI();uiLast=t}requestAnimationFrame(frame)}
// update installation: monitor the version source and SW state independently.
let registration=null,waiting=null,isReloading=false,remoteVersion=null;
const updateBtn=$('update');
function setUpdate(v){remoteVersion=v;updateBtn.classList.add('available');updateBtn.innerHTML='↻<span> Update bereit</span>';updateBtn.setAttribute('aria-label','Update installieren')}
function wire(reg){registration=reg;if(reg.waiting){waiting=reg.waiting;setUpdate(remoteVersion||'neu')};reg.addEventListener('updatefound',()=>{let worker=reg.installing;if(!worker)return;worker.addEventListener('statechange',()=>{if(worker.state==='installed'&&navigator.serviceWorker.controller){waiting=reg.waiting||worker;setUpdate(remoteVersion||'neu')}})})}
async function checkUpdate(manual=false){
 try{let res=await fetch('./version.json?t='+Date.now(),{cache:'no-store'});if(!res.ok)throw Error('version');let data=await res.json();if(data.version&&data.version!==VERSION){setUpdate(data.version)}if(registration){await registration.update();if(registration.waiting){waiting=registration.waiting;setUpdate(remoteVersion||'neu')}}if(manual&&!remoteVersion&&!waiting)notice('Du hast die aktuelle Version '+VERSION+'.')}catch(e){if(manual)notice('Keine Verbindung zum Update-Server.')}
}
if('serviceWorker' in navigator){navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).then(wire).catch(()=>{});navigator.serviceWorker.addEventListener('controllerchange',()=>{if(isReloading)location.reload()})}
updateBtn.onclick=async()=>{if(!remoteVersion&&!waiting){await checkUpdate(true);return;}releaseControls();notice('Update wird geladen …');isReloading=true;if(waiting){waiting.postMessage('SKIP_WAITING')}else{await checkUpdate();if(registration?.waiting)registration.waiting.postMessage('SKIP_WAITING');else if(!registration){location.reload()}else{isReloading=false;notice('Neue Version wird vorbereitet. Bitte gleich erneut tippen.')}}};
window.addEventListener('online',()=>checkUpdate());document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkUpdate()});setInterval(checkUpdate,60000);checkUpdate();
try{if(!localStorage.getItem('rubiconHelpSeen')){$('dialog').hidden=false;paused=true}}catch(e){}
S.wheels=sampleWheels().ws;S.z=sampleWheels().z;cameraAngle=-2.06;syncPrefs();updateUI();requestAnimationFrame(frame);
