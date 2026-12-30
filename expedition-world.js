/* Original deterministic expedition regions. All terrain, road and obstacle
 * coordinates are metres; renderer, map and four wheel contacts share it. */
'use strict';
const ExpeditionWorld=(()=>{
 const SIZE=500,clamp=(n,a,b)=>Math.max(a,Math.min(b,n)),smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)},bell=(x,y,cx,cy,rx,ry)=>Math.exp(-(((x-cx)/rx)**2+((y-cy)/ry)**2));
 const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
 const definitions=[
  {id:'falkental',name:'Falkental',subtitle:'Wilde Bergwiesen, feuchte Senken und lichte Nadelwälder. Keine Straßen.',seed:3189,unlock:0,start:[62,246],roads:[],
   hills:[[150,115,85,54,10],[315,120,67,75,18],[315,355,85,76,15],[420,220,75,78,21],[70,365,45,65,8],[116,270,29,25,4],[207,257,25,38,5],[275,189,39,26,4]],
   mud:[[138,207,18,16,.91],[150,249,29,25,.97],[265,264,31,20,.90],[375,316,24,17,.75],[91,207,16,30,.66]],
   rock:[[171,281,17,14,.77],[225,217,27,19,.83],[293,319,38,31,.85],[335,155,37,29,.90],[105,300,17,15,.58]],
   groves:[[105,145,35,29,.85],[223,125,30,26,.8],[82,335,28,30,.9],[248,352,25,25,.85],[335,280,29,24,.75],[430,150,43,38,.9],[28,190,20,45,.8]],
   missions:[
    {id:'falk-wasser',name:'Wasser zur Waldstation',goalName:'Waldstation',goal:[212,166],mass:110,reward:450,minCargo:.65,fragility:.50,difficulty:'Leicht',description:'Liefere Trinkwasser durch die Wildnis. Entscheide zwischen den feuchten Senken und den festen Wiesen am Hang.'},
    {id:'falk-instrumente',name:'Messgeräte zum Observatorium',goalName:'Messstation',goal:[226,324],mass:85,reward:720,minCargo:.85,fragility:1.55,difficulty:'Mittel',description:'Empfindliche Instrumente vertragen wenig Erschütterung. Plane um den Felsgürtel und die Waldinseln herum.'},
    {id:'falk-notfall',name:'Ersatzteile im Notfall',goalName:'Pumpwerk',goal:[349,250],mass:45,reward:1000,minCargo:.70,fragility:.70,deadline:165,difficulty:'Anspruchsvoll',description:'Das Pumpwerk benötigt Ersatzteile. Erreiche das Ziel innerhalb von 2:45 Minuten Fahrzeit – quer durch unwegsames Gelände.'}
   ]},
  {id:'steinpass',name:'Steinpass',subtitle:'Alpine Felsrücken, Geröll, Hangwiesen und Bergwald. Keine Straßen.',seed:8473,unlock:2,start:[64,251],roads:[],
   hills:[[160,97,62,68,25],[250,128,63,66,34],[265,253,75,64,16],[300,373,63,58,31],[418,192,72,76,35],[96,374,63,65,20],[136,300,28,24,5],[214,240,27,25,7],[326,201,23,26,6]],
   mud:[[152,252,31,21,.85],[315,258,23,19,.99]],
   rock:[[181,237,33,30,1.0],[277,235,29,25,1.0],[329,238,33,32,1.0],[225,333,28,30,.95],[290,170,22,18,.64]],
   groves:[[79,182,32,22,.80],[138,339,33,25,.84],[213,155,25,18,.62],[258,307,23,19,.78],[376,302,29,26,.7],[425,133,35,36,.65]],
   missions:[
    {id:'stein-versorgung',name:'Verpflegung zur Berghütte',goalName:'Berghütte',goal:[248,190],mass:150,reward:1050,minCargo:.70,fragility:.65,difficulty:'Mittel',description:'Steilere Hänge und ausgeprägte Felsfelder machen die technische Linienwahl wichtig.'},
    {id:'stein-sensor',name:'Sensor zur Passstation',goalName:'Passstation',goal:[359,252],mass:65,reward:1450,minCargo:.88,fragility:1.7,difficulty:'Schwer',description:'Transportiere einen empfindlichen Sensor über den Pass. Umwege können die sicherste Wahl sein.'},
    {id:'stein-notfall',name:'Material zum Hanglager',goalName:'Hanglager',goal:[342,286],mass:95,reward:1600,minCargo:.68,fragility:.85,deadline:185,difficulty:'Schwer',description:'Ein dringender Auftrag im Gebirge. Finde selbst eine sichere und möglichst kurze Linie durch den Fels.'}
   ]}
 ];
 function compile(r){
  const sites=[{name:'Basis',point:r.start},...r.missions.map(m=>({name:m.goalName,point:m.goal}))];
  const roadAt=(x,y)=>{let nearest=Infinity;for(const p of sites)nearest=Math.min(nearest,Math.hypot(x-p.point[0],y-p.point[1])-5.5);return {d:nearest,type:nearest<=0?'dirt':'grass'}};
  const mask=(fields,x,y)=>{let v=0;for(const [cx,cy,rx,ry,a] of fields)v=Math.max(v,a*bell(x,y,cx,cy,rx,ry));return v};
  const mudness=(x,y)=>{const road=roadAt(x,y);return clamp(mask(r.mud,x,y)*smooth(-.2,2.1,road.d),0,1)};
  const rocky=(x,y)=>mask(r.rock,x,y);
  const surface=(x,y)=>{const pad=roadAt(x,y);if(pad.d<=0)return 'dirt';
   if(mudness(x,y)>.26)return 'mud';if(rocky(x,y)>.31)return 'rock';
   // Natural exposed, firm ground, not a path or a network of roads.
   const bare=Math.sin(x*.078+y*.034)+.62*Math.sin(y*.145-x*.081)+.34*Math.cos(x*.31+y*.20);
   return bare>1.17?'dirt':'grass'
  };
  // Each rock is a real continuous local height bump, not decoration.
  const rockCells=new Map(),cell=6;
  let seed=r.seed;const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
  for(let ix=0;ix<SIZE/cell;ix++)for(let iy=0;iy<SIZE/cell;iy++){
   const x=(ix+.20+.60*rnd())*cell,y=(iy+.20+.60*rnd())*cell,rock=rocky(x,y);
   if(rock>.28&&rnd()<rock*.78&&roadAt(x,y).d>2){
    const rx=.60+rnd()*1.05,ry=.60+rnd()*1.10,h=(.20+rock*.64)*(.75+rnd()*.65);
    rockCells.set(ix+':'+iy,{x,y,rx,ry,h})
   }
  }
  function terrain(x,y){
   const road=roadAt(x,y),off=smooth(-.2,2.5,road.d),rock=rocky(x,y),mud=mask(r.mud,x,y);
   let h=2+1.4*Math.sin(x*.022+y*.014)+.9*Math.cos(y*.029-x*.011);
   for(const [cx,cy,rx,ry,a] of r.hills)h+=a*bell(x,y,cx,cy,rx,ry);
   // Long, irregular mountain folds, smaller undulations and eroded wet hollows.
   const rolling=.32*Math.sin(x*.18+y*.12)*Math.sin(y*.23-x*.14)+.26*Math.sin(x*.31-y*.21);
   const detail=.043*Math.sin(x*1.35+y*.64)*Math.cos(y*1.15-x*.32)+.075*Math.sin(x*.39-y*.30);
   h+=off*(rolling+detail+rock*.13*Math.sin(x*2.3+y*1.7)-mud*.72);
   
   if(off>.01&&rock>.10){
    const ix=Math.floor(x/cell),iy=Math.floor(y/cell);
    for(let i=ix-1;i<=ix+1;i++)for(let j=iy-1;j<=iy+1;j++){const b=rockCells.get(i+':'+j);if(!b)continue;const q=((x-b.x)/b.rx)**2+((y-b.y)/b.ry)**2;if(q<2.1)h+=off*b.h*(1-q/2.1)**2}
   }
   // The only world boundary is a broad natural perimeter ridge.
   const edge=Math.min(x,y,SIZE-x,SIZE-y);h+=30*(1-smooth(0,27,edge));
   return h
  }
  // The renderer, terrain map and trunk collision share exactly these trees.
  // Trees are clustered in natural pockets; open ground is genuinely open.
  const treeCells=new Map(),trees=[],treeCell=8;
  for(let ix=0;ix<SIZE/treeCell;ix++)for(let iy=0;iy<SIZE/treeCell;iy++){
   const x=(ix+.20+.60*rnd())*treeCell,y=(iy+.20+.60*rnd())*treeCell;
   const density=mask(r.groves,x,y),edge=Math.min(x,y,SIZE-x,SIZE-y);
   if(roadAt(x,y).d<8||mudness(x,y)>.38||rocky(x,y)>.56||rnd()>Math.max(density*.74,edge<19?.17:0))continue;
   const h=3.0+rnd()*4.6,radius=.13+h*.025,tree={x,y,h,radius,spread:h*(.14+rnd()*.075),seed:Math.floor(rnd()*1e8)};
   trees.push(tree);treeCells.set(ix+':'+iy,tree)
  }
  function treesNear(x,y,radius){
   const out=[];for(let i=Math.floor((x-radius)/treeCell);i<=Math.floor((x+radius)/treeCell);i++)for(let j=Math.floor((y-radius)/treeCell);j<=Math.floor((y+radius)/treeCell);j++){
    const t=treeCells.get(i+':'+j);if(t&&Math.abs(t.x-x)<=radius&&Math.abs(t.y-y)<=radius)out.push(t)
   }return out
  }
  // An oriented car footprint intersects the actual trunk, not the canopy.
  function trunkContact(x,y,yaw,halfLength=2.40,halfWidth=.96){
   const co=Math.cos(yaw),si=Math.sin(yaw);
   for(const t of treesNear(x,y,3.2)){const dx=t.x-x,dy=t.y-y,u=dx*co+dy*si,v=-dx*si+dy*co;
    if(Math.hypot(Math.max(0,Math.abs(u)-halfLength),Math.max(0,Math.abs(v)-halfWidth))<t.radius)return t}
   return null
  }
  return {...r,size:SIZE,sites,terrain,surface,mudness,roadAt,rocky,rocks:rockCells.size,trees,treesNear,trunkContact}

 }
 const equipment=[
  {id:'mudtires',name:'Mud-Terrain-Reifen',price:850,mass:14,description:'Mehr Grip im Schlamm, etwas mehr Rollwiderstand und weniger Grip auf trockenem Hartboden.'},
  {id:'skidplate',name:'Unterfahrschutz',price:500,mass:28,description:'Weniger Unterbodenschäden bei Felskontakt, aber zusätzliches Gewicht.'},
  {id:'lift',name:'Höherlegungsfahrwerk',price:1450,mass:14,description:'8 cm mehr Karosseriefreiheit und mehr Federweg; höherer Schwerpunkt. Achsdifferentialfreiheit bleibt gleich.'}
 ];
 const regions=definitions.map(compile),region=id=>regions.find(r=>r.id===id)||regions[0],mission=id=>regions.flatMap(r=>r.missions.map(m=>({...m,region:r.id}))).find(m=>m.id===id);
 const unlocked=(r,completed)=>new Set(completed).size>=r.unlock;
 function routeLength(points){let d=0;for(let i=1;i<points.length;i++)d+=dist(points[i-1],points[i]);return d}
 function routeRisk(r,points){
  let mud=0,rock=0,wood=0,grade=0,total=0;
  for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i],len=dist(a,b),n=Math.max(1,Math.ceil(len/3));
   for(let j=0;j<n;j++){const t=(j+.5)/n,x=a[0]+(b[0]-a[0])*t,y=a[1]+(b[1]-a[1])*t,d=len/n;total+=d;
    const s=r.surface(x,y);if(s==='mud')mud+=d;if(s==='rock')rock+=d;if(r.treesNear(x,y,4.0).some(t=>Math.hypot(t.x-x,t.y-y)<3.5))wood+=d;
    const slope=Math.hypot((r.terrain(x+1,y)-r.terrain(x-1,y))/2,(r.terrain(x,y+1)-r.terrain(x,y-1))/2);grade=Math.max(grade,Math.atan(slope)*180/Math.PI)
   }
  }
  return {length:total,mud,rock,wood,grade}
 }
 function guideQuads(r,points,goal){
  const quads=[];let along=0;const push=(a,b,width,color)=>{const dx=b[0]-a[0],dy=b[1]-a[1],l=Math.hypot(dx,dy);if(l<.001)return;
   const ox=-dy/l*width/2,oy=dx/l*width/2,p=(q,s)=>{const x=q[0]+ox*s,y=q[1]+oy*s;return [x,y,r.terrain(x,y)+.18]};
   quads.push({points:[p(a,-1),p(b,-1),p(b,1),p(a,1)],color})
  };
  for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i],len=dist(a,b),n=Math.max(1,Math.ceil(len/.6));
   for(let j=0;j<n;j++){const t=j/n,u=(j+1)/n;if((along+j*len/n)%2.1<1.22)push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t],[a[0]+(b[0]-a[0])*u,a[1]+(b[1]-a[1])*u],.32,'#f4eac6')}
   along+=len
  }
  if(goal){for(let i=0;i<48;i++){const a=i/48*Math.PI*2,b=(i+1)/48*Math.PI*2;push([goal[0]+5*Math.cos(a),goal[1]+5*Math.sin(a)],[goal[0]+5*Math.cos(b),goal[1]+5*Math.sin(b)],.35,'#e5af69')}}
  return quads
 }
 const validPoint=p=>Array.isArray(p)&&p.length===2&&p.every(n=>Number.isFinite(n)&&n>=0&&n<=SIZE);
 function load(raw){
  const defaults={version:1,credits:700,completed:[],active:null,owned:[],equipped:[],health:{center:0,front:0,rear:0,tires:0,body:0}};
  try{const p=typeof raw==='string'?JSON.parse(raw):raw;if(!p||p.version!==1)return defaults;
   defaults.credits=clamp(Number(p.credits)||0,-1e9,1e9);defaults.completed=[...new Set((Array.isArray(p.completed)?p.completed:[]).filter(id=>mission(id)))];
   defaults.owned=[...new Set((Array.isArray(p.owned)?p.owned:[]).filter(id=>equipment.some(e=>e.id===id)))];defaults.equipped=[...new Set((Array.isArray(p.equipped)?p.equipped:[]).filter(id=>defaults.owned.includes(id)))];
   for(const k in defaults.health)defaults.health[k]=clamp(Number(p.health?.[k])||0,0,1);
   const a=p.active,m=mission(a?.id);if(m&&m.region===a.region&&unlocked(region(m.region),defaults.completed)&&validPoint(a.position)){
    defaults.active={id:m.id,region:m.region,position:a.position,yaw:Number.isFinite(a.yaw)?a.yaw:0,elapsed:clamp(Number(a.elapsed)||0,0,1e7),cargo:clamp(Number.isFinite(a.cargo)?a.cargo:1,0,1),travel:Math.max(0,Number(a.travel)||0),recoveries:Math.max(0,Number(a.recoveries)||0),start:validPoint(a.start)?a.start:region(m.region).start,waypoints:(Array.isArray(a.waypoints)?a.waypoints:[]).filter(validPoint).slice(0,20),pressure:clamp(Number(a.pressure)||2.2,1.1,2.6),tipped:!!a.tipped,started:!!a.started,drive:['2H','4H','4L'].includes(a.drive)?a.drive:'2H',rear:!!a.rear,front:!!a.front,sway:!!a.sway,direction:a.direction===-1?-1:1,checkpoint:validPoint(a.checkpoint)?a.checkpoint:region(m.region).start,checkpointYaw:Number.isFinite(a.checkpointYaw)?a.checkpointYaw:0,ruts:(Array.isArray(a.ruts)?a.ruts:[]).filter(v=>Array.isArray(v)&&typeof v[0]==='string'&&/^[-0-9]+:[-0-9]+$/.test(v[0])&&Number.isFinite(v[1])&&v[1]>=0&&v[1]<=.41).slice(0,2000),stuckTime:clamp(Number(a.stuckTime)||0,0,10)};
   }
  }catch(e){}return defaults
 }
 function finish(profile,m,cargo,elapsed){
  const success=cargo>=m.minCargo&&(!m.deadline||elapsed<=m.deadline);
  const reward=success?Math.round(m.reward*(.7+.3*cargo)):0;
  if(success&&!profile.completed.includes(m.id))profile.completed.push(m.id);
  profile.credits+=reward;profile.active=null;return {success,reward}
 }
 function toggleEquipment(profile,id){
  const e=equipment.find(q=>q.id===id);if(!e||profile.active)return false;
  if(!profile.owned.includes(id)){if(profile.credits<e.price)return false;profile.credits-=e.price;profile.owned.push(id)}
  if(profile.equipped.includes(id))profile.equipped=profile.equipped.filter(v=>v!==id);else profile.equipped.push(id);return true
 }
 return {SIZE,regions,equipment,toggleEquipment,region,mission,unlocked,routeLength,routeRisk,guideQuads,load,finish,validPoint};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=ExpeditionWorld;
