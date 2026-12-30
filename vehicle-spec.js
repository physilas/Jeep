/* Reference: EU Jeep Wrangler Unlimited JL Rubicon 2.0 T-GDI, pre-facelift,
 * FCA Germany technical datasheet 05.01.2021, and 2019 EMEA owner's manual.
 * Units: metres. Tire radius is the nominal unloaded 255/75 R17 geometry.
 * Body-section/overhang split is modeled, not a measured CAD scan.
 */
'use strict';
const RubiconSpec=(()=>{
 const length=4.882,width=1.894,height=1.848,wheelbase=3.008,track=1.598,mirrorWidth=2.130;
 const tireWidth=.255,aspectRatio=.75,rimDiameter=17*.0254,tireRadius=rimDiameter/2+tireWidth*aspectRatio;
 const groundClearance=.252,bodyDatum=tireRadius+.36;
 // Manufacturer gives the European total length; the split is estimated
 // from the NA 1.036m rear projection plus the longer European bumper.
 const rearOverhang=1.036,frontOverhang=length-wheelbase-rearOverhang;
 const halfWheelbase=wheelbase/2,halfTrack=track/2,frontExtent=halfWheelbase+frontOverhang,rearExtent=-halfWheelbase-rearOverhang;
 const spareX=rearExtent+tireWidth/2,spareZ=.39;
 // Calibration of the hand-modelled 0.2.3 shell. Correct fenders and bumper
 // without shrinking the already proportioned roof/glazing/doors uniformly.
 const sx=wheelbase/2.98,frontStart=2.0,frontEnd=2.191,frontSlope=(frontExtent-frontStart*sx)/(frontEnd-frontStart);
 const outerY=.80,ySlope=(width/2-outerY)/(1.062-outerY),mirrorSlope=(mirrorWidth/2-outerY)/(1.052-outerY);
 const roofStart=.44,roofSlope=(height-bodyDatum-roofStart)/(1.101-roofStart);
 // Photo-based longitudinal refinement of the hood/grille; the seat cabin
 // and the physical front axle stay put. Not a factory bonnet measurement.
 const hoodAnchor=.62,hoodSlope=.885;
 const hoodX=x=>x<=hoodAnchor?x:hoodAnchor+(x-hoodAnchor)*hoodSlope;
 const hoodPoint=([x,y,z])=>[hoodX(x),y,z];
 // Keep the rear half of each front flare fixed and trim forward reach.
 const flareOffset=(offset,outer)=>offset<=0?offset:offset*(outer?.80:.90);
 function bodyPoint([x,y,z],mirror=false){
  const a=Math.abs(y),ys=mirror?mirrorSlope:ySlope;
  return [x>frontStart?frontStart*sx+(x-frontStart)*frontSlope:x*sx,
          Math.sign(y)*(a>outerY?outerY+(a-outerY)*ys:a),
          z>roofStart?roofStart+(z-roofStart)*roofSlope:z];
 }
 function bodyJacobian([x,y,z],mirror=false){return [x>frontStart?frontSlope:sx,Math.abs(y)>outerY?(mirror?mirrorSlope:ySlope):1,z>roofStart?roofSlope:1]}
 return Object.freeze({length,width,height,wheelbase,track,mirrorWidth,tireWidth,aspectRatio,rimDiameter,tireRadius,groundClearance,bodyDatum,halfWheelbase,halfTrack,frontExtent,rearExtent,frontOverhang,rearOverhang,spareX,spareZ,bodyPoint,bodyJacobian,hoodAnchor,hoodSlope,hoodX,hoodPoint,flareOffset});
})();
if(typeof module!=='undefined'&&module.exports)module.exports=RubiconSpec;
