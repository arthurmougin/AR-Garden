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
