const assert=require('assert'),{geometry}=require('../gl-renderer.js');
function checkMesh(mesh,minTriangles){
 assert(mesh.vertices.length%10===0);assert(mesh.indices.length%3===0);
 assert(mesh.indices.length/3>minTriangles);assert(mesh.vertices.every(Number.isFinite));
 assert(mesh.indices.every(n=>Number.isInteger(n)&&n>=0&&n<mesh.vertices.length/10));
 const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
 for(let i=0;i<mesh.vertices.length;i+=10)for(let k=0;k<3;k++){
  lo[k]=Math.min(lo[k],mesh.vertices[i+k]);hi[k]=Math.max(hi[k],mesh.vertices[i+k])
 }
 return {lo,hi};
}
const body=checkMesh(geometry.jlMesh(),10000),wheel=checkMesh(geometry.wheelMesh(),2000);
// Conservative bounds including mirrors / fenders and tire lugs. The
// simulated wheels sit 0.36m below the body datum on a flat track.
assert(body.hi[2]+.775>1.82&&body.hi[2]+.775<1.92,'JL roof height');
assert(body.hi[0]-( -2.435+wheel.lo[1])>4.65&&body.hi[0]-( -2.435+wheel.lo[1])<4.90,'JL total length including spare');
assert(body.hi[1]<1.11&&body.hi[1]>.99,'fender width');
assert(wheel.hi[2]>.405&&wheel.hi[2]<.435,'33 inch tire radius');
assert(body.hi[0]<2.25&&body.lo[0]>-2.40,'bumper extents');
console.log('JL geometry: finite vertices, index integrity, stock-inspired roof, width, length and tire geometry passed');
