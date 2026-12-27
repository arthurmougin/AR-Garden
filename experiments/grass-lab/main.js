import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {GardenSurface,ProjectedMesh} from './surface.js';
import {sculptMushroomRing} from './mushroom-ring.js';
import {makeGrass,methods} from './grass.js';
import {fogGLSL} from './mist.js';
import {lightingUniforms,sunDir,applyLighting,applyAmbient,aimSun,bakeSunVisibility,bakeMushroomLights} from './lighting.js';
import {terrainNoiseGLSL} from './noise.js';
import {mergeVertices,mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {makeDomeMaterial,makeDomeTimberMaterial,makeWaterMaterial,makeFungus} from './atmosphere.js';
import {buildDomeTimber} from './dome-timber.js';
import {makePaintedGarden} from './painted.js';
import {makeMrshaPreview} from './mrsha.js';
import {approvedPreset} from './approved-preset.js';

const $=id=>document.getElementById(id);
const stage=$('stage'), status=$('status'), loading=$('loading'), metrics=$('metrics');
const params={...approvedPreset.settings};
const hqBake=new URLSearchParams(location.search).has("hq-bake");if(hqBake)params.quality="high";
const shared={uTime:{value:0},uWind:{value:params.wind},uFog:{value:params.fogAmount},...lightingUniforms};
const raw={value:0};
try{
 const saved=JSON.parse(localStorage.getItem('garden-light-v4')||'{}');
 if(['hill','meadow','overcast'].includes(saved.lighting))params.lighting=saved.lighting;
 for(const [key,min,max] of [['azimuth',-180,180],['tilt',0,60],['spread',0,15],['ambient',.3,3],['beam',0,1.5]]){
   if(Number.isFinite(saved[key]))params[key]=Math.max(min,Math.min(max,saved[key]));
 }
}catch{}
function saveLight(){try{const {lighting,azimuth,tilt,spread,ambient,beam}=params;localStorage.setItem('garden-light-v4',JSON.stringify({lighting,azimuth,tilt,spread,ambient,beam}));}catch{}}
let sunPending=false,sunDebounce;
let renderer, scene, camera, controls, surface, meshes, dome, fungus, hemi, sun, lightfield, grass, activeGeneration=0, runningBenchmark=false;
let mrsha, gaussianLab;
const gaussianEnabled=Boolean($('gaussianControls'));
let artwork, legacyProps, paintedProps, legacyFlowers, mushroomField, assetInventory;
let doorFloor=-2.2, frameTime=0, fps=0, avgFPS=0, lastRAF=0, lastMetrics=0, frames=0, elapsed=0, firstError=null;
let gpuGL=null,gpuExt=null,capture=null;
const asset=name=>new URL('./generated/'+name+'.glb',import.meta.url).href;
const diagnostics={ready:false, errors:[], get stats(){return {style:params.style,instances:grass?.instances??0,grassTriangles:grass?.triangles??0,bytes:grass?.bytes??0,drawCalls:renderer?.info.render.calls,triangles:renderer?.info.render.triangles,fps:avgFPS,byBiome:grass?.byBiome??{},view:params.view,quality:params.quality,density:params.density,variation:params.variation,lighting:params.lighting,azimuth:params.azimuth,tilt:params.tilt,spread:params.spread,ambient:params.ambient,beam:params.beam,capped:grass?.capped??false,artwork:artwork?.numbers??{},mushroomLight:shared.uMushroomIntensity.value,mushroomField,flowerMode:params.flowerMode,flowerScale:params.flowerScale,assets:assetInventory}}};
window.grassLab=diagnostics;
window.addEventListener('error',e=>{diagnostics.errors.push(e.message);firstError=e.message;});
window.addEventListener('unhandledrejection',e=>{diagnostics.errors.push(String(e.reason));});
const label={hybrid:'Field blend (3 + 4)',painted:'Painted ribbons',fine:'Wild meadow',cards:'Brush tufts',brush:'Open Brush bristles',off:'Bare terrain'};

function attachMist(material,kind){
 const old=material.onBeforeCompile;
 material.onBeforeCompile=(shader,renderer)=>{
  old?.call(material,shader,renderer);
  Object.assign(shader.uniforms,shared,{uRaw:raw,uBiome:{value:surface.texture}});
  shader.vertexShader='varying vec3 vGardenWorld;\nuniform float uTime,uWind;\n'+shader.vertexShader;
  const wind=kind==='flower-wind' ? `
  #ifdef USE_INSTANCING
   vec3 root=(modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.)).xyz;
   float w=sin(root.x*.20+root.z*.15-uTime*.92+sin(root.z*.11-uTime*.19)*1.25)+.38*sin(root.x*.61-root.z*.37-uTime*1.47);
   float fl=sin(root.x*3.1+root.z*.8+uTime*2.3);
   vec3 sway=vec3(.79,0.,.48)*w*.245+vec3(.13,0.,-.09)*fl*.058;
   float h=clamp(position.y,0.,1.);
   float tip=pow(smoothstep(0.,.90,h),2.);
   transformed.x+=dot(normalize(instanceMatrix[0].xyz),sway)*uWind*tip*.60;
   transformed.z+=dot(normalize(instanceMatrix[2].xyz),sway)*uWind*tip*.60;
  #endif` : '';
  shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
  ${wind}
  vec4 gardenPosition=vec4(transformed,1.);
  #ifdef USE_INSTANCING
   gardenPosition=instanceMatrix*gardenPosition;
  #endif
  vGardenWorld=(modelMatrix*gardenPosition).xyz;`);
  shader.fragmentShader='varying vec3 vGardenWorld;\nuniform sampler2D uBiome;\nuniform float uRaw;\n'+terrainNoiseGLSL+'\n'+fogGLSL+'\n'+shader.fragmentShader;
  if(['terrain','dry','path'].includes(kind)){
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      vec4 bi=texture2D(uBiome,(vGardenWorld.xz+62.)/124.);
      vec2 q=gardenWarp(vGardenWorld.xz);
      float gardenGrain=soilDetail(vGardenWorld.xz);
      float soilPatch=gardenNoise(q*.48+vec2(47.3,18.3));
      vec3 soil=mix(vec3(.235,.191,.116),vec3(.39,.326,.208),gardenNoise(q*.36+vec2(34.,16.)));
      vec3 painted=bi.rgb*(.82+gardenGrain+.20*soilPatch);
      painted=mix(painted,soil*(1.+gardenGrain),bi.a);
      diffuseColor.rgb=mix(painted,diffuseColor.rgb,uRaw);`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
      // Small, non-repeating surface relief, attenuated automatically by derivatives.
      float dh=gardenGrain*.075*(1.-uRaw);
      vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition);
      vec3 r1=cross(sy,normal),r2=cross(normal,sx);
      float det=dot(sx,r1);
      if(abs(det)>1e-10){
        vec3 grad=sign(det)*(dFdx(dh)*r1+dFdy(dh)*r2);
        normal=normalize(abs(det)*normal-grad);
      }`);
  }
  // Mask only the direct solar term, leaving reflected ambient light intact.
  shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
    float gardenDirect=directAt(vGardenWorld);
    reflectedLight.directDiffuse*=gardenDirect;
    reflectedLight.directSpecular*=gardenDirect;`);
  if(kind==='flower-wind'){
    shader.fragmentShader=shader.fragmentShader.replace('#include <tonemapping_fragment>',`
      // Pigment-coloured soft fill: preserve Open Brush petal hues in deep shade.
      vec3 pigment=max(diffuseColor.rgb,vec3(0.0));
      float greenStem=smoothstep(.02,.16,pigment.g-max(pigment.r,pigment.b));
      float luma=dot(pigment,vec3(.2126,.7152,.0722));
      vec3 rich=max(vec3(0.0),mix(vec3(luma),pigment,1.12));
      vec3 lit=max(gl_FragColor.rgb*gardenShade(vGardenWorld),rich*mix(.95,.30,greenStem));
      lit+=pigment*(mushroomLight(vGardenWorld)+mrshaBounce(vGardenWorld));
      gl_FragColor.rgb=gardenMist(lit,vGardenWorld);
      #include <tonemapping_fragment>`);
  }else if(kind==='ivy-leaf'){
    shader.fragmentShader=shader.fragmentShader.replace('#include <tonemapping_fragment>',`
      // Soft reflected light keeps the authored green ivy legible without making it emissive.
      vec3 lit=max(gl_FragColor.rgb*gardenShade(vGardenWorld),diffuseColor.rgb*.28);
      gl_FragColor.rgb=gardenMist(lit,vGardenWorld);
      #include <tonemapping_fragment>`);
  }else shader.fragmentShader=shader.fragmentShader.replace('#include <tonemapping_fragment>',(kind==='glow'?'gl_FragColor.rgb=max(vec3(0.),gardenMist(gl_FragColor.rgb,vGardenWorld)-gardenMist(vec3(0.),vGardenWorld));':kind==='mrsha-unlit'?'gl_FragColor.rgb=gardenMist(gl_FragColor.rgb,vGardenWorld);':'gl_FragColor.rgb=gardenMist(gl_FragColor.rgb*gardenShade(vGardenWorld)+diffuseColor.rgb*mushroomLight(vGardenWorld)'+(kind==='mrsha'?'':'+diffuseColor.rgb*mrshaBounce(vGardenWorld)')+',vGardenWorld);')+'\n#include <tonemapping_fragment>');
 };
 material.customProgramCacheKey=()=> 'garden-lab-v7-'+kind;
 material.needsUpdate=true;
 return material;
}
function updateDome(){
 const visible=$('dome').checked && params.view!=='aerial';
 if(dome)dome.visible=visible;
 shared.uEnclosure.value=Number(visible);
}
function syncLightControls(){
 $('lighting').value=params.lighting;
 for(const key of ['azimuth','tilt','spread','ambient','beam']){
   $(key).value=params[key];
   $(key+'Out').textContent=key==='ambient'||key==='beam'?Math.round(params[key]*100)+'%':Math.round(params[key])+'°';
 }
}
async function rebuildSun(){
 clearTimeout(sunDebounce);
 if(!surface)return;
 status.textContent='Baking light through the roof opening…';
 const previous=lightfield;
 lightfield=bakeSunVisibility(renderer,meshes,hqBake?3072:1536,artwork?.root.visible?artwork.root:null);
 surface.sunVisibility=lightfield.sample;
 previous?.target.dispose();
 sunPending=false;await setGrass();
}
function previewAim(){
 aimSun(params.azimuth,params.tilt,sun);
 // Live aim while dragging. The static shadow field and per-root probes are
 // regenerated only once the slider rests, without changing grass placement.
 sunPending=true;shared.uShadowEnabled.value=0;shared.uGrassProbeReady.value=0;
 clearTimeout(sunDebounce);
 sunDebounce=setTimeout(()=>void rebuildSun(),350);
 saveLight();
}
async function setLighting(mode){
 params.lighting=mode;
 if(mode==='meadow'){params.azimuth=0;params.tilt=7;}
 else if(mode==='hill'){Object.assign(params,{azimuth:1,tilt:35,spread:10,ambient:2.9,beam:.5});shared.uAmbientStrength.value=params.ambient;shared.uBeamSpread.value=Math.tan(params.spread*Math.PI/180);shared.uBeam.value=params.beam;}
 else {params.azimuth=0;params.tilt=46;}
 applyLighting(mode,hemi,sun,renderer);aimSun(params.azimuth,params.tilt,sun);
 syncLightControls();saveLight();
 shared.uGrassProbeReady.value=0;
 await rebuildSun();
}
function baseCamera(x,z,h,target){
 const s=surface.sample(x,z);const y=s?.y??-2;
 stage.classList.remove('portal'); controls.enabled=true; $('portalControls').hidden=true;
 camera.position.set(x,y+h,z);controls.target.set(...target);
 camera.fov=64;camera.near=.04;camera.far=270;camera.updateProjectionMatrix();controls.update();
}
// Stand immediately inside the door at human eye height. Looking around
// rotates the view, never orbits or translates the camera around the scene.
let doorYaw=0,doorPitch=0,doorDrag=null;
function updateDoorLook(){
 const c=Math.cos(doorPitch);
 camera.lookAt(camera.position.x+c*Math.cos(doorYaw),camera.position.y+Math.sin(doorPitch),camera.position.z+c*Math.sin(doorYaw));
}
function firstPersonCamera(){
 stage.classList.remove('portal');controls.enabled=false;$('portalControls').hidden=true;
 doorYaw=0;doorPitch=0;doorDrag=null;
 camera.position.set(-59.25,doorFloor+1.65,0);
 camera.fov=64;camera.near=.04;camera.far=270;camera.updateProjectionMatrix();updateDoorLook();
}
function bindDoorLook(){
 const canvas=renderer.domElement;
 canvas.tabIndex=0;
 canvas.addEventListener('pointerdown',e=>{
   if(params.view!=='first-person'||(e.pointerType==='mouse'&&e.button!==0)||doorDrag)return;
   doorDrag={id:e.pointerId,x:e.clientX,y:e.clientY};canvas.setPointerCapture(e.pointerId);canvas.focus({preventScroll:true});
 });
 canvas.addEventListener('pointermove',e=>{
   if(params.view!=='first-person'||doorDrag?.id!==e.pointerId)return;
   const dx=e.clientX-doorDrag.x,dy=e.clientY-doorDrag.y;
   doorDrag.x=e.clientX;doorDrag.y=e.clientY;
   doorYaw+=dx*.004;
   doorPitch=THREE.MathUtils.clamp(doorPitch-dy*.004,-Math.PI*.46,Math.PI*.46);
   updateDoorLook();
 });
 for(const event of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(event,e=>{if(doorDrag?.id===e.pointerId)doorDrag=null;});
 canvas.addEventListener('keydown',e=>{
   if(params.view!=='first-person')return;
   const steps={ArrowLeft:[-.08,0],ArrowRight:[.08,0],ArrowUp:[0,.08],ArrowDown:[0,-.08]};
   if(!steps[e.key])return;
   e.preventDefault();doorYaw+=steps[e.key][0];doorPitch=THREE.MathUtils.clamp(doorPitch+steps[e.key][1],-Math.PI*.46,Math.PI*.46);updateDoorLook();
 });
}
function portalCamera(){
 stage.classList.add('portal');controls.enabled=false;$('portalControls').hidden=false;
 const eye=Number($('eye').value),side=Number($('lateral').value),dist=1.6;
 const planeX=-59.5;
 camera.position.set(planeX-dist,doorFloor+eye,side);
 camera.lookAt(camera.position.x+1,camera.position.y,camera.position.z);
 const near=.04,far=270, scale=near/dist;
 camera.near=near;camera.far=far;
 // Off-axis frustum derived from the exact 0.9 m × 2 m doorway.
 camera.projectionMatrix.makePerspective((-.45-side)*scale,(.45-side)*scale,(2-eye)*scale,-eye*scale,near,far);
 camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
}
function mrshaCamera(){
 if(!mrsha)return;
 const p=mrsha.root.position;
 camera.position.set(p.x-3.4,p.y+1.32,p.z+.05);
 controls.target.set(p.x+.10,p.y+.63,p.z);controls.update();
}
function setView(view){
 params.view=view;$('view').value=view;
 switch(view){
  case 'portal':portalCamera();break;
  case 'first-person':firstPersonCamera();break;
  case 'mrsha':baseCamera(-48,0,2.1,[0,-2.5,0]);camera.fov=45;camera.updateProjectionMatrix();break;
  case 'entrance':baseCamera(-58,0,1.65,[47,6.8,0]);break;
  case 'meadow':baseCamera(-13,-3,1.65,[15,-1.7,4]);break;
  case 'flower':{const a=[...artwork.flowerAnchors].filter(a=>a.red).sort((a,b)=>Math.hypot(a.x+13,a.z+3)-Math.hypot(b.x+13,b.z+3))[0];baseCamera(a.x-1.65,a.z+.85,Math.max(2.2,a.h+1),[a.x,a.y+a.h*.84,a.z]);break;}
  case 'acacia':baseCamera(-39,21,2.1,[-25.6,7.3,33.3]);break;
  case 'ivy':{const c=artwork.ivyColonies.reduce((a,b)=>Math.abs(a.angle)<Math.abs(b.angle)?a:b);const x=Math.cos(c.angle),z=Math.sin(c.angle);baseCamera(x*40,z*40,2.2,[x*57,c.base+c.height*.46,z*57]);break;}
  case 'hill':baseCamera(30,-3,1.65,[50,12,1]);break;
  case 'dry':baseCamera(-44,22,1.65,[-24,-.6,42]);break;
  case 'shore':baseCamera(-21,-20,1.7,[-30,-3.3,-34]);break;
  case 'jungle':baseCamera(13,22,1.65,[38,1.8,37]);break;
  case 'mushroom':baseCamera(8,-25,1.65,[24,.3,-43]);break;
  case 'ring':baseCamera(-.8,-42.7,2.1,[6.75,(surface.sample(6.75,-48.2)?.y??-1)+.65,-48.2]);break;
  case 'aerial':baseCamera(-58,10,112,[0,0,0]);break;
  case 'ceiling':baseCamera(-22,-7,1.65,[0,57,0]);break;
  case 'shaft':baseCamera(-13,25,2.1,[32,23,0]);break;
 }
 updateDome();
 $('hint').textContent=view==='first-person'?'Eye height 1.65 m - drag to look around':view==='portal'?'0.90 × 2.00 m opening · use sliders to test parallax':'Drag to orbit · scroll to zoom';
 resize();
}
function resize(){
 if(!renderer)return;
 let w=Math.max(1,stage.clientWidth),h=Math.max(1,stage.clientHeight);
 if(params.view==='portal'){h=Math.max(100,h-120);w=Math.min(h*.45,w*.88);h=w/.45}
 if(gaussianEnabled&&renderer.getPixelRatio()!==window.devicePixelRatio)renderer.setPixelRatio(window.devicePixelRatio);
 renderer.setSize(Math.floor(w),Math.floor(h),false);
 renderer.domElement.style.width=Math.floor(w)+'px';renderer.domElement.style.height=Math.floor(h)+'px';
 camera.aspect=w/h;
 if(params.view==='portal')portalCamera();else{
   if(gaussianEnabled&&params.view==='first-person'){
     // Preserve useful horizontal framing on narrow phone viewports.
     camera.fov=Math.min(110,Math.max(64,THREE.MathUtils.radToDeg(2*Math.atan(Math.tan(THREE.MathUtils.degToRad(41))/camera.aspect))));
   }
   camera.updateProjectionMatrix();
 }
}
function qualityRender(){
 const cap=params.quality==='mobile'?1:params.quality==='high'?1.5:1.15;
 renderer.setPixelRatio(gaussianEnabled?window.devicePixelRatio:Math.min(window.devicePixelRatio,cap));resize();
}
let lazyGrassPromise=null;
function ensureGrass(){if(grass)return Promise.resolve();if(!lazyGrassPromise)lazyGrassPromise=setGrass('hybrid').finally(()=>{lazyGrassPromise=null});return lazyGrassPromise;}
async function setGrass(style=params.style){
 params.style=style;
 document.querySelectorAll('[data-style]').forEach(b=>b.classList.toggle('chosen',b.dataset.style===style));
 $('method').textContent=methods[style];
 const generation=++activeGeneration;
 status.textContent='Scattering grass on terrain…';
 // Let controls remain live during deterministic scatter.
 const next=await makeGrass(surface,style,params.quality,params.density,shared,p=>{
  if(generation===activeGeneration)status.textContent='Scattering grass… '+Math.round(p*100)+'%';
 },()=>generation!==activeGeneration,undefined,params.variation);
 if(!next)return;
 if(generation!==activeGeneration){next.dispose();return;}
 if(grass){scene.remove(grass.root);grass.dispose();}
 grass=next;scene.add(grass.root);
 if(!sunPending)shared.uGrassProbeReady.value=1;
 status.textContent='Ready · '+label[style]+(grass.capped?' · density budget reached':'');
 frames=elapsed=0;avgFPS=0;
 renderer.render(scene,camera);metrics.textContent=metricText();
}
function metricText(){
 const gaussian=window.gaussianGarden;
 const nativeSize=gaussianEnabled&&renderer?'\n'+renderer.domElement.width+' × '+renderer.domElement.height+' px · native '+renderer.getPixelRatio().toFixed(2)+'×'+(renderer.getContext().getContextAttributes()?.antialias?' · MSAA':' · analytic AA'):'';
 if(gaussian&&['hybrid','splat','envelope-hybrid','envelope-splat'].includes(gaussian.selected))return Math.round(avgFPS)+' fps | '+gaussian.splats.toLocaleString()+' splats'+(gaussian.useLod?' (LOD)':' (full)')+' · '+renderer.info.render.calls+' draws'+nativeSize;
 if(!grass)return 'Preparing terrain…';
 const unit=n=>Math.round(n).toLocaleString('en-US');
 return (avgFPS?avgFPS.toFixed(0)+' fps':'Measuring fps…')+' · '+unit(renderer.info.render.calls)+' draws\n'+unit(renderer.info.render.triangles)+' rendered tris · '+unit(grass.instances)+' '+(params.style==='fine'?'blades':'tufts')+'\n'+(grass.bytes?((grass.bytes/1048576).toFixed(1)+' MiB instance data'):'No grass instance data')+nativeSize;
}
const median=a=>{if(!a.length)return null;const arr=[...a].sort((a,b)=>a-b);return arr[Math.floor(arr.length/2)]};
function pollGpu(c){
 if(!gpuExt||!c)return;
 if(gpuGL.getParameter(gpuExt.GPU_DISJOINT_EXT)){for(const q of c.pending)gpuGL.deleteQuery(q);c.pending=[];c.gpu=[];return;}
 for(let i=c.pending.length-1;i>=0;i--){
  const q=c.pending[i];
  if(gpuGL.getQueryParameter(q,gpuGL.QUERY_RESULT_AVAILABLE)){const ns=gpuGL.getQueryParameter(q,gpuGL.QUERY_RESULT);if(Number.isFinite(ns))c.gpu.push(ns/1e6);gpuGL.deleteQuery(q);c.pending.splice(i,1);}
 }
}
function drawFrame(){
 const c=capture, start=c?performance.now():0;
 let q=null;
 if(c&&gpuExt){pollGpu(c);if(c.pending.length<6){q=gpuGL.createQuery();gpuGL.beginQuery(gpuExt.TIME_ELAPSED_EXT,q);}}
 if(gaussianLab)gaussianLab.render();else renderer.render(scene,camera);
 if(q){gpuGL.endQuery(gpuExt.TIME_ELAPSED_EXT);c.pending.push(q);}
 if(c)c.cpu.push(performance.now()-start);
}
// Position the soft light at the character, not the airborne debris centroid.
const lastMrshaLightAnchor=new THREE.Vector3(Infinity,Infinity,Infinity);
function updateMrshaLocalLight(){
 if(!mrsha)return;
 const p=mrsha.root.position;
 const x=p.x,z=p.z;
 if(x!==lastMrshaLightAnchor.x||z!==lastMrshaLightAnchor.z||p.y!==lastMrshaLightAnchor.y){
   const ground=surface.sample(x,z)?.y??p.y;
   shared.uMrshaLightPosition.value.set(x,ground+.62,z);
   lastMrshaLightAnchor.set(x,p.y,z);
 }
 shared.uMrshaLightIntensity.value=mrsha.root.visible&&params.mrshaLight?params.mrshaLightStrength:0;
 shared.uMrshaLightRadius.value=params.mrshaLightRadius;
}
function animate(now){
 requestAnimationFrame(animate);
 if(document.hidden){lastRAF=0;return;}
 const rawDT=lastRAF?(now-lastRAF)/1000:0,dt=Math.min(.1,rawDT);lastRAF=now;
 if(!params.pause){frameTime+=dt;shared.uTime.value=frameTime;}

 if(mrsha){const wasPlaying=mrsha.playing;mrsha.loopFinale=gaussianLab?gaussianLab.loop:true;mrsha.tick(dt);if(gaussianLab?.loop && wasPlaying&&!mrsha.playing){mrsha.restart();mrsha.setPlaying(true);}$('mrshaPlay').textContent=mrsha.playing?'Pause':'Play';const f=String(mrsha.frame+1);if($('mrshaFrame').value!==f)$('mrshaFrame').value=f;$('mrshaPoseOut').textContent=f+' / '+mrsha.frameCount;updateMrshaLocalLight();}
 if(controls.enabled)controls.update();
 gaussianLab?.beforeFrame(rawDT);drawFrame();
 if(rawDT>0){frames++;elapsed+=rawDT;if(now-lastMetrics>750){fps=frames/elapsed;avgFPS=avgFPS?avgFPS*.5+fps*.5:fps;frames=elapsed=0;lastMetrics=now;metrics.textContent=metricText();}}
}
function countMeshes(root){
 const out={triangles:0,draws:0,vertices:0};
 root?.traverse(m=>{
   if(!m.isMesh)return;
   const g=m.geometry,n=m.isInstancedMesh?m.count:1;
   out.triangles+=(g.index?.count??g.attributes.position.count)/3*n;
   out.vertices+=g.attributes.position.count*n;out.draws++;
 });
 return out;
}
function inventory(){
 const groups={};
 artwork.root.traverse(m=>{
   if(!m.isMesh)return;
   const key=m.name.startsWith('mushroom-glow')?'glowingMushrooms':m.name.startsWith('mushroom')?'mushrooms':m.name.startsWith('ivy')?'ivy':m.name;
   const a=groups[key]??(groups[key]={triangles:0,draws:0,vertices:0}),b=countMeshes(m);
   for(const k of Object.keys(a))a[k]+=b[k];
 });
 return {...groups,paintedFlowers:countMeshes(artwork.flowerRoot),originalFlowers:countMeshes(legacyFlowers),staticProps:countMeshes(paintedProps),originalProps:countMeshes(legacyProps),dome:countMeshes(dome),terrain:countMeshes(meshes.terrain)};
}
// Keep a pristine copy of every flower transform and the original low-poly
// mesh. Only the flowers' local dimensions change; roots and scatter stay put.
let flowerScaleBase;
function setFlowerScale(value){
 const scale=THREE.MathUtils.clamp(Number(value),.25,1.25);
 if(!flowerScaleBase){
   const batches=[];
   artwork.flowerRoot.traverse(m=>{if(m.isInstancedMesh)batches.push({mesh:m,base:m.instanceMatrix.array.slice()})});
   const attr=legacyFlowers.geometry.attributes.position,base=attr.array.slice(),anchors=[];
   for(let i=0;i<attr.count;i+=20){
     let lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
     for(let j=i;j<i+20;j++)for(let k=0;k<3;k++){
       lo[k]=Math.min(lo[k],base[j*3+k]);hi[k]=Math.max(hi[k],base[j*3+k]);
     }
     anchors.push([(lo[0]+hi[0])/2,lo[1],(lo[2]+hi[2])/2]);
   }
   flowerScaleBase={batches,attr,base,anchors};
 }
 for(const {mesh,base} of flowerScaleBase.batches){
   const data=mesh.instanceMatrix.array;data.set(base);
   for(let i=0;i<data.length;i+=16)for(const k of [0,1,2,4,5,6,8,9,10])data[i+k]=base[i+k]*scale;
   mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere();mesh.computeBoundingBox();
 }
 const {attr,base,anchors}=flowerScaleBase;
 for(let i=0;i<attr.count;i++){
   const a=anchors[Math.floor(i/20)];
   attr.setXYZ(i,a[0]+(base[i*3]-a[0])*scale,a[1]+(base[i*3+1]-a[1])*scale,a[2]+(base[i*3+2]-a[2])*scale);
 }
 attr.needsUpdate=true;legacyFlowers.geometry.computeBoundingSphere();legacyFlowers.geometry.computeBoundingBox();
 params.flowerScale=scale;$('flowerScale').value=scale;$('flowerScaleOut').textContent=Math.round(scale*100)+'%';
}
function setFlowerMode(mode){
 if(!['painted','original','off'].includes(mode))return;
 params.flowerMode=mode;$('flowerMode').value=mode;
 if(artwork)artwork.flowerRoot.visible=mode==='painted';
 if(legacyFlowers)legacyFlowers.visible=mode==='original';
 const a=mode==='painted'?assetInventory?.paintedFlowers:mode==='original'?assetInventory?.originalFlowers:null;
 $('flowerCost').textContent=a?a.triangles.toLocaleString('en-US')+' tris / '+a.draws+' draw batches':'No flowers rendered';
}
function updateMushroomLight(){
 const enabled=$('fungus').checked&&$('paintedAssets').checked;
 shared.uMushroomIntensity.value=enabled?params.mushroomLight:0;
 $('mushroomLightOut').textContent=Math.round(params.mushroomLight*100)+'%';
 $('mushroomLight').disabled=!enabled;
}
function updateFog(){shared.uFog.value=params.fog==='volume'?params.fogAmount:0;$('fogOut').textContent=Math.round(params.fogAmount*100)+'%';}
let debounce;
function queue(){clearTimeout(debounce);debounce=setTimeout(()=>void setGrass(),240);}
function gardenConfig(){
 return {
   schema:'garden-lab-config-v1',
   settings:{...params},
   visibility:{paintedAssets:$('paintedAssets').checked,glowingMushrooms:$('fungus').checked,dome:$('dome').checked,originalTerrainColors:$('raw').checked},
   mrsha:{visible:$('mrshaVisible').checked,variant:mrsha.variant,route:mrsha.route,pose:mrsha.frame+1,playing:mrsha.playing,distanceTest:mrsha.distance,inGrass:$('mrshaGrassTest').checked,renderMode:mrsha.renderMode,selfEmission:mrsha.glow,grassBrightness:mrsha.grassBrightness,flowerBrightness:mrsha.flowerBrightness},
   camera:{view:params.view,position:camera.position.toArray(),quaternion:camera.quaternion.toArray(),target:controls?.target?.toArray()??null,fov:camera.fov,eyeHeight:Number($('eye').value),sideways:Number($('lateral').value)}
 };
}
function bind(){
 diagnostics.getConfig=gardenConfig;
 $('copyConfig').disabled=false;
 $('copyConfig').onclick=async()=>{
   const value=JSON.stringify(gardenConfig(),null,2),box=$('configText'),feedback=$('configFeedback');
   box.value=value;box.hidden=false;
   try{await navigator.clipboard.writeText(value);feedback.textContent='Copied! Paste the JSON into chat.';}
   catch{box.focus();box.select();feedback.textContent='Clipboard unavailable. Select and copy the JSON below.';}
 };

 bindDoorLook();
 document.querySelectorAll('[data-style]').forEach(b=>b.onclick=()=>{if(!runningBenchmark)void setGrass(b.dataset.style)});
 $('view').onchange=e=>setView(e.target.value);
 $('mrshaVisible').onchange=e=>mrsha.root.visible=e.target.checked;
 $('mrshaPlay').onclick=()=>{mrsha.setPlaying(!mrsha.playing);$('mrshaPlay').textContent=mrsha.playing?'Pause':'Play';};
 $('mrshaRestart').onclick=()=>{mrsha.restart();mrsha.setPlaying(true);$('mrshaPlay').textContent='Pause';};
 $('mrshaFrame').max=mrsha.frameCount;
 const updateFinaleControls=()=>{$('mrshaGrassBrightness').disabled=!['grasspose','finale'].includes(mrsha.variant);$('mrshaFlowerBrightness').disabled=mrsha.variant!=='finale';$('mrshaFinaleReplay').disabled=mrsha.variant!=='finale'||Boolean(mrsha.distance);};
 const setMrshaVariant=v=>{mrsha.setVariant(v);$('mrshaVariant').value=mrsha.variant;updateFinaleControls();};
 const setGrassBrightness=v=>{mrsha.setGrassBrightness(v);$('mrshaGrassBrightness').value=mrsha.grassBrightness;$('mrshaGrassBrightnessOut').textContent=Math.round(mrsha.grassBrightness*100)+'%';};
 $('mrshaVariant').onchange=e=>setMrshaVariant(e.target.value);
 $('mrshaGrassBrightness').oninput=e=>setGrassBrightness(e.target.value);
 $('mrshaFlowerBrightness').oninput=e=>{mrsha.setFlowerBrightness(e.target.value);$('mrshaFlowerBrightnessOut').textContent=Math.round(mrsha.flowerBrightness*100)+'%';};
 $('mrshaFinaleReplay').onclick=()=>{mrsha.root.visible=true;$('mrshaVisible').checked=true;mrsha.playFinale();$('mrshaPlay').textContent=mrsha.playing?'Pause':'Play';};
 setGrassBrightness(mrsha.grassBrightness);
 setMrshaVariant(mrsha.variant);
 $('mrshaFrame').oninput=e=>{mrsha.setPose(Number(e.target.value)-1);$('mrshaPlay').textContent='Play';if(params.view==='mrsha')mrshaCamera();};
 const distanceTest=v=>{
    mrsha.setDistance(v);
    $('mrshaPlay').disabled=Boolean(mrsha.distance);$('mrshaRestart').disabled=Boolean(mrsha.distance);updateFinaleControls();
    $('mrshaGrassTest').disabled=!mrsha.distance;
    $('mrshaDistanceNote').textContent=mrsha.distance?'Stationary comparison; route preserved.':mrsha.route==='meadow'?'Meadow: right to left, toward the pond.':'Previous descent toward the door.';
 };
 $('mrshaDistance').onchange=e=>distanceTest(e.target.value);
 $('mrshaRoute').onchange=e=>{mrsha.setRoute(e.target.value);$('mrshaDistance').value='0';distanceTest(0);$('mrshaPlay').textContent='Play';};
 $('mrshaGrassTest').onchange=e=>mrsha.setGrassTest(e.target.checked);
 const mrshaModeNotes={
   lit:'Original garden lighting.',
   unlit:'Flat brush colors; no lighting or atmospheric attenuation.',
   'unlit-mist':'Flat brush colors with garden mist and sunbeam.',
   emissive:'Garden lighting plus adjustable colored self-emission.'
 };
 const setMrshaMode=mode=>{
   mrsha.setRenderMode(mode);$('mrshaRenderMode').value=mrsha.renderMode;
   $('mrshaGlow').disabled=mrsha.renderMode!=='emissive';
   $('mrshaModeNote').textContent=mrshaModeNotes[mrsha.renderMode];
 };
 $('mrshaRenderMode').onchange=e=>setMrshaMode(e.target.value);
 $('mrshaGlow').oninput=e=>{const v=Number(e.target.value);mrsha.setGlow(v);$('mrshaGlowOut').textContent=v.toFixed(2);};
 setMrshaMode('unlit-mist');
 const updateMrshaLightControls=()=>{
   $('mrshaLightStrengthOut').textContent=Math.round(params.mrshaLightStrength*100)+'%';
   $('mrshaLightRadiusOut').textContent=params.mrshaLightRadius.toFixed(1)+' m';
   $('mrshaLightStrength').disabled=!params.mrshaLight;
   $('mrshaLightRadius').disabled=!params.mrshaLight;
   updateMrshaLocalLight();
 };
 $('mrshaLocalLight').onchange=e=>{params.mrshaLight=e.target.checked;updateMrshaLightControls();};
 $('mrshaLightStrength').oninput=e=>{params.mrshaLightStrength=Number(e.target.value);updateMrshaLightControls();};
 $('mrshaLightRadius').oninput=e=>{params.mrshaLightRadius=Number(e.target.value);updateMrshaLightControls();};
 updateMrshaLightControls();
 $('mrshaPortal').onclick=()=>setView('first-person');
 if(new URLSearchParams(location.search).has('mrsha-test')){
    $('mrshaDistance').value='15';distanceTest(15);
    setMrshaMode('unlit-mist');
 }else distanceTest(0);
 $('mrshaClose').onclick=()=>{mrsha.root.visible=true;$('mrshaVisible').checked=true;mrsha.setPlaying(false);setView('mrsha');mrshaCamera();};

 $('reset').onclick=()=>setView(params.view);
 $('full').onclick=()=>document.fullscreenElement?document.exitFullscreen():$('viewport').requestFullscreen().catch(()=>{});
 $('quality').onchange=e=>{params.quality=e.target.value;qualityRender();queue();};
 $('density').oninput=e=>{params.density=Number(e.target.value);$('densityOut').textContent=Math.round(params.density*100)+'%';queue()};
 $('wind').oninput=e=>{params.wind=Number(e.target.value);shared.uWind.value=params.wind;$('windOut').textContent=params.wind===0?'Still':params.wind<.65?'Very light':params.wind<=1.85?'Medium breeze':'Strong / test'};
 $('variation').oninput=e=>{params.variation=Number(e.target.value);$('variationOut').textContent=Math.round(params.variation*100)+'%';queue()};
 $('lighting').onchange=e=>void setLighting(e.target.value);
 for(const key of ['azimuth','tilt'])$(key).oninput=e=>{params[key]=Number(e.target.value);syncLightControls();previewAim();};
 $('spread').oninput=e=>{params.spread=Number(e.target.value);shared.uBeamSpread.value=Math.tan(params.spread*Math.PI/180);syncLightControls();saveLight();};
 $('ambient').oninput=e=>{params.ambient=Number(e.target.value);applyAmbient(params.lighting,hemi,params.ambient);syncLightControls();saveLight();};
 $('beam').oninput=e=>{params.beam=Number(e.target.value);shared.uBeam.value=params.beam;syncLightControls();saveLight();};
 $('copyLight').onclick=async()=>{try{await navigator.clipboard.writeText(JSON.stringify({preset:params.lighting,azimuth:params.azimuth,tilt:params.tilt,spread:params.spread,ambient:params.ambient,beam:params.beam},null,2));$('copyLight').textContent='Copied';setTimeout(()=>$('copyLight').textContent='Copy light settings',1000);}catch{$('copyLight').textContent='Clipboard unavailable';}};
 syncLightControls();
 $('fungus').onchange=e=>{if(artwork)artwork.glowRoot.visible=e.target.checked;if(fungus)fungus.visible=e.target.checked&&!$('paintedAssets').checked;updateMushroomLight();};
 $('mushroomLight').oninput=e=>{params.mushroomLight=Number(e.target.value);updateMushroomLight();};
 $('fog').onchange=e=>{params.fog=e.target.value;updateFog()};
 $('fogAmount').oninput=e=>{params.fogAmount=Number(e.target.value);updateFog()};
 $('pause').onchange=e=>params.pause=e.target.checked;
 $('flowerMode').onchange=e=>setFlowerMode(e.target.value);
 $('flowerScale').oninput=e=>setFlowerScale(e.target.value);
 $('flowerHalf').onclick=()=>setFlowerScale(.5);
 $('flowerFull').onclick=()=>setFlowerScale(1);
 setFlowerScale(params.flowerScale);
 $('benchmarkFlowers').onclick=()=>void benchmarkFlowers();
 $('paintedAssets').onchange=async e=>{const on=e.target.checked;artwork.root.visible=on;paintedProps.visible=on;legacyProps.visible=!on;meshes.props=on?paintedProps:legacyProps;meshes.flowers=null;setFlowerMode(params.flowerMode);if(fungus)fungus.visible=!on&&$('fungus').checked;updateMushroomLight();await rebuildSun();};
 $('dome').onchange=updateDome;
 $('raw').onchange=e=>raw.value=Number(e.target.checked);
 $('lateral').oninput=$('eye').oninput=()=>{if(params.view==='portal')portalCamera()};
 $('benchmark').onclick=benchmark;
 document.addEventListener('keydown',e=>{if(/INPUT|SELECT|BUTTON/.test(e.target.tagName)||runningBenchmark)return;const s={1:'hybrid',2:'painted',3:'fine',4:'cards',5:'brush',0:'off'}[e.key];if(s)void setGrass(s)});
 new ResizeObserver(resize).observe(stage);
}
async function benchmark(){
 if(runningBenchmark)return;runningBenchmark=true;
 const previous=params.style,output=$('benchResults'),button=$('benchmark');
 button.disabled=true;const controlsToDisable=[...document.querySelectorAll('aside input,aside select,aside button[data-style],#benchmarkFlowers,#view,#reset,#full')];
 controlsToDisable.forEach(e=>e.disabled=true);
 const results=[];
 try{
  for(const style of ['off','hybrid','fine','cards','painted']){
   if(document.hidden)throw new Error('Keep the comparison tab visible during measurement.');
   output.textContent='Measuring '+label[style]+'…';
   await setGrass(style);
   await new Promise(r=>setTimeout(r,500));
   // Real animation-frame rate at the chosen camera, not an assumed mobile benchmark.
   const start=performance.now();let count=0,last=0;
   capture={cpu:[],gpu:[],pending:[]};
   await new Promise((resolve,reject)=>{const tick=t=>{if(document.hidden){reject(new Error('Tab hidden; benchmark cancelled.'));return;}if(last)count++;last=t;if(t-start>=2200)resolve();else requestAnimationFrame(tick)};requestAnimationFrame(tick)});
   const c=capture;capture=null;pollGpu(c);
   if(gpuExt)for(const q of c.pending)gpuGL.deleteQuery(q);
   results.push({style, fps:count*1000/(last-start),instances:grass.instances,triangles:renderer.info.render.triangles,calls:renderer.info.render.calls,cpuSubmitMs:median(c.cpu),gpuMs:median(c.gpu)});
  }
  diagnostics.benchmark=results;
  output.textContent=results.map(r=>label[r.style]+': '+r.fps.toFixed(1)+' fps · '+r.calls+' draws · '+Math.round(r.triangles/1000)+'k tris · '+(r.gpuMs!==null?'GPU '+r.gpuMs.toFixed(2)+' ms':'CPU submit '+(r.cpuSubmitMs??0).toFixed(2)+' ms')).join('\n')+'\nSame view, '+params.quality+' quality; device-specific.';
 }catch(e){output.textContent=String(e)}finally{if(capture){if(gpuExt)for(const q of capture.pending)gpuGL.deleteQuery(q);capture=null;}await setGrass(previous);runningBenchmark=false;button.disabled=false;controlsToDisable.forEach(e=>e.disabled=false);}
}
async function measureFrameCost(duration=1800){
 if(capture)throw Error('Measurement already running');
 let count=0,last=0;
 const start=performance.now();
 capture={cpu:[],gpu:[],pending:[]};
 try{
   await new Promise((resolve,reject)=>{const tick=t=>{if(document.hidden){reject(Error('Keep this tab visible'));return;}if(last)count++;last=t;if(t-start>=duration)resolve();else requestAnimationFrame(tick)};requestAnimationFrame(tick)});
   const c=capture;pollGpu(c);
   return {fps:count*1000/(last-start),triangles:renderer.info.render.triangles,calls:renderer.info.render.calls,cpuSubmitMs:median(c.cpu),gpuMs:median(c.gpu),gpuSamples:c.gpu.length};
 }finally{if(capture){if(gpuExt)for(const q of capture.pending)gpuGL.deleteQuery(q);capture=null;}}
}
const flowerLabels={painted:'Open Brush',original:'Original',off:'No flowers'};
async function benchmarkFlowers(){
 if(runningBenchmark||!diagnostics.ready)return;
 runningBenchmark=true;
 const previous=params.flowerMode,wasPaused=params.pause,wasOrbit=controls.enabled,output=$('flowerBenchResults'),button=$('benchmarkFlowers');
 const disabled=[...document.querySelectorAll('aside input,aside select,aside button,#view,#reset,#full')].map(e=>[e,e.disabled]);
 disabled.forEach(([e])=>e.disabled=true);params.pause=true;controls.enabled=false;
 const rows=[];
 try{
   // Make program compilation cost independent from the measured steady-state frames.
   for(const mode of ['painted','original','off']){setFlowerMode(mode);await new Promise(r=>setTimeout(r,450));}
   // Counterbalance the order and report medians across the two samples.
   for(const mode of ['painted','original','off','off','original','painted']){
     output.textContent='Measuring '+flowerLabels[mode]+'...';
     setFlowerMode(mode);await new Promise(r=>setTimeout(r,300));
     rows.push({mode,...await measureFrameCost(1500)});
   }
   const result=['painted','original','off'].map(mode=>{
     const list=rows.filter(r=>r.mode===mode),gpu=list.map(r=>r.gpuMs).filter(v=>v!==null);
     const mean=key=>list.reduce((v,r)=>v+r[key],0)/list.length;
     return {mode,fps:mean('fps'),triangles:list[0].triangles,calls:list[0].calls,gpuMs:gpu.length?gpu.reduce((a,b)=>a+b,0)/gpu.length:null,cpuSubmitMs:mean('cpuSubmitMs')};
   });
   diagnostics.flowerBenchmark={view:params.view,quality:params.quality,result,rows};
   output.textContent=result.map(r=>flowerLabels[r.mode]+': '+r.fps.toFixed(1)+' fps | '+r.triangles.toLocaleString('en-US')+' tris | '+r.calls+' draws | '+(r.gpuMs!==null?'GPU '+r.gpuMs.toFixed(2)+' ms':'CPU submit '+r.cpuSubmitMs.toFixed(2)+' ms')).join('\n')+'\nSame camera, grass, lighting; wind & fog frozen.';
   return diagnostics.flowerBenchmark;
 }catch(e){output.textContent=String(e);return null;}
 finally{setFlowerMode(previous);params.pause=wasPaused;controls.enabled=wasOrbit;disabled.forEach(([e,was])=>e.disabled=was);runningBenchmark=false;}
}
async function loadDome(){
 const loader=new GLTFLoader();
 const g=await loader.loadAsync(asset('dome'));
 dome=g.scene;
 const material=makeDomeMaterial(shared);
 dome.traverse(m=>{if(m.isMesh)m.material=material;});
 const timber=buildDomeTimber(dome,makeDomeTimberMaterial(shared));
 diagnostics.domeTimber={ribs:timber.ribs,triangles:timber.triangles,openingDiameter:timber.openingDiameter};
 scene.add(dome);updateDome();
}
async function init(){
 try{
  renderer=new THREE.WebGLRenderer({antialias:!gaussianEnabled||new URLSearchParams(location.search).has('capture')||!new URLSearchParams(location.search).has('analytic-aa'),powerPreference:gaussianEnabled?'high-performance':'low-power',alpha:gaussianEnabled&&new URLSearchParams(location.search).has('capture'),stencil:gaussianEnabled});
  gpuGL=renderer.getContext();gpuExt=gpuGL.getExtension('EXT_disjoint_timer_query_webgl2');
  renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.12;
  renderer.setClearColor(0xa6c2c3);stage.append(renderer.domElement);
  scene=new THREE.Scene();camera=new THREE.PerspectiveCamera(64,1,.04,270);
  const sky=new THREE.Mesh(new THREE.SphereGeometry(160,24,12),new THREE.ShaderMaterial({
   side:THREE.BackSide,depthWrite:false,uniforms:shared,
   vertexShader:'varying vec3 vDir;void main(){vDir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
   fragmentShader:`varying vec3 vDir;uniform float uEnclosure,uLightingMode;void main(){vec3 v=normalize(vDir);
   // Visible only through the real roof aperture. Neutral backdrop during overhead inspection.
   vec3 col=mix(vec3(.62,.72,.69),vec3(.86,.95,1.03),smoothstep(.15,.95,v.y));
   col=mix(vec3(.085,.105,.092),col,uEnclosure);
   gl_FragColor=vec4(col,1.);
   #include <tonemapping_fragment>
   #include <colorspace_fragment>
   }`
  }));sky.renderOrder=-10;scene.add(sky);
  controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=false;controls.minDistance=.2;controls.maxDistance=190;controls.maxPolarAngle=Math.PI*.94;
  hemi=new THREE.HemisphereLight();scene.add(hemi);
  sun=new THREE.DirectionalLight();sun.position.copy(sunDir).multiplyScalar(100);scene.add(sun);shared.uAmbientStrength.value=params.ambient;shared.uBeamSpread.value=Math.tan(params.spread*Math.PI/180);shared.uBeam.value=params.beam;applyLighting(params.lighting,hemi,sun,renderer);aimSun(params.azimuth,params.tilt,sun);
  const loader=new GLTFLoader();
  const names=['terrain','dry','pond','path','props','flowers'];
  const loaded=await Promise.all(names.map(n=>loader.loadAsync(asset(n))));
  meshes=Object.fromEntries(names.map((n,i)=>[n,loaded[i].scene.children[0]]));
  for(const [name,m] of Object.entries(meshes)){m.updateMatrixWorld(true);if(['terrain','dry','path'].includes(name)){m.geometry.deleteAttribute('normal');m.geometry=mergeVertices(m.geometry,1e-4);m.geometry.computeVertexNormals();}else if(!m.geometry.attributes.normal)m.geometry.computeVertexNormals();scene.add(m);}
  legacyProps=meshes.props;legacyFlowers=meshes.flowers;
  const originalTerrain=new ProjectedMesh(meshes.terrain);
  if(!new URLSearchParams(location.search).has('pond-original')){
    const altered=await loader.loadAsync(asset('terrain-pond-view'));
    const old=meshes.terrain.geometry;
    meshes.terrain.geometry=mergeVertices(altered.scene.children[0].geometry,1e-4);
    meshes.terrain.geometry.computeVertexNormals();meshes.terrain.geometry.computeBoundingSphere();meshes.terrain.geometry.computeBoundingBox();old.dispose();
  }
  sculptMushroomRing(meshes.terrain);
  const wood=await new THREE.TextureLoader().loadAsync(new URL('./generated/old_planks_02_diff_1k.jpg',import.meta.url).href);
  wood.colorSpace=THREE.SRGBColorSpace;wood.wrapS=wood.wrapT=THREE.RepeatWrapping;
  wood.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());wood.needsUpdate=true;
  shared.uRoofWood={value:wood};
  const p=await loader.loadAsync(new URL('./generated/painted/props.glb',import.meta.url).href);
  paintedProps=p.scene.children[0];paintedProps.geometry.computeVertexNormals();paintedProps.updateMatrixWorld(true);scene.add(paintedProps);
  legacyProps.visible=false;legacyFlowers.visible=false;
  meshes.props=paintedProps;
  status.textContent='Baking static daylight…';
  surface=new GardenSurface(meshes);surface.originalTerrain=originalTerrain;
  // The actual soil and grass now share the same narrowed mask. Avoid
  // rendering the old broad path sheet (or casting its stale shadow).
  meshes.path.visible=false;surface.drawMap($('map'));
  diagnostics.path={section:x=>surface.path.section(x),door:surface.path.section(-59.5)};
  // Keep the legacy comparison mushrooms on the same reshaped ground.
  const ranges=await fetch(new URL('./generated/ring-legacy-ranges.json',import.meta.url)).then(r=>r.json());
  const lp=legacyProps.geometry.attributes.position;
  if(lp.count===ranges.vertexCount){
   for(const [offset,count,x,z] of ranges.ranges){
    const shift=surface.terrain.height(x,z)-originalTerrain.height(x,z);
    if(!Number.isFinite(shift)||Math.abs(shift)<.0001)continue;
    for(let i=offset;i<offset+count;i++)lp.setY(i,lp.getY(i)+shift);
   }
   lp.needsUpdate=true;legacyProps.geometry.computeBoundingSphere();legacyProps.geometry.computeBoundingBox();
  }
  diagnostics.ring={center:[6.75,-48.2],heightAt:(x,z)=>surface.terrain.height(x,z)-originalTerrain.height(x,z),grassRootsInside:()=>{let roots=0;grass?.root.traverse(m=>{const a=m.geometry?.attributes.iRoot;if(a)for(let i=0;i<a.count;i++)if(Math.hypot(a.getX(i)-6.75,a.getZ(i)+48.2)<3.2)roots++;});return roots;}};
  shared.uTerrainHeight.value=surface.heightTexture;
  for(const [name,mesh] of Object.entries(meshes)){
   mesh.material=name==='pond'?makeWaterMaterial(shared,raw):attachMist(mesh.material,name);
  }
  legacyProps.material=attachMist(legacyProps.material,'props');
  await loadDome();
  artwork=await makePaintedGarden(loader,surface,legacyFlowers,attachMist,dome);scene.add(artwork.root);
  // Flowers are a separate layer so the comparison never toggles the other painted assets.
  scene.add(artwork.flowerRoot);assetInventory=inventory();setFlowerMode(params.flowerMode);
  mushroomField=bakeMushroomLights(artwork.glowLights);updateMushroomLight();
  meshes.flowers=null;lightfield=bakeSunVisibility(renderer,meshes,hqBake?3072:1536,artwork?.root.visible?artwork.root:null);surface.sunVisibility=lightfield.sample;
  const strands=makeFungus(surface); const parts=strands.children.map(m=>m.geometry);
  if(parts.length){
    fungus=new THREE.Mesh(mergeGeometries(parts),strands.children[0].material);
    fungus.name='Subtle fungal strand study';fungus.visible=false;scene.add(fungus);parts.forEach(g=>g.dispose());
  }
  doorFloor=surface.sample(-59.5,0)?.y??-2;
  const runConfig=new URLSearchParams(location.search),finaleOnly=gaussianEnabled&&!runConfig.has('capture')&&!runConfig.has('legacy-pipeline');
  mrsha=await makeMrshaPreview(loader,surface,attachMist,{finaleOnly});scene.add(mrsha.root);
  if(finaleOnly){for(const option of [...$('mrshaVariant').options])if(option.value!=='finale')option.remove();$('mrshaVariant').value='finale';}
  diagnostics.mrsha={manifest:mrsha.manifest,get variant(){return mrsha.variant},get frameCount(){return mrsha.frameCount},setVariant:v=>{mrsha.setVariant(v);$('mrshaVariant').value=mrsha.variant;$('mrshaGrassBrightness').disabled=!['grasspose','finale'].includes(mrsha.variant);$('mrshaFlowerBrightness').disabled=mrsha.variant!=='finale';$('mrshaFinaleReplay').disabled=mrsha.variant!=='finale'||Boolean(mrsha.distance);},get flowerBrightness(){return mrsha.flowerBrightness},get flowerMaterialCount(){return mrsha.flowerMaterialCount},get writingElapsed(){return mrsha.writingElapsed},get writingDuration(){return mrsha.writingDuration},get writingState(){return mrsha.writingState},playFinale:()=>mrsha.playFinale(),get grassBrightness(){return mrsha.grassBrightness},get grassMaterialCount(){return mrsha.grassMaterialCount},get anchors(){return mrsha.points.map(p=>p.toArray())},get route(){return mrsha.route},setPose:i=>mrsha.setPose(i),get distance(){return mrsha.distance},get glow(){return mrsha.glow},get renderMode(){return mrsha.renderMode},get localLight(){return {intensity:shared.uMrshaLightIntensity.value,radius:shared.uMrshaLightRadius.value,position:shared.uMrshaLightPosition.value.toArray()}},get frame(){return mrsha.frame},get position(){return mrsha.root.position.toArray()}};
  bind();qualityRender();setView(new URLSearchParams(location.search).has('mrsha-test')?'portal':new URLSearchParams(location.search).has('mrsha')?'mrsha':'first-person');updateFog();
  // Render before scatter so a load does not look frozen.
  requestAnimationFrame(animate);
  if(!gaussianEnabled||runConfig.has('capture')||runConfig.has('original')||runConfig.has('legacy-pipeline'))await ensureGrass();
  loading.hidden=true;diagnostics.ready=true;
  if(gaussianEnabled){const {createGaussianLab}=await import('./gaussian-lab.js'); gaussianLab=await createGaussianLab({renderer,scene,camera,controls,params,shared,stage,dome,sky,artwork,meshes,mrsha,surface,paintedProps,legacyProps,legacyFlowers,getGrass:()=>grass,ensureGrass,resetMetrics:()=>{avgFPS=0;frames=elapsed=0;},getFloor:()=>doorFloor,measureFrameCost,qualityRender,setView});}
 }catch(e){status.textContent='Could not load garden';loading.textContent=String(e);diagnostics.errors.push(String(e));console.error(e);}
}
diagnostics.setStyle=s=>setGrass(s);
diagnostics.setFlowerMode=setFlowerMode;
diagnostics.setFlowerScale=setFlowerScale;
diagnostics.flowerHeights=()=>{const h=artwork.flowerAnchors.map(a=>a.h*params.flowerScale).sort((a,b)=>a-b);return {nominalMin:h[0],nominalMedian:h[Math.floor(h.length/2)],nominalMax:h.at(-1),count:h.length};};
diagnostics.measureFrameCost=measureFrameCost;
diagnostics.benchmarkFlowers=benchmarkFlowers;
diagnostics.getGPU=()=>{const ext=gpuGL.getExtension('WEBGL_debug_renderer_info');return {renderer:ext?gpuGL.getParameter(ext.UNMASKED_RENDERER_WEBGL):gpuGL.getParameter(gpuGL.RENDERER),timer:!!gpuExt}};

