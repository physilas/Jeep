const fs=require('fs'),vm=require('vm'),assert=require('assert');let script=fs.readFileSync(require('path').join(__dirname,'..','game.js'),'utf8').split('// 3D world-space')[0];let elem={getContext:()=>({}),textContent:'',hidden:false};const sandbox={document:{getElementById:()=>elem},performance:{now:()=>0},localStorage:{getItem:()=>null,setItem:()=>{}},console,assert};vm.createContext(sandbox);
vm.runInContext(script+`
 function releaseControls(){for(const k in keys)keys[k]=false;input.gas=0;input.wheel=0;S.gas=0}
 function notice(s){}function updateUI(){}
 const initial=JSON.parse(JSON.stringify(S));
 function setup(overrides={}){Object.assign(S,JSON.parse(JSON.stringify(initial)),overrides);input.gas=0;input.wheel=0;keys.gas=false;keys.brake=false;keys.left=false;keys.right=false;prefs.steering='wheel';prefs.throttle='slider';}
 function run(sec,fn){for(let i=0;i<sec*100;i++){fn?.(i);step(.01);if(S.finish)break}}
 function drive(drive,rear,front,sway){setup({drive,rear,front,sway});input.gas=1;run(30);console.log(drive,rear,front,sway,'x:',S.x.toFixed(2),'speed:',S.velocity.toFixed(2),'wear:',S.wear.toFixed(4));return S.maxProgress}
 assert(drive('2H',false,false,false)<16);
 assert(drive('4L',true,true,true)>47);
 setup({x:2,velocity:3});run(1);const coast=S.velocity;console.log('Coast after 1s',coast.toFixed(2),'distance',(S.x-2).toFixed(2));assert(coast>1.5&&coast<3);assert(S.gas===0);keys.brake=true;run(1);console.log('Brake after 1s',S.velocity);assert(S.velocity===0);
 setup({x:1.9,velocity:2});keys.left=true;run(1);console.log('Left yaw:',S.yaw.toFixed(3),'y:',S.y.toFixed(3));assert(S.yaw>0&&S.y>0);
 setup({x:1.9,velocity:2});keys.right=true;run(1);console.log('Right yaw:',S.yaw.toFixed(3),'y:',S.y.toFixed(3));assert(S.yaw<0&&S.y<0);
 function turning(drive,rear,front,sway){setup({x:49,velocity:2,drive,rear,front,sway,slalomEntered:true});input.gas=.35;input.wheel=1;run(3);console.log('Turn',drive,'bind',S.bind.toFixed(3),'wear',S.wear.toFixed(3),'yaw',S.yaw.toFixed(3),'steer',S.actualSteer.toFixed(3));return [S.actualSteer,S.bind,S.wear]}
 const free=turning('2H',false,false,false);const locked=turning('4L',true,true,true);assert(locked[0]<free[0]*.5);assert(locked[1]>.22&&locked[2]>0);assert(free[1]===0&&free[2]===0);
 function slalom(drive,rear,front,sway){setup({x:44,drive,rear,front,sway});input.gas=.48;run(30,()=>{let goal=gates[S.gateIndex]||{x:72,y:0};let dx=goal.x-S.x;let dy=goal.y-S.y;let theta=Math.atan2(dy,Math.max(1.7,dx)),err=Math.atan2(Math.sin(theta-S.yaw),Math.cos(theta-S.yaw));input.wheel=clamp(err*2.7,-1,1);if(S.x>goal.x+.45&&S.gateIndex<3)input.gas=0;});console.log('Slalom',drive,'gates',S.gateIndex,'x',S.x.toFixed(2),'y',S.y.toFixed(2),'finish',S.finish,'misses',S.gateMisses,'wear',S.wear.toFixed(3));return S.gateIndex}
 const gs=slalom('2H',false,false,false);const gl=slalom('4L',true,true,true);
 assert(gs===3,'Normal drive must complete all three gates');assert(gl<3,'All locked should not be able to follow same slalom line');
 // Center driveline wind-up even with open axle diffs.
 setup({x:49,velocity:2,drive:'4H',slalomEntered:true});input.gas=.35;input.wheel=.85;run(4);
 console.log('4H only, firm ground: VTG strain',Math.abs(S.wind.center).toFixed(3),'wear',S.damage.center.toFixed(3));assert(Math.abs(S.wind.center)>.15&&S.damage.center>0);
 let damageBefore=S.damage.center;S.drive='2H';input.wheel=0;run(2);assert(Math.abs(S.wind.center)<.04);assert(S.damage.center>=damageBefore);
 setup({x:27,velocity:1.6,drive:'4H',slalomEntered:true});input.gas=.35;input.wheel=.85;run(1.5);console.log('4H on mud: VTG strain',Math.abs(S.wind.center).toFixed(3));assert(Math.abs(S.wind.center)<.15);
 setup({x:49,velocity:2,drive:'4H',slalomEntered:true,damage:{center:.9799,front:0,rear:0,tires:0},wind:{center:1,front:0,rear:0}});input.gas=.5;input.wheel=.65;run(.5);assert(S.failed.center);assert(S.drive==='2H');
 console.log('All physics checks passed');
`,sandbox);
