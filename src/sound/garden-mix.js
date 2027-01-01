// Directional ambience is a soft listening emphasis, not an on/off cone.
const clamp=(v)=>Math.max(0,Math.min(1,v));
const smooth=(a,b,x)=>{const u=clamp((x-a)/(b-a));return u*u*(3-2*u);};
export function gardenMixGain(id,position,openness=1,spatial=true){
 const o=clamp(openness);
 // Wind/grass is the close, diffuse bed and leads the aperture crossfade.
 if(id==="garden.wind")return Math.pow(o,.65);
 if(id!=="garden.pond"&&id!=="garden.leaves")return 0;
 // Sources stay faintly audible off-axis; emphasis broadens toward the front.
 // Camera-local -Z is forward; horizontal angle avoids penalizing a downward glance.
 const [x,,z]=position||[0,0,-1],distance=Math.hypot(x,z);
 const direction=distance>.001?-z/distance:1;
 const attention=spatial?.32+.68*Math.pow(Math.max(0,direction),4):1;
 return smooth(.12,.90,o)*attention;
}
export function rotateListeningPosition(p,degrees){
 const r=degrees*Math.PI/180,c=Math.cos(r),s=Math.sin(r);
 return [p[0]*c+p[2]*s,p[1],-p[0]*s+p[2]*c];
}

// A listener outside an opening hears the room plus a little of the garden.
// Distance is measured to the actual aperture, not to the door's origin.
// Full viewport coverage (or an explicit inside view) overrides proximity.
export function doorwayMixGains(openness,listener,aperture,covered=false,inside=false,facing=1){
 const o=clamp(openness),[x,y,z]=listener;
 const dx=Math.max(aperture.left-x,0,x-aperture.right);
 const dy=Math.max(aperture.bottom-y,0,y-aperture.top);
 const lateral=Math.hypot(dx,dy),distance=Math.hypot(lateral,z-aperture.z);
 const near=(1-smooth(.22,1.8,distance))*(1-smooth(.1,.85,lateral))*smooth(-.2,.25,facing);
 const proximity=inside?1:Math.max(near,clamp(Number(covered)));
 return {garden:.24+.76*proximity,room:1-o*proximity};
}

// Camera-local view rays are transformed into the door's coordinate system.
// Use the real rendered view projection (including asymmetric WebXR cameras).
let listenerPoint,viewRay;
export function doorwayListenerMix(camera,door,aperture,openness,inside=false){
 listenerPoint??=door.position.clone();viewRay??=door.position.clone();
 camera.getWorldPosition(listenerPoint);door.worldToLocal(listenerPoint);
 viewRay.set(0,0,-1).unproject(camera);door.worldToLocal(viewRay);viewRay.sub(listenerPoint);
 const facing=-viewRay.z/Math.max(1e-6,viewRay.length());
 let covered=listenerPoint.z>aperture.z?1:0,overhang=0;
 if(covered&&!inside){
  for(const x of [-1,1])for(const y of [-1,1]){
   viewRay.set(x,y,-1).unproject(camera);door.worldToLocal(viewRay);viewRay.sub(listenerPoint);
   if(viewRay.z>=-1e-6){covered=0;continue;}
   const t=(aperture.z-listenerPoint.z)/viewRay.z;
   viewRay.multiplyScalar(t).add(listenerPoint);
   if(t<0){covered=0;continue;}
   overhang=Math.max(overhang,(aperture.left-viewRay.x)/(aperture.right-aperture.left),(viewRay.x-aperture.right)/(aperture.right-aperture.left),(aperture.bottom-viewRay.y)/(aperture.top-aperture.bottom),(viewRay.y-aperture.top)/(aperture.top-aperture.bottom));
  }
 }
 // Softly reveal the inn as the frame enters the view, rather than snapping
 // when the first corner ray misses the aperture.
 covered*=1-smooth(0,.30,overhang);
 return doorwayMixGains(openness,listenerPoint.toArray(),aperture,covered,inside,facing);
}
