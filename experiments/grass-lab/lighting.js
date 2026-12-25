import * as THREE from 'three';
// The actual Gravity Sketch dome has a ~11.6m radius opening at Y=60.56m.
export const aperture={y:60.56,radius:11.6};
export const sunDir=new THREE.Vector3(-50,48.5,0).normalize();
export const lightingUniforms={
 uSunDirection:{value:sunDir.clone()},uSunTint:{value:new THREE.Color().setRGB(1.,.88,.70)},
 uAmbientTint:{value:new THREE.Color().setRGB(.28,.35,.30)},uSunStrength:{value:1.10},
 uShadowMap:{value:null},uShadowMatrix:{value:new THREE.Matrix4()},uShadowTexel:{value:1/1536},uShadowEnabled:{value:0},uGrassProbeReady:{value:1},
 uLightingMode:{value:1},uFogShade:{value:new THREE.Color().setRGB(.032,.050,.037)},uFogLit:{value:new THREE.Color().setRGB(.40,.37,.27)},
 uAperture:{value:new THREE.Vector2(aperture.y,aperture.radius)},uBeam:{value:.65},uBeamSpread:{value:Math.tan(4*Math.PI/180)},uAmbientStrength:{value:1.55},
 uTerrainHeight:{value:null},uEnclosure:{value:1},
 // Lambert diffuse irradiance from the very same Three.js lights as the terrain.
 uGrassSky:{value:new THREE.Color()},uGrassGround:{value:new THREE.Color()},uGrassDirect:{value:new THREE.Color()},
 uMushroomField:{value:null},uMushroomMin:{value:new THREE.Vector3()},uMushroomExtent:{value:new THREE.Vector3(1,1,1)},uMushroomIntensity:{value:0},
 uMrshaLightPosition:{value:new THREE.Vector3()},uMrshaLightIntensity:{value:0},uMrshaLightRadius:{value:2.5}
};
export function applyLighting(mode,hemi,sun,renderer){
 const u=lightingUniforms;
 // All direct illumination comes from this one aperture. The hemisphere is a
 // low-strength approximation of reflected light, never an additional sky source.
 if(mode==='overcast'){
   hemi.color.set(0xb4c9c4);hemi.groundColor.set(0x69715a);sun.color.set(0xe5e8d7);sun.intensity=1.45;
   u.uSunTint.value.setRGB(.89,.94,.86);u.uSunStrength.value=.66;
   u.uLightingMode.value=.70;u.uFogLit.value.setRGB(.22,.27,.25);renderer.toneMappingExposure=1.00;
 }else{
   hemi.color.set(0xc3cbb0);hemi.groundColor.set(0x7d7155);sun.color.set(0xffe6bd);sun.intensity=3.45;
   u.uSunTint.value.setRGB(1.0,.88,.68);u.uSunStrength.value=1.18;
   u.uLightingMode.value=1;u.uFogLit.value.setRGB(.37,.34,.23);renderer.toneMappingExposure=1.04;
 }
 u.uGrassDirect.value.copy(sun.color).multiplyScalar(sun.intensity/Math.PI);
 applyAmbient(mode,hemi,u.uAmbientStrength.value);
}
export function applyAmbient(mode,hemi,ambient){
 const u=lightingUniforms;u.uAmbientStrength.value=ambient;
 if(mode==='overcast'){
   hemi.intensity=.55*ambient;
   u.uAmbientTint.value.setRGB(.25*ambient,.33*ambient,.32*ambient);
   const f=Math.pow(ambient,.72);u.uFogShade.value.setRGB(.034*f,.052*f,.044*f);
 }else{
   hemi.intensity=.66*ambient;
   u.uAmbientTint.value.setRGB(.29*ambient,.36*ambient,.29*ambient);
   const f=Math.pow(ambient,.72);u.uFogShade.value.setRGB(.030*f,.052*f,.037*f);
 }
 u.uGrassSky.value.copy(hemi.color).multiplyScalar(hemi.intensity/Math.PI);
 u.uGrassGround.value.copy(hemi.groundColor).multiplyScalar(hemi.intensity/Math.PI);
}
export function aimSun(azimuth,tilt,sun){
 const a=azimuth*Math.PI/180,b=tilt*Math.PI/180;
 sunDir.set(-Math.cos(a)*Math.sin(b),Math.cos(b),-Math.sin(a)*Math.sin(b));
 sun.position.copy(sunDir).multiplyScalar(100);
 lightingUniforms.uSunDirection.value.copy(sunDir);
}
// A single static directional depth pass. Compact 16-bit depth encoded in RG8,
// read once for per-instance light probes; the same map shadows static surfaces.
export function bakeSunVisibility(renderer,meshes,side=1536,painted=null){
 const mat=new THREE.ShaderMaterial({side:THREE.DoubleSide,toneMapped:false,
  vertexShader:'void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:'void main(){float v=clamp(gl_FragCoord.z,0.,.99999);vec2 e=fract(v*vec2(1.,255.));e.x-=e.y/255.;gl_FragColor=vec4(e,0.,1.);}'});
 const scene=new THREE.Scene();
 for(const key of ['terrain','dry','props','flowers']){
   const source=meshes[key];if(!source)continue;
   const proxy=new THREE.Mesh(source.geometry,mat);proxy.matrixAutoUpdate=false;proxy.matrix.copy(source.matrixWorld);scene.add(proxy);
 }
 // Add the actual static painted meshes to the one-off bake. Brush alpha masks remain cut out.
 const brushDepth=[];
 if(painted){
   painted.updateMatrixWorld(true);
   painted.traverse(source=>{
     if(!source.isMesh||source.material.transparent||source.name.startsWith('flower-'))return;
     const tex=source.material.map,cut=source.material.alphaTest||0;
     const material=new THREE.ShaderMaterial({side:THREE.DoubleSide,toneMapped:false,
       uniforms:{uBrush:{value:tex},uCut:{value:cut}},
       vertexShader:`varying vec2 vUV;void main(){vUV=uv;vec4 p=vec4(position,1.);
       #ifdef USE_INSTANCING
       p=instanceMatrix*p;
       #endif
       gl_Position=projectionMatrix*modelViewMatrix*p;}`,
       fragmentShader:`varying vec2 vUV;uniform sampler2D uBrush;uniform float uCut;void main(){
       ${tex&&cut>0?'if(texture2D(uBrush,vUV).a<uCut)discard;':''}
       float v=clamp(gl_FragCoord.z,0.,.99999);vec2 e=fract(v*vec2(1.,255.));e.x-=e.y/255.;gl_FragColor=vec4(e,0.,1.);}`});
     const p=source.isInstancedMesh?new THREE.InstancedMesh(source.geometry,material,source.count):new THREE.Mesh(source.geometry,material);
     if(source.isInstancedMesh)p.instanceMatrix=source.instanceMatrix;
     p.matrixAutoUpdate=false;p.matrix.copy(source.matrixWorld);p.frustumCulled=false;scene.add(p);brushDepth.push(material);
   });
 }
 const cam=new THREE.OrthographicCamera(-86,86,86,-86,.1,285);
 const target=new THREE.Vector3(0,1.5,0);
 cam.position.copy(target).addScaledVector(sunDir,143);cam.lookAt(target);cam.updateMatrixWorld(true);cam.updateProjectionMatrix();
 const matrix=new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse);
 const lightmap=new THREE.WebGLRenderTarget(side,side,{minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter,depthBuffer:true,stencilBuffer:false,generateMipmaps:false});
 lightmap.texture.colorSpace=THREE.NoColorSpace;
 const oldTarget=renderer.getRenderTarget(),oldColor=renderer.getClearColor(new THREE.Color()),oldAlpha=renderer.getClearAlpha();
 renderer.setRenderTarget(lightmap);renderer.setClearColor(0xffffff,1);renderer.clear();renderer.render(scene,cam);
 const pixels=new Uint8Array(side*side*4);renderer.readRenderTargetPixels(lightmap,0,0,side,side,pixels);
 renderer.setRenderTarget(oldTarget);renderer.setClearColor(oldColor,oldAlpha);mat.dispose();brushDepth.forEach(m=>m.dispose());
 lightingUniforms.uShadowMap.value=lightmap.texture;lightingUniforms.uShadowMatrix.value.copy(matrix);
 lightingUniforms.uShadowTexel.value=1/side;lightingUniforms.uShadowEnabled.value=1;
 const m=matrix.elements;
 // Probe at grass centre, baked only once when constructing the scatter.
 function sample(x,y,z){
   x+=sunDir.x*.18;y+=sunDir.y*.18;z+=sunDir.z*.18;
   const u=(m[0]*x+m[4]*y+m[8]*z+m[12])*.5+.5,v=(m[1]*x+m[5]*y+m[9]*z+m[13])*.5+.5,d=(m[2]*x+m[6]*y+m[10]*z+m[14])*.5+.5;
   if(u<=0||v<=0||u>=1||v>=1||d<=0||d>=1)return 1;
   const ix=Math.floor(u*side),iz=Math.floor(v*side);let sum=0;
   for(let j=-1;j<=1;j+=2)for(let i=-1;i<=1;i+=2){const a=Math.max(0,Math.min(side-1,iz+j))*side+Math.max(0,Math.min(side-1,ix+i)),b=a*4;
     const depth=pixels[b]/255+pixels[b+1]/65025;
     sum+=d-.00038<=depth?1:0;
   }
   return sum*.25;
 }
 return {target:lightmap,sample};
}
// Static 3D diffuse irradiance field packed into a 2D RGB atlas. Two filtered
// samples per shaded point in the affected volume, no per-fragment light loop.
export function bakeMushroomLights(sources){
 const u=lightingUniforms,N=80,L=16,T=4,W=N*T,range=3;
 const lo=new THREE.Vector3(Infinity,Infinity,Infinity),hi=new THREE.Vector3(-Infinity,-Infinity,-Infinity);
 for(const s of sources){
   lo.min(new THREE.Vector3(s.x-s.radius,s.y-s.radius,s.z-s.radius));
   hi.max(new THREE.Vector3(s.x+s.radius,s.y+s.radius,s.z+s.radius));
 }
 if(!sources.length){lo.set(0,0,0);hi.set(1,1,1);}
 const ext=hi.clone().sub(lo),pixels=new Uint8Array(W*W*4);
 for(let k=0;k<L;k++){
   const y=lo.y+ext.y*k/(L-1),tx=k%T,ty=Math.floor(k/T);
   for(let j=0;j<N;j++){
     const z=lo.z+ext.z*j/(N-1);
     for(let i=0;i<N;i++){
       const x=lo.x+ext.x*i/(N-1);let r=0,g=0,b=0;
       for(const s of sources){
         const dx=x-s.x,dy=y-s.y,dz=z-s.z,d2=dx*dx+dy*dy+dz*dz,rr=s.radius*s.radius;
         if(d2>=rr)continue;
         const core=s.core*s.core,fade=1-d2/rr;
         // Soft inverse-square attenuation for a finite-size emitter, with bounded range.
         const a=2.4*core/(core+d2)*fade*fade;
         r+=s.color.r*a;g+=s.color.g*a;b+=s.color.b*a;
       }
       const p=((ty*N+j)*W+tx*N+i)*4;
       pixels[p]=Math.round(255*Math.min(1,r/range));pixels[p+1]=Math.round(255*Math.min(1,g/range));pixels[p+2]=Math.round(255*Math.min(1,b/range));pixels[p+3]=255;
     }
   }
 }
 const tex=new THREE.DataTexture(pixels,W,W,THREE.RGBAFormat);
 tex.minFilter=tex.magFilter=THREE.LinearFilter;tex.colorSpace=THREE.NoColorSpace;tex.generateMipmaps=false;tex.needsUpdate=true;
 u.uMushroomField.value?.dispose();u.uMushroomField.value=tex;u.uMushroomMin.value.copy(lo);u.uMushroomExtent.value.copy(ext);
 return {sources:sources.length,bytes:pixels.byteLength,dimensions:[N,L,N],bounds:[lo.toArray(),hi.toArray()]};
}
export const lightingGLSL=`
uniform vec3 uSunDirection,uSunTint,uAmbientTint,uFogShade,uFogLit;
uniform float uSunStrength,uShadowEnabled,uGrassProbeReady,uShadowTexel,uLightingMode,uBeam,uEnclosure,uBeamSpread,uAmbientStrength;
uniform vec2 uAperture;
uniform sampler2D uShadowMap,uTerrainHeight;
uniform mat4 uShadowMatrix;
uniform vec3 uGrassSky,uGrassGround,uGrassDirect,uMushroomMin,uMushroomExtent;
uniform sampler2D uMushroomField;
uniform float uMushroomIntensity;
uniform vec3 uMrshaLightPosition;
uniform float uMrshaLightIntensity,uMrshaLightRadius;
// Finite soft point light. No shadow map, texture sample or extra render pass.
vec3 mrshaBounce(vec3 p){
 if(uMrshaLightIntensity<.001)return vec3(0.);
 vec3 delta=p-uMrshaLightPosition;
 float d2=dot(delta,delta),r2=uMrshaLightRadius*uMrshaLightRadius;
 if(d2>=r2)return vec3(0.);
 float fade=1.-d2/r2;
 return vec3(1.,.92,.78)*(uMrshaLightIntensity*fade*fade/(1.+d2*.9));
}
vec3 mushroomSlice(vec2 xz,float layer){
 vec2 tile=vec2(mod(layer,4.),floor(layer*.25));
 vec2 uv=(tile*80.+.5+clamp(xz,0.,1.)*79.)/320.;
 return texture2D(uMushroomField,uv).rgb*3.;
}
vec3 mushroomLight(vec3 p){
 if(uMushroomIntensity<.001)return vec3(0.);
 vec3 q=(p-uMushroomMin)/uMushroomExtent;
 if(any(lessThan(q,vec3(0.)))||any(greaterThan(q,vec3(1.))))return vec3(0.);
 float l=q.y*15.,a=floor(l);
 return mix(mushroomSlice(q.xz,a),mushroomSlice(q.xz,min(15.,a+1.)),fract(l))*uMushroomIntensity;
}
float depthDecode(vec4 d){return d.r+d.g/255.;}
vec3 shadowCoord(vec3 p){
 vec4 q=uShadowMatrix*vec4(p+uSunDirection*.18,1.);
 return q.xyz/q.w*.5+.5;
}
float gardenShadowFast(vec3 p){
 if(uShadowEnabled<.5)return 1.;
 vec3 q=shadowCoord(p);
 if(any(lessThanEqual(q,vec3(0.)))||any(greaterThanEqual(q,vec3(1.))))return 1.;
 return step(q.z-.00038,depthDecode(texture2D(uShadowMap,q.xy)));
}
float gardenShadow(vec3 p){
 if(uShadowEnabled<.5)return 1.;
 vec3 q=shadowCoord(p);
 if(any(lessThanEqual(q,vec3(0.)))||any(greaterThanEqual(q,vec3(1.))))return 1.;
 // Bilinear filtered comparison, avoiding discrete shadow-map blocks.
 vec2 pixel=q.xy/uShadowTexel-.5;
 vec2 f=fract(pixel),base=(floor(pixel)+.5)*uShadowTexel;
 float z=q.z-.00038;
 float a=step(z,depthDecode(texture2D(uShadowMap,base)));
 float b=step(z,depthDecode(texture2D(uShadowMap,base+vec2(uShadowTexel,0.))));
 float c=step(z,depthDecode(texture2D(uShadowMap,base+vec2(0.,uShadowTexel))));
 float d=step(z,depthDecode(texture2D(uShadowMap,base+vec2(uShadowTexel))));
 return mix(mix(a,b,f.x),mix(c,d,f.x),f.y);
}
// Project the point towards the sun onto the plane of the real circular roof opening.
vec2 apertureProjection(vec3 p){return p.xz+uSunDirection.xz*((uAperture.x-p.y)/max(.1,uSunDirection.y));}
float beamRadius(vec3 p){return uAperture.y+max(0.,uAperture.x-p.y)*uBeamSpread;}
float apertureLight(vec3 p){
 if(p.y>uAperture.x)return 1.;
 float d=length(apertureProjection(p));
 // Small penumbra; softens polygonal edge and simulates sun-disc / diffuse sky.
 float pen=mix(1.35,2.50,1.-uLightingMode)+max(0.,uAperture.x-p.y)*uBeamSpread*.21;
 float r=beamRadius(p);return 1.-smoothstep(r-pen,r+pen,d);
}
float gardenGround(vec2 p){return texture2D(uTerrainHeight,clamp((p+62.)/124.,0.,1.)).r*30.-10.;}
float gardenShade(vec3 p){
 // Approximate bounce from the lit floor and the roof opening, not a second light.
 float d=length(apertureProjection(p));
 float bounce=exp(-d*d/2200.);
 float entry=1.-.22*(1.-smoothstep(-57.,-28.,p.x));
 return (.69+.31*bounce)*entry;
}
float directAt(vec3 p){float a=apertureLight(p);return a<.002?0.:a*gardenShadow(p);}
vec3 surfaceLight(vec3 col,vec3 p){
 return col*(uAmbientTint*gardenShade(p)+uSunTint*uSunStrength*directAt(p)*.65);
}
`;
