// Hash-based world-space value noise. No repeated UV tiles or periodic sine grid.
export function hash2(x,z,seed=0){
  let n=Math.imul(x|0,374761393)+Math.imul(z|0,668265263)+Math.imul(seed|0,1442695041)|0;
  n=Math.imul(n^(n>>>13),1274126177);return ((n^(n>>>16))>>>0)/4294967296;
}
const s=t=>t*t*(3-2*t);
export function noise(x,z,seed=0){
  const ix=Math.floor(x),iz=Math.floor(z),fx=s(x-ix),fz=s(z-iz);
  const a=hash2(ix,iz,seed),b=hash2(ix+1,iz,seed),c=hash2(ix,iz+1,seed),d=hash2(ix+1,iz+1,seed);
  return (a+(b-a)*fx)*(1-fz)+(c+(d-c)*fx)*fz;
}
export function fieldNoise(x,z){
  const wx=(noise(x*.075,z*.075,43)-.5)*7.0;
  const wz=(noise(x*.079,z*.079,83)-.5)*7.0;
  const X=x+wx,Z=z+wz;
  // Correlated growth maximum: 7–10m stands, 2–3m sub-clumps, 1–1.5m tufts.
  const height=noise(X*.115,Z*.115,12)*.55+noise(X*.32,Z*.32,15)*.29+noise(X*.78,Z*.78,27)*.16;
  const density=noise(X*.17,Z*.17,79)*.68+noise(X*.62,Z*.62,89)*.32;
  const colour=noise(X*.20,Z*.20,29)*.65+noise(X*.91,Z*.91,39)*.35;
  return {height,density,colour,wx,wz};
}
export const terrainNoiseGLSL=`
float gardenHash(vec2 p){
 vec3 p3=fract(vec3(p.xyx)*.1031);
 p3+=dot(p3,p3.yzx+33.33);
 return fract((p3.x+p3.y)*p3.z);
}
float gardenNoise(vec2 p){
 vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
 return mix(mix(gardenHash(i),gardenHash(i+vec2(1.,0.)),f.x),mix(gardenHash(i+vec2(0.,1.)),gardenHash(i+vec2(1.,1.)),f.x),f.y);
}
vec2 gardenWarp(vec2 p){return p+vec2(gardenNoise(p*.09+vec2(21.,57.))-.5,gardenNoise(p*.11+vec2(13.,6.))-.5)*7.;}
float soilDetail(vec2 p){
 vec2 q=gardenWarp(p);
 float macro=gardenNoise(q*.23);
 float meso=gardenNoise(q*1.35+vec2(18.,93.));
 float footprint=max(length(dFdx(p)),length(dFdy(p)));
 float micro=gardenNoise(p*16.7+vec2(47.2,15.3));
 float grit=gardenNoise(p*49.7+vec2(82.1,17.4));
 float nearFade=1.-smoothstep(.028,.12,footprint);
 float gritFade=1.-smoothstep(.008,.04,footprint);
 return (macro-.5)*.24+(meso-.5)*.17+(micro-.5)*.16*nearFade+(grit-.5)*.10*gritFade;
}
`;
