const assert=require('assert'),{geometry}=require('../gl-renderer.js'),JL=require('../vehicle-spec.js');
function checkMesh(mesh,minTriangles=0){
 assert(mesh.vertices.length%10===0);assert(mesh.indices.length%3===0);
 assert(mesh.indices.length/3>minTriangles);assert(mesh.vertices.every(Number.isFinite));
 assert(mesh.indices.every(n=>Number.isInteger(n)&&n>=0&&n<mesh.vertices.length/10));
 return mesh;
}
function bounds(mesh,filter=()=>true){
 const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];let r=0;
 for(let i=0;i<mesh.vertices.length;i+=10){
  if(!filter(i))continue;
  const [x,y,z]=mesh.vertices.slice(i,i+3);r=Math.max(r,Math.hypot(x,z));
  for(let k=0;k<3;k++){lo[k]=Math.min(lo[k],mesh.vertices[i+k]);hi[k]=Math.max(hi[k],mesh.vertices[i+k])}
 }
 return {lo,hi,r};
}
const close=(v,target,name,tol=.001)=>{assert(Math.abs(v-target)<=tol,name+': '+v+' vs '+target);console.log(name+': '+(v*1000).toFixed(1)+' mm')};
const bm=checkMesh(geometry.jlMesh(),10000),wm=checkMesh(geometry.wheelMesh(),2000),dm=checkMesh(geometry.differentialMesh());
const body=bounds(bm),bodyOnly=bounds(bm,i=>!bm.mirrorRanges.some(([a,b])=>i>=a&&i<b)),wheel=bounds(wm),diff=bounds(dm);
close(JL.halfWheelbase*2,3.008,'Wheelbase');
close(JL.halfTrack*2,1.598,'Track');
close(bodyOnly.hi[1]-bodyOnly.lo[1],1.894,'Width without mirrors');
close(body.hi[1]-body.lo[1],2.130,'Width including mirrors');
close(body.hi[0]-Math.min(body.lo[0],JL.spareX+wheel.lo[1]),4.882,'Length with spare');
close(body.hi[2]+JL.bodyDatum,1.848,'Hardtop height');
close(wheel.hi[1]-wheel.lo[1],.255,'Nominal tire section width');
close(2*wheel.r,.8143,'Nominal tire diameter');
close(JL.tireRadius+diff.lo[2],.252,'Differential clearance');
assert(JL.halfTrack+wheel.hi[1]<=JL.width/2,'Straight tire fits under fender');
const fascia=bounds(bm,i=>i>=bm.fasciaRange[0]&&i<bm.fasciaRange[1]);
const hoodLength=fascia.hi[0]-JL.bodyPoint([JL.hoodAnchor,0,0])[0];
assert(hoodLength>=1.18&&hoodLength<=1.23,'Photo-calibrated hood/grille distance: '+hoodLength);
assert(fascia.hi[0]-JL.halfWheelbase>=.29&&fascia.hi[0]-JL.halfWheelbase<=.35,'Grille ahead of front axle');
console.log('Photo-calibrated cowl to grille: '+(hoodLength*1000).toFixed(1)+' mm');
console.log('Verified actual JL mesh against external dimensions; vertex and index integrity passed');
