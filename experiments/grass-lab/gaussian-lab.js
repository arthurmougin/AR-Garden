import * as THREE from 'three';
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
 let spark=null,splat=null,baked=null,cubeTarget=null,selected='original',busy=false,frameMS=16.7,samples=0,lastChange=0,activeBudget=150000,cap=Math.min(devicePixelRatio,1.3);
 const originalSky=sky.visible;
 const ivy=[];artwork.root.traverse(m=>{if(m.isMesh&&/^ivy/i.test(m.name))ivy.push(m)});
 const domeMesh=[];dome.traverse(m=>{if(m.isMesh)domeMesh.push(m)});
 const shell=domeMesh[0]; // original loaded dome mesh, before timber children were appended.
 const base=new Map();const save=o=>{if(o&&!base.has(o))base.set(o,o.visible)};
 const refresh=()=>{scene.children.forEach(save);ivy.forEach(save);};
 refresh();
 let captureActive=false;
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
     for(const o of scene.children)o.visible=(o===dome||o===sky||o===artwork.root);
     artwork.root.traverse(o=>{if(o.isMesh)o.visible=ivy.includes(o)&&states.get(o);});
     maskMaterials(false);scene.updateMatrixWorld(true);
     cubeTarget=new THREE.WebGLCubeRenderTarget(1024,{type:THREE.HalfFloatType,generateMipmaps:true,minFilter:THREE.LinearMipmapLinearFilter});
     const cube=new THREE.CubeCamera(.025,270,cubeTarget);cube.position.copy(anchor);cube.updateMatrixWorld(true);cube.update(renderer,scene);
     const mat=new THREE.ShaderMaterial({side:THREE.DoubleSide,depthWrite:false,uniforms:{env:{value:cubeTarget.texture},anchor:{value:anchor}},vertexShader:'varying vec3 vWorld; void main(){vWorld=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);}',fragmentShader:'uniform samplerCube env; uniform vec3 anchor; varying vec3 vWorld; void main(){gl_FragColor=textureCube(env,normalize(vWorld-anchor));\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}'});
     baked=new THREE.Mesh(shell.geometry,mat);baked.name='Baked envelope projection';baked.matrixAutoUpdate=false;baked.matrix.copy(shell.matrixWorld);baked.renderOrder=-2;scene.add(baked);baked.visible=false;
   }finally{states.forEach((v,o)=>o.visible=v);shared.uTime.value=p.time;shared.uWind.value=p.wind;shared.uMrshaLightIntensity.value=p.mrsha;}
 }
 // Keep dynamic character in the same scene; splat-vs-mesh occlusion still needs verification on XR.
 function restore(){base.forEach((v,o)=>o.visible=v);if(baked)baked.visible=false;if(spark)spark.visible=false;if(splat)splat.visible=false;sky.visible=originalSky;}
 async function choose(next){
   if(busy)return;busy=true;
   try{restore();refresh();
    if(next==='baked'){makeBaked();dome.visible=false;ivy.forEach(o=>o.visible=false);baked.visible=true;}
    if(next==='splat'||next==='hybrid'){
      if(!splat)throw Error('Load a trained scene first; no placeholder splats.');
      for(const o of scene.children)if(![spark,splat,mrsha.root].includes(o)&&!(o.isLight))o.visible=false;
      spark.visible=true;splat.visible=true;mrsha.root.visible=next==='hybrid'&&$('mrshaVisible').checked;
    }
    selected=next;mode.value=selected;status.textContent=next==='baked'?'Runtime baked envelope; same remaining geometry.':next==='hybrid'?'Static splat + original Mrsha meshes; occlusion and light spill experimental.':next==='splat'?'Trained static scene.':'Original reference';
   }catch(e){restore();selected='original';mode.value=selected;status.textContent=e.message;}finally{busy=false;maskMaterials(portal.checked);}
 }
 mode.onchange=()=>choose(mode.value);
 async function loadSplat(url,bytes,name){
   if(busy)return;busy=true;status.textContent='Loading splat…';
   try{
     const mod=await import('@sparkjsdev/spark');
     if(!spark){const Renderer=mod.SparkRenderer??mod.NewSparkRenderer;spark=new Renderer({renderer,lodSplatCount:activeBudget,enableLod:true,maxStdDev:Math.sqrt(5)});scene.add(spark);spark.visible=false;}
     const opts={lod:true,extSplats:true};if(url)opts.url=url;else{opts.fileBytes=bytes;opts.fileName=name;const ext=name.split('.').at(-1).toUpperCase();if(mod.SplatFileType?.[ext])opts.fileType=mod.SplatFileType[ext];}
     const candidate=new mod.SplatMesh(opts);await candidate.initialized;
     if(splat){scene.remove(splat);splat.dispose?.();}splat=candidate;scene.add(splat);
     splat.visible=false;status.textContent='Splat loaded: '+(name||url);
   }catch(e){status.textContent='Load failed: '+e.message;console.error(e);return;}finally{busy=false;}
   await choose('hybrid');
 }
 $('gaussianFile').onchange=async e=>{const f=e.target.files[0];if(f)await loadSplat(null,new Uint8Array(await f.arrayBuffer()),f.name)};
 $('gaussianAutoLoad').onclick=()=>loadSplat(new URL('./gaussian-generated/latest.ply',document.baseURI).href,null,'latest.ply');
 function budgetUpdate(n){activeBudget=Math.round(n);if(spark)spark.lodSplatCount=activeBudget;$('gaussianBudgetOut').textContent=Math.round(activeBudget/1000)+'k active target';}
 budget.oninput=()=>budgetUpdate(+budget.value);budgetUpdate(+budget.value);
 // Local illumination uses authored scene meshes, never recolors the distant splat.
 const spill=new THREE.SpotLight(0xffe6cc,0,6,Math.PI/3,.8,2);spill.position.set(X-.05,b.getFloor()+1.2,0);spill.target.position.set(X+4,b.getFloor()+.7,0);scene.add(spill,spill.target);
 function setSpill(){spill.intensity=+$('gaussianSpill').value;spill.color.set($('gaussianSpillColor').value);}
 $('gaussianSpill').oninput=$('gaussianSpillColor').oninput=setSpill;
 function render(){
   if(captureActive)return;
   if(!portal.checked){maskMaterials(false);renderer.render(scene,camera);return;}
   portalPose();maskMaterials(true);
   const old=renderer.autoClear,alpha=renderer.getClearAlpha(),color=renderer.getClearColor(new THREE.Color());
   renderer.autoClear=false;renderer.setClearColor(0x151b18,1);renderer.clear(true,true,true);renderer.render(maskScene,camera);renderer.render(scene,camera);
   renderer.autoClear=old;renderer.setClearColor(color,alpha);
 }
 function beforeFrame(dt){
   if(captureActive||!$('gaussianAdaptive').checked||busy||dt<=0||dt>.5)return;
   frameMS=frameMS*.94+dt*1000*.06;samples++;
   if(samples<80||performance.now()-lastChange<3500)return;
   if(frameMS>25){if(splat?.visible&&activeBudget>50000)budgetUpdate(Math.max(50000,activeBudget*.8));else if(cap>.65){cap=Math.max(.65,cap-.12);renderer.setPixelRatio(cap);}}
   else if(frameMS<18){if(splat?.visible&&activeBudget<+budget.value)budgetUpdate(Math.min(+budget.value,activeBudget*1.1));else if(cap<Math.min(devicePixelRatio,1.3)){cap=Math.min(devicePixelRatio,1.3,cap+.07);renderer.setPixelRatio(cap);}}
   lastChange=performance.now();
 }
 $('gaussianMeasure').onclick=async()=>{const out=$('gaussianMetrics'),previous=selected,adapt=$('gaussianAdaptive').checked;try{$('gaussianAdaptive').checked=false;const rows=[];for(const m of ['original','baked',...(splat?['splat','hybrid']:[])]){await choose(m);await new Promise(r=>setTimeout(r,700));const q=await measureFrameCost(2500);rows.push(m+': '+q.fps.toFixed(1)+' fps | GPU '+(q.gpuMs?.toFixed(2)??'n/a')+' ms | '+q.calls+' calls');out.textContent=rows.join('\n');}}catch(e){out.textContent=e.message;}finally{await choose(previous);$('gaussianAdaptive').checked=adapt;}};
 // Deterministic capture only on this separate page, with calibrated, off-axis aperture cameras.
 async function beginCapture(){await choose('original');captureActive=true;params.pause=true;mrsha.setPlaying(false);mrsha.root.visible=false;spill.intensity=0;shared.uMrshaLightIntensity.value=0;shared.uTime.value=0;shared.uWind.value=0;maskMaterials(false);renderer.autoClear=true;}
 function grab(p,w=432,h=960){
   if(!captureActive)throw Error('Call beginCapture first');
   const size=renderer.getSize(new THREE.Vector2()),ratio=renderer.getPixelRatio();let cam,intr;
   if(p.flat){cam=new THREE.PerspectiveCamera(80,w/h,.04,270);cam.position.set(X+.25,b.getFloor()+p.eye,p.z??0);const yaw=THREE.MathUtils.degToRad(p.yaw),pitch=THREE.MathUtils.degToRad(p.pitch);cam.lookAt(cam.position.clone().add(new THREE.Vector3(Math.cos(pitch)*Math.cos(yaw),Math.sin(pitch),Math.cos(pitch)*Math.sin(yaw))));const f=h/(2*Math.tan(THREE.MathUtils.degToRad(40)));intr={w,h,fl_x:f,fl_y:f,cx:w/2,cy:h/2};}
   else ({cam,intr}=apertureCamera(b.getFloor(),p,w,h));
   try{renderer.setPixelRatio(1);renderer.setSize(w,h,false);renderer.render(scene,cam);const png=renderer.domElement.toDataURL('image/png');return {png,frame:{...intr,transform_matrix:cameraMatrix(cam)},pose:p};}finally{renderer.setPixelRatio(ratio);renderer.setSize(size.x,size.y,false);}
 }
 function seedPLY(limit=65000){
   scene.updateMatrixWorld(true);
   const candidates=[];scene.traverse(o=>{if(!o.isMesh||o===sky||!o.geometry?.attributes.position||o.geometry.attributes.iRoot)return;let p=o;while(p){if(!p.visible)return;p=p.parent;}candidates.push(o)});
   const rows=[],v=new THREE.Vector3(),col=new THREE.Color(),mtx=new THREE.Matrix4(),matColor=new THREE.Color();
   let seed=8465;const rng=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
   const weight=m=>Math.sqrt(m.geometry.attributes.position.count*(m.isInstancedMesh?Math.min(m.count,200):1));
   const total=candidates.reduce((a,m)=>a+weight(m),0);
   for(const mesh of candidates){try{
      const sampler=new MeshSurfaceSampler(mesh).setRandomGenerator(rng).build(),n=Math.max(2,Math.floor(limit*weight(mesh)/total));
      const mat=Array.isArray(mesh.material)?mesh.material[0]:mesh.material;matColor.copy(mat?.color??new THREE.Color(.36,.43,.27));
      for(let i=0;i<n;i++){col.copy(matColor);sampler.sample(v,undefined,mesh.geometry.attributes.color?col:undefined);if(mesh.isInstancedMesh){mesh.getMatrixAt(Math.floor(rng()*mesh.count),mtx);v.applyMatrix4(mtx);}v.applyMatrix4(mesh.matrixWorld);if(!Number.isFinite(v.x+v.y+v.z))continue;col.convertLinearToSRGB();const c=[col.r,col.g,col.b].map(x=>Math.max(0,Math.min(255,Math.round(x*255))));rows.push(v.toArray().map(x=>x.toFixed(5)).join(' ')+' '+c.join(' '));}
   }catch(e){console.warn('Seed skipped',mesh.name,e.message)}}
   return ['ply','format ascii 1.0','element vertex '+rows.length,'property float x','property float y','property float z','property uchar red','property uchar green','property uchar blue','end_header',...rows].join('\n')+'\n';
 }
 window.gaussianGarden={ready:true,beginCapture,grab,seedPLY,choose,measure:measureFrameCost,get selected(){return selected},get ivyCount(){return ivy.length},get splats(){return splat?.numSplats??0}};
 const config=new URLSearchParams(location.search);if(!config.has('capture')){mrsha.restart();mrsha.setPlaying(true);}
 return {render,beforeFrame,get loop(){return $('gaussianLoop').checked&&!captureActive;}};
}
