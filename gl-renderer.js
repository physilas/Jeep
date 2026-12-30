/* RUBICON — original GPU scene renderer. No network assets or runtime libraries.
 * World coordinates and every driveable height are supplied by the unchanged
 * simulation. The mesh/lighting layer never changes the collision geometry.
 */
'use strict';
const RubiconGL=(()=>{
 const JL=typeof module!=='undefined'&&module.exports?require('./vehicle-spec.js'):RubiconSpec;
 const PI=Math.PI,TAU=PI*2,clamp=(n,a,b)=>Math.max(a,Math.min(b,n)),mix=(a,b,t)=>a+(b-a)*t;
 const sm=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)};
 const sub=(a,b)=>a.map((v,i)=>v-b[i]),add=(a,b)=>a.map((v,i)=>v+b[i]),mul=(a,n)=>a.map(v=>v*n);
 const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
 const unit=a=>mul(a,1/(Math.hypot(...a)||1));
 const rgba=hex=>{const n=parseInt(hex.replace('#',''),16);return [(n>>16&255)/255,(n>>8&255)/255,(n&255)/255]};
 const identity=new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);
 const matrix=(x,y,z,t)=>new Float32Array([...x,0,...y,0,...z,0,...t,1]);
 function transform(m,v){return [m[0]*v[0]+m[4]*v[1]+m[8]*v[2]+m[12],m[1]*v[0]+m[5]*v[1]+m[9]*v[2]+m[13],m[2]*v[0]+m[6]*v[1]+m[10]*v[2]+m[14]]}
 function product(a,b){const r=new Float32Array(16);for(let c=0;c<4;c++)for(let row=0;row<4;row++){for(let k=0;k<4;k++)r[c*4+row]+=a[k*4+row]*b[c*4+k]}return r}
 function translate(t){return matrix([1,0,0],[0,1,0],[0,0,1],t)}
 function rz(a){return matrix([Math.cos(a),Math.sin(a),0],[-Math.sin(a),Math.cos(a),0],[0,0,1],[0,0,0])}
 function ry(a){return matrix([Math.cos(a),0,-Math.sin(a)],[0,1,0],[Math.sin(a),0,Math.cos(a)],[0,0,0])}
 function rx(a){return matrix([1,0,0],[0,Math.cos(a),Math.sin(a)],[0,-Math.sin(a),Math.cos(a)],[0,0,0])}
 function modelBody(s){
  // Conforms exactly to the simulation's carTransform (x forward, y left).
  return product(translate([s.x,s.y,s.z]),product(rz(s.yaw),product(ry(-s.pitch),rx(s.roll))));
 }
 function ortho(right,up,toward,target,hw,hh,depth,shift=0){
  const r=mul(right,1/hw),u=mul(up,1/hh),d=mul(toward,-1/depth);
  return new Float32Array([r[0],u[0],d[0],0,r[1],u[1],d[1],0,r[2],u[2],d[2],0,-dot(r,target),-dot(u,target)+shift,-dot(d,target),1]);
 }
 function basisY(a,b){const y=unit(sub(b,a)),x=unit(cross(Math.abs(y[2])>.94?[1,0,0]:[0,0,1],y)),z=unit(cross(x,y));return matrix(x,mul(y,Math.hypot(...sub(b,a))),z,mul(add(a,b),.5))}
 // Interleaved position, normal, sRGB color, material. Indexed geometry keeps
 // the mobile upload small. All model geometry is created here.
 class Mesh {
  constructor(){this.vertices=[];this.indices=[]}
  v(p,n,c,m){const i=this.vertices.length/10;this.vertices.push(...p,...n,...c,m);return i}
  tri(a,b,c){this.indices.push(a,b,c)}
  quad(a,b,c,d){this.tri(a,b,c);this.tri(a,c,d)}
  face(points,color,mat=11,n=null){const normal=n||unit(cross(sub(points[1],points[0]),sub(points[2],points[0]))),c=typeof color==='string'?rgba(color):color;const base=points.map(p=>this.v(p,normal,c,mat));for(let i=1;i<base.length-1;i++)this.tri(base[0],base[i],base[i+1])}
  append(mesh,model){const index=this.vertices.length/10;for(let i=0;i<mesh.vertices.length;i+=10){const p=transform(model,mesh.vertices.slice(i,i+3)),n=unit(sub(transform(model,mesh.vertices.slice(i+3,i+6)),[model[12],model[13],model[14]]));this.vertices.push(...p,...n,...mesh.vertices.slice(i+6,i+10))}for(const j of mesh.indices)this.indices.push(index+j)}
  // Bevels are actual geometry, not an outline. Smooth normals only around the
  // bevel, large body panels remain planar like the original metal stampings.
  rounded(center,dimensions,r,color,mat=11){
   const h=dimensions.map(x=>x*.5);r=Math.max(.0005,Math.min(r,...h.map(x=>x*.98)));const c=rgba(color);
   const coords=a=>[-a,-a+r*.38,-a+r,a-r,a-r*.38,a];
   for(let axis=0;axis<3;axis++)for(const sign of [-1,1]){
    const a=(axis+1)%3,b=(axis+2)%3,ua=coords(h[a]),ub=coords(h[b]),ids=[];
    for(const v of ub)for(const u of ua){const p=[0,0,0];p[axis]=sign*h[axis];p[a]=u;p[b]=v;const core=p.map((q,i)=>clamp(q,-h[i]+r,h[i]-r)),normal=unit(sub(p,core));ids.push(this.v(add(center,add(core,mul(normal,r))),normal,c,mat))}
    for(let j=0;j<5;j++)for(let i=0;i<5;i++){const k=j*6+i;if(sign>0)this.quad(ids[k],ids[k+1],ids[k+7],ids[k+6]);else this.quad(ids[k],ids[k+6],ids[k+7],ids[k+1])}
   }
  }
  box(center,dim,color,mat=11){
   const h=dim.map(v=>v/2);for(let axis=0;axis<3;axis++)for(const s of [-1,1]){
    const a=(axis+1)%3,b=(axis+2)%3,n=[0,0,0];n[axis]=s;const pts=[];
    for(const [u,v] of [[-1,-1],[1,-1],[1,1],[-1,1]]){const p=[0,0,0];p[axis]=s*h[axis];p[a]=u*h[a];p[b]=v*h[b];pts.push(add(p,center))}
    this.face(s>0?pts:pts.reverse(),color,mat,n);
   }
  }
  // Body of revolution around the local Y axis. Profile is [y,r].
  revolve(profile,color,mat=11,N=36,center=[0,0,0],axis='y'){
   const cc=rgba(color),ids=[],orient=v=>axis==='x'?[v[1],-v[0],v[2]]:axis==='z'?[v[0],-v[2],v[1]]:v;
   for(let j=0;j<profile.length;j++){
    const [y,r]=profile[j],p0=profile[Math.max(0,j-1)],p1=profile[Math.min(profile.length-1,j+1)],dy=p1[0]-p0[0],dr=p1[1]-p0[1];
    // Profile travels negative y to positive y; outward direction points radial.
    for(let i=0;i<=N;i++){const a=i/N*TAU,x=Math.cos(a),z=Math.sin(a),n=unit([dy*x,-dr,dy*z]);ids.push(this.v(add(center,orient([r*x,y,r*z])),orient(n),cc,mat))}
   }
   for(let j=0;j<profile.length-1;j++)for(let i=0;i<N;i++){const k=j*(N+1)+i;this.quad(ids[k],ids[k+1],ids[k+N+2],ids[k+N+1])}
  }
 }
 const M={road:0,dirt:1,mud:2,rock:3,grass:4,slab:5,leaf:6,wood:7,paint:10,plastic:11,glass:12,metal:13,rubber:14,lamp:15,red:16};
 function wheelMesh(){
  const m=new Mesh();
  m.revolve([[-.147,.215],[-.154,.254],[-.153,.306],[-.136,.360],[-.112,.398],[-.073,.414],[.073,.414],[.112,.398],[.136,.360],[.153,.306],[.154,.254],[.147,.215]],'#292d2d',M.rubber,48);
  // Raised off-road tread blocks, staggered center and shoulder lugs.
  for(let i=0;i<36;i++)for(let j=-1;j<=1;j++){
   const a=(i+(j===0?.45:0))*TAU/36,y=j*.086,r=j===0?.415:.399,block=new Mesh();
   block.box([r-.009,y,0],[.024,j===0?.069:.072,.054],i%3===0?'#2d3233':'#292e30',M.rubber);
   m.append(block,ry(-a+(j===0?.025:j*.045)));
  }
  // The factory 17-inch machined aluminum wheel: dark barrel, five
  // sculpted Y spokes, silver outer lip, five lugs and a dust cap.
  m.revolve([[-.141,0],[-.141,.207],[.141,.207],[.141,0]],'#343b3e',M.metal,48);
  for(const side of [-1,1]){
   const y=side*.158,p=(r,a,offset=0)=>[Math.cos(a)*r,y+side*offset,Math.sin(a)*r];
   // Explicit annular faces guarantee that the machined lip is visible on
   // either side even under the game's directional lighting.
   for(let i=0;i<48;i++){
    const a=i/48*TAU,b=(i+1)/48*TAU;
    m.face([p(.207,a),p(.207,b),p(.218,b),p(.218,a)],'#a5b1b2',M.metal,[0,side,0]);
    m.face([p(.193,a,-.006),p(.193,b,-.006),p(.207,b),p(.207,a)],'#525c60',M.metal,[0,side,0]);
   }
   for(let i=0;i<5;i++){
    const a=i*TAU/5,pnt=(r,angle,off=0)=>p(r,a+angle,off);
    const arm=[pnt(.058,-.32),pnt(.152,-.17),pnt(.203,-.28),pnt(.203,-.11),pnt(.140,.00),pnt(.203,.11),pnt(.203,.28),pnt(.152,.17),pnt(.058,.32)];
    // Split into convex branches instead of a self-overlapping fan.
    m.face([arm[0],arm[1],arm[4],arm[8]],'#bdc5c6',M.metal,[0,side,0]);
    m.face([arm[1],arm[2],arm[3],arm[4]],'#b8c2c3',M.metal,[0,side,0]);
    m.face([arm[4],arm[5],arm[6],arm[7],arm[8]],'#b8c2c3',M.metal,[0,side,0]);
   }
   for(let i=0;i<32;i++){const a=i/32*TAU,b=(i+1)/32*TAU;m.face([[0,y+side*.009,0],p(.067,a,.009),p(.067,b,.009)],'#666f73',M.metal,[0,side,0])}
   for(let i=0;i<5;i++){const a=i*TAU/5,p=[.043*Math.cos(a),y+side*.017,.043*Math.sin(a)];m.revolve([[-.007,0],[-.007,.010],[.007,.010],[.007,0]],'#b8c2c3',M.metal,12,p)}
  }
  // The maximum tire radius includes the tread lugs. The rim still has
  // its 17-inch bead-seat radius; the rest of the tire is calibrated around
  // that circle. Keep the lug nuts and rim recessed inside the sidewall.
  let maxRadius=0,maxRubberY=0,maxRimY=0;
  for(let i=0;i<m.vertices.length;i+=10){const v=m.vertices,ty=v[i+9]===M.rubber;
   if(ty){maxRadius=Math.max(maxRadius,Math.hypot(v[i],v[i+2]));maxRubberY=Math.max(maxRubberY,Math.abs(v[i+1]))}
   else maxRimY=Math.max(maxRimY,Math.abs(v[i+1]));
  }
  const bead=JL.rimDiameter/2,sidewallScale=(JL.tireRadius-bead)/(maxRadius-bead);
  for(let i=0;i<m.vertices.length;i+=10){const v=m.vertices,ty=v[i+9]===M.rubber,r=Math.hypot(v[i],v[i+2]);
   const rs=ty&&r>bead?(bead+(r-bead)*sidewallScale)/r:1;
   const ys=ty?(JL.tireWidth/2)/maxRubberY:.110/maxRimY;
   v[i]*=rs;v[i+1]*=ys;v[i+2]*=rs;
   const n=unit([v[i+3]/rs,v[i+4]/ys,v[i+5]/rs]);for(let k=0;k<3;k++)v[i+3+k]=n[k];
  }
  return m;
 }
 const glyphs={R:[[[.12,.10],[.12,.90],[.62,.90],[.84,.77],[.84,.58],[.62,.47],[.12,.47]],[[.48,.47],[.87,.10]]],U:[[[.13,.91],[.13,.24],[.28,.10],[.69,.10],[.84,.24],[.84,.91]]],B:[[[.12,.10],[.12,.9],[.62,.9],[.82,.77],[.82,.63],[.62,.50],[.12,.50]],[[.62,.50],[.85,.37],[.85,.22],[.66,.10],[.12,.10]]],I:[[[.12,.9],[.88,.9]],[[.5,.9],[.5,.10]],[[.12,.10],[.88,.10]]],C:[[[.88,.89],[.28,.89],[.12,.73],[.12,.25],[.28,.10],[.88,.10]]],O:[[[.31,.10],[.12,.25],[.12,.74],[.30,.90],[.70,.90],[.88,.74],[.88,.25],[.70,.10],[.31,.10]]],N:[[[.12,.10],[.12,.90],[.88,.10],[.88,.90]]]};
 // Model based on the pre-facelift four-door JL, sized against the vehicle's
 // calibrated to the EU 3.008 m wheelbase and 255/75 R17 tires. The
 // native shell coordinates are transformed to the dimensions in vehicle-spec.js.
 function jlMesh(){
  const mirrorRanges=[],hoodRanges=[];const m=new Mesh(),white='#f3f4f3',shade='#e5e9e9',black='#22272a',flare='#292e31',rubber='#171c20',glass='#263b46';
  const rounded=(c,d,r,col=white,mat=M.paint)=>m.rounded(c,d,r,col,mat);
  const box=(c,d,col=black,mat=M.plastic)=>m.box(c,d,col,mat);
  const face=(p,c,mat,n)=>m.face(p,c,mat,n);
  function panel(p,c,mat,expected){
   let n=unit(cross(sub(p[1],p[0]),sub(p[2],p[0])));
   if(dot(n,expected)<0)n=mul(n,-1);
   face(p,c,mat,n);
  }
  // Polygon with rounded corners. Used for real door glass, grille slots and
  // stamped outlines, not rectangular stickers placed on a solid cabin.
  function roundPath(p,r=.035,steps=5){
   const out=[];
   for(let i=0;i<p.length;i++){
    const a=p[(i+p.length-1)%p.length],b=p[i],c=p[(i+1)%p.length];
    const d0=Math.hypot(...sub(a,b)),d1=Math.hypot(...sub(c,b));
    const q=add(b,mul(sub(a,b),Math.min(r/d0,.42))),s=add(b,mul(sub(c,b),Math.min(r/d1,.42)));
    for(let j=0;j<=steps;j++){const t=j/steps;out.push(add(add(mul(q,(1-t)**2),mul(b,2*t*(1-t))),mul(s,t*t)))}
   }
   return out;
  }
  function poly2(p,map,c,mat,n,round=.025){face(roundPath(p,round).map(map),c,mat,n)}
  function rim2(p,q,map,c,mat,n){
   p=roundPath(p,.035);q=roundPath(q,.03);
   for(let i=0;i<p.length;i++)face([map(p[i]),map(p[(i+1)%p.length]),map(q[(i+1)%p.length]),map(q[i])],c,mat,n);
  }
  function ribbon(p,map,width,color,closed=false){
   const path=closed?roundPath(p,.035,3):p;
   const NN=closed?path.length:path.length-1;
   for(let i=0;i<NN;i++){const a=path[i],b=path[(i+1)%path.length],d=unit(sub(b,a)),n=[-d[1]*width*.5,d[0]*width*.5];m.face([map(add(a,n)),map(add(b,n)),map(sub(b,n)),map(sub(a,n))],color,M.plastic)}
  }
  // A low narrow ladder frame and skid plate leave the suspension and all
  // four wheel wells visibly open. No white box runs through the tires.
  for(const s of [-1,1])rounded([-.02,s*.44,-.235],[3.93,.115,.15],.028,'#34393b',M.plastic);
  rounded([0,0,-.294],[1.75,1.08,.087],.023,'#4e5556',M.metal);
  rounded([-1.0,0,-.13],[1.8,1.05,.20],.04,'#292f31',M.plastic);
  // Sculpted central tub. True rear wheel opening cut into the lower side.
  // The roof is ~1.86m above flat ground, the bonnet ~1.28m.
  const tub=[[-2.15,.70,-.06,.40],[-2.10,.77,-.12,.43],[-2.03,.79,-.08,.445],[-1.95,.80,.045,.45],[-1.84,.805,.17,.45],[-1.69,.815,.205,.45],[-1.40,.815,.205,.45],[-1.18,.815,.17,.45],[-1.07,.815,.02,.45],[-.91,.815,-.21,.45],[-.78,.815,-.23,.45],[.46,.815,-.23,.45],[.62,.795,-.21,.445],[.70,.755,-.16,.445]];
  for(let i=0;i<tub.length-1;i++)for(const s of [-1,1]){
   const section=([x,y,b,t])=>[[x,s*(y-.055),b],[x,s*y,b+.047],[x,s*y,t-.065],[x,s*(y-.021),t],[x,0,t]];
   const a=section(tub[i]),b=section(tub[i+1]);
   for(let j=0;j<4;j++)panel([a[j],b[j],b[j+1],a[j+1]],j===0?shade:white,M.paint,j===3?[0,0,1]:[0,s,0]);
   // Inner return on the lower side makes the wheel well a genuine void.
   panel([a[0],b[0],[b[0][0],s*.55,b[0][2]],[a[0][0],s*.55,a[0][2]]],'#53585a',M.plastic,[0,0,-1]);
  }
  panel([[-2.15,-.70,-.06],[-2.15,.70,-.06],[-2.15,.70,.40],[-2.15,-.70,.40]],white,M.paint,[-1,0,0]);
  // Rounded front bonnet. Lower engine sides are narrower than the doors;
  // the exposed fenders widen over them, just like a real JL.
  const hoodStart=m.vertices.length;
  const nose=[ [.58,.775,-.17,.515],[.69,.757,-.16,.525],[.85,.72,-.12,.523],[1.08,.693,-.09,.510],[1.52,.671,-.04,.494],[1.78,.656,-.025,.472],[1.91,.646,-.035,.446],[1.95,.635,-.035,.408] ];
  const hoodSec=([x,y,b,t])=>[[x,-y+.035,b],[x,-y,b+.06],[x,-y,t-.09],[x,-y+.025,t-.044],[x,-y+.12,t-.008],[x,-y*.64,t+.011],[x,0,t+.021],[x,y*.64,t+.011],[x,y-.12,t-.008],[x,y-.025,t-.044],[x,y,t-.09],[x,y,b+.06],[x,y-.035,b]];
  const hsecs=nose.map(hoodSec);
  for(let i=0;i<hsecs.length-1;i++)for(let j=0;j<hsecs[i].length-1;j++){
   const a=hsecs[i][j],b=hsecs[i+1][j],c=hsecs[i+1][j+1],d=hsecs[i][j+1];panel([a,b,c,d],white,M.paint,[0,(a[1]+d[1])/2,j>=3&&j<=9?1:0]);
  }
  // Front fascia's actual width flares locally around the headlamps.
  const grilleMap=([y,z])=>[1.952+(z-.24)*.027,y,z];
  const frontShape=[[-.704,-.025],[.704,-.025],[.711,.30],[.683,.437],[.604,.482],[-.604,.482],[-.683,.437],[-.711,.30]];
  const fasciaStart=m.vertices.length;
  poly2(frontShape,grilleMap,white,M.paint,[1,0,0],.035);
  const fasciaEnd=m.vertices.length;
  for(const s of [-1,1]){
   // Hood split line and power-dome contour.
   const edgepts=[[.70,s*.739,.483],[.94,s*.689,.492],[1.36,s*.651,.472],[1.78,s*.626,.449],[1.91,s*.618,.411]];
   for(let i=0;i<edgepts.length-1;i++){const a=edgepts[i],b=edgepts[i+1];panel([a,b,add(b,[0,0,-.009]),add(a,[0,0,-.009])],'#727d80',M.plastic,[0,s,0])}
   // Matte black vent in sculpted hood, low-profile louvers, exposed latches.
   rounded([1.13,s*.407,.532],[.35,.18,.018],.008,'#2b3335',M.plastic);
   for(let j=0;j<5;j++)box([1.005+j*.056,s*.407,.543],[.021,.124,.006],'#5d6668',M.metal);
   rounded([1.77,s*.66,.367],[.118,.039,.151],.017,black,M.plastic);
   rounded([1.735,s*.68,.419],[.04,.027,.059],.010,'#3b4548',M.plastic);
   // Rubicon badge follows the actual taper of the side of the bonnet.
   const labelY=x=>s*(.771-(x-.58)*.095);
   const sizeX=.111,sizeZ=.078;
   let x=s>0?1.69:.825;
   for(const letter of 'RUBICON'){
    const map=([u,v])=>{const a=x-s*u*sizeX;return [a,labelY(a),.365-(a-.82)*.043+v*sizeZ]};
    for(const stroke of glyphs[letter])for(let i=0;i<stroke.length-1;i++){
     const a=stroke[i],b=stroke[i+1],dir=unit(sub(b,a)),n=[-dir[1]*.098,dir[0]*.098];
     panel([map(add(a,n)),map(add(b,n)),map(sub(b,n)),map(sub(a,n))],'#932d27',M.paint,[0,s,0]);
    }
    x-=s*.123;
   }
  }
  hoodRanges.push([hoodStart,m.vertices.length]);
  // Cabin coordinates match the JL silhouette: near vertical rear, a gently
  // raked A-pillar, narrow roof and wider beltline; no protruding cuboid.
  const cabin=[
   [.443,-2.085,.622,.794], [.49,-2.082,.596,.795], [.73,-2.045,.444,.778], [.98,-2.012,.285,.755], [1.035,-1.995,.248,.746]
  ];
  const sideY=z=>{let i=0;while(i<cabin.length-2&&z>cabin[i+1][0])i++;const a=cabin[i],b=cabin[i+1];return mix(a[3],b[3],clamp((z-a[0])/(b[0]-a[0]),0,1))};
  const frontX=z=>{let i=0;while(i<cabin.length-2&&z>cabin[i+1][0])i++;const a=cabin[i],b=cabin[i+1];return mix(a[2],b[2],clamp((z-a[0])/(b[0]-a[0]),0,1))};
  const rearX=z=>{let i=0;while(i<cabin.length-2&&z>cabin[i+1][0])i++;const a=cabin[i],b=cabin[i+1];return mix(a[1],b[1],clamp((z-a[0])/(b[0]-a[0]),0,1))};
  for(let i=0;i<cabin.length-1;i++){
   const [z0,b0,f0,y0]=cabin[i],[z1,b1,f1,y1]=cabin[i+1];
   for(const s of [-1,1]){
    panel([[b0+.045,s*y0,z0],[-1.22,s*y0,z0],[-1.22,s*y1,z1],[b1+.045,s*y1,z1]],black,M.plastic,[0,s,0]);
    panel([[-1.22,s*y0,z0],[f0-.035,s*y0,z0],[f1-.035,s*y1,z1],[-1.22,s*y1,z1]],white,M.paint,[0,s,0]);
    panel([[f0-.035,s*y0,z0],[f0,s*(y0-.032),z0],[f1,s*(y1-.032),z1],[f1-.035,s*y1,z1]],white,M.paint,[.60,s,.3]);
    panel([[b0+.045,s*y0,z0],[b0,s*(y0-.042),z0],[b1,s*(y1-.042),z1],[b1+.045,s*y1,z1]],black,M.plastic,[-.6,s,.2]);
   }
   panel([[f0,-y0+.032,z0],[f0,y0-.032,z0],[f1,y1-.032,z1],[f1,-y1+.032,z1]],white,M.paint,[1,0,.60]);
   panel([[b0,-y0+.042,z0],[b0,y0-.042,z0],[b1,y1-.042,z1],[b1,-y1+.042,z1]],black,M.plastic,[-1,0,.12]);
  }
  // Black removable hardtop has a gently crowned roof, sculpted rounded
  // perimeter and only the thin roof header ahead of the white A-pillars.
  const roof=[];
  for(const [z,back,front,w,cut] of [[1.018,-2.008,.268,.768,.045],[1.047,-2.02,.278,.780,.055],[1.082,-1.976,.247,.757,.065],[1.094,-1.94,.205,.716,.075]]){
   roof.push([[back+cut,-w,z],[front-cut,-w,z],[front,-w+cut,z],[front,w-cut,z],[front-cut,w,z],[back+cut,w,z],[back,w-cut,z],[back,-w+cut,z]]);
  }
  for(let i=0;i<roof.length-1;i++)for(let j=0;j<8;j++){const k=(j+1)%8,p=[roof[i][j],roof[i][k],roof[i+1][k],roof[i+1][j]];const q=mul(add(p[0],p[1]),.5);panel(p,'#292e31',M.plastic,[q[0]>0?1:-1,q[1],.3])}
  face(roof.at(-1),'#303638',M.plastic,[0,0,1]);
  // Slight molded roof channels and removable Freedom panel seam.
  for(const s of [-1,1])rounded([-.87,s*.44,1.095],[1.77,.048,.012],.006,'#353b3d',M.plastic);
  box([-.57,0,1.097],[.012,1.42,.006],'#1f2527',M.plastic);
  box([-.12,0,1.098],[.84,.009,.005],'#242a2c',M.plastic);
  for(const s of [-1,1]){
   const smap=([x,z],extra=0)=>[x,s*(sideY(z)+.004+extra),z],normal=[0,s,.08];
   // Rear quarter window is in the hardtop; front and rear door frames
   // remain white around their individually shaped glazing.
   const windows=[
    {outer:[[-1.943,.538],[-1.964,.921],[-1.309,.951],[-1.293,.537]],inner:[[-1.909,.569],[-1.93,.89],[-1.342,.918],[-1.331,.568]]},
    {outer:[[-1.181,.540],[-1.195,.954],[-.493,.954],[-.478,.537]],inner:[[-1.147,.571],[-1.16,.919],[-.526,.919],[-.512,.568]]},
    {outer:[[-.383,.538],[-.397,.953],[.208,.953],[.489,.538]],inner:[[-.348,.570],[-.36,.919],[.185,.919],[.438,.570]]}
   ];
   for(const {outer,inner} of windows){
    poly2(outer,p=>smap(p),rubber,M.plastic,normal,.055);
    poly2(inner,p=>smap(p,.003),glass,M.glass,normal,.043);
   }
   // Narrow black window divider inside rear passenger door.
   ribbon([[-1.015,.572],[-1.015,.920]],p=>smap(p,.010),.012,'#1d282c');
   // Narrow window sills, running exactly below the glass.
   for(const [lo,hi] of [[-1.94,-1.29],[-1.18,-.48],[-.38,.49]])rounded([(lo+hi)/2,s*.794,.515],[hi-lo,.030,.024],.009,'#303638',M.plastic);
   // Door seams follow the curved lower corners and rear wheel cutout.
   const bodyY=(x,z)=>{let i=0;while(i<tub.length-2&&x>tub[i+1][0])i++;const a=tub[i],b=tub[i+1],t=clamp((x-a[0])/(b[0]-a[0]),0,1),y=mix(a[1],b[1],t),low=mix(a[2],b[2],t),top=mix(a[3],b[3],t);return y-(z<low+.047?.055*(1-clamp((z-low)/.047,0,1)):z>top-.065?.021*clamp((z-top+.065)/.065,0,1):0)};
   const dmap=([x,z])=>[x,s*(bodyY(x,z)+.006),z];
   const frontDoor=[[-.438,.431],[.553,.431],[.552,-.19],[-.435,-.19]];
   const rearDoor=[[-1.225,.431],[-.458,.431],[-.455,-.19],[-.902,-.19],[-1.105,.075],[-1.225,.22]];
   for(const door of [frontDoor,rearDoor])ribbon(door,dmap,.012,'#6f7a7c',true);
   for(const x of [-1.124,-.313]){
    rounded([x,s*.842,.318],[.176,.048,.046],.016,'#252b2d',M.plastic);
    rounded([x,s*.865,.315],[.112,.008,.021],.005,'#414849',M.plastic);
   }
   for(const x of [-.49,.516])for(const z of [-.075,.322]){
    rounded([x,s*.837,z],[.112,.040,.060],.013,'#e1e4e3',M.paint);
    rounded([x+.043,s*.858,z],[.027,.023,.064],.006,'#bbc1c0',M.metal);
    for(const xx of [x-.035,x+.008])box([xx,s*.859,z],[.016,.005,.015],'#8b9697',M.metal);
   }
   rounded([-.21,s*.858,-.237],[1.46,.14,.087],.022,'#22282b',M.plastic);
   // Mirror on the cowl, realistically set below and outside the A-pillar.
   const mirrorStart=m.vertices.length;
   rounded([.522,s*.831,.551],[.135,.19,.075],.022,black,M.plastic);
   rounded([.500,s*.958,.620],[.167,.188,.192],.034,'#252b2d',M.plastic);
   rounded([.410,s*.958,.623],[.014,.146,.146],.006,'#8d9fa7',M.glass);
   mirrorRanges.push([mirrorStart,m.vertices.length]);
   // Round fuel filler on the left rear quarter, small Trail Rated emblem.
   if(s>0)m.revolve([[.813,.0],[.813,.073],[.832,.073],[.832,.0]],'#262d2f',M.plastic,32,[-1.94,0,.345]);
   m.revolve([[s*.796-.010,0],[s*.796-.010,.043],[s*.796+.010,.043],[s*.796+.010,0]],'#9c4137',M.red,28,[.628,0,.333]);
   // Rubicon high-clearance fenders: horizontal crown, steep sculpted
   // shoulders and open arch, with a deep matte wheel-well liner.
   for(const front of [true,false]){
    const cx=front?1.49:-1.49;
    const I=front?[[-.66,-.20],[-.48,.085],[-.34,.200],[-.24,.226],[.22,.226],[.36,.203],[.46,.104],[.51,.012],[.52,-.035]]:
      [[-.53,-.075],[-.47,.05],[-.36,.145],[-.23,.179],[.21,.179],[.34,.155],[.46,.069],[.55,-.094],[.59,-.20]];
    const O=front?[[-.80,-.20],[-.58,.133],[-.41,.295],[-.26,.322],[.25,.322],[.42,.294],[.56,.171],[.61,.045],[.61,-.025]]:
      [[-.63,-.075],[-.59,.094],[-.43,.235],[-.26,.259],[.24,.259],[.41,.233],[.55,.125],[.67,-.056],[.72,-.20]];
    if(front){for(const p of I)p[0]=JL.flareOffset(p[0],false);for(const p of O)p[0]=JL.flareOffset(p[0],true)}
    // Smooth only the transitions along the arch; broad top of each flare
    // remains flat like a molded factory fender rather than a round tube.
    const inner=roundPath([...I, [I.at(-1)[0],-.39],[I[0][0],-.39]],.037,4).slice(0,I.length*5);
    const outer=roundPath([...O, [O.at(-1)[0],-.39],[O[0][0],-.39]],.040,4).slice(0,O.length*5);
    const P=(p,y)=>[cx+p[0],s*y,p[1]];
    const root=p=>P(p,front?.66:.80);
    if(front){
     // Behind the open wheel well only, not over the tire: dark molded liner
     // hides the otherwise white vertical engine bay walls.
     const boundary=[...I,[I.at(-1)[0],-.38],[I[0][0],-.38]];
     const c=[cx,s*.735,-.085],pts=roundPath(boundary,.027,4);
     for(let k=0;k<pts.length;k++)panel([c,P(pts[k],.735),P(pts[(k+1)%pts.length],.735)],'#1e2426',M.plastic,[0,s,0]);
    }
    for(let j=0;j<inner.length-1;j++){
     const a=inner[j],b=inner[j+1],c=outer[j+1],d=outer[j],mid0=add(mul(a,.12),mul(d,.88)),mid1=add(mul(b,.12),mul(c,.88));
     panel([P(a,1.034),P(b,1.034),P(mid1,1.062),P(mid0,1.062)],flare,M.plastic,[0,s,0]);
     panel([P(mid0,1.062),P(mid1,1.062),P(c,1.036),P(d,1.036)],'#373e40',M.plastic,[0,s,.5]);
     panel([P(d,1.036),P(c,1.036),root(c),root(d)],flare,M.plastic,[0,0,1]);
     panel([P(a,1.034),P(b,1.034),P(b,.57),P(a,.57)],'#151a1c',M.plastic,[0,0,-1]);
    }
   }
   // Front fender daytime running light and orange turn indicator.
   rounded([1.858,s*.895,.120],[.108,.242,.067],.017,'#181e22',M.plastic);
   rounded([1.883,s*.857,.133],[.075,.155,.040],.009,'#e4ecea',M.lamp);
   rounded([1.889,s*.978,.132],[.075,.082,.043],.011,'#df9435',M.lamp);
  }
  // Windshield inset into the slanted white frame, not laid over a vertical
  // block. Edges narrow with the trapezoid, clearly visible from the front.
  const wmap=([y,z],d=.008)=>[frontX(z)+d,y,z];
  poly2([[-.721,.51],[.721,.51],[.68,.991],[-.68,.991]],p=>wmap(p),rubber,M.plastic,[.85,0,.52],.055);
  poly2([[-.683,.546],[.683,.546],[.642,.958],[-.642,.958]],p=>wmap(p,.012),'#304b59',M.glass,[.85,0,.52],.044);
  for(const s of [-1,1]){
   ribbon([[s*.08,.55],[s*.65,.593]],p=>wmap(p,.021),.018,'#181e20');
   ribbon([[s*.21,.551],[s*.49,.57]],p=>wmap(p,.024),.023,'#20272a');
  }
  const lightsStart=m.vertices.length;
  // Seven JL grille slots: black recesses, narrow surround and mesh center.
  for(let j=-3;j<=3;j++){
   const xx=j*.102,outer=[[xx-.033,.075],[xx+.033,.075],[xx+.041,.425],[xx-.041,.425]],inner=[[xx-.022,.093],[xx+.022,.093],[xx+.028,.407],[xx-.028,.407]];
   poly2(outer,p=>add(grilleMap(p),[.009,0,0]),'#11191e',M.plastic,[1,0,0],.036);
   poly2(inner,p=>add(grilleMap(p),[.012,0,0]),'#242c30',M.plastic,[1,0,0],.025);
   for(let k=0;k<8;k++){const z=.102+k*.037;box([1.974+(z-.24)*.027,xx,z],[.007,.038,.010],'#161e21',M.plastic)}
  }
  for(const s of [-1,1]){
   const center=[1.961,s*.518,.285];
   m.revolve([[-.016,0],[-.016,.172],[.012,.172],[.017,0]],'#182125',M.plastic,48,center,'x');
   m.revolve([[.020,.142],[.020,.160],[.029,.160],[.029,.142]],'#dbe7e9',M.lamp,48,center,'x');
   m.revolve([[.022,0],[.022,.137],[.034,.137],[.034,0]],'#718991',M.glass,48,center,'x');
   m.revolve([[.035,0],[.035,.073],[.044,.073],[.044,0]],'#c5d6d9',M.lamp,32,center,'x');
   rounded([2.004,s*.518,.285],[.012,.265,.027],.006,'#e2eeee',M.lamp);
  }
  hoodRanges.push([lightsStart,m.vertices.length]);
  // The standard Rubicon front bumper sits ahead/below the grille with
  // chamfered wing ends, fog lamps and red recovery points.
  rounded([1.825,0,-.052],[.14,1.30,.12],.02,black,M.plastic);
  rounded([1.9785,0,-.101],[.425,1.30,.208],.046,'#242b2e',M.plastic);
  for(const s of [-1,1]){
   rounded([1.9655,s*.802,-.102],[.400,.414,.213],.057,'#30383a',M.plastic);
   rounded([2.161,s*.731,-.099],[.027,.286,.149],.016,'#171e20',M.plastic);
   m.revolve([[-.008,0],[-.008,.061],[.012,.061],[.012,0]],'#c2d1d2',M.lamp,32,[2.179,s*.73,-.100],'x');
   // Red steel tow hook, cast shape with a real opening.
   const p=[1.985,s*.365,.043];m.revolve([[-.025,.043],[-.025,.075],[.025,.075],[.025,.043]],'#a92e27',M.red,30,p,'y');
  }
  rounded([2.114,0,-.076],[.135,.80,.113],.025,'#353c3e',M.plastic);
  // Tailgate and rear body: upright wrapped tail lamps and a broad rear
  // window recessed in the hardtop; spare is a real separate rotated wheel.
  const backMap=([y,z],d=.009)=>[rearX(z)-d,y,z];
  poly2([[-.694,.52],[.694,.52],[.668,.976],[-.668,.976]],p=>backMap(p),rubber,M.plastic,[-1,0,.15],.050);
  poly2([[-.65,.561],[.65,.561],[.627,.939],[-.627,.939]],p=>backMap(p,.014),'#293d47',M.glass,[-1,0,.15],.035);
  ribbon([[.22,.57],[-.42,.73]],p=>backMap(p,.022),.021,'#182024');
  rounded([-2.153,0,.201],[.064,1.41,.411],.019,white,M.paint);
  rounded([-2.19,0,-.115],[.288,1.92,.211],.048,'#282f31',M.plastic);
  for(const s of [-1,1]){
   rounded([-2.144,s*.758,.244],[.185,.192,.250],.034,'#222a2e',M.plastic);
   rounded([-2.224,s*.758,.244],[.033,.147,.207],.015,'#9b2b26',M.red);
   rounded([-2.247,s*.758,.244],[.022,.103,.155],.011,'#d43c31',M.red);
   rounded([-2.261,s*.758,.241],[.011,.055,.062],.008,'#e2e8e4',M.lamp);
   rounded([-2.14,s*.842,.243],[.125,.024,.165],.012,'#8c2525',M.red);
  }
  rounded([-2.241,-.58,-.06],[.035,.315,.135],.010,'#20282b',M.plastic);
  rounded([-2.264,-.58,-.06],[.013,.27,.092],.004,'#dfe5e1',M.paint);
  rounded([-2.235,0,.385],[.215,.39,.33],.035,black,M.plastic);
  rounded([-2.212,0,.805],[.10,.21,.068],.018,'#a72e29',M.red);
  m.mirrorRanges=mirrorRanges;
  m.fasciaRange=[fasciaStart,fasciaEnd];
  for(let i=0;i<m.vertices.length;i+=10){
   const v=m.vertices,p=v.slice(i,i+3),mirror=mirrorRanges.some(([a,b])=>i>=a&&i<b),hood=hoodRanges.some(([a,b])=>i>=a&&i<b),q=hood?JL.hoodPoint(p):p,d=JL.bodyJacobian(q,mirror);
   if(hood&&p[0]>JL.hoodAnchor)d[0]*=JL.hoodSlope;
   const mapped=JL.bodyPoint(q,mirror),normal=unit([v[i+3]/d[0],v[i+4]/d[1],v[i+5]/d[2]]);
   for(let j=0;j<3;j++){v[i+j]=mapped[j];v[i+3+j]=normal[j]}
  }
  return m;
 }
 function differentialMesh(){const m=new Mesh();m.rounded([0,0,0],[.31,.27,2*(JL.tireRadius-JL.groundClearance)],.080,'#485254',M.metal);return m}
 function cylinderUnit(r,col,mat=M.metal){const m=new Mesh();m.revolve([[-.5,0],[-.5,r],[.5,r],[.5,0]],col,mat,20);return m}
 function springUnit(){const m=new Mesh(),N=60,turns=5,rr=.084,wire=.015;const ids=[];
  for(let i=0;i<=N;i++){const a=turns*TAU*i/N,y=i/N-.5;for(let j=0;j<8;j++){const b=j*TAU/8,n=[Math.cos(a)*Math.cos(b),Math.sin(b),Math.sin(a)*Math.cos(b)];ids.push(m.v([(rr+wire*Math.cos(b))*Math.cos(a),y+wire*Math.sin(b),(rr+wire*Math.cos(b))*Math.sin(a)],n,rgba('#6f7776'),M.metal))}}
  for(let i=0;i<N;i++)for(let j=0;j<8;j++)m.quad(ids[i*8+j],ids[i*8+(j+1)%8],ids[(i+1)*8+(j+1)%8],ids[(i+1)*8+j]);return m
 }
 function random(seed){let n=seed>>>0;return ()=>{n=(Math.imul(n,1664525)+1013904223)>>>0;return n/4294967296}}
 const land=(world,x,y)=>{if(world.open)return world.terrain(x,y);const q=Math.abs(y),h=world.terrain(x,y),blend=sm(6.4,13,q);return h+blend*(.5+.65*Math.sin(x*.11+y*.15)+.43*Math.sin(x*.24-y*.28)+.25*Math.cos(y*.45+x*.18))};
 const baseColor={road:'#777f80',dirt:'#a48b66',mud:'#64503d',rock:'#b0aa96',grass:'#7e9263',slab:'#929e99'};
 function groundColor(world,x,y,h,n){let type=world.open?world.surface(x,y):Math.abs(y)>5.4?'grass':world.surface(x,y);
  const noise=.96+.035*Math.sin(x*5.13+y*8.01)+.035*Math.cos(x*7.37-y*5.82),slope=1-n[2];
  const base=rgba(baseColor[type]||baseColor.dirt);let c=mul(base,noise*(type==='rock'?(1-.23*slope):1));
  if(type==='mud')c=mul(c,1-.34*world.mudness(x,y));
  if(type==='grass')c=c.map((v,i)=>v*(.93+.13*Math.sin(x*.73+y*.82))+(i===1?.018:0));
  return {c,mat:M[type]??M.dirt};
 }
 function terrainChunk(world,index){
  const m=new Mesh(),x0=index*10,dx=.25,N=40,ys=[];
  for(let y=-42;y<-22;y+=2)ys.push(y);
  for(let y=-22;y<-7;y+=1)ys.push(y);
  for(let i=0;i<=56;i++)ys.push(-7+i*.25);
  for(let y=8;y<=22;y+=1)ys.push(y);
  for(let y=24;y<=42;y+=2)ys.push(y);
  const nx=N+1,ny=ys.length,heights=[];
  for(let j=0;j<ny;j++)for(let i=0;i<nx;i++)heights.push(land(world,x0+i*dx,ys[j]));
  const H=(i,j)=>heights[clamp(j,0,ny-1)*nx+clamp(i,0,N)];
  for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
   const x=x0+i*dx,y=ys[j],z=H(i,j),gx=(H(i+1,j)-H(i-1,j))/((i===0||i===N)?dx:2*dx),yj0=Math.max(0,j-1),yj1=Math.min(ny-1,j+1),gy=(H(i,yj1)-H(i,yj0))/Math.max(.25,ys[yj1]-ys[yj0]),n=unit([-gx,-gy,1]);
   const {c,mat}=groundColor(world,x,y,z,n);m.v([x,y,z],n,c,mat);
  }
  for(let j=0;j<ny-1;j++)for(let i=0;i<N;i++){const k=j*nx+i;m.quad(k,k+1,k+nx+1,k+nx)}
  // Road stripes at start and finish are visual landmarks only.
  for(const [a,b] of [[-2,6],[86.6,world.finish+4]])for(let x=Math.max(a,x0);x<Math.min(b,x0+10);x+=.65)for(const y of [-4.43,4.43]){
    const x2=Math.min(x+.65,b),p=(u,v)=>[u,v,land(world,u,v)+.016];m.face([p(x,y-.025),p(x2,y-.025),p(x2,y+.025),p(x,y+.025)],'#ddd8c5',M.road,[0,0,1])
  }
  if(world.finish>=x0&&world.finish<x0+10)for(let i=0;i<24;i++){
   const x=world.finish,y=-4.8+i*.4,p=(u,v)=>[u,v,land(world,u,v)+.023];m.face([p(x-.16,y),p(x+.16,y),p(x+.16,y+.4),p(x-.16,y+.4)],i%2?'#41494a':'#e6e5d8',M.road,[0,0,1])
  }
  return m;
 }
 // Free-roaming terrain uses square chunks in both x and y, not a strip.
 function expeditionChunk(world,ix,iy){
  const m=new Mesh(),size=16,N=40,d=size/N,n=N+1,x0=ix*size,y0=iy*size,h=[];
  for(let j=0;j<=N;j++)for(let i=0;i<=N;i++)h.push(world.terrain(x0+i*d,y0+j*d));
  const H=(i,j)=>h[clamp(j,0,N)*n+clamp(i,0,N)];
  for(let j=0;j<=N;j++)for(let i=0;i<=N;i++){
   const x=x0+i*d,y=y0+j*d,z=H(i,j),gx=((i===N?world.terrain(x+d,y):H(i+1,j))-(i===0?world.terrain(x-d,y):H(i-1,j)))/(2*d),gy=((j===N?world.terrain(x,y+d):H(i,j+1))-(j===0?world.terrain(x,y-d):H(i,j-1)))/(2*d),normal=unit([-gx,-gy,1]);
   if(world.region){
    const type=world.surface(x,y),wet=world.mudness(x,y),stone=world.region.rocky(x,y),pad=world.region.roadAt(x,y).d;
    // Material weights interpolate continuously instead of interpolating
    // integer material IDs (which used to create spurious colored bands).
    const mud=sm(.18,.48,wet),rock=sm(.22,.58,stone)*(1-mud),bare=type==='dirt'?(pad<=0?1:.75):.10+.20*sm(.2,.48,1-normal[2]);
    m.v([x,y,z],normal,[mud,rock,bare*(1-mud-rock)],-1);
   }else{const {c,mat}=groundColor(world,x,y,z,normal);m.v([x,y,z],normal,c,mat)}

  }
  for(let j=0;j<N;j++)for(let i=0;i<N;i++){const k=j*n+i;m.quad(k,k+1,k+n+1,k+n)}
  return m
 }
 // Layered irregular branches instead of the former simple green triangles.
 function pine(m,t,world){
  const rnd=random(t.seed),z=world.terrain(t.x,t.y),h=t.h,center=[t.x,t.y,z],r=t.spread;
  m.revolve([[0,t.radius*1.35],[h*.25,t.radius*.82],[h*.62,t.radius*.47],[h*.98,.025]],'#665346',M.wood,9,center,'z');
  // Natural layered limbs carry small, overlapping, cutout needle sprays.
  // Ragged branching avoids the geometric "stacked cone" silhouette.
  const tiers=9;
  for(let k=0;k<tiers;k++){
   const height=h*(.18+k*.085),rr=r*(1-k*.092),branches=8+(k%2),phase=rnd()*TAU;
   for(let b=0;b<branches;b++){
    const a=phase+b*TAU/branches+(rnd()-.5)*.24,dx=Math.cos(a),dy=Math.sin(a),s=rr*(.75+.40*rnd()),base=z+height,tip=base-.12+.27*rnd();
    // Main radial woody limb, scaled to the physical trunk.
    const tipPoint=[t.x+dx*s*.86,t.y+dy*s*.86,tip];
    const start=[t.x,t.y,base+.10],br=.026*(1-k*.055);
    m.face([[start[0]-dy*br,start[1]+dx*br,start[2]],[start[0]+dy*br,start[1]-dx*br,start[2]],[tipPoint[0],tipPoint[1],tipPoint[2]]],'#6b5947',M.wood);
    for(let j=0;j<6;j++){
     const progress=.19+j*.135,sgn=j%2?1:-1,ang=a+sgn*(.42+.36*rnd()),ux=Math.cos(ang),uy=Math.sin(ang),length=s*(.54-.21*progress)*(.79+.36*rnd()),width=length*(.30+.17*rnd());
     const cx=t.x+dx*s*progress,cy=t.y+dy*s*progress,cz=mix(base+.14,tip,progress)+(.04+rnd()*.09),ex=cx+ux*length,ey=cy+uy*length,ez=cz+.06+rnd()*.12;
     const c=['#40563a','#566e43','#677b4c','#748459'][Math.floor(rnd()*4)];
     // Thin crossed sprays with serrated edges and textured gaps.
     m.face([[cx,cy,cz],[cx+ux*length*.30-uy*width,cy+uy*length*.30+ux*width,cz+.045],[cx+ux*length*.68-uy*width*.63,cy+uy*length*.68+ux*width*.63,ez],[ex,ey,ez],
      [cx+ux*length*.76+uy*width*.55,cy+uy*length*.76-ux*width*.55,ez-.025],[cx+ux*length*.30+uy*width,cy+uy*length*.30-ux*width,cz-.045]],c,8);
     m.face([[cx,cy,cz],[cx+ux*length*.36,cy+uy*length*.36,cz+width*.73],[ex,ey,ez],[cx+ux*length*.42,cy+uy*length*.42,cz-width*.46]],c,8);
    }
   }
  }
  for(let j=0;j<5;j++){const a=j*TAU/5,p=r*.19;const x=t.x+Math.cos(a)*p,y=t.y+Math.sin(a)*p;m.face([[t.x,t.y,z+h*.88],[x,y,z+h*.91],[t.x,t.y,z+h*1.04]],'#677b4c',8)}

 }
 function expeditionScenery(world,ix,iy){
  const m=new Mesh(),rnd=random((world.seed*928371+ix*71237+iy*43121)>>>0),x0=ix*16,y0=iy*16;
  // Meadow clumps with curved tapered blades, reed clusters and seed heads.
  for(let i=0;i<240;i++){
   const x=x0+rnd()*16,y=y0+rnd()*16,typ=world.surface(x,y),wet=world.mudness(x,y);
   if(typ!=='grass'&&(typ!=='mud'||wet>.68)&&!(typ==='dirt'&&rnd()<.055))continue;
   const density=.57+.28*Math.sin(x*.65+y*.35)*Math.sin(y*.57-x*.28);if(rnd()>density)continue;
   const z=world.terrain(x,y),h=(typ==='mud'?.27:.115)+rnd()*(typ==='mud'?.40:.22),base=rnd()<.22?'#a4a173':rnd()<.52?'#69794b':'#536b40';
   const amount=5+Math.floor(rnd()*3);
   for(let k=0;k<amount;k++){
    const a=rnd()*TAU,dx=Math.cos(a),dy=Math.sin(a),spread=.09+rnd()*.14,px=x+dx*spread*.45,py=y+dy*spread*.45,sz=h*(.55+.65*rnd()),w=(.016+rnd()*.023);
    const p0=[px-dy*w,py+dx*w,z-.018],p1=[px+dy*w,py-dx*w,z-.018],p2=[px+dx*spread*.44+dy*w*.55,py+dy*spread*.44-dx*w*.55,z+sz*.62],p3=[px+dx*spread*.44-dy*w*.55,py+dy*spread*.44+dx*w*.55,z+sz*.62],tip=[px+dx*spread,py+dy*spread,z+sz];
    m.face([p0,p1,p2,p3],base,M.leaf);m.face([p3,p2,tip],rnd()<.36?'#97a36b':base,M.leaf);
   }
   if(typ==='mud'&&rnd()<.24){const r=.02; m.revolve([[h*.55,r*.7],[h*.7,r],[h*.92,r],[h*.98,0]],'#89704e',M.wood,6,[x,y,z],'z')}
  }
  if(world.region){
   for(const t of world.region.treesNear(x0+8,y0+8,8.01))if(t.x>=x0&&t.x<x0+16&&t.y>=y0&&t.y<y0+16)pine(m,t,world);
   // Destination signs sit beyond the usable delivery circle. Small, readable
   // landmarks without fictitious buildings obstructing the player.
   for(const site of world.region.sites){
    const [x,y]=site.point;if(x<x0||x>=x0+16||y<y0||y>=y0+16)continue;
    const z=world.terrain(x,y);const r=5.1;
    for(const theta of [0,Math.PI*.5,Math.PI,Math.PI*1.5]){const xx=x+Math.cos(theta)*r,yy=y+Math.sin(theta)*r,zz=world.terrain(xx,yy);m.revolve([[0,.035],[.45,.035],[.48,.065],[.57,.065],[.60,0]],'#c5b778',M.wood,8,[xx,yy,zz],'z')}
   }
  }
  return m
 }
 function routeMesh(world){const m=new Mesh();for(const q of world.guide||[])m.face(q.points,q.color,30,[0,0,1]);return m}
 function sceneryChunk(world,index){
  const m=new Mesh(),rnd=random((world.seed*928371+index*71237)>>>0),x0=index*10;
  // Grass tufts and shrubs along the shoulder, always beyond driveable ground.
  for(let i=0;i<110;i++){
   const x=x0+rnd()*10,y=(rnd()<.5?-1:1)*(5.45+rnd()*8.5),z=land(world,x,y),height=.075+rnd()*.23,shade=rnd()<.42?'#61784b':'#87945a';
   for(let j=0;j<3;j++){const a=rnd()*TAU,r=.035,px=Math.cos(a)*r,py=Math.sin(a)*r;m.face([[x-px,y-py,z],[x+px,y+py,z],[x+px*1.6,y+py*1.6,z+height]],shade,M.leaf,[0,0,1])}
  }
  // Rounded stones beside the route, no hidden obstacles within the driving area.
  for(let i=0;i<12;i++){
   const x=x0+rnd()*10,y=(rnd()<.5?-1:1)*(5.65+rnd()*5),z=land(world,x,y),r=.13+rnd()*.29;
   const stone=new Mesh();stone.rounded([0,0,r*.17],[r*1.35,r*1.0,r*.80],r*.23,rnd()<.5?'#8f8e80':'#a7a28d',M.rock);m.append(stone,product(translate([x,y,z]),rz(rnd()*TAU)))
  }
  // Sparse conifers outside the main course. No model can cover the driving
  // corridor itself; scenery is entirely decorative.
  for(let i=0;i<5;i++){
   const x=x0+rnd()*10,y=(rnd()<.48?-1:1)*(14.5+rnd()*7),z=land(world,x,y),height=1.6+rnd()*3.2;
   m.revolve([[0,0],[0,.075],[height*.61,.045],[height*.61,0]],'#60513f',M.wood,8,[x,y,z],'z');
   for(let t=0;t<3;t++){
    const off=height*(.18+t*.20),hh=height*(.53-t*.045),r=height*(.20-t*.033);
    m.revolve([[off,0],[off,r*.68],[off+.07,r],[off+hh,r*.055],[off+hh,0]],t%2?'#506b43':'#59794d',M.leaf,10,[x,y,z],'z');
   }
  }
  return m
 }
 const MAIN_VS=`#version 300 es
 precision highp float;
 layout(location=0) in vec3 aPos;
 layout(location=1) in vec3 aNormal;
 layout(location=2) in vec3 aColor;
 layout(location=3) in float aMat;
 uniform mat4 uModel,uViewProj,uLightProj;
 out vec3 vWorld,vNormal,vColor;
 out vec4 vShadow;
 out float vMat;
 void main(){
  vec4 p=uModel*vec4(aPos,1.0);
  vWorld=p.xyz;vNormal=normalize(mat3(uModel)*aNormal);vColor=aColor;vMat=aMat;
  vShadow=uLightProj*p;gl_Position=uViewProj*p;
 }`;
 const MAIN_FS=`#version 300 es
 precision highp float;
 in vec3 vWorld,vNormal,vColor;
 in vec4 vShadow;
 in float vMat;
 uniform vec3 uLight,uViewDir;
 uniform sampler2D uShadow;
 uniform vec2 uShadowPixel;
 uniform float uShadows,uMud;
 uniform vec3 uCar;
 uniform highp sampler2DArray uLand;
 out vec4 outColor;
 float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
 float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
 float shadow(float nl){
   if(uShadows<.5)return 1.;
   vec3 q=vShadow.xyz/vShadow.w*.5+.5;
   if(q.x<.006||q.x>.994||q.y<.006||q.y>.994||q.z<0.||q.z>1.)return 1.;
   float bias=.00055+.00095*(1.-nl),z=q.z-bias;
   float s=0.;
   for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){vec2 off=vec2(float(i),float(j))*uShadowPixel*1.2;s+=step(z,texture(uShadow,q.xy+off).r);}
   return .42+.58*s/9.;
 }
 void main(){
   vec3 n=normalize(vNormal);float k=vMat;vec3 c=vColor;
   if(k>29.5){outColor=vec4(c,.55);return;}
   float gran=noise(vWorld.xy*14.7),large=noise(vWorld.xy*1.6),mid=noise(vWorld.xy*5.3);
   if((k>5.5&&k<6.5)||(k>7.5&&k<8.5)){
    // Fade nearby branches out of the way of the car while leaving trunks.
    float dist=length(vWorld.xy-uCar.xy);
    if(vWorld.z>uCar.z+.65&&dist<4.2&&hash(floor(gl_FragCoord.xy))>smoothstep(1.7,4.2,dist))discard;
   }
   float shin=0.04,ph=22.;
   if(k<-.5){
     // Four original seamless high-resolution materials with mipmaps,
     // world-space coordinates, larger color fields and wet highlights.
     vec2 u=vWorld.xy*.80, b=vWorld.xy*.16;
     float m=clamp(c.x,0.,1.),r=clamp(c.y,0.,1.-m),d=clamp(c.z,0.,1.-m-r),g=1.-m-r-d;
     vec4 grass=texture(uLand,vec3(u,0.)),dirt=texture(uLand,vec3(u*.86,1.)),mud=texture(uLand,vec3(u*.77,2.)),rock=texture(uLand,vec3(u*1.17,3.));
     float broad=noise(b*.75)*.6+noise(b*2.7)*.4,colorPatch=noise(vWorld.xy*.42);
     c=(grass.rgb*g+dirt.rgb*d+mud.rgb*m+rock.rgb*r)*(.80+.34*broad);
     c*=mix(vec3(.95,1.04,.96),vec3(1.10,1.01,.93),colorPatch*.78);
     // Analytic bump lighting from the material height channel.
     float hTex=grass.a*g+dirt.a*d+mud.a*m+rock.a*r;
     vec3 dp1=dFdx(vWorld),dp2=dFdy(vWorld),v1=cross(dp2,n),v2=cross(n,dp1);
     float det=dot(dp1,v1);
     if(abs(det)>1.e-7){vec3 slope=(dFdx(hTex)*v1+dFdy(hTex)*v2)/det;n=normalize(n-slope*(.013+.038*r+.009*m));}
     shin=.018+.27*m*pow(max(0.,n.z),4.)+.026*r;ph=m>.15?46.:21.;
   }else if(k>7.5&&k<8.5){
     float needles=noise(vWorld.xy*22.+vWorld.z*vec2(6.7,7.3));
     if(needles<.19)discard;
     c*=.77+.32*needles+.16*mid;shin=.012;ph=12.;
     n=normalize(n+vec3((gran-.5)*.32,(mid-.5)*.32,.30));
   }else if(k<7.5){
     // Terrain detail is world-anchored and not extra collision geometry.
     float textureValue=.90+.15*large+.11*(mid-.5)+.10*(gran-.5);
     if(k>2.65&&k<3.60){float strata=.5+.5*sin(vWorld.z*18.+large*5.+vWorld.x*.75);textureValue*=.90+.14*strata+.08*gran;}
     if(k>1.45&&k<2.55){textureValue*=.80+.19*mid+.19*large;shin=.24;ph=34.;}
     if(k>3.60&&k<4.55)textureValue*=.88+.20*large+.12*gran;
     if(k>5.5&&k<6.5)textureValue*=.75+.35*large+.20*gran;
     if(k>6.5&&k<7.5){float bark=noise(vec2(vWorld.x*18.+vWorld.y*11.,vWorld.z*1.9));textureValue*=.68+.54*bark;}
     if(k<.55){textureValue=.94+.09*gran+.07*mid;shin=.10;}
     if(k>4.55&&k<5.55){textureValue=.94+.13*mid+.06*gran;shin=.13;}
     c*=textureValue;
   } else if(k>9.5){
     if(k<10.5){shin=.30;ph=74.;float lower=1.-smoothstep(.2,.8,vWorld.z);c=mix(c,c*vec3(.75,.63,.47),uMud*lower*.32);}
     else if(k<11.5){shin=.10;ph=24.;}
     else if(k<12.5){shin=.51;ph=75.;float fres=pow(1.-abs(dot(n,uViewDir)),3.);c=mix(c,vec3(.54,.67,.73),fres*.48);c*=.84+.16*max(0.,n.z);}
     else if(k<13.5){shin=.58;ph=55.;}
     else if(k<14.5){c*=.86+.25*gran;shin=.035;ph=12.;}
     else {shin=.55;ph=70.;}
   }
   float diffuse=max(0.,dot(n,uLight)),visibility=shadow(diffuse);
   vec3 h=normalize(uLight+uViewDir);
   float spec=pow(max(0.,dot(n,h)),ph)*shin*visibility;
   float ambient=.40+.23*max(0.,n.z);
   vec3 lin=pow(max(c,vec3(.003)),vec3(2.2));
   vec3 light=vec3(.76,.87,1.)*ambient + vec3(1.,.938,.81)*diffuse*.88*visibility;
   vec3 result=lin*light+vec3(1.,.95,.87)*spec;
   if(k>14.5&&k<15.5)result+=lin*.16;
   vec3 finalColor=pow(clamp(result,0.,1.),vec3(1./2.2));
   if(k<8.5){float fog=smoothstep(20.,88.,length(vWorld.xy-uCar.xy));finalColor=mix(finalColor,vec3(.69,.75,.73),fog*.58);}
   outColor=vec4(finalColor,1.);
 }`;
 const DEPTH_VS=`#version 300 es
 precision highp float;
 layout(location=0) in vec3 aPos;
 layout(location=3) in float aMat;
 uniform mat4 uModel,uLightProj;
 out vec3 vWorld;out float vMat;
 void main(){vec4 p=uModel*vec4(aPos,1.);vWorld=p.xyz;vMat=aMat;gl_Position=uLightProj*p;}`;
 const DEPTH_FS=`#version 300 es
 precision highp float;
 in vec3 vWorld;in float vMat;
 float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
 float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
 void main(){if(vMat>7.5&&vMat<8.5&&noise(vWorld.xy*22.+vWorld.z*vec2(6.7,7.3))<.19)discard;}`;
 const SKY_VS=`#version 300 es
 out vec2 uv;
 void main(){vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));uv=p;gl_Position=vec4(p*2.-1.,0.,1.);}`;
 const SKY_FS=`#version 300 es
 precision mediump float;
 in vec2 uv;out vec4 outColor;
 void main(){float y=clamp(uv.y,0.,1.);vec3 c=mix(vec3(.83,.85,.80),vec3(.47,.65,.78),pow(y,.65));outColor=vec4(c,1.);}`;
 // Pure deterministic, tileable texture synthesis. No network assets; the
 // texture array is built once on startup and retained with mipmaps.
 function materialTextures(gl){
  const N=512, layers=4, tex=gl.createTexture(),data=new Uint8Array(N*N*4*layers);
  const fract=x=>x-Math.floor(x),hash=(x,y,s)=>{let n=Math.imul(x+Math.imul(y,1973)+s*9277,0x45d9f3b);n=Math.imul((n>>>16)^n,0x45d9f3b);return ((n>>>16)^n)>>>0};
  const cellHash=(x,y,n,seed)=>hash((x%n+n)%n,(y%n+n)%n,seed)/4294967295;
  function noise(x,y,n,s){const a=Math.floor(x*n),b=Math.floor(y*n),u=fract(x*n),v=fract(y*n),f=u*u*(3-2*u),g=v*v*(3-2*v);return mix(mix(cellHash(a,b,n,s),cellHash(a+1,b,n,s),f),mix(cellHash(a,b+1,n,s),cellHash(a+1,b+1,n,s),f),g)}
  // Each layer has a coherent palette and different surface morphology.
  // Random grain and subpixel highlights are deliberately mip-filtered.
  for(let l=0;l<layers;l++)for(let y=0;y<N;y++)for(let x=0;x<N;x++){
   const u=x/N,v=y/N,s=l*19+3,a=noise(u,v,8,s),b=noise(u,v,32,s+1),c=noise(u,v,96,s+3),d=noise(u,v,256,s+7),gr=hash(x,y,s+11)/4294967295;
   let rgb,height;
   if(l===0){
    const blades=noise(u,v,144,s+17),thatch=sm(.54,.84,noise(u,v,18,s+24)),moss=sm(.21,.76,a*.55+b*.45);
    rgb=[mix(83,131,thatch),mix(97,130,moss*.65+thatch*.35),mix(56,85,thatch)];const light=.70+.30*b+.24*c+.22*d+.12*gr+.12*blades;rgb=rgb.map(q=>q*light);height=.29+.40*blades+.16*c+.12*b;
   }else if(l===1){
    const pebble=sm(.61,.86,c*.67+b*.33),grain=.72+.27*b+.16*d+.14*gr;
    rgb=[mix(131,194,pebble),mix(111,179,pebble),mix(82,147,pebble)].map(q=>q*grain);height=.23+.47*pebble+.20*d+.10*b;
   }else if(l===2){
    const patch=sm(.36,.68,a*.66+b*.34),dark=sm(.55,.88,b*.54+c*.46),grain=.77+.24*c+.16*d+.12*gr;
    rgb=[mix(76,132,patch),mix(54,99,patch),mix(39,70,patch)].map(q=>q*grain*(1-.18*dark));height=.34+.24*b+.16*c-.15*dark;
   }else{
    // Irregular fractured strata, small fissures and exposed lighter stone.
    const warp=noise(u,v,12,s+25),vein=Math.abs(Math.sin(TAU*(u*11+v*7+.72*warp+.22*b))),crack=1-sm(.03,.16,vein),t=sm(.21,.80,a*.5+b*.32+c*.18);
    rgb=[mix(104,190,t),mix(101,179,t),mix(93,157,t)].map(q=>q*(.91+.14*d+.09*gr-.24*crack));height=.36+.31*t+.16*c-.22*crack;
   }
   const i=((l*N+y)*N+x)*4;data[i]=clamp(rgb[0],0,255);data[i+1]=clamp(rgb[1],0,255);data[i+2]=clamp(rgb[2],0,255);data[i+3]=clamp(height*255,0,255);
  }
  gl.bindTexture(gl.TEXTURE_2D_ARRAY,tex);gl.texImage3D(gl.TEXTURE_2D_ARRAY,0,gl.RGBA8,N,N,layers,0,gl.RGBA,gl.UNSIGNED_BYTE,data);gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_WRAP_S,gl.REPEAT);gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_WRAP_T,gl.REPEAT);
  const ext=gl.getExtension('EXT_texture_filter_anisotropic');if(ext)gl.texParameterf(gl.TEXTURE_2D_ARRAY,ext.TEXTURE_MAX_ANISOTROPY_EXT,Math.min(4,gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
  return tex
 }
 // The original, photographic game texture atlas is shipped with the PWA.
 // Convert it into repeatable layers; only the edges are gently matched.
 // Synthetic materials remain usable on low-memory devices or a failed load.
 function loadPhotographicTerrain(gl,tex){
  if(typeof Image==='undefined'||typeof document==='undefined')return;
  const image=new Image();image.onload=()=>{
   try{
    if(gl.isContextLost()||!gl.isTexture(tex))return;
    const N=512,canvas=document.createElement('canvas');canvas.width=canvas.height=N;
    const ctx=canvas.getContext('2d',{willReadFrequently:true}),data=new Uint8Array(N*N*4*4),edge=24,w=image.naturalWidth/2,h=image.naturalHeight/2;
    for(let l=0;l<4;l++){
     ctx.clearRect(0,0,N,N);ctx.drawImage(image,(l%2)*w+2,Math.floor(l/2)*h+2,w-4,h-4,0,0,N,N);
     const d=ctx.getImageData(0,0,N,N).data;
     // Corresponding edge pixels converge to identical colors.
     for(let i=0;i<edge;i++){const f=(1-sm(0,edge,i))*.5;
      for(let j=0;j<N;j++)for(let c=0;c<3;c++){
       let a=(j*N+i)*4+c,b=(j*N+N-1-i)*4+c,v=d[a],q=d[b];d[a]=mix(v,q,f);d[b]=mix(q,v,f)
      }
     }
     for(let i=0;i<edge;i++){const f=(1-sm(0,edge,i))*.5;
      for(let j=0;j<N;j++)for(let c=0;c<3;c++){
       let a=(i*N+j)*4+c,b=((N-1-i)*N+j)*4+c,v=d[a],q=d[b];d[a]=mix(v,q,f);d[b]=mix(q,v,f)
      }
     }
     const boost=[1.15,1.05,1.22,1.02][l],offset=l*N*N*4;
     for(let i=0;i<d.length;i+=4){data[offset+i]=Math.min(255,d[i]*boost);data[offset+i+1]=Math.min(255,d[i+1]*boost);data[offset+i+2]=Math.min(255,d[i+2]*boost);
       const lum=(d[i]*.299+d[i+1]*.587+d[i+2]*.114)/255;
       data[offset+i+3]=255*clamp(.17+lum*1.12,0,1)}
    }
    gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D_ARRAY,tex);gl.texSubImage3D(gl.TEXTURE_2D_ARRAY,0,0,0,0,N,N,4,gl.RGBA,gl.UNSIGNED_BYTE,data);gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
   }catch(e){console.warn('Geländetextur: prozedurale Ersatzgrafik',e)}
  };image.src='./terrain-materials.webp';
 }
 function create(canvas){
  const gl=canvas.getContext('webgl2',{alpha:false,antialias:true,depth:true,stencil:false,powerPreference:'high-performance',preserveDrawingBuffer:false});
  if(!gl)throw Error('WebGL2 nicht verfügbar');
  const program=(vs,fs)=>{
   const compile=(type,source)=>{const shader=gl.createShader(type);gl.shaderSource(shader,source);gl.compileShader(shader);if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)){const msg=gl.getShaderInfoLog(shader);gl.deleteShader(shader);throw Error(msg||'Shader konnte nicht kompiliert werden')}return shader};
   const v=compile(gl.VERTEX_SHADER,vs),f=compile(gl.FRAGMENT_SHADER,fs),p=gl.createProgram();gl.attachShader(p,v);gl.attachShader(p,f);gl.linkProgram(p);gl.deleteShader(v);gl.deleteShader(f);
   if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p)||'Shader-Link fehlgeschlagen');
   return p;
  };
  const main=program(MAIN_VS,MAIN_FS),depth=program(DEPTH_VS,DEPTH_FS),sky=program(SKY_VS,SKY_FS),landTex=materialTextures(gl);
  loadPhotographicTerrain(gl,landTex);
  const uniforms=(p,names)=>Object.fromEntries(names.map(n=>[n,gl.getUniformLocation(p,n)]));
  const A=uniforms(main,['uModel','uViewProj','uLightProj','uLight','uViewDir','uShadow','uShadowPixel','uShadows','uMud','uCar','uLand']),D=uniforms(depth,['uModel','uLightProj']);
  function upload(mesh){
   const vao=gl.createVertexArray(),vb=gl.createBuffer(),ib=gl.createBuffer();gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,vb);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(mesh.vertices),gl.STATIC_DRAW);
   for(const [i,n,offset] of [[0,3,0],[1,3,12],[2,3,24],[3,1,36]]){gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,n,gl.FLOAT,false,40,offset)}
   gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ib);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint32Array(mesh.indices),gl.STATIC_DRAW);gl.bindVertexArray(null);return {vao,vb,ib,count:mesh.indices.length}
  }
  function free(m){if(!m)return;gl.deleteVertexArray(m.vao);gl.deleteBuffer(m.vb);gl.deleteBuffer(m.ib)}
  const body=upload(jlMesh()),wheel=upload(wheelMesh()),axle=upload(cylinderUnit(.067,'#303a3a')),shock=upload(cylinderUnit(.041,'#878e8a')),spring=upload(springUnit());
  const differential=upload(differentialMesh());
  const spareMount=product(translate([JL.spareX,0,JL.spareZ]),rz(PI/2));
  const chunks=new Map();let seed=null,rutMesh=null,rutSignature='',frameNo=0,guideMesh=null,guideRevision=-1;
  let ratio=1.65,mean=16.7,lastTime=0,lastResize=0,shadowEnabled=true;
  const shadowSize=1536,shadowTex=gl.createTexture(),shadowFbo=gl.createFramebuffer();
  gl.bindTexture(gl.TEXTURE_2D,shadowTex);gl.texImage2D(gl.TEXTURE_2D,0,gl.DEPTH_COMPONENT24,shadowSize,shadowSize,0,gl.DEPTH_COMPONENT,gl.UNSIGNED_INT,null);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.bindFramebuffer(gl.FRAMEBUFFER,shadowFbo);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,shadowTex,0);gl.drawBuffers([gl.NONE]);gl.readBuffer(gl.NONE);shadowEnabled=gl.checkFramebufferStatus(gl.FRAMEBUFFER)===gl.FRAMEBUFFER_COMPLETE;gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  function invalidate(){for(const q of chunks.values()){free(q.ground);free(q.scenery)}chunks.clear();free(rutMesh);rutMesh=null;rutSignature='';free(guideMesh);guideMesh=null;guideRevision=-1;}
  function chunk(world,i){let q=chunks.get(i);if(!q){q={ground:upload(terrainChunk(world,i)),scenery:upload(sceneryChunk(world,i))};chunks.set(i,q)}return q}
  function openChunk(world,ix,iy){
   const key=ix+':'+iy;let q=chunks.get(key);
   if(q){chunks.delete(key);chunks.set(key,q);return q}
   q={ground:upload(expeditionChunk(world,ix,iy)),scenery:upload(expeditionScenery(world,ix,iy))};chunks.set(key,q);return q
  }
  function ruts(world){
   // The simulation owns the rut map. Darkened footprints never affect physics.
   let signature=world.ruts.size+':';for(const [key,val] of world.ruts)if(val>.04)signature+=key+'='+Math.round(val*8)+',';
   if(signature===rutSignature)return;rutSignature=signature;free(rutMesh);rutMesh=null;
   if(!world.ruts.size)return;const m=new Mesh();
   for(const [key,depthValue] of world.ruts){if(depthValue<.035)continue;const [ix,iy]=key.split(':').map(Number),x=ix*.55,y=iy*.55,z=world.terrain(x,y)+.013,r=.27;const color=depthValue>.2?'#352b24':'#574233';
     const c=[x,y,z],p=i=>{const a=i*TAU/9,xx=x+Math.cos(a)*r,yy=y+Math.sin(a)*r;return [xx,yy,world.terrain(xx,yy)+.015]};for(let i=0;i<9;i++)m.face([c,p(i),p(i+1)],color,M.mud,[0,0,1])
   }
   if(m.indices.length)rutMesh=upload(m);
  }
  function drawMesh(m,model,loc){if(!m||!m.count)return;gl.uniformMatrix4fv(loc,false,model);gl.bindVertexArray(m.vao);gl.drawElements(gl.TRIANGLES,m.count,gl.UNSIGNED_INT,0)}
  function render(world,s,cam,w,h,quality,deviceRatio){
   if(gl.isContextLost())throw Error('WebGL-Kontext verloren');
   const now=performance.now(),dt=now-lastTime;if(lastTime&&dt>4&&dt<130)mean=mean*.95+dt*.05;lastTime=now;frameNo++;
   const maxRatio=Math.min(deviceRatio||1,quality==='detail'?2.4:1.9);
   if(frameNo===1)ratio=maxRatio;
   if(quality==='auto'&&now-lastResize>1600&&frameNo>50){const old=ratio;if(mean>36)ratio=Math.max(1,ratio-.2);else if(mean<21)ratio=Math.min(maxRatio,ratio+.10);if(old!==ratio)lastResize=now}
   if(quality==='detail')ratio=maxRatio;ratio=clamp(ratio,Math.min(1,maxRatio),maxRatio);
   const ww=Math.max(1,Math.round(w*ratio)),hh=Math.max(1,Math.round(h*ratio));if(canvas.width!==ww||canvas.height!==hh){canvas.width=ww;canvas.height=hh}
   if(seed!==world.seed){invalidate();seed=world.seed}if(frameNo%10===1||!rutMesh&&world.ruts.size)ruts(world);
   const range=cam.scale>0?w/(2*cam.scale):8,hhWorld=h/(2*cam.scale);
   const vp=ortho(cam.right,cam.up,cam.toward,cam.target,range,hhWorld,55,-.10);
   const light=unit([-.58,-.54,.90]),lr=unit(cross([0,0,1],light)),lu=unit(cross(light,lr)),lp=ortho(lr,lu,light,cam.target,19,19,32);
   const visible=[],carModel=modelBody(s),meshes=[{mesh:body,model:carModel},{mesh:wheel,model:product(carModel,spareMount)}];
   const reach=Math.min(54,Math.max(28,range+hhWorld/Math.max(.26,cam.toward[2])+5));
   if(world.open){
    const r=clamp(range+hhWorld/Math.max(.35,cam.toward[2])+4,17,40);
    for(let i=Math.floor((cam.target[0]-r)/16);i<=Math.floor((cam.target[0]+r)/16);i++)for(let j=Math.floor((cam.target[1]-r)/16);j<=Math.floor((cam.target[1]+r)/16);j++){const q=openChunk(world,i,j);visible.push({mesh:q.ground,model:identity},{mesh:q.scenery,model:identity})}
    while(chunks.size>58){const key=chunks.keys().next().value,q=chunks.get(key);free(q.ground);free(q.scenery);chunks.delete(key)}
    if(guideRevision!==world.guideRevision){free(guideMesh);const m=routeMesh(world);guideMesh=m.indices.length?upload(m):null;guideRevision=world.guideRevision}
   }else for(let i=Math.floor((cam.target[0]-reach)/10);i<=Math.floor((cam.target[0]+reach)/10);i++){const q=chunk(world,i);visible.push({mesh:q.ground,model:identity},{mesh:q.scenery,model:identity})}
   for(let i=0;i<4;i++){const q=s.wheels[i];if(!q)continue;
     const wm=product(translate([q.x,q.y,q.centerZ]),product(rz(s.yaw+(i<2?s.wheelAngle:0)),ry(-(s.wheelSpin[i]||0))));meshes.push({mesh:wheel,model:wm});
     const top=transform(carModel,[q.a,q.b*.77,.03]),bottom=[q.x,q.y,q.centerZ];meshes.push({mesh:shock,model:basisY(bottom,top)},{mesh:spring,model:basisY(mixVector(bottom,top,.08),mixVector(bottom,top,.94))});
   }
   for(const i of [0,2]){const a=s.wheels[i],b=s.wheels[i+1];if(a&&b){const p=[a.x,a.y,a.centerZ],q=[b.x,b.y,b.centerZ];meshes.push({mesh:axle,model:basisY(p,q)},{mesh:differential,model:product(translate(mul(add(p,q),.5)),rz(s.yaw))})}}
   gl.enable(gl.DEPTH_TEST);gl.disable(gl.CULL_FACE);gl.disable(gl.BLEND);
   if(shadowEnabled){
    gl.bindFramebuffer(gl.FRAMEBUFFER,shadowFbo);gl.viewport(0,0,shadowSize,shadowSize);gl.clearDepth(1);gl.clear(gl.DEPTH_BUFFER_BIT);gl.colorMask(false,false,false,false);gl.useProgram(depth);gl.uniformMatrix4fv(D.uLightProj,false,lp);
    for(const q of visible)drawMesh(q.mesh,q.model,D.uModel);for(const q of meshes)drawMesh(q.mesh,q.model,D.uModel);
    gl.colorMask(true,true,true,true);gl.bindFramebuffer(gl.FRAMEBUFFER,null);
   }
   gl.viewport(0,0,ww,hh);gl.clearDepth(1);gl.clearColor(.67,.77,.81,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
   gl.disable(gl.DEPTH_TEST);gl.useProgram(sky);gl.bindVertexArray(null);gl.drawArrays(gl.TRIANGLES,0,3);gl.enable(gl.DEPTH_TEST);
   gl.useProgram(main);gl.uniformMatrix4fv(A.uViewProj,false,vp);gl.uniformMatrix4fv(A.uLightProj,false,lp);gl.uniform3fv(A.uLight,light);gl.uniform3fv(A.uViewDir,cam.toward);gl.uniform2f(A.uShadowPixel,1/shadowSize,1/shadowSize);gl.uniform1f(A.uShadows,shadowEnabled?1:0);gl.uniform1f(A.uMud,0);
   gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,shadowTex);gl.uniform1i(A.uShadow,0);gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D_ARRAY,landTex);gl.uniform1i(A.uLand,1);gl.uniform3f(A.uCar,s.x,s.y,s.z);
   for(const q of visible)drawMesh(q.mesh,q.model,A.uModel);
   drawMesh(rutMesh,identity,A.uModel);
   if(world.open&&guideMesh){gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false);drawMesh(guideMesh,identity,A.uModel);gl.depthMask(true);gl.disable(gl.BLEND)}
   gl.uniform1f(A.uMud,Math.min(1,(s.damage?.tires||0)*2+(s.sink||0)*2));for(const q of meshes)drawMesh(q.mesh,q.model,A.uModel);
   gl.bindVertexArray(null);
   if(frameNo===1&&gl.getError()!==gl.NO_ERROR)throw Error('WebGL-Zeichenfehler');
   return {ratio,shadow:shadowEnabled,fps:Math.round(1000/mean)}
  }
  function dispose(){invalidate();for(const m of [body,wheel,axle,shock,spring,differential])free(m);gl.deleteFramebuffer(shadowFbo);gl.deleteTexture(shadowTex);gl.deleteTexture(landTex);gl.deleteProgram(main);gl.deleteProgram(depth);gl.deleteProgram(sky)}
  return {render,dispose};
 }
 const mixVector=(a,b,t)=>a.map((v,i)=>mix(v,b[i],t));
 return {create,geometry:{jlMesh,wheelMesh,differentialMesh,terrainChunk,expeditionChunk,expeditionScenery,routeMesh,sceneryChunk,materialTextures,modelBody,ortho},shaders:{MAIN_VS,MAIN_FS,DEPTH_VS,DEPTH_FS,SKY_VS,SKY_FS}};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=RubiconGL;
