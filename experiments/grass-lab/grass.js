import * as THREE from 'three';
import {ringGrassCoverage} from './mushroom-ring.js';
import {rng, clamp, smooth, lerp, P, PROFILE_SIZE, densityFor} from './surface.js';
import {hash2} from './noise.js';
import {fogGLSL} from './mist.js';

export const qualityFactors={mobile:.47,balanced:1,high:1.75};
const maxInstances={mobile:290000,balanced:640000,high:950000};
export const methods={
 hybrid:'Preferred blend: individual wild blades near the doorway, irregular brush tufts through the meadow and distant garden. Smooth ecological transitions, no camera-dependent popping.',
 painted:'Opaque, curved clusters of broad painted strokes. A reference for the earlier artistic direction.',
 fine:'Dense individual curved blades. Growth maxima vary in coherent 1–10 m patches, rather than only random blade heights. Compact GPU instances and progressively cheaper silhouettes.',
 cards:'Irregular clumps of crossed alpha-cutout grass, with four different textures and varied regional heights. More natural meadow at a distance; overdraw can cost more than geometry.',
 brush:'Coarse Bristles: four baked views of your actual five painted strokes in irregular crossed clumps, using the same continuous terrain profiles and GPU breeze. Experimental comparison.',
 off:'No blades, but keeps the continuous soil palette, material detail, meadow and shadow treatment.'
};
const fract=x=>x-Math.floor(x);
const q8=v=>Math.round(clamp(v)*255);
const q16=v=>Math.round(clamp(v)*65535);
function makeRibbon(segments,style,far){
 const cards=style==='cards'||style==='brush',positions=[],uvs=[],ix=[];
 function add(angle,height=1,offsetX=0,offsetZ=0,curve=0){
   const start=positions.length/3,cs=Math.cos(angle),sn=Math.sin(angle);
   for(let j=0;j<=segments;j++){
     const v=j/segments;
     if(!cards&&j===segments){
       positions.push(offsetX+cs*curve,v*height,offsetZ+sn*curve);uvs.push(.5,v);continue;
     }
     const width=cards?1:(.31+.93*Math.sin(Math.PI*Math.pow(v,.65)))*Math.pow(1-v,.55)+.005;
     for(const side of [-.5,.5]){
       positions.push(offsetX+cs*(side*width+curve*v*v),v*height,offsetZ+sn*(side*width+curve*v*v));uvs.push(side+.5,v);
     }
   }
   for(let j=0;j<segments;j++){
     const k=start+j*2;
     if(!cards&&j===segments-1)ix.push(k,k+1,k+2);
     else ix.push(k,k+1,k+3,k,k+3,k+2);
   }
 }
 if(cards){add(0);add(Math.PI/2);}
 else if(style==='painted'){add(0,1,-.2,0,.4);add(2.15,.78,.26,.18,-.5);if(!far)add(4.3,.62,-.13,-.29,.55);}
 else add(0,1,0,0,.55);
 const g=new THREE.InstancedBufferGeometry();
 g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
 g.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));g.setIndex(ix);
 return g;
}
function tuftTexture(){
 const cv=document.createElement('canvas');cv.width=cv.height=256;
 const c=cv.getContext('2d');
 for(let v=0;v<4;v++){
   const r=rng(843+v*173);c.save();c.translate((v%2)*128,Math.floor(v/2)*128);
   const count=9+v*2;
   for(let i=0;i<count;i++){
     const bx=25+r()*78,by=122-r()*7, tx=clamp(bx+(r()-.5)*(69+v*10),7,121),ty=8+r()*(62+v*4),w=2.6+r()*7;
     c.fillStyle='#fff';c.beginPath();c.moveTo(bx-w*.5,by);
     c.bezierCurveTo(bx-w*.65,by-(by-ty)*.41,tx-w*.33,ty+(by-ty)*.24,tx,ty);
     c.bezierCurveTo(tx+w*.5,ty+(by-ty)*.22,bx+w*.7,by-(by-ty)*.39,bx+w*.5,by);c.closePath();c.fill();
   }c.restore();
 }
 const texture=new THREE.CanvasTexture(cv);
 texture.generateMipmaps=true;texture.minFilter=THREE.LinearMipmapLinearFilter;texture.magFilter=THREE.LinearFilter;
 return texture;
}
async function bristleTexture(){
 // Four views baked from the actual Pico mesh of the five painted strokes.
 try{
  const atlas=await new THREE.TextureLoader().loadAsync(new URL('./generated/painted/grass-atlas.png',import.meta.url).href);
  atlas.generateMipmaps=true;atlas.minFilter=THREE.LinearMipmapLinearFilter;atlas.magFilter=THREE.LinearFilter;
  return atlas;
 }catch{} // texture-only comparison fallback if native asset was not available.
 const img=await new Promise((resolve,reject)=>{const i=new Image();i.onload=()=>resolve(i);i.onerror=reject;i.src=new URL('./generated/painted/coarse-bristles.png',import.meta.url).href;});
 const cv=document.createElement('canvas');cv.width=cv.height=256;
 const c=cv.getContext('2d');
 for(let k=0;k<4;k++){
   const rand=rng(731+137*k);c.save();c.translate((k%2)*128,Math.floor(k/2)*128);
   c.beginPath();c.rect(1,1,126,126);c.clip();
   for(let j=0;j<5;j++){
     const x=18+j*22+(rand()-.5)*12, height=75+rand()*43,width=25+rand()*19;
     c.save();c.translate(x,123);c.rotate(-Math.PI/2+(rand()-.5)*.8);
     // A horizontal stroke texture, rotated into the actual growth direction.
     const tile=Math.floor(rand()*4),tw=img.width/2,th=img.height/2;
     c.drawImage(img,(tile%2)*tw,Math.floor(tile/2)*th,tw,th,0,-width/2,height,width);c.restore();
   }c.restore();
 }
 const texture=new THREE.CanvasTexture(cv);
 texture.generateMipmaps=true;texture.minFilter=THREE.LinearMipmapLinearFilter;texture.magFilter=THREE.LinearFilter;
 return texture;
}
const vertexShader=`
attribute vec3 iRoot;
attribute vec4 iShape;
attribute vec3 iRootColor;
attribute vec3 iTipColor;
attribute vec3 iSeedMotionLight;
uniform float uTime,uWind,uCard;
varying vec3 vWorld,vRoot,vTip,vNormal;
varying vec2 vUV;
varying float vSeed,vFlutter,vSunVis;
void main(){
 float h=uv.y,seed=iSeedMotionLight.x,motion=iSeedMotionLight.y;
 float width=iShape.x*2.6,height=iShape.y*2.5,ang=iShape.z*6.283185,lean=iShape.w*3.-1.5;
 float co=cos(ang),si=sin(ang);
 vec2 p=vec2(position.x,position.z)*width;
 p=vec2(co*p.x-si*p.y,si*p.x+co*p.y);
 float time=uTime;
 float w=sin(iRoot.x*.20+iRoot.z*.15-time*.92+sin(iRoot.z*.11-time*.19)*1.25)+.38*sin(iRoot.x*.61-iRoot.z*.37-time*1.47);
 float flutter=sin(seed*6.283+time*2.3+iRoot.z*.8);
 float tip=h*h;
 vec2 sway=vec2(.79,.48)*w*.245+vec2(.13,-.09)*flutter*.058;
 vec2 bend=vec2(-si,co)*lean*.95;
 p+=(bend+sway*uWind*motion)*height*tip;
 vec3 world=iRoot+vec3(p.x,position.y*height*(1.-abs(lean)*.10*tip-min(.22,abs(w)*.045*uWind*motion*tip)),p.y);
 vWorld=world;vUV=uv;vRoot=iRootColor;vTip=iTipColor;vSeed=seed;vFlutter=w;vSunVis=iSeedMotionLight.z;
 vNormal=normalize(vec3(-si,.30+.23*h,co));
 gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
}`;
const fragmentShader=`
uniform float uCard,uStyle;
uniform vec3 uNearDoorPosition,uNearDoorDirection,uNearDoorColor;
uniform float uNearDoorIntensity;
uniform sampler2D uTuft;
varying vec3 vWorld,vRoot,vTip,vNormal;
varying vec2 vUV;
varying float vSeed,vFlutter,vSunVis;
${fogGLSL}
void main(){
 float coverage=1.;
 if(uCard>.5){
   float tile=min(3.,floor(vSeed*4.));
   vec2 atlas=(clamp(vUV,.015,.985)+vec2(mod(tile,2.),floor(tile*.5)))*.5;
   float cut=texture2D(uTuft,atlas).a;
   if(cut<.24)discard;coverage=smoothstep(.24,.62,cut);
 }
 float h=vUV.y;
 float blend=smoothstep(.03,.94,h)*.82+.13;
 vec3 col=mix(vRoot,vTip,blend);
 float variation=.88+.16*vSeed+.04*vFlutter;
 col*=variation;
 float shadow=mix(1.,vSunVis,uGrassProbeReady)*apertureLight(vWorld);
 float facing=abs(dot(normalize(vNormal),uSunDirection));
 float translucence=pow(max(0.,dot(normalize(vWorld-cameraPosition),uSunDirection)),2.)*.19;
 // The terrain is MeshStandardMaterial: hemisphere irradiance times Lambert 1/PI.
 // Use the identical linear-light values for blades, with a two-sided leaf normal.
 float hemiWeight=.5+.5*abs(normalize(vNormal).y);
 vec3 indirect=mix(uGrassGround,uGrassSky,hemiWeight);
 vec3 direct=uGrassDirect*shadow*(.30+.58*facing+translucence);
 vec3 light=(indirect+direct)*gardenShade(vWorld)+mushroomLight(vWorld)+mrshaBounce(vWorld);
 // Only a doorway-sized procedural patch receives this local light.
 if(uNearDoorIntensity>0.){
   vec3 delta=vWorld-uNearDoorPosition;
   float dist=length(delta);
   float cone=smoothstep(.50,.80,dot(delta/max(.001,dist),uNearDoorDirection));
   float falloff=max(0.,1.-dist/6.);
   float leaf=.35+.65*abs(dot(normalize(vNormal),delta/max(.001,dist)));
   light+=uNearDoorColor*(uNearDoorIntensity*cone*falloff*falloff*leaf);
 }
 float ao=mix(.71,1.,smoothstep(.0,.56,h));
 // Keep softly lit tips, but do not make the leaf pigment appear emissive in shade.
 col=mix(vRoot,col,mix(.78,1.,shadow));
 col*=light*ao;
 col=gardenMist(col,vWorld);
 gl_FragColor=vec4(col,coverage);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;
const waitFrame=()=>new Promise(r=>requestAnimationFrame(r));
export async function makeGrass(surface,style,quality,multiplier,shared,onProgress=()=>{},abort=()=>false,rangeWeight=()=>1,variation=1){
 const root=new THREE.Group();root.name='Procedural '+style;
 if(style==='off')return {root,instances:0,triangles:0,bytes:0,byBiome:{},dispose(){}};
 if(style==='hybrid'){
   const nearWeight=(x,z,p)=>{const d=Math.hypot(x+59.5,z);return (1-smooth(13,36,d))*(1-.82*p[P.meadow]);};
   const near=await makeGrass(surface,'fine',quality,multiplier,shared,p=>onProgress(p*.5),abort,nearWeight,variation);
   if(!near)return null;
   const far=await makeGrass(surface,'cards',quality,multiplier,shared,p=>onProgress(.5+p*.5),abort,(x,z,p)=>1-nearWeight(x,z,p),variation);
   if(!far){near.dispose();return null}
   root.add(near.root,far.root);
   const byBiome={...near.byBiome};for(const [k,v] of Object.entries(far.byBiome))byBiome[k]=(byBiome[k]??0)+v;
   return {root,instances:near.instances+far.instances,triangles:near.triangles+far.triangles,bytes:near.bytes+far.bytes,capped:near.capped||far.capped,byBiome,dispose(){near.dispose();far.dispose();}};
 }
 const batches=new Map(),byBiome={},cards=style==='cards'||style==='brush',factor=qualityFactors[quality]??1,profile=new Float32Array(PROFILE_SIZE);
 const cells=[];let estimated=0;
 for(let iz=-61;iz<61;iz++)for(let ix=-61;ix<61;ix++){
   const cx=ix+.5,cz=iz+.5,s=surface.sample(cx,cz);if(!s||s.wet)continue;
   surface.profileAt(cx,cz,profile);
   const density=densityFor(cx,cz,profile,style,factor,multiplier)*rangeWeight(cx,cz,profile);
   if(density<=0)continue;cells.push([ix,iz,density]);estimated+=density;
 }
 const available=maxInstances[quality]??640000,scale=Math.min(1,available/Math.max(1,estimated)),capped=scale<.999;
 const rootColor=new THREE.Color(),tipColor=new THREE.Color();
 for(let c=0;c<cells.length;c++){
   const [ix,iz,density]=cells[c],r=rng((hash2(ix,iz,90)*4294967296)>>>0);
   const count=density*scale,n=Math.floor(count)+(r()<count%1?1:0),sx=r(),sz=r();
   for(let i=0;i<n;i++){
     // Low-discrepancy jitter, same candidate prefix when density changes.
     const x=ix+fract(sx+i*.754877666),z=iz+fract(sz+i*.569840296),q=surface.sample(x,z);
     if(!q||q.wet)continue;
     if(hash2(Math.floor(x*8192),Math.floor(z*8192),61)>=ringGrassCoverage(x,z))continue;
     if(hash2(Math.floor(x*8192),Math.floor(z*8192),29)>surface.pathCoverage(x,z,q.path))continue;
     surface.profileAt(x,z,profile);
     const name=surface.biome(x,z),dist=Math.hypot(x+59.5,z),seed=r();
     // Stochastic LOD transition; 7 / 3 / 1 visible triangles per fine blade.
     const lod=dist<15?0:dist<28?(seed<smooth(15,28,dist)?1:0):dist<48?1:dist<72?(seed<smooth(48,72,dist)?2:1):2;
     const key=Math.floor(x/16)+','+Math.floor(z/16)+','+lod;
     if(!batches.has(key))batches.set(key,{pos:[],shape:[],root:[],tip:[],packed:[],lod});
     const b=batches.get(key),patch=profile[P.patchHeight],colour=profile[P.patchColour];
     const maxGrowth=lerp(.46,2.18,smooth(.13,.86,patch));
     const hmax=profile[P.height]*lerp(1,maxGrowth,clamp(variation,0,1.5));
     let h=hmax*(.37+.91*Math.pow(r(),.85));
     if(r()<.055+profile[P.meadow]*.075)h*=1.40;
     h=clamp(h*(cards?1.13:1),.035,2.45);
     let w=cards?h*(.76+r()*.68):style==='fine'?h*(.044+r()*.082):h*(.12+r()*.12);
     w*=lerp(1,.58,profile[P.dry]);
     if(lod===2&&!cards)w*=1.38;
     w=clamp(w,.008,2.55);
     // Match the half-scale flowers without changing ground coverage or density.
     h*=.5;
     rootColor.setRGB(profile[P.root],profile[P.root+1],profile[P.root+2]);
     tipColor.setRGB(profile[P.tip],profile[P.tip+1],profile[P.tip+2]);
     rootColor.multiplyScalar(.71+seed*.29+colour*.28);
     tipColor.lerp(rootColor,.07+r()*.28).multiplyScalar(.78+r()*.21+colour*.15);
     const sun=surface.sunVisibility?.(x,q.y+h*.56,z)??1;
     const lean=(r()-.40)*(style==='fine'?1.65:1.95);
     b.pos.push(x,(q.path?Math.max(q.y,q.pathY):q.y)+.013,z);
     b.shape.push(q16(w/2.6),q16(h/2.5),q16(seed),q16((lean+1.5)/3));
     b.root.push(q8(rootColor.r),q8(rootColor.g),q8(rootColor.b));
     b.tip.push(q8(tipColor.r),q8(tipColor.g),q8(tipColor.b));
     b.packed.push(q8(seed),q8(profile[P.wind]),q8(sun));
     byBiome[name]=(byBiome[name]??0)+1;
   }
   if(c%320===0){onProgress(c/cells.length);await waitFrame();if(abort())return null;}
 }
 const texture=style==='brush'?await bristleTexture():cards?tuftTexture():null;
 const material=new THREE.ShaderMaterial({uniforms:{uNearDoorPosition:{value:new THREE.Vector3()},uNearDoorDirection:{value:new THREE.Vector3(1,0,0)},uNearDoorColor:{value:new THREE.Color()},uNearDoorIntensity:{value:0},...shared,uCard:{value:cards?1:0},uStyle:{value:style==='painted'?0:style==='fine'?1:2},uTuft:{value:texture}},
   vertexShader,fragmentShader,side:THREE.DoubleSide,depthWrite:true,transparent:false,alphaToCoverage:cards});
 let instances=0,triangles=0,bytes=0;
 for(const b of batches.values()){
   const count=b.pos.length/3;if(!count)continue;
   const segments=cards?(b.lod===0?2:1):style==='fine'?[4,2,1][b.lod]:b.lod===0?3:2;
   const g=makeRibbon(segments,style,b.lod>0);
   for(const [name,data,size,ArrayType,normalized] of [
     ['iRoot',b.pos,3,Float32Array,false],['iShape',b.shape,4,Uint16Array,true],['iRootColor',b.root,3,Uint8Array,true],['iTipColor',b.tip,3,Uint8Array,true],['iSeedMotionLight',b.packed,3,Uint8Array,true]
   ]){
     const attr=new THREE.InstancedBufferAttribute(new ArrayType(data),size,normalized);g.setAttribute(name,attr);bytes+=attr.array.byteLength;
   }
   g.instanceCount=count;
   const lo=new THREE.Vector3(Infinity,Infinity,Infinity),hi=new THREE.Vector3(-Infinity,-Infinity,-Infinity),v=new THREE.Vector3();
   for(let i=0;i<b.pos.length;i+=3){v.fromArray(b.pos,i);lo.min(v);hi.max(v);}
   g.boundingBox=new THREE.Box3(lo.addScalar(-3),hi.addScalar(4));g.boundingSphere=g.boundingBox.getBoundingSphere(new THREE.Sphere());
   const mesh=new THREE.Mesh(g,material);mesh.name='Grass tile';root.add(mesh);instances+=count;triangles+=count*g.index.count/3;
 }
 return {root,instances,triangles,bytes,capped,byBiome,dispose(){for(const m of root.children)m.geometry.dispose();material.dispose();texture?.dispose();}};
}
