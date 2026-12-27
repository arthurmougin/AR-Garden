import * as THREE from 'three';
import {makeGrass} from './grass.js';
import {MeshSurfaceSampler} from 'three/addons/math/MeshSurfaceSampler.js';
const $=id=>document.getElementById(id);
const X=-59.5, W=.9,H=2;
// All camera transforms are OpenGL camera-to-world in Garden Lab metres (+X inward).
export function apertureCamera(floor,{radius,angle,eye},w,h){
 const a=THREE.MathUtils.degToRad(angle), d=Math.max(.025,radius*Math.cos(a)), z=radius*Math.sin(a);
 const cam=new THREE.PerspectiveCamera(60,w/h,.04,270);
 cam.position.set(X-d,floor+eye,z);cam.lookAt(X+1,floor+eye,z);
 // Clip on the portal plane, not at the viewer's face; no wall/room pixels enter the dataset.
 const n=d+.002, s=n/d;cam.near=n;
 cam.projectionMatrix.makePerspective((-.45-z)*s,(.45-z)*s,(H-eye)*s,-eye*s,n,270);
 cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();cam.updateMatrixWorld(true);
 return {cam,intr:{w,h,fl_x:w*d/W,fl_y:h*d/H,cx:w*(z+.45)/W,cy:h*(H-eye)/H}};
}
export function cameraMatrix(cam){cam.updateMatrixWorld(true);const e=cam.matrixWorld.elements;return Array.from({length:4},(_,r)=>Array.from({length:4},(_,c)=>e[c*4+r]));}
export async function createGaussianLab(b){
 const {renderer,scene,camera,controls,params,shared,stage,dome,sky,artwork,mrsha,measureFrameCost}=b;
 const status=$('gaussianStatus'),mode=$('gaussianMode'),budget=$('gaussianBudget'), portal=$('gaussianPortal');
 const config=new URLSearchParams(location.search),legacyPipeline=config.has('legacy-pipeline');
 mrsha.setCompact(!legacyPipeline);
 let spark=null,splat=null,baked=null,cubeTarget=null,selected='original',busy=false,activeBudget=150000;
 // Independent near-field patch; the full reference grass stays parked.
 let nearRoot=null,nearGrass=null,nearMaterial=null,nearKey=null;
 const nearDoor={uNearDoorPosition:{value:new THREE.Vector3()},uNearDoorDirection:{value:new THREE.Vector3(1,0,0)},uNearDoorColor:{value:new THREE.Color()},uNearDoorIntensity:{value:0}};
 function removeNearPatch(){
   if(!nearRoot)return;
   base.delete(nearRoot);parked.delete(nearRoot);nearRoot.removeFromParent();
   nearGrass?.dispose();nearMaterial?.dispose();
   nearRoot=nearGrass=nearMaterial=nearKey=null;
 }
 async function ensureNearPatch(v){
   const q=v?.proceduralNear;if(!q)return;
   if(nearKey===v.id&&nearRoot){nearRoot.visible=true;return;}
   removeNearPatch();
   const inner=q.inner,outer=q.outer,cx=-59.25;
   if(!(inner>=1&&outer>inner&&outer<=15&&q.density>0&&q.density<=2))throw Error('Invalid procedural patch');
   const original=b.meshes.terrain;
   const sourceMaterial=original.material;
   // Same ground geometry + authored shader. Clip only this copy; never change the original.
   const ground=original.clone(false);
   ground.name='Doorway terrain';
   nearMaterial=sourceMaterial.clone();
   nearMaterial.onBeforeCompile=(shader,r)=>{
     sourceMaterial.onBeforeCompile.call(sourceMaterial,shader,r);
     shader.fragmentShader=shader.fragmentShader.replace('#include <clipping_planes_fragment>',`#include <clipping_planes_fragment>
       if(length(vGardenWorld.xz-vec2(${cx.toFixed(2)},0.))>${(outer+.22).toFixed(2)})discard;`);
   };
   nearMaterial.customProgramCacheKey=()=>sourceMaterial.customProgramCacheKey()+'-doorway-'+outer;
   ground.material=nearMaterial;ground.visible=true;
   original.updateMatrixWorld(true);ground.matrix.copy(original.matrixWorld);ground.matrixAutoUpdate=false;
   const weight=(x,z)=>{const t=THREE.MathUtils.clamp((Math.hypot(x-cx,z)-inner)/(outer-inner),0,1);return 1-t*t*(3-2*t);};
   try{
     nearGrass=await makeGrass(b.surface,'fine','mobile',q.density,{...shared,...nearDoor},()=>{},()=>false,weight);
     if(!nearGrass)throw Error('Near grass generation cancelled');
     nearRoot=new THREE.Group();nearRoot.name='Procedural doorway patch';
     nearRoot.add(ground,nearGrass.root);nearKey=v.id;nearRoot.visible=true;scene.add(nearRoot);
     updateNearDoor();
   }catch(e){nearGrass?.dispose();nearMaterial?.dispose();nearGrass=nearMaterial=null;throw e;}
 }
 const originalSky=sky.visible;
 const ivy=[];artwork.root.traverse(m=>{if(m.isMesh&&/^ivy/i.test(m.name))ivy.push(m)});
 const domeMesh=[];dome.traverse(m=>{if(m.isMesh)domeMesh.push(m)});
 const shell=domeMesh[0]; // original loaded dome mesh, before timber children were appended.
 const base=new Map(),parked=new Map();const save=o=>{if(o&&!base.has(o))base.set(o,o.visible)};
 function unpark(){for(const [o,isGrass] of parked){if(isGrass&&b.getGrass()?.root!==o){base.delete(o);continue;}scene.add(o);}parked.clear();}
 function parkOriginals(){
   const keep=new Set([spark,splat,mrsha.root,...(selected.startsWith('envelope-')?[baked,nearRoot]:[])]);
   for(const o of [...scene.children])if(!keep.has(o)&&!o.isLight){
     save(o);o.visible=false;
     if(!legacyPipeline){parked.set(o,b.getGrass()?.root===o);scene.remove(o);}
   }
 }
 const refresh=()=>{scene.children.forEach(save);ivy.forEach(save);};
 refresh();
 let captureActive=false,envelopeFree=false,loadedVariant=null,useLod=false,sourceCount=0;let variants=[];const quick=$('gaussianQuick'),quickStatus=$('gaussianQuickStatus'),lodToggle=$('gaussianLod');
 // Six authored lighting states, using the existing local-light controls.
 // Crossfade the contributions rather than moving the light through distant terrain.
 const posePower=[.86,1.0,1.12,1.35,2.4,2.8], fadeSeconds=.20;
 let light=null, lastPose=-1, mix=1, sourcePower=0, targetPower=0;
 function installLighting(mod){
   const d=mod.dyno, from=d.dynoVec3(new THREE.Vector3()),to=d.dynoVec3(new THREE.Vector3());
   const intensityA=d.dynoFloat(0),intensityB=d.dynoFloat(0),radius=d.dynoFloat(5);
   const op=d.dynoBlock({gsplat:d.Gsplat},{gsplat:d.Gsplat},({gsplat})=>{
     const node=new d.Dyno({
       inTypes:{gsplat:d.Gsplat,from:'vec3',to:'vec3',a:'float',b:'float',radius:'float'},
       outTypes:{gsplat:d.Gsplat},
       inputs:{gsplat,from:from.dynoOut(),to:to.dynoOut(),a:intensityA.dynoOut(),b:intensityB.dynoOut(),radius:radius.dynoOut()},
       statements:({inputs:i,outputs:o})=>[
         o.gsplat+' = '+i.gsplat+';',
         '{',
         'vec3 pa='+i.gsplat+'.center-'+i.from+'; vec3 pb='+i.gsplat+'.center-'+i.to+';',
         'float r2=max(.01,'+i.radius+'*'+i.radius+'); float da=dot(pa,pa), db=dot(pb,pb);',
         'float fa=max(0.,1.-da/r2), fb=max(0.,1.-db/r2);',
         'float bounce='+i.a+'*fa*fa+'+i.b+'*fb*fb;',
         o.gsplat+'.rgba.rgb += (max('+i.gsplat+'.rgba.rgb,vec3(.12))*1.8+vec3(.035))*vec3(1.,.92,.78)*bounce;',
         '}'
       ]
     });
     return {gsplat:node.outputs.gsplat};
   });
   light={from,to,intensityA,intensityB,radius,op};
   lastPose=-1;mix=1;return op;
 }
 function syncLighting(dt){
   if(!light||!splat||!splat.visible)return;
   const dest=shared.uMrshaLightPosition.value, active=['hybrid','envelope-hybrid'].includes(selected)&&mrsha.root.visible&&params.mrshaLight;
   const strength=active?params.mrshaLightStrength*(posePower[mrsha.frame]??1):0;
   let changed=false;
   if(lastPose===-1){
     light.from.value.copy(dest);light.to.value.copy(dest);sourcePower=targetPower=strength;mix=1;lastPose=mrsha.frame;changed=true;
   }else if(lastPose!==mrsha.frame||light.to.value.distanceToSquared(dest)>1e-5){
     light.from.value.copy(light.to.value);light.to.value.copy(dest);
     sourcePower=targetPower;targetPower=strength;mix=0;lastPose=mrsha.frame;changed=true;
   }else if(targetPower!==strength){targetPower=strength;sourcePower=strength;changed=true;}
   if(mix<1){mix=Math.min(1,mix+Math.min(.10,Math.max(0,dt||0))/fadeSeconds);changed=true;}
   const smooth=mix*mix*(3-2*mix), radius=params.mrshaLightRadius;
   const a=active?sourcePower*(1-smooth):0,b=active?targetPower*smooth:0;
   if(light.intensityA.value!==a||light.intensityB.value!==b||light.radius.value!==radius)changed=true;
   light.intensityA.value=a;light.intensityB.value=b;light.radius.value=radius;
   if(changed&&legacyPipeline)splat.updateVersion();
 }
 // Keep pose-dependent light in the actual draw shader. The previous worldModifier
 // invalidated the entire accumulation/sort on every crossfade tick.
 function setupDrawLighting(){
   if(legacyPipeline)return;
   light={from:{value:new THREE.Vector3()},to:{value:new THREE.Vector3()},intensityA:{value:0},intensityB:{value:0},radius:{value:5}};
   lastPose=-1;mix=1;
   const from={value:new THREE.Vector3()},to={value:new THREE.Vector3()};
   const shader=spark.material, uniforms=shader.uniforms;
   Object.assign(uniforms,{gardenLightFrom:from,gardenLightTo:to,gardenLightA:light.intensityA,gardenLightB:light.intensityB,gardenLightRadius:light.radius});
   const decl='uniform vec3 gardenLightFrom,gardenLightTo; uniform float gardenLightA,gardenLightB,gardenLightRadius; uniform float falloff;\n';
   const old=shader.vertexShader;
   if(!old.includes('vRgba = rgba;')||!old.includes('float scale1 = min(maxPixelRadius, adjustedStdDev * sqrt(eigen1));'))throw Error('Unsupported Spark shader signature');
   shader.vertexShader=old.replace('uniform vec2 renderSize;',decl+'uniform vec2 renderSize;')
      .replace('vRgba = rgba;',`if(gardenLightA>0.0||gardenLightB>0.0){
        vec3 pa=center-gardenLightFrom,pb=center-gardenLightTo;
        float r2=max(.01,gardenLightRadius*gardenLightRadius),da=dot(pa,pa),db=dot(pb,pb);
        float fa=max(0.0,1.0-da/r2),fb=max(0.0,1.0-db/r2);
        // Compact support: exactly zero outside either light sphere.
        // A broad soft falloff preserves visible spill on dark vegetation.
        float bounce=gardenLightA*fa*fa+gardenLightB*fb*fb;
        if(bounce>0.0){
          rgba.rgb+=(max(rgba.rgb,vec3(.12))*1.8+vec3(.035))*vec3(1.,.92,.78)*bounce;
        }
      }
      vRgba = rgba;`)
      .replace('float scale1 = min(maxPixelRadius, adjustedStdDev * sqrt(eigen1));',`// Pixels outside this support were discarded by the original fragment shader.
      // Do not change the footprint of clamped or over-opaque LoD splats.
      if(rgba.a<=1.0 && falloff==1.0 && minAlpha>0.0 && adjustedStdDev*sqrt(eigen1)<=maxPixelRadius){
         adjustedStdDev=min(adjustedStdDev,sqrt(max(0.0,-2.0*log(minAlpha/max(rgba.a,minAlpha)))));
         vSplatUv=position.xy*adjustedStdDev;
      }
      float scale1 = min(maxPixelRadius, adjustedStdDev * sqrt(eigen1));`);
   // Screen-aligned transparent quads have no meaningful back/front two-pass order.
   shader.forceSinglePass=true;shader.needsUpdate=true;
   const prior=spark.onBeforeRender;
   spark.onBeforeRender=function(...args){
     prior.call(this,...args);
     from.value.copy(light.from.value);to.value.copy(light.to.value);
     if(!this.display.extSplats){from.value.sub(this.display.viewOrigin);to.value.sub(this.display.viewOrigin);}
   };
 }
 const maskScene=new THREE.Scene();
 const mask=new THREE.Mesh(new THREE.PlaneGeometry(W+.024,H+.024),new THREE.MeshBasicMaterial({side:THREE.DoubleSide,colorWrite:false,depthTest:false,depthWrite:false,stencilWrite:true,stencilRef:1,stencilFunc:THREE.AlwaysStencilFunc,stencilZPass:THREE.ReplaceStencilOp}));
 mask.rotation.y=Math.PI/2;mask.position.set(X,b.getFloor()+1,0);maskScene.add(mask);
 const materialState=new Map();
 function maskMaterials(enabled){
   if(!enabled&&!materialState.size)return;
   scene.traverse(o=>{if(!o.isMesh)return;for(const m of (Array.isArray(o.material)?o.material:[o.material])){
     if(!m)continue;
     if(enabled){if(!materialState.has(m))materialState.set(m,[m.stencilWrite,m.stencilFunc,m.stencilRef,m.stencilFail,m.stencilZFail,m.stencilZPass]);
       Object.assign(m,{stencilWrite:true,stencilRef:1,stencilFunc:THREE.EqualStencilFunc,stencilFail:THREE.KeepStencilOp,stencilZFail:THREE.KeepStencilOp,stencilZPass:THREE.KeepStencilOp});
     }else if(materialState.has(m)){const [stencilWrite,stencilFunc,stencilRef,stencilFail,stencilZFail,stencilZPass]=materialState.get(m);Object.assign(m,{stencilWrite,stencilFunc,stencilRef,stencilFail,stencilZFail,stencilZPass});materialState.delete(m);}
   }});
 }
 function portalPose(){
   const radius=+$('gaussianRadius').value,a=THREE.MathUtils.degToRad(+$('gaussianAngle').value),eye=+$('gaussianHeight').value;
   camera.position.set(X-Math.max(.025,radius*Math.cos(a)),b.getFloor()+eye,radius*Math.sin(a));
   camera.lookAt(X,b.getFloor()+1,0);
   camera.rotateY(THREE.MathUtils.degToRad(+$('gaussianYaw').value));camera.rotateX(THREE.MathUtils.degToRad(+$('gaussianPitch').value));
   camera.near=.025;camera.fov=65;camera.updateProjectionMatrix();controls.enabled=false;
 }
 portal.onchange=()=>{if(portal.checked)portalPose();else b.setView('first-person');maskMaterials(portal.checked);};
 for(const k of ['Radius','Angle','Height','Yaw','Pitch'])$('gaussian'+k).oninput=()=>{portal.checked=true;portalPose();};
 // A genuine cube capture of only the static envelope; projected onto the original shell
 // from a fixed doorway anchor. This is a preview bake, not a production UV lightmap.
 function makeBaked(){
   if(baked)return;
   if(!shell)throw Error('No dome mesh to receive projection');
   const states=new Map();scene.traverse(o=>states.set(o,o.visible));
   const anchor=new THREE.Vector3(X+.25,b.getFloor()+1.65,0);
   const p={time:shared.uTime.value,wind:shared.uWind.value,mrsha:shared.uMrshaLightIntensity.value};
   shared.uTime.value=0;shared.uWind.value=0;shared.uMrshaLightIntensity.value=0;
   try{
     for(const o of scene.children)o.visible=(o===dome||o===sky||o===artwork.root||(o.isLight&&states.get(o)===true));
     artwork.root.traverse(o=>{if(o.isMesh)o.visible=ivy.includes(o)&&states.get(o);});
     maskMaterials(false);scene.updateMatrixWorld(true);
     cubeTarget=new THREE.WebGLCubeRenderTarget(1024,{type:THREE.HalfFloatType,generateMipmaps:true,minFilter:THREE.LinearMipmapLinearFilter});
     const cube=new THREE.CubeCamera(.025,270,cubeTarget);cube.position.copy(anchor);cube.updateMatrixWorld(true);cube.update(renderer,scene);
     const mat=new THREE.ShaderMaterial({side:THREE.DoubleSide,depthWrite:false,uniforms:{env:{value:cubeTarget.texture},anchor:{value:anchor}},vertexShader:'varying vec3 vWorld; void main(){vWorld=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);}',fragmentShader:'uniform samplerCube env; uniform vec3 anchor; varying vec3 vWorld; void main(){gl_FragColor=textureCube(env,normalize(vWorld-anchor));\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}'});
     baked=new THREE.Mesh(shell.geometry,mat);baked.name='Baked envelope projection';baked.matrixAutoUpdate=false;baked.matrix.copy(shell.matrixWorld);baked.renderOrder=-2;scene.add(baked);baked.visible=false;
   }finally{states.forEach((v,o)=>o.visible=v);shared.uTime.value=p.time;shared.uWind.value=p.wind;shared.uMrshaLightIntensity.value=p.mrsha;}
 }
 // Keep dynamic character in the same scene; splat-vs-mesh occlusion still needs verification on XR.
 function restore(){unpark();base.forEach((v,o)=>o.visible=v);if(nearRoot)nearRoot.visible=false;if(baked)baked.visible=false;if(spark)spark.visible=false;if(splat)splat.visible=false;sky.visible=originalSky;}
 async function choose(next){
   if(busy)return;busy=true;
    try{restore();refresh();
     if(['original','baked'].includes(next)&&!b.getGrass()){selected='original';status.textContent='Preparing reference grass geometry…';await b.ensureGrass();refresh();}
     if(next==='baked'){makeBaked();dome.visible=false;ivy.forEach(o=>o.visible=false);baked.visible=true;}
    if(['splat','hybrid','envelope-hybrid','envelope-splat'].includes(next)){
      if(!splat)throw Error('Load a trained scene first; no placeholder splats.');
      const useEnvelope=next.startsWith('envelope-');
      if(useEnvelope&&!envelopeFree)throw Error('Load a checkpoint trained without dome, sky and ivy first.');
      if(useEnvelope){makeBaked();await ensureNearPatch(loadedVariant);}
       spark.visible=true;splat.visible=true;if(next.startsWith('envelope-'))baked.visible=true;mrsha.root.visible=['hybrid','envelope-hybrid'].includes(next)&&$('mrshaVisible').checked;
    }
     selected=next;if(['splat','hybrid','envelope-hybrid','envelope-splat'].includes(next))parkOriginals();b.resetMetrics?.();lastPose=-1;syncLighting(0);mode.value=selected;if(quick)quick.value=['original','baked'].includes(next)?next:loadedVariant?.id??'';status.textContent=next==='baked'?'Runtime baked envelope; same remaining geometry.':next==='envelope-hybrid'?(loadedVariant?.proceduralNear?'Trained garden + baked dome + live doorway terrain/grass + Mrsha.':'Trained garden only + baked dome/ivy + authored Mrsha and local light.'):next==='envelope-splat'?'Trained garden only + baked dome/ivy; no Mrsha.':next==='hybrid'?'One trained garden + authored Mrsha meshes + local animated splat lighting.':next==='splat'?'Trained static scene.':'Original reference';
   }catch(e){restore();selected='original';mode.value=selected;status.textContent=e.message;}finally{busy=false;maskMaterials(portal.checked);if(quickStatus)quickStatus.textContent=status.textContent;}
 }
 mode.onchange=()=>choose(mode.value);
 async function loadSplat(url,bytes,name,withoutEnvelope=false,variant=null){
   if(busy)return false;busy=true;status.textContent='Loading '+(variant?.label??name??'splat')+'…';
   if(quick){quick.disabled=true;lodToggle.disabled=true;quickStatus.textContent=status.textContent;}
   // Release the previous checkpoint before decoding a larger one on mobile.
   restore();selected='original';mode.value=selected;
    if(splat){base.delete(splat);scene.remove(splat);splat.dispose?.();splat=null;}
    if(spark&&!legacyPipeline){base.delete(spark);scene.remove(spark);spark.dispose();spark=null;}
    sourceCount=0;loadedVariant=null;removeNearPatch();
    const overlay=$('loading');if(!legacyPipeline){selected='loading';parkOriginals();mrsha.root.visible=false;overlay.hidden=false;overlay.textContent='Loading '+(variant?.label??name??'splat')+'…';}
    let candidate=null;
    try{
     const mod=await import('@sparkjsdev/spark');
      useLod=Boolean(lodToggle?.checked);
      if(!spark){const Renderer=mod.SparkRenderer??mod.NewSparkRenderer;spark=new Renderer({renderer,lodSplatCount:activeBudget,enableLod:legacyPipeline||useLod,maxStdDev:3,accumExtSplats:true});scene.add(spark);spark.visible=false;setupDrawLighting();}
      const opts={lod:useLod,nonLod:true,extSplats:true,...(legacyPipeline?{worldModifier:installLighting(mod)}:{}),onProgress:e=>{
       if(e.total>0){const pct=Math.min(100,Math.round(100*e.loaded/e.total));status.textContent='Loading '+(variant?.label??name)+' — '+pct+'%';if(quickStatus)quickStatus.textContent=status.textContent;if(!legacyPipeline)overlay.textContent=status.textContent;}
      }};if(url)opts.url=url;else{opts.fileBytes=bytes;opts.fileName=name;const ext=name.split('.').at(-1).toUpperCase();if(mod.SplatFileType?.[ext])opts.fileType=mod.SplatFileType[ext];}
     candidate=new mod.SplatMesh(opts);await candidate.initialized;
     const count=candidate.numSplats||candidate.extSplats?.lodSplats?.getNumSplats?.()||0;
     if(!count||(variant&&!useLod&&count!==variant.count)){candidate.dispose?.();throw Error('Unexpected splat count: '+count);}
     splat=candidate;scene.add(splat);sourceCount=variant?.count??count;loadedVariant=variant;
     splat.visible=false;envelopeFree=withoutEnvelope;status.textContent='Splat loaded: '+(name||url);
    }catch(e){if(candidate&&candidate!==splat)candidate.dispose?.();restore();selected='original';status.textContent='Load failed: '+e.message;console.error(e);if(quick){quick.value='original';quickStatus.textContent=status.textContent;}return false;}finally{busy=false;if(!legacyPipeline)overlay.hidden=true;if(quick){quick.disabled=false;lodToggle.disabled=false;}}
   await choose(withoutEnvelope?'envelope-hybrid':'hybrid');return true;
 }
 $('gaussianFile').onchange=async e=>{const f=e.target.files[0];if(f)await loadSplat(null,new Uint8Array(await f.arrayBuffer()),f.name,$('gaussianWithoutEnvelope').checked)};
 $('gaussianAutoLoad').onclick=()=>{ $('gaussianWithoutEnvelope').checked=false;const v=variants.find(v=>v.id==='full-70k');return v?loadVariant(v.id):loadSplat(new URL('./gaussian-generated/latest.ply',document.baseURI).href,null,'latest.ply'); };
 $('gaussianEnvelopeLoad').onclick=()=>{ $('gaussianWithoutEnvelope').checked=true;return loadSplat(new URL('./gaussian-generated/no-envelope-latest.ply',document.baseURI).href,null,'no-envelope-latest.ply',true); };
 async function loadVariant(id){
   if(['original','baked'].includes(id)){await choose(id);return true;}
   const v=variants.find(x=>x.id===id);if(!v)return false;
   $('gaussianWithoutEnvelope').checked=v.envelope;
   if(loadedVariant?.id===id&&splat&&useLod===Boolean(lodToggle?.checked)){await choose(v.envelope?'envelope-hybrid':'hybrid');return true;}
   return loadSplat(new URL('./gaussian-generated/'+v.file,document.baseURI).href,null,v.file,v.envelope,v);
 }
 async function loadCatalogue(){
   if(!quick)return;
   try{
     const res=await fetch(new URL('./gaussian-generated/variants.json',document.baseURI));if(!res.ok)throw Error('No mobile checkpoint catalogue');
     variants=await res.json();
      for(const v of [...variants].sort((a,b)=>Number(Boolean(b.optimized))-Number(Boolean(a.optimized)))){const o=document.createElement('option');o.value=v.id;o.textContent=(v.optimized?v.label:(v.count>=1000000?(v.count/1000000).toFixed(1)+'M':Math.round(v.count/1000)+'k')+(v.envelope?' + baked dome':' full scene'))+' ('+(v.bytes/1e6).toFixed(1)+' MB)';quick.append(o);}
   }catch(e){quickStatus.textContent='Local checkpoint only';}
   quick.disabled=false;lodToggle.disabled=false;
   quick.onchange=()=>quick.value==='auto'?runAutoSelection(true):loadVariant(quick.value);
   lodToggle.onchange=()=>{if(loadedVariant)loadVariant(loadedVariant.id);};
   const quickLight=$('gaussianQuickLight'),localLight=$('mrshaLocalLight');
   const refreshLight=()=>{quickLight.textContent=localLight.checked?'Light: on':'Light: off';quickLight.setAttribute('aria-pressed',String(localLight.checked));};
   localLight.addEventListener('change',refreshLight);quickLight.onclick=()=>{localLight.checked=!localLight.checked;localLight.dispatchEvent(new Event('change',{bubbles:true}));};refreshLight();
   $('gaussianQuickMrsha').onclick=()=>{
     $('mrshaVisible').checked=!$('mrshaVisible').checked;mrsha.root.visible=$('mrshaVisible').checked;
     $('gaussianQuickMrsha').textContent=$('mrshaVisible').checked?'Mrsha: on':'Mrsha: off';
   };
 }
 let autoSelecting=false, autoReport=null;
 const sleep=ms=>new Promise(r=>setTimeout(r,ms));
 function lowCheckpoint(){return variants.find(v=>v.recommended==='low')?.id??variants.find(v=>v.id==='opt-350k-to-180k')?.id??null;}
 function fastCheckpoint(){return variants.find(v=>v.recommended==='fast')?.id??null;}
 function safeCheckpoint(){return variants.find(v=>v.id==='opt-350k-to-180k')?.id??null;}
 function detailCheckpoint(){return variants.find(v=>v.recommended==='detail')?.id??null;}
 function autoCacheKey(){
   return ['garden-auto-v5',renderer.domElement.width,renderer.domElement.height,renderer.getPixelRatio(),Number(renderer.getContext().getContextAttributes().antialias),lowCheckpoint(),fastCheckpoint(),detailCheckpoint(),safeCheckpoint()].join(':');
 }
 function showAuto(text){if(quickStatus)quickStatus.textContent=text;}
 async function selectCandidate(id){
   const ok=await loadVariant(id);
   return ok&&(id==='baked'?selected==='baked':loadedVariant?.id===id&&selected==='envelope-hybrid');
 }
 async function testCandidate(id){
   showAuto('Checking '+(id==='baked'?'baked dome + meshes':variants.find(v=>v.id===id)?.label??id)+' at native resolution…');
   if(!await selectCandidate(id))return null;
   // Decoder/upload and shader compilation must not pollute the timing sample.
   for(let i=0;i<30&&id!=='baked'&&(!spark?.activeSplats||spark.sorting);i++)await sleep(100);
   await sleep(700);
   if(document.hidden)return null;
   const q=await measureFrameCost(1400);
   return {id,fps:q.fps,gpuMs:q.gpuMs,calls:q.calls};
 }
 const adequate=q=>q&&q.fps>=45&&(q.gpuMs==null||q.gpuMs<=20);
 async function runAutoSelection(force=false){
   if(autoSelecting||busy)return;
   autoSelecting=true;quick.disabled=true;const low=lowCheckpoint(),fast=fastCheckpoint(),detail=detailCheckpoint(),safe=safeCheckpoint(),key=autoCacheKey();
   const mobile=matchMedia('(pointer: coarse)').matches||navigator.userAgentData?.mobile===true;
   autoReport={tests:[],choice:null,cached:false};
   try{
     if(!force){try{
       const cached=JSON.parse(localStorage.getItem(key)||'null');
       if(cached&&Date.now()-cached.time<3*86400000&&[low,fast,detail,safe,'baked'].includes(cached.id)){
         if(await selectCandidate(cached.id)){autoReport.choice=cached.id;autoReport.cached=true;showAuto('Auto · saved device result: '+(cached.id==='baked'?'baked dome + meshes':variants.find(v=>v.id===cached.id)?.label));return;}
       }
     }catch{}}
     if(!low){await selectCandidate('baked');showAuto('Auto · baked meshes (no mobile checkpoint)');return;}
     // A maximum of three actual samples. Always keep native render resolution.
     async function probe(id){
       if(!id||document.hidden||autoReport.tests.length>=3||autoReport.tests.some(q=>q.id===id))return null;
       const q=await testCandidate(id);if(q)autoReport.tests.push(q);return q;
     }
     function better(a,b){
       if(!a)return b;if(!b)return a;
       return b.fps>a.fps+1||(Math.abs(a.fps-b.fps)<=1&&a.gpuMs!=null&&b.gpuMs!=null&&b.gpuMs<a.gpuMs*.9)?b:a;
     }
     const first=await probe(mobile?low:'baked');
     let winner=mobile?low:'baked';
     if(!mobile&&!adequate(first)){
       const q=await probe(low);
       winner=q?low:'baked';
       if(!adequate(q)){const f=await probe(fast??safe);const best=better(better(first,q),f);winner=best?.id??winner;}
     }else if(mobile&&!adequate(first)){
       // The improved lightweight checkpoint is tested first; weaker phones can
       // use the faster one, and the original validated checkpoint remains a safety net.
       const q=await probe(fast&&fast!==low?fast:safe&&safe!==low?safe:null);
       if(adequate(q))winner=q.id;
       else{
         const f=await probe(safe&&safe!==low&&safe!==q?.id?safe:null);
         const best=better(better(first,q),f);winner=best?.id??winner;
       }
     }else if(mobile){
       const headroom=first&&first.fps>=52&&(first.gpuMs==null||first.gpuMs<=14);
       if(headroom){
         const strong=first.fps>=56&&(first.gpuMs==null||first.gpuMs<=10);
         const next=strong?'baked':detail;
         if(next){
           const q=await probe(next);
           if(adequate(q))winner=next;
           else if(next==='baked'&&detail){
             const fallback=await probe(detail);
             if(adequate(fallback))winner=detail;
           }
         }
       }
     }
     if(!(winner==='baked'?selected==='baked':loadedVariant?.id===winner&&selected==='envelope-hybrid')){
       if(!await selectCandidate(winner))winner=selected==='baked'?'baked':loadedVariant?.id??null;
     }
     autoReport.choice=winner;
     if(winner&&autoReport.tests.some(q=>q.id===winner)&&!document.hidden)try{localStorage.setItem(key,JSON.stringify({id:winner,time:Date.now()}));}catch{}
     const q=autoReport.tests.find(t=>t.id===winner);
     showAuto('Auto · '+(winner==='baked'?'baked dome + meshes':variants.find(v=>v.id===winner)?.label??winner)+(q?' · '+Math.round(q.fps)+' FPS tested':''));
   }catch(e){console.warn('Auto performance selection:',e);if(safe??low)await selectCandidate(safe??low);showAuto('Auto · safe mobile fallback');}
   finally{autoSelecting=false;quick.disabled=false;}
 }
 function budgetUpdate(n){activeBudget=Math.round(n);if(spark)spark.lodSplatCount=activeBudget;$('gaussianBudgetOut').textContent=Math.round(activeBudget/1000)+'k active target';}
 budget.oninput=()=>budgetUpdate(+budget.value);budgetUpdate(+budget.value);
 // Optional doorway spill affects authored meshes only. Mrsha's light is in the splat draw shader.
 const spill=new THREE.SpotLight(0xffe6cc,0,6,Math.PI/3,.8,2);spill.position.set(X-.05,b.getFloor()+1.2,0);spill.target.position.set(X+4,b.getFloor()+.7,0);scene.add(spill,spill.target);
 function updateNearDoor(){
   nearDoor.uNearDoorPosition.value.copy(spill.position);
   nearDoor.uNearDoorDirection.value.copy(spill.target.position).sub(spill.position).normalize();
   nearDoor.uNearDoorColor.value.copy(spill.color);
   nearDoor.uNearDoorIntensity.value=spill.intensity*.35;
 }
 function setSpill(){spill.intensity=+$('gaussianSpill').value;spill.color.set($('gaussianSpillColor').value);spill.target.updateMatrixWorld(true);updateNearDoor();}
 if(config.has('door-light')){$('gaussianSpill').value=config.get('door-light')||'1';setSpill();}
 $('gaussianSpill').oninput=$('gaussianSpillColor').oninput=setSpill;
 function render(){
    if(captureActive||selected==='loading')return;
    if(!portal.checked){maskMaterials(false);renderer.render(scene,camera);return;}
   portalPose();maskMaterials(true);
   const old=renderer.autoClear,alpha=renderer.getClearAlpha(),color=renderer.getClearColor(new THREE.Color());
   renderer.autoClear=false;renderer.setClearColor(0x151b18,1);renderer.clear(true,true,true);renderer.render(maskScene,camera);renderer.render(scene,camera);
   renderer.autoClear=old;renderer.setClearColor(color,alpha);
 }
 function beforeFrame(dt){
   if(['hybrid','splat','envelope-hybrid','envelope-splat'].includes(selected)){
     mrsha.root.visible=['hybrid','envelope-hybrid'].includes(selected)&&$('mrshaVisible').checked;
     // Keep the baked scene isolated even when other lab controls rebuild geometry.
      parkOriginals();
     syncLighting(dt);
   }
   // Native framebuffer and manual model budget only: no performance-driven resolution changes.
 }
 $('gaussianMeasure').onclick=async()=>{const out=$('gaussianMetrics'),previous=selected;try{const rows=[];for(const m of ['original','baked',...(splat?['splat','hybrid',...(envelopeFree?['envelope-splat','envelope-hybrid']:[])]:[])]){await choose(m);await new Promise(r=>setTimeout(r,700));const q=await measureFrameCost(2500);rows.push(m+': '+q.fps.toFixed(1)+' fps | GPU '+(q.gpuMs?.toFixed(2)??'n/a')+' ms | '+q.calls+' calls');out.textContent=rows.join('\n');}}catch(e){out.textContent=e.message;}finally{await choose(previous);}};
 // Deterministic capture only on this separate page, with calibrated, off-axis aperture cameras.
 async function beginCapture({excludeEnvelope=false}={}){
   await choose('original');captureActive=true;params.pause=true;mrsha.setPlaying(false);mrsha.root.visible=false;spill.intensity=0;shared.uMrshaLightIntensity.value=0;shared.uTime.value=0;shared.uWind.value=0;maskMaterials(false);renderer.autoClear=true;
   // These components are baked separately. Preserve lighting/atmosphere on the garden meshes.
   if(excludeEnvelope){dome.visible=false;sky.visible=false;ivy.forEach(o=>o.visible=false);scene.background=null;renderer.setClearColor(0x000000,0);}
 }
 function grab(p,w=432,h=960){
   if(!captureActive)throw Error('Call beginCapture first');
   const size=renderer.getSize(new THREE.Vector2()),ratio=renderer.getPixelRatio();let cam,intr;
   if(p.flat){const fov=p.fov??80,x=p.x??X+.25,z=p.z??0,ground=p.x===undefined?b.getFloor():(b.surface?.sample(x,z)?.y??b.getFloor());cam=new THREE.PerspectiveCamera(fov,w/h,.04,270);cam.position.set(x,ground+p.eye,z);const yaw=THREE.MathUtils.degToRad(p.yaw),pitch=THREE.MathUtils.degToRad(p.pitch);if(p.target)cam.lookAt(new THREE.Vector3(...p.target));else cam.lookAt(cam.position.clone().add(new THREE.Vector3(Math.cos(pitch)*Math.cos(yaw),Math.sin(pitch),Math.cos(pitch)*Math.sin(yaw))));const f=h/(2*Math.tan(THREE.MathUtils.degToRad(fov/2)));intr={w,h,fl_x:f,fl_y:f,cx:w/2,cy:h/2};}
   else ({cam,intr}=apertureCamera(b.getFloor(),p,w,h));
   try{renderer.setPixelRatio(1);renderer.setSize(w,h,false);renderer.render(scene,cam);const png=renderer.domElement.toDataURL('image/png');return {png,frame:{...intr,transform_matrix:cameraMatrix(cam)},pose:p};}finally{renderer.setPixelRatio(ratio);renderer.setSize(size.x,size.y,false);}
 }
 function seedPLY(limit=65000,includeGrass=false){
   scene.updateMatrixWorld(true);
   const candidates=[],grassSeeds=[];scene.traverse(o=>{if(!o.isMesh||o===sky||!o.geometry?.attributes.position)return;let p=o;while(p){if(!p.visible)return;p=p.parent;}if(o.geometry.attributes.iRoot){if(includeGrass)grassSeeds.push(o);return;}candidates.push(o)});
   const rows=[],v=new THREE.Vector3(),col=new THREE.Color(),mtx=new THREE.Matrix4(),matColor=new THREE.Color();
   let seed=8465;const rng=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
   const weight=m=>Math.sqrt(m.geometry.attributes.position.count*(m.isInstancedMesh?Math.min(m.count,200):1));
   const total=candidates.reduce((a,m)=>a+weight(m),0);const meshLimit=includeGrass?Math.round(limit*.72):limit;
   for(const mesh of candidates){try{
      const sampler=new MeshSurfaceSampler(mesh).setRandomGenerator(rng).build(),n=Math.max(2,Math.floor(meshLimit*weight(mesh)/total));
      const mat=Array.isArray(mesh.material)?mesh.material[0]:mesh.material;matColor.copy(mat?.color??new THREE.Color(.36,.43,.27));
      for(let i=0;i<n;i++){col.copy(matColor);sampler.sample(v,undefined,mesh.geometry.attributes.color?col:undefined);if(mesh.isInstancedMesh){mesh.getMatrixAt(Math.floor(rng()*mesh.count),mtx);v.applyMatrix4(mtx);}v.applyMatrix4(mesh.matrixWorld);if(!Number.isFinite(v.x+v.y+v.z))continue;col.convertLinearToSRGB();const c=[col.r,col.g,col.b].map(x=>Math.max(0,Math.min(255,Math.round(x*255))));rows.push(v.toArray().map(x=>x.toFixed(5)).join(' ')+' '+c.join(' '));}
   }catch(e){console.warn('Seed skipped',mesh.name,e.message)}}
   if(includeGrass&&grassSeeds.length){
     const population=grassSeeds.reduce((n,m)=>n+m.geometry.attributes.iRoot.count,0);
     for(const m of grassSeeds){
       const a=m.geometry.attributes.iRoot,c=m.geometry.attributes.iRootColor;
       const n=Math.floor((limit-meshLimit)*a.count/population);
       for(let j=0;j<n;j++){
         const k=Math.min(a.count-1,Math.floor((j+rng())*a.count/n));
         const x=a.getX(k),y=a.getY(k)+.035+rng()*.16,z=a.getZ(k);
         const rgb=c?[c.getX(k),c.getY(k),c.getZ(k)]:[.30,.42,.18];
         col.setRGB(...rgb).convertLinearToSRGB();
         rows.push([x,y,z].map(v=>v.toFixed(5)).join(' ')+' '+[col.r,col.g,col.b].map(v=>Math.max(0,Math.min(255,Math.round(v*255)))).join(' '));
       }
     }
   }
   return ['ply','format ascii 1.0','element vertex '+rows.length,'property float x','property float y','property float z','property uchar red','property uchar green','property uchar blue','end_header',...rows].join('\n')+'\n';
 }
  function profile(){
    const roots=[];let totalNodes=0,visibleNodes=0;
    scene.traverse(()=>totalNodes++);
    scene.traverseVisible(()=>visibleNodes++);
    for(const root of scene.children){if(!root.visible)continue;let meshes=0,tris=0;
      root.traverseVisible(o=>{if(o.isMesh){meshes++;const g=o.geometry;if(g){const count=Math.min(g.index?.count??g.attributes.position?.count??0,g.drawRange?.count??Infinity);tris+=Math.round(count/3)*(o.isInstancedMesh?o.count:(g.instanceCount??1));}}});
      if(meshes)roots.push({name:root.name||root.type,meshes,triangles:tris});
    }
    return {legacyPipeline,drawCalls:renderer.info.render.calls,triangles:renderer.info.render.triangles,totalNodes,visibleNodes,parked:parked.size,roots,nearPatch:nearRoot?.visible?{instances:nearGrass.instances,triangles:nearGrass.triangles,bytes:nearGrass.bytes}:null,activeSplats:spark?.activeSplats??0,splatVersion:splat?.version??null,sortTime:spark?.lastSortTime??null,sorting:spark?.sorting??false,gpu:spark?.renderer.info.memory??null};
  }
 // Diagnostic only: iterate the checkpoint once on explicit request, never per frame.
 function flowerTrainingViews(){
   const cells=new Map();
   for(const a of artwork.flowerAnchors){const k=Math.floor(a.x/7)+':'+Math.floor(a.z/7);const q=cells.get(k)??{n:0,x:0,y:0,z:0};q.n++;q.x+=a.x;q.y+=a.y;q.z+=a.z;cells.set(k,q);}
   const out=[];
   for(const q of [...cells.values()].sort((a,b)=>b.n-a.n).slice(0,8)){
     const x=q.x/q.n,y=q.y/q.n,z=q.z/q.n;
     for(const a of [0,Math.PI*.5,Math.PI,Math.PI*1.5]){
       const cx=x+4.5*Math.cos(a),cz=z+4.5*Math.sin(a);
       if(Math.hypot(cx,cz)>54)continue;
       out.push({flat:true,x:cx,z:cz,eye:1.55,yaw:0,pitch:0,fov:76,target:[x,y+.42,z]});
     }
   }
   return out;
 }
 function localSplatCounts(){
   if(!splat?.extSplats||!light)return null;
   const radii=[1,2,3,4,5,6,8,10],counts=radii.map(()=>0),center=light.to.value;
   let closest=Infinity;
   splat.extSplats.forEachSplat((i,p,scales,q,opacity)=>{
     if(opacity<.01)return;
     const d=p.distanceToSquared(center);closest=Math.min(closest,d);
     for(let k=0;k<radii.length;k++)if(d<radii[k]*radii[k])counts[k]++;
   });
   return {closest:Math.sqrt(closest),within:radii.map((r,i)=>[r,counts[i]])};
 }

 // Offline production bake. Exactly the same static envelope used by the lab.
 async function exportExperienceEnvelope(){
   if(!baked)makeBaked();
   const g=shell.geometry.clone();g.applyMatrix4(shell.matrixWorld);g.computeBoundingBox();
   const box=g.boundingBox,p=g.attributes.position,index=g.index;
   const a=new THREE.Vector3(),bb=new THREE.Vector3(),c=new THREE.Vector3(),normal=new THREE.Vector3(),center=new THREE.Vector3();
   let outward=0,total=0;
   for(let i=0;i<(index?.count??p.count);i+=3){
     a.fromBufferAttribute(p,index?index.getX(i):i);bb.fromBufferAttribute(p,index?index.getX(i+1):i+1);c.fromBufferAttribute(p,index?index.getX(i+2):i+2);
     center.copy(a).add(bb).add(c).multiplyScalar(1/3);
     normal.copy(bb).sub(a).cross(c.clone().sub(a));
     const radial=Math.hypot(center.x,center.z);
     if(radial>35){const vote=(normal.x*center.x+normal.z*center.z)/radial;outward+=vote;total+=Math.abs(vote);}
   }
   const interiorSide=outward>0?'back':'front';
   const {GLTFExporter}=await import('three/addons/exporters/GLTFExporter.js');
   const exportMesh=new THREE.Mesh(g,new THREE.MeshBasicMaterial());exportMesh.name='Interior occlusion shell';
   const shellBytes=await new GLTFExporter().parseAsync(exportMesh,{binary:true});
   const encode=buf=>{const bytes=new Uint8Array(buf);let binary='';for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768));return btoa(binary);};
   const oldSize=renderer.getSize(new THREE.Vector2()),oldPR=renderer.getPixelRatio(),oldAuto=renderer.autoClear,oldColor=renderer.getClearColor(new THREE.Color()),oldAlpha=renderer.getClearAlpha(),oldCapture=captureActive;
   const panoramaScene=new THREE.Scene(),panoramaCamera=new THREE.OrthographicCamera(-1,1,1,-1,.1,10);
   panoramaCamera.position.z=1;
   const mat=new THREE.ShaderMaterial({depthWrite:false,uniforms:{env:{value:cubeTarget.texture}},vertexShader:'varying vec2 vUV;void main(){vUV=uv;gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:'uniform samplerCube env;varying vec2 vUV;void main(){float lon=(vUV.x-.5)*6.28318530718,lat=(vUV.y-.5)*3.14159265359;vec3 d=vec3(cos(lat)*cos(lon),sin(lat),cos(lat)*sin(lon));gl_FragColor=textureCube(env,d);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}'});
   const plane=new THREE.Mesh(new THREE.PlaneGeometry(2,2),mat);plane.frustumCulled=false;panoramaScene.add(plane);
   let jpeg;
   try{captureActive=true;renderer.autoClear=true;renderer.setPixelRatio(1);renderer.setSize(4096,2048,false);renderer.render(panoramaScene,panoramaCamera);jpeg=renderer.domElement.toDataURL('image/jpeg',.92).split(',')[1];}
   finally{renderer.setPixelRatio(oldPR);renderer.setSize(oldSize.x,oldSize.y,false);renderer.autoClear=oldAuto;renderer.setClearColor(oldColor,oldAlpha);captureActive=oldCapture;plane.geometry.dispose();mat.dispose();g.dispose();exportMesh.material.dispose();}
   return {jpeg,shell:encode(shellBytes),meta:{anchor:[X+.25,b.getFloor()+1.65,0],entrance:[X,b.getFloor(),0],interiorSide,orientation:outward/total,bounds:[box.min.toArray(),box.max.toArray()],mrsha:{grassBrightness:mrsha.grassBrightness,flowerBrightness:mrsha.flowerBrightness,renderMode:mrsha.renderMode,lightStrength:params.mrshaLightStrength,lightRadius:params.mrshaLightRadius,lightEnabled:params.mrshaLight,anchors:mrsha.points.map(p=>p.toArray())}}};
 }

 window.gaussianGarden={ready:true,bakePortalHQ:async(opts)=>{if(!captureActive)throw Error("Call beginCapture first");return (await import("./portal-bake-hq.js")).bakePortalHQ(b,opts);},bakePortalDepthOwnership:async()=>{if(!captureActive)throw Error("Call beginCapture first");return (await import("./portal-bake-depth.js")).bakePortalDepthOwnership(b);},bakePortalExtras:async()=>{if(!captureActive)throw Error("Call beginCapture first");return (await import("./portal-bake-extras.js")).bakePortalExtras(b);},bakePortal:async()=>{if(!captureActive)throw Error("Call beginCapture first");return (await import("./portal-bake.js")).bakePortal(b);},exportExperienceEnvelope,flowerTrainingViews,localSplatCounts,autoSelect:runAutoSelection,get autoReport(){return autoReport},beginCapture,grab,seedPLY,choose,measure:measureFrameCost,get selected(){return selected},get ivyCount(){return ivy.length},get splats(){return sourceCount},get loadedVariant(){return loadedVariant?.id??null},get useLod(){return useLod},get profile(){return profile()},get resolution(){return {width:renderer.domElement.width,height:renderer.domElement.height,cssWidth:renderer.domElement.clientWidth,cssHeight:renderer.domElement.clientHeight,pixelRatio:renderer.getPixelRatio(),devicePixelRatio:window.devicePixelRatio,antialias:renderer.getContext().getContextAttributes().antialias,maxStdDev:spark?.maxStdDev??null,accumExtSplats:spark?.accumExtSplats??null}},loadVariant,get generatorError(){return splat?.generatorError?.message??null},get light(){return light?{from:light.from.value.toArray(),to:light.to.value.toArray(),a:light.intensityA.value,b:light.intensityB.value,radius:light.radius.value,mix}:null}};
 $('hybridReplay').onclick=()=>{if(selected==='splat')choose('hybrid');else if(selected==='envelope-splat')choose('envelope-hybrid');$('mrshaVisible').checked=true;mrsha.root.visible=true;mrsha.restart();mrsha.setPlaying(true);};
 if(!config.has('capture')){
   mrsha.setVariant('finale');mrsha.restart();mrsha.setPlaying(true);
   // Defer actual load until the original lab initialization (including grass) is done.
   setTimeout(async()=>{
     await loadCatalogue();
     if(config.has('original'))return;
     const id=config.get('variant');
     if(!id&&!legacyPipeline)await runAutoSelection(config.has('retest'));
     else if(id==='baked'||id==='original'||variants.some(v=>v.id===id))await loadVariant(id);
     else if(legacyPipeline&&variants.some(v=>v.id==='no-envelope-350k'))await loadVariant('no-envelope-350k');
     else await loadSplat(new URL('./gaussian-generated/latest.ply',document.baseURI).href,null,'latest.ply');
     if(['hybrid','envelope-hybrid'].includes(selected)){mrsha.restart();mrsha.setPlaying(true);}
   },100);
 }
 return {render,beforeFrame,get loop(){return $('gaussianLoop').checked&&!captureActive;}};
}