diagnostics.setView=v=>setView(v);
diagnostics.cameraPose=()=>({position:camera.position.toArray(),direction:camera.getWorldDirection(new THREE.Vector3()).toArray(),eyeHeight:camera.position.y-doorFloor,view:params.view});
diagnostics.setFog=(f,a=.65)=>{params.fog=f;params.fogAmount=a;$('fog').value=f;$('fogAmount').value=a;updateFog()};
diagnostics.setQuality=async(q)=>{params.quality=q;$('quality').value=q;qualityRender();await setGrass()};
diagnostics.setDensity=async(d)=>{params.density=d;$('density').value=d;$('densityOut').textContent=Math.round(d*100)+'%';await setGrass()};
diagnostics.setLighting=l=>setLighting(l);
diagnostics.setBeam=v=>{params.beam=v;shared.uBeam.value=v;syncLightControls();saveLight()};
diagnostics.setAim=async(a,t)=>{params.azimuth=a;params.tilt=t;aimSun(a,t,sun);syncLightControls();saveLight();shared.uGrassProbeReady.value=0;await rebuildSun()};
diagnostics.setSpread=v=>{params.spread=v;shared.uBeamSpread.value=Math.tan(v*Math.PI/180);syncLightControls();saveLight()};
diagnostics.setAmbient=v=>{params.ambient=v;applyAmbient(params.lighting,hemi,v);syncLightControls();saveLight()};
diagnostics.setMushroomLight=v=>{params.mushroomLight=v;$('mushroomLight').value=v;updateMushroomLight()};
diagnostics.setVariation=async(v)=>{params.variation=v;$('variation').value=v;await setGrass()};
void init();
