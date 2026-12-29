const fs=require('fs'),vm=require('vm'),assert=require('assert');let script=fs.readFileSync(require('path').join(__dirname,'..','game.js'),'utf8').split('// 3D world-space')[0];let elem={getContext:()=>({}),textContent:'',hidden:false};const sandbox={document:{getElementById:()=>elem},performance:{now:()=>0},localStorage:{getItem:()=>null,setItem:()=>{}},console,assert};vm.createContext(sandbox);
vm.runInContext(script+`
 function releaseControls(){for(const k in keys)keys[k]=false;input.gas=0;input.wheel=0;S.gas=0}
 function notice(){}function updateUI(){}
 const initial=JSON.parse(JSON.stringify(S));
 function setup(overrides={}){Object.assign(S,JSON.parse(JSON.stringify(initial)),overrides);input.gas=0;input.wheel=0;for(const k in keys)keys[k]=false;prefs.steering='wheel';prefs.throttle='slider';mudRuts.clear();paused=false}
 function run(sec,fn){for(let i=0;i<sec*40;i++){fn?.(i);step(.025);if(S.finish||S.tipped)break}}
 const full={drive:'4L',rear:true,front:true,sway:true};
 setup(full);input.gas=1;run(15);
 assert(S.x<14&&S.contact>.2&&S.stuck&&!S.finish,'Full throttle / all locks must hit the central boulder');console.log('Full-lock straight approach: stuck at',S.x.toFixed(2),'m');
 const damage=S.bodyDamage;recover();assert(S.x<10&&S.recoveries===1&&S.bodyDamage>damage&&!S.stuck);
 setup({velocity:3});run(1);assert(S.velocity>1.5&&S.velocity<3&&S.gas===0);keys.brake=true;run(1);assert(S.velocity===0);
 setup({velocity:2});keys.left=true;run(.5);assert(S.yaw>0&&S.y>0);
 setup({velocity:2});keys.right=true;run(.5);assert(S.yaw<0&&S.y<0);
 // Low range can be selected at walking speed, or requested while braking faster.
 setup({velocity:1.75});requestDrive('4L');assert(S.drive==='4L');
 setup({velocity:3.5});keys.brake=true;requestDrive('4L');assert(S.pendingDrive==='4L');run(.5);assert(S.drive==='4L'&&S.pendingDrive===null);
 setup({velocity:3.5});requestDrive('4L');assert(S.drive==='2H'&&!S.pendingDrive);
 console.log('Coasting, brake, steering and mode changes passed');
 setup({x:67,velocity:2,drive:'4H'});input.gas=.35;input.wheel=.85;run(3);
 assert(Math.abs(S.wind.center)>.15&&S.damage.center>0);
 const oldDamage=S.damage.center;S.drive='2H';input.wheel=0;run(1.4);assert(Math.abs(S.wind.center)<.08&&S.damage.center>=oldDamage);
 setup({x:67,velocity:2,drive:'4H',damage:{center:.9799,front:0,rear:0,tires:0},wind:{center:1,front:0,rear:0}});input.gas=.5;input.wheel=.65;run(.5);assert(S.failed.center&&S.drive==='2H');
 // At the same mud position, moderate torque moves the vehicle; full pedal digs ruts.
 let deep=-course.mudSide*.73+course.offset;
 setup({x:27,y:deep,...full});input.gas=.25;run(5);assert(S.x>29&&S.sink<.15);
 setup({x:27,y:deep,...full});input.gas=1;run(4);assert(S.stuck&&S.sink>.30&&S.x<28&&mudRuts.size>0);const n=mudRuts.size;
 S.pressure=1.1;input.gas=.28;run(12,i=>input.wheel=Math.sin(i/40*6)*.85);
 assert(S.x>30&&S.sink<.15&&!S.stuck&&mudRuts.size>=n);console.log('Mud: controlled throttle and pressure + steering recovery passed',S.x.toFixed(2));
 // Static cross-slope after the severe slope is reached, sustained tipping triggers recovery.
 setup({x:41.2,y:-.2,...full});input.gas=.8;run(1.2);assert(S.tipped&&S.bodyDamage>=.25);
 const before=S.bodyDamage;recover();assert(!S.tipped&&S.bodyDamage>before&&S.recoveries===1);
 console.log('Rollover and recovery passed');
 // Follow a smooth test path, with no slalom markers or invisible checkpoints.
 for(let seed=1;seed<=4;seed++){
  course=makeCourse(seed);setup({drive:'4L',rear:true,sway:true});
  const m=course.mirror,ms=course.mudSide;
  const path=[[1.9,0],[8,m*2.25],[12,m*2.25],[16,m*1.8],[20,m*1],[25,ms*3],[33,ms*3.05],[37,ms*3.1],[45,ms*3.1],[49,ms*3.1],[54,ms*3.1],[58,ms*2.5],[63,ms*2.5],[68,0],[80,0]];
  function plan(x){for(let j=1;j<path.length;j++){let [b,y]=path[j];if(x<b){let [a,yy]=path[j-1];return mix(yy,y,clamp((x-a)/(b-a),0,1))}}return 0}
  run(55,i=>{let goal=plan(S.x+3.8);let theta=Math.atan2(goal-S.y,3.8);let err=Math.atan2(Math.sin(theta-S.yaw),Math.cos(theta-S.yaw));input.wheel=clamp(2.6*err,-1,1);input.gas=S.x>22&&S.x<35?.46:.43;S.front=S.slip>.3&&Math.abs(err)<.10;S.sway=S.x<35||S.x>48});
  console.log('Route',seed,'end',S.x.toFixed(2),'finished',S.finish,'body damage',S.bodyDamage.toFixed(3));assert(S.finish&&!S.tipped&&!S.recoveries,'Each tested natural route must be traversable');
 }
 console.log('All physics checks passed');
`,sandbox);
