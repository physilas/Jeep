/* RUBICON — original GPU scene renderer. No network assets or runtime libraries.
 * World coordinates and every driveable height are supplied by the unchanged
 * simulation. The mesh/lighting layer never changes the collision geometry.
 */
'use strict';
const RubiconGL=(()=>{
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
  m.revolve([[-.153,.248],[-.16,.295],[-.151,.338],[-.133,.383],[-.10,.408],[-.064,.415],[.064,.415],[.10,.408],[.133,.383],[.151,.338],[.16,.295],[.153,.248]],'#292d2d',M.rubber,48);
  // Raised off-road tread blocks, staggered center and shoulder lugs.
  for(let i=0;i<36;i++)for(let j=-1;j<=1;j++){
   const a=(i+(j===0?.45:0))*TAU/36,y=j*.086,r=j===0?.415:.399,block=new Mesh();
   block.box([r-.009,y,0],[.024,j===0?.069:.072,.054],i%3===0?'#343838':'#262a29',M.rubber);
   m.append(block,ry(-a+(j===0?.025:j*.045)));
  }
  for(const s of [-1,1]){
   const y=s*.159;
   m.revolve([[y-.010,.218],[y-.004,.246],[y+.004,.249],[y+.010,.231]].sort((a,b)=>a[0]-b[0]),'#a7aeae',M.metal,40);
   m.revolve([[-.144,.0],[-.144,.216],[.144,.216],[.144,0]],'#303a3c',M.metal,36);
   // Ten tapered machined faces on five split spokes, dark barrel behind.
   for(let i=0;i<5;i++)for(const side of [-1,1]){
    const a=i/5*TAU+side*.095,p=(r,angle)=>[Math.cos(angle)*r,y+s*.010,Math.sin(angle)*r];
    m.face([p(.060,a-.18),p(.213,a-.08),p(.222,a+.055),p(.077,a+.17)],'#bdc4c1',M.metal,[0,s,0]);
   }
   m.revolve([[y-s*.012,.065],[y+s*.014,.067]].sort((a,b)=>a[0]-b[0]),'#8b9899',M.metal,24);
   for(let i=0;i<5;i++){const a=i*TAU/5,p=[.047*Math.cos(a),y+s*.020,.047*Math.sin(a)];m.revolve([[-.009,0],[-.009,.013],[.009,.013],[.009,0]],'#cbd0cc',M.metal,8,p)}
  }
  return m;
 }
 const glyphs={R:['1110','1001','1001','1110','1010','1001','1001'],U:['1001','1001','1001','1001','1001','1001','0110'],B:['1110','1001','1001','1110','1001','1001','1110'],I:['111','010','010','010','010','010','111'],C:['0111','1000','1000','1000','1000','1000','0111'],O:['0110','1001','1001','1001','1001','1001','0110'],N:['1001','1101','1101','1011','1011','1001','1001']};
 function lettering(m,s){
  let x=s>0?1.87:.79;const px=.022,py=.020;
  for(const letter of 'RUBICON'){for(let row=0;row<7;row++)for(let col=0;col<glyphs[letter][row].length;col++){
   if(glyphs[letter][row][col]!=='1')continue;const a=x+(s>0?-1:1)*col*px,z=.668-row*py;
   m.face([[a,s*.881,z],[a+(s>0?-px:px),s*.881,z],[a+(s>0?-px:px),s*.881,z-py],[a,s*.881,z-py]],'#8f302e',M.paint,[0,s,0])
  }x+=(s>0?-1:1)*(glyphs[letter][0].length+1)*px}
 }
 function jlMesh(){
  const m=new Mesh(),white='#edefee',edge='#d8dddc',black='#242a2c',rubber='#171d1e',glass='#354b55';
  const rounded=(c,d,r,col=white,mat=M.paint)=>m.rounded(c,d,r,col,mat);
  const box=(c,d,col=black,mat=M.plastic)=>m.box(c,d,col,mat);
  // Chassis and wide white body, lower sill and grille. Proportions in metres.
  rounded([-.03,0,-.055],[4.24,1.52,.38],.065,'#343c3e',M.plastic);
  rounded([-.05,0,.285],[4.22,1.82,.57],.075,white);
  rounded([-.04,0,.565],[4.10,1.77,.085],.028,edge);
  rounded([1.345,0,.625],[1.62,1.744,.25],.085,white);
  rounded([1.20,0,.755],[1.27,1.27,.065],.032,'#f3f4f3');
  // JL hood vents and latch details.
  for(const side of [-1,1]){
   rounded([1.18,side*.48,.786],[.40,.19,.018],.009,'#303a3b',M.plastic);
   for(let j=0;j<6;j++)box([1.025+j*.053,side*.48,.801],[.018,.146,.008],'#777f7e',M.metal);
   rounded([1.94,side*.881,.56],[.145,.044,.18],.021,black,M.plastic);
  }
  // Four-door cabin, separate pillars, subtly raked windshield and black hardtop.
  rounded([-1.01,0,.884],[2.67,1.654,.59],.060,black,M.plastic);
  rounded([-.96,0,1.17],[2.93,1.766,.142],.060,'#303638',M.plastic);
  rounded([-1.01,0,1.245],[2.77,1.60,.028],.014,'#343a3b',M.plastic);
  for(const side of [-1,1]){
   const y=side*.838;
   // Window surrounds extend to the door seams; windshield edge leans rearward.
   const win=(points)=>m.face(points.map(([x,z])=>[x,y+side*.004,z]),glass,M.glass,[0,side,0]);
   win([[.572,.690],[.330,1.112],[-.53,1.112],[-.53,.690]]);
   win([[-.624,.690],[-.624,1.112],[-1.385,1.112],[-1.385,.690]]);
   win([[-1.475,.700],[-1.475,1.105],[-2.139,1.105],[-2.139,.700]]);
   for(const x of [-.576,-1.43])rounded([x,side*.850,.90],[.077,.025,.465],.009,black,M.plastic);
   rounded([.445,side*.855,.91],[.07,.041,.44],.015,black,M.plastic);
   // Bright white door panels, dark recessed seams, hinges and door handles.
   for(const [lo,hi] of [[-1.42,-.57],[-.54,.56]]){
    rounded([(lo+hi)/2,side*.909,.319],[hi-lo,.030,.455],.014,white,M.paint);
    for(const xx of [lo,hi])box([xx,side*.923,.315],[.012,.013,.47],'#6b7778',M.plastic);
    rounded([lo+.205,side*.941,.459],[.191,.046,.048],.015,black,M.plastic);
    for(const z of [.205,.425]){
     rounded([hi-.031,side*.940,z],[.117,.027,.059],.009,'#dfe4e3',M.paint);
     box([hi-.01,side*.956,z],[.022,.008,.036],'#6b7778',M.metal)
    }
   }
   rounded([-1.01,side*.967,.020],[1.91,.145,.116],.034,'#232a2c',M.plastic);
   rounded([.43,side*.966,.717],[.16,.23,.076],.028,black,M.plastic);
   rounded([.44,side*1.117,.767],[.244,.151,.184],.052,black,M.plastic);
   rounded([.315,side*1.117,.777],[.013,.111,.131],.005,'#8fa6ac',M.glass);
   rounded([-1.83,side*.923,.48],[.139,.026,.13],.043,'#d4d8d6',M.paint);
   // Plastic fender flares are curved around the actual simulated tire centers.
   for(const cx of [-1.49,1.49]){
    const zz=-.34,N=24,inner=.455,outer=.561;
    for(let i=0;i<N;i++){
     const a=-.16+i*(PI+.32)/N,b=-.16+(i+1)*(PI+.32)/N;
     const pt=(r,t,y)=>[cx+r*Math.cos(t),y,zz+r*Math.sin(t)];
     const p0=pt(inner,a,side*1.093),p1=pt(inner,b,side*1.093),p2=pt(outer,b,side*1.102),p3=pt(outer,a,side*1.102);
     m.face([p0,p1,p2,p3],black,M.plastic,[0,side,0]);
     const q0=pt(outer,a,side*.838),q1=pt(outer,b,side*.838);
     m.face([p3,p2,q1,q0],'#353b3b',M.plastic,unit([Math.cos((a+b)/2),0,Math.sin((a+b)/2)]));
    }
   }
   // The JL front fender has a thin horizontal daytime running light.
   rounded([1.953,side*1.012,.085],[.143,.164,.061],.015,'#e3eaeb',M.lamp);
   rounded([1.987,side*1.085,.087],[.060,.027,.049],.010,'#d99d45',M.lamp);
   lettering(m,side);
   m.revolve([[-.009,0],[-.009,.053],[.009,.053],[.009,0]],'#ac4d41',M.red,18,[.79,side*.922,.43]);
  }
  // Windshield, rubber gasket, two wipers.
  m.face([[.592,-.795,.658],[.592,.795,.658],[.343,.795,1.123],[.343,-.795,1.123]],'#242e31',M.plastic,[.88,0,.47]);
  m.face([[.575,-.740,.698],[.575,.740,.698],[.369,.740,1.085],[.369,-.740,1.085]],'#4b626d',M.glass,[.88,0,.47]);
  for(const s of [-1,1])m.face([[.568,s*.11,.706],[.559,s*.67,.723],[.551,s*.65,.75],[.563,s*.10,.73]],'#182224',M.plastic,[.88,0,.47]);
  // JL's seven rounded slots, iconic round LED lamps and black bumper.
  rounded([2.075,0,.420],[.153,1.764,.573],.038,white);
  for(let j=-3;j<=3;j++){
   rounded([2.161,j*.139,.421],[.023,.095,.421],.010,'#11191c',M.plastic);
   rounded([2.176,j*.139,.419],[.008,.052,.365],.004,'#394244',M.plastic);
  }
  for(const s of [-1,1]){
   const p=[2.163,s*.672,.451];
   m.revolve([[-.016,.0],[-.016,.179],[.021,.179],[.024,0]],'#1c272b',M.plastic,40,p,'x');
   m.revolve([[.025,.140],[.025,.161],[.030,.161],[.030,.140]],'#dce6e6',M.lamp,40,p,'x');
   m.revolve([[.027,0],[.027,.137],[.034,.137],[.034,0]],'#a7babe',M.glass,40,p,'x');
   m.revolve([[.036,0],[.036,.068],[.042,.068],[.042,0]],'#d4e5e9',M.lamp,32,p,'x');
  }
  rounded([2.205,0,.006],[.299,2.025,.209],.058,black,M.plastic);
  rounded([2.275,0,.150],[.128,1.21,.117],.033,'#3b4141',M.plastic);
  for(const s of [-1,1]){
   m.revolve([[-.008,0],[-.008,.088],[.012,.088],[.012,0]],'#b6c5c6',M.lamp,30,[2.359,s*.77,.022],'x');
   rounded([2.28,s*.45,.168],[.12,.096,.09],.023,'#b33c2c',M.red)
  }
  // Rear door, rear window, JL taillights and spare carrier.
  rounded([-2.14,0,.315],[.09,1.69,.55],.024,white);
  rounded([-2.157,0,.905],[.059,1.50,.420],.024,'#283435',M.plastic);
  rounded([-2.192,0,.905],[.016,1.36,.346],.007,'#445760',M.glass);
  for(const s of [-1,1]){
   rounded([-2.182,s*.825,.327],[.118,.167,.242],.035,'#8e292b',M.red);
   rounded([-2.248,s*.825,.326],[.017,.117,.154],.008,'#d84840',M.red);
   rounded([-2.258,s*.825,.332],[.012,.079,.063],.005,'#c9d4d0',M.lamp);
  }
  rounded([-2.235,0,.000],[.264,1.97,.196],.052,black,M.plastic);
  rounded([-2.211,-.64,.183],[.051,.34,.134],.016,'#252b2b',M.plastic);
  rounded([-2.230,-.64,.183],[.019,.288,.098],.008,'#dce4da',M.paint);
  rounded([-2.235,0,.645],[.29,.50,.40],.035,black,M.plastic);
  return m;
 }
 function cylinderUnit(r,col,mat=M.metal){const m=new Mesh();m.revolve([[-.5,0],[-.5,r],[.5,r],[.5,0]],col,mat,20);return m}
 function springUnit(){const m=new Mesh(),N=60,turns=5,rr=.084,wire=.015;const ids=[];
  for(let i=0;i<=N;i++){const a=turns*TAU*i/N,y=i/N-.5;for(let j=0;j<8;j++){const b=j*TAU/8,n=[Math.cos(a)*Math.cos(b),Math.sin(b),Math.sin(a)*Math.cos(b)];ids.push(m.v([(rr+wire*Math.cos(b))*Math.cos(a),y+wire*Math.sin(b),(rr+wire*Math.cos(b))*Math.sin(a)],n,rgba('#6f7776'),M.metal))}}
  for(let i=0;i<N;i++)for(let j=0;j<8;j++)m.quad(ids[i*8+j],ids[i*8+(j+1)%8],ids[(i+1)*8+(j+1)%8],ids[(i+1)*8+j]);return m
 }
 function random(seed){let n=seed>>>0;return ()=>{n=(Math.imul(n,1664525)+1013904223)>>>0;return n/4294967296}}
 const land=(world,x,y)=>{const q=Math.abs(y),h=world.terrain(x,y),blend=sm(6.4,13,q);return h+blend*(.5+.65*Math.sin(x*.11+y*.15)+.43*Math.sin(x*.24-y*.28)+.25*Math.cos(y*.45+x*.18))};
 const baseColor={road:'#777f80',dirt:'#a48b66',mud:'#64503d',rock:'#b0aa96',grass:'#7e9263',slab:'#929e99'};
 function groundColor(world,x,y,h,n){let type=Math.abs(y)>5.4?'grass':world.surface(x,y);
  const noise=.96+.035*Math.sin(x*5.13+y*8.01)+.035*Math.cos(x*7.37-y*5.82),slope=1-n[2];
  const base=rgba(baseColor[type]||baseColor.dirt);let c=mul(base,noise*(type==='rock'?(1-.23*slope):1));
  if(type==='mud')c=mul(c,1-.34*world.mudness(x,y));
  if(type==='grass')c=c.map((v,i)=>v*(.93+.13*Math.sin(x*.73+y*.82))+(i===1?.018:0));
  return {c,mat:M[type]??M.dirt};
 }
 function terrainChunk(world,index){
  const m=new Mesh(),x0=index*10,dx=.25,N=40,ys=[];
  for(let y=-22;y<-7;y+=1)ys.push(y);
  for(let i=0;i<=56;i++)ys.push(-7+i*.25);
  for(let y=8;y<=22;y+=1)ys.push(y);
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
 out vec4 outColor;
 float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
 float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
 float shadow(float nl){
   if(uShadows<.5)return 1.;
   vec3 q=vShadow.xyz/vShadow.w*.5+.5;
   if(q.x<.006||q.x>.994||q.y<.006||q.y>.994||q.z<0.||q.z>1.)return 1.;
   float bias=.00075+.00115*(1.-nl),z=q.z-bias;
   float s=0.;
   for(int i=0;i<2;i++)for(int j=0;j<2;j++){vec2 off=(vec2(float(i),float(j))-.5)*uShadowPixel*1.8;s+=step(z,texture(uShadow,q.xy+off).r);}
   return .37+.63*s*.25;
 }
 void main(){
   vec3 n=normalize(vNormal);float k=vMat;vec3 c=vColor;
   float gran=noise(vWorld.xy*14.7),large=noise(vWorld.xy*1.6),mid=noise(vWorld.xy*5.3);
   float shin=0.04,ph=22.;
   if(k<7.5){
     // Terrain detail is world-anchored and not extra collision geometry.
     float textureValue=.90+.15*large+.11*(mid-.5)+.10*(gran-.5);
     if(k>2.65&&k<3.60){float strata=.5+.5*sin(vWorld.z*18.+large*5.+vWorld.x*.75);textureValue*=.90+.14*strata+.08*gran;}
     if(k>1.45&&k<2.55){textureValue*=.80+.19*mid+.19*large;shin=.24;ph=34.;}
     if(k>3.60&&k<4.55)textureValue*=.88+.20*large+.12*gran;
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
   float ambient=.50+.12*max(0.,n.z);
   vec3 lin=pow(max(c,vec3(.003)),vec3(2.2));
   vec3 light=vec3(.79,.88,1.)*ambient + vec3(1.,.945,.84)*diffuse*.73*visibility;
   vec3 result=lin*light+vec3(1.,.95,.87)*spec;
   if(k>14.5&&k<15.5)result+=lin*.16;
   outColor=vec4(pow(clamp(result,0.,1.),vec3(1./2.2)),1.);
 }`;
 const DEPTH_VS=`#version 300 es
 precision highp float;
 layout(location=0) in vec3 aPos;
 uniform mat4 uModel,uLightProj;
 void main(){gl_Position=uLightProj*uModel*vec4(aPos,1.);}`;
 const DEPTH_FS=`#version 300 es
 precision mediump float;
 void main(){}`;
 const SKY_VS=`#version 300 es
 out vec2 uv;
 void main(){vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));uv=p;gl_Position=vec4(p*2.-1.,0.,1.);}`;
 const SKY_FS=`#version 300 es
 precision mediump float;
 in vec2 uv;out vec4 outColor;
 void main(){float y=clamp(uv.y,0.,1.);vec3 c=mix(vec3(.82,.85,.82),vec3(.49,.67,.77),pow(y,.65));outColor=vec4(c,1.);}`;
 function create(canvas){
  const gl=canvas.getContext('webgl2',{alpha:false,antialias:true,depth:true,stencil:false,powerPreference:'high-performance',preserveDrawingBuffer:false});
  if(!gl)throw Error('WebGL2 nicht verfügbar');
  const program=(vs,fs)=>{
   const compile=(type,source)=>{const shader=gl.createShader(type);gl.shaderSource(shader,source);gl.compileShader(shader);if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)){const msg=gl.getShaderInfoLog(shader);gl.deleteShader(shader);throw Error(msg||'Shader konnte nicht kompiliert werden')}return shader};
   const v=compile(gl.VERTEX_SHADER,vs),f=compile(gl.FRAGMENT_SHADER,fs),p=gl.createProgram();gl.attachShader(p,v);gl.attachShader(p,f);gl.linkProgram(p);gl.deleteShader(v);gl.deleteShader(f);
   if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p)||'Shader-Link fehlgeschlagen');
   return p;
  };
  const main=program(MAIN_VS,MAIN_FS),depth=program(DEPTH_VS,DEPTH_FS),sky=program(SKY_VS,SKY_FS);
  const uniforms=(p,names)=>Object.fromEntries(names.map(n=>[n,gl.getUniformLocation(p,n)]));
  const A=uniforms(main,['uModel','uViewProj','uLightProj','uLight','uViewDir','uShadow','uShadowPixel','uShadows','uMud']),D=uniforms(depth,['uModel','uLightProj']);
  function upload(mesh){
   const vao=gl.createVertexArray(),vb=gl.createBuffer(),ib=gl.createBuffer();gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,vb);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(mesh.vertices),gl.STATIC_DRAW);
   for(const [i,n,offset] of [[0,3,0],[1,3,12],[2,3,24],[3,1,36]]){gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,n,gl.FLOAT,false,40,offset)}
   gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ib);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint32Array(mesh.indices),gl.STATIC_DRAW);gl.bindVertexArray(null);return {vao,vb,ib,count:mesh.indices.length}
  }
  function free(m){if(!m)return;gl.deleteVertexArray(m.vao);gl.deleteBuffer(m.vb);gl.deleteBuffer(m.ib)}
  const body=upload(jlMesh()),wheel=upload(wheelMesh()),axle=upload(cylinderUnit(.067,'#303a3a')),shock=upload(cylinderUnit(.041,'#878e8a')),spring=upload(springUnit());
  const diffMesh=new Mesh();diffMesh.rounded([0,0,0],[.31,.27,.25],.080,'#485254',M.metal);const differential=upload(diffMesh);
  const spareMount=product(translate([-2.32,0,.654]),rz(PI/2));
  const chunks=new Map();let seed=null,rutMesh=null,rutSignature='',frameNo=0;
  let ratio=1.65,mean=16.7,lastTime=0,lastResize=0,shadowEnabled=true;
  const shadowSize=1024,shadowTex=gl.createTexture(),shadowFbo=gl.createFramebuffer();
  gl.bindTexture(gl.TEXTURE_2D,shadowTex);gl.texImage2D(gl.TEXTURE_2D,0,gl.DEPTH_COMPONENT24,shadowSize,shadowSize,0,gl.DEPTH_COMPONENT,gl.UNSIGNED_INT,null);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.bindFramebuffer(gl.FRAMEBUFFER,shadowFbo);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,shadowTex,0);gl.drawBuffers([gl.NONE]);gl.readBuffer(gl.NONE);shadowEnabled=gl.checkFramebufferStatus(gl.FRAMEBUFFER)===gl.FRAMEBUFFER_COMPLETE;gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  function invalidate(){for(const q of chunks.values()){free(q.ground);free(q.scenery)}chunks.clear();free(rutMesh);rutMesh=null;rutSignature='';}
  function chunk(world,i){let q=chunks.get(i);if(!q){q={ground:upload(terrainChunk(world,i)),scenery:upload(sceneryChunk(world,i))};chunks.set(i,q)}return q}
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
   for(let i=Math.floor((s.x-24)/10);i<=Math.floor((s.x+28)/10);i++){const q=chunk(world,i);visible.push({mesh:q.ground,model:identity},{mesh:q.scenery,model:identity})}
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
   gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,shadowTex);gl.uniform1i(A.uShadow,0);
   for(const q of visible)drawMesh(q.mesh,q.model,A.uModel);
   drawMesh(rutMesh,identity,A.uModel);
   gl.uniform1f(A.uMud,Math.min(1,(s.damage?.tires||0)*2+(s.sink||0)*2));for(const q of meshes)drawMesh(q.mesh,q.model,A.uModel);
   gl.bindVertexArray(null);
   if(frameNo===1&&gl.getError()!==gl.NO_ERROR)throw Error('WebGL-Zeichenfehler');
   return {ratio,shadow:shadowEnabled,fps:Math.round(1000/mean)}
  }
  function dispose(){invalidate();for(const m of [body,wheel,axle,shock,spring,differential])free(m);gl.deleteFramebuffer(shadowFbo);gl.deleteTexture(shadowTex);gl.deleteProgram(main);gl.deleteProgram(depth);gl.deleteProgram(sky)}
  return {render,dispose};
 }
 const mixVector=(a,b,t)=>a.map((v,i)=>mix(v,b[i],t));
 return {create,geometry:{jlMesh,wheelMesh,terrainChunk,sceneryChunk,modelBody,ortho},shaders:{MAIN_VS,MAIN_FS,DEPTH_VS,DEPTH_FS,SKY_VS,SKY_FS}};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=RubiconGL;
