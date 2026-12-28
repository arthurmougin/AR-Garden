import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { KTX2Loader } from "three/addons/loaders/KTX2Loader.js";
import {initRenderer} from "./initRenderer";
import {makePlacementRoom,makeARPlacement} from "./placement";
import {makeFinalPortal} from "./portal";
import {makeHybridGarden} from "./hybridGarden";
import {loadAvatar} from "./avatar";
import {RoomLighting} from "./roomLighting";
import {P,assetURL,downloadFinal,getBuffer,type LoadUpdate} from "./finalAssets";
export type {LoadUpdate} from "./finalAssets";

export async function createScene(onProgress:(progress:LoadUpdate)=>void){
 const renderer=initRenderer(),controller=new AbortController();
 const query=new URLSearchParams(location.search),debugEnabled=query.has("debug");
 const requested=query.get("profile");
 const profile=requested==="no-estimation"||requested==="no-avatar"||requested==="baseline"?requested:"full";
 const xrEstimate=profile!=="no-estimation"&&profile!=="baseline";
 const xrAvatar=profile!=="no-avatar"&&profile!=="baseline";
 const ktx2=new KTX2Loader().setTranscoderPath(assetURL("basis/")).detectSupport(renderer).setWorkerLimit(2);
 const loader=new GLTFLoader().setKTX2Loader(ktx2);
 const camera=new THREE.PerspectiveCamera(43,innerWidth/innerHeight,.025,400);
 const xrCamera=new THREE.PerspectiveCamera(65,1,.025,400);
 let byteCount=0;
 const stage=(phase:LoadUpdate["phase"])=>onProgress({phase,bytes:byteCount,total:byteCount,completed:0});
 try{
  const {files,bytes}=await downloadFinal(onProgress,controller.signal);byteCount=bytes;stage("decode");
  const [doorGLTF,garden,avatar]=await Promise.all([
   loader.parseAsync(getBuffer(files,P+"door-lite.glb"),assetURL(P)),
   makeHybridGarden(ktx2,files),
   loadAvatar(loader,files)
  ]);
  files.clear();
  const room=makePlacementRoom(doorGLTF.scene,renderer,camera,doorGLTF.animations);
  const xrScene=new THREE.Scene(),placementAR=makeARPlacement(doorGLTF.scene,xrScene,doorGLTF.animations);
  const screenPortal=makeFinalPortal(room.door,garden,avatar),arPortal=makeFinalPortal(placementAR.door,garden,avatar,xrAvatar,xrEstimate);
  const screenLighting=new RoomLighting(),arLighting=new RoomLighting();
  const reduced=matchMedia("(prefers-reduced-motion: reduce)");
  const canvas=renderer.domElement;
  let session:XRSession|null=null;
  type ScreenTourPhase="door"|"approach"|"inside";
  let screenPhase:ScreenTourPhase="door",flatActive=false,raf=0,approachStart=0,lastScreen=0,lastXR=0;
  const approachFrom=new THREE.Vector3(),approachTo=new THREE.Vector3(),approachQuaternion=new THREE.Quaternion();
  let cameraYaw=0,cameraPitch=0;
  const drag={active:false,id:-1,x:0,y:0};
  const debug=document.createElement("aside");debug.className="final-debug";debug.hidden=!debugEnabled;
  const debugText=document.createElement("pre");debug.append(debugText);
  const demo=document.createElement("select");demo.setAttribute("aria-label","Lighting simulation");
  for(const [value,title] of [["","Default room light"],["warm","Warm room light"],["cool","Cool room light"],["dim","Dim room light"]]){
   const o=document.createElement("option");o.value=value;o.textContent=title;demo.append(o);
  }
  demo.onchange=()=>{screenLighting.setDemo((demo.value||null) as "warm"|"cool"|"dim"|null);drawPreview();};debug.append(demo);
  if(debugEnabled){document.body.append(debug);renderer.info.autoReset=false;}
  // Allocate once. Report a frame-time distribution, not just mean FPS.
  const intervals=new Float64Array(240);
  let frameCount=0,fps=0,lastStats=0,previousFrame=0,submitTotal=0,intervalCount=0;
  let p95=0,worst=0,median=0,late=0,cpuMs=0,lastSubmit=0;
  function resetMetrics(){frameCount=0;lastStats=0;previousFrame=0;submitTotal=0;intervalCount=0;fps=0;p95=worst=median=late=cpuMs=0;}
  function metrics(now:number,portal:typeof screenPortal){
   if(!debugEnabled)return;
   if(!lastStats){lastStats=previousFrame=now;return;}
   const interval=now-previousFrame;previousFrame=now;
   if(!session&&interval>300){resetMetrics();lastStats=previousFrame=now;debugText.textContent="SCREEN | idle (on demand)";return;}
   if(interval>0&&intervalCount<intervals.length)intervals[intervalCount++]=interval;
   frameCount++;submitTotal+=lastSubmit;
   if(now-lastStats<1000)return;
   fps=1000*frameCount/(now-lastStats);cpuMs=submitTotal/Math.max(1,frameCount);
   const sorted=intervals.slice(0,intervalCount).sort();
   median=sorted[Math.floor((sorted.length-1)*.5)]??0;
   p95=sorted[Math.floor((sorted.length-1)*.95)]??0;
   worst=sorted[sorted.length-1]??0;late=0;for(const ms of sorted)if(ms>median*1.5)late++;
   lastStats=now;frameCount=0;submitTotal=0;intervalCount=0;
   const d=portal.diagnostics,layer=renderer.xr.getBaseLayer() as unknown as {framebufferWidth?:number;framebufferHeight?:number;textureWidth?:number;textureHeight?:number}|null;
   const w=session?layer?.framebufferWidth??layer?.textureWidth??0:canvas.width,h=session?layer?.framebufferHeight??layer?.textureHeight??0:canvas.height;
   debugText.textContent=(session?"XR | "+profile:"SCREEN")+" "+fps.toFixed(0)+" FPS | "+renderer.info.render.calls+" calls | "+Math.round(renderer.info.render.triangles/1000)+"k tris\n"+w+"x"+h+" | 5K textures\np95 "+p95.toFixed(1)+"ms | max "+worst.toFixed(1)+"ms | late "+late+"\nCPU "+cpuMs.toFixed(1)+"ms | light "+d.lightingMode+" | Mrsha "+(!session||xrAvatar?(d.avatarFrame+1)+"/6":"off");
  }
  // Preserve a useful horizontal view of the meadow and Mrsha even in portrait.
  // AR itself always keeps the headset's/phone's real projection.
  const gardenFov=()=>Math.min(112,Math.max(64,THREE.MathUtils.radToDeg(2*Math.atan(Math.tan(THREE.MathUtils.degToRad(29))/camera.aspect))));
  function queue(){if(!raf&&flatActive&&!renderer.xr.isPresenting)raf=requestAnimationFrame(t=>{raf=0;drawPreview(t);});}
  function pauseFlat(){flatActive=false;if(raf){cancelAnimationFrame(raf);raf=0;}room.suspend();}
  function drawPreview(time=performance.now()){
   if(renderer.xr.isPresenting)return;
   const began=debugEnabled?performance.now():0;
   const dt=lastScreen?Math.max(0,Math.min(.1,(time-lastScreen)/1000)):0;lastScreen=time;
   const light=screenLighting.update(time,dt);
   if(debugEnabled)renderer.info.reset();
   if(screenPhase==="door"){
    room.draw();screenPortal.render(renderer,camera,time,light,!reduced.matches);
    if(screenPortal.isOpening||screenPortal.isAppearing){if(debugEnabled)lastSubmit=performance.now()-began;metrics(time,screenPortal);queue();return;}
    if(screenPortal.isOpen){
      screenPhase="approach";approachStart=time;approachFrom.copy(camera.position);
      room.door.updateWorldMatrix(true,false);approachTo.copy(room.door.localToWorld(new THREE.Vector3(0,1.58,-1.15)));
      approachQuaternion.identity();window.dispatchEvent(new Event("garden:screen-approaching"));queue();
    }else if(demo.value&&flatActive){queue();}
   }else if(screenPhase==="approach"){
    const duration=reduced.matches?0:2800,t=duration?THREE.MathUtils.clamp((time-approachStart)/duration,0,1):1,eased=t*t*(3-2*t);
    camera.position.copy(approachFrom).lerp(approachTo,eased);camera.quaternion.slerp(approachQuaternion,eased);
    const positionInDoor=room.door.worldToLocal(camera.position.clone());
    // Expand only toward the end of the move, keeping the threshold grounded.
    const expanded=THREE.MathUtils.smoothstep(t,.55,1);
    camera.fov=THREE.MathUtils.lerp(43,gardenFov(),expanded);camera.updateProjectionMatrix();
    if(positionInDoor.z>.06){room.draw();screenPortal.render(renderer,camera,time,light,!reduced.matches);}
    else screenPortal.renderInside(renderer,camera,time,light,!reduced.matches);
    if(t>=1){screenPhase="inside";cameraYaw=0;cameraPitch=0;camera.rotation.set(0,0,0,"YXZ");window.dispatchEvent(new Event("garden:screen-exploring"));}
    queue();
   }else{
    screenPortal.renderInside(renderer,camera,time,light,!reduced.matches);queue();
   }
   if(debugEnabled)lastSubmit=performance.now()-began;
   metrics(time,screenPortal);
  }
  function resetScreenCamera(){
   if(debugEnabled)resetMetrics();
   drag.active=false;screenPhase="door";camera.position.set(0,1.47,4.5);camera.lookAt(0,1.18,0);camera.fov=43;camera.updateProjectionMatrix();
   cameraYaw=0;cameraPitch=0;window.dispatchEvent(new Event("garden:screen-tour-ended"));
  }
  function startScreen(){pauseFlat();flatActive=true;lastScreen=0;resetScreenCamera();screenPortal.close();room.reset();room.place();drawPreview();}
  function openScreenDoor(){if(screenPhase!=="door")return false;const started=screenPortal.open();if(started)drawPreview();return started;}
  function turnCamera(dx:number,dy:number){
   // The baked environment is a hemisphere seen from its rim. A horizontal
   // turn covers the whole garden without exposing uncaptured space behind it.
   const halfH=Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov/2))*camera.aspect);
   const maxYaw=Math.max(.15,Math.PI/2-halfH-.04);
   cameraYaw=THREE.MathUtils.clamp(cameraYaw-dx*.0032,-maxYaw,maxYaw);
   cameraPitch=THREE.MathUtils.clamp(cameraPitch-dy*.0032,-Math.PI/2+.12,Math.PI/2-.12);
   camera.rotation.set(cameraPitch,cameraYaw,0,"YXZ");drawPreview();
  }
  canvas.addEventListener("pointerdown",e=>{
   if(screenPhase!=="inside"||renderer.xr.isPresenting)return;drag.active=true;drag.id=e.pointerId;drag.x=e.clientX;drag.y=e.clientY;canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener("pointermove",e=>{
   if(!drag.active||drag.id!==e.pointerId||screenPhase!=="inside")return;
   const dx=e.clientX-drag.x,dy=e.clientY-drag.y;drag.x=e.clientX;drag.y=e.clientY;turnCamera(dx,dy);
  });
  const finishDrag=(e:PointerEvent)=>{if(drag.id!==e.pointerId)return;drag.active=false;drag.id=-1;if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);};
  canvas.addEventListener("pointerup",finishDrag);canvas.addEventListener("pointercancel",finishDrag);canvas.addEventListener("lostpointercapture",()=>{drag.active=false;drag.id=-1;});
  window.addEventListener("keydown",e=>{
   if(screenPhase!=="inside"||renderer.xr.isPresenting||e.altKey||e.ctrlKey||e.metaKey)return;
   if(e.key==="ArrowLeft")turnCamera(-24,0);else if(e.key==="ArrowRight")turnCamera(24,0);else if(e.key==="ArrowUp")turnCamera(0,-24);else if(e.key==="ArrowDown")turnCamera(0,24);else return;e.preventDefault();
  });
  function rayHitsDoor(origin:THREE.Vector3,direction:THREE.Vector3,target:THREE.Group){
   target.updateMatrixWorld(true);const inv=target.matrixWorld.clone().invert();
   const o=origin.clone().applyMatrix4(inv),d=direction.clone().transformDirection(inv);if(Math.abs(d.z)<1e-5)return false;
   const t=-o.z/d.z;o.addScaledVector(d,t);return t>0&&Math.abs(o.x)<.56&&o.y>0&&o.y<2.12;
  }
  canvas.addEventListener("pointerup",e=>{
   if(renderer.xr.isPresenting||!room.placed||screenPhase!=="door"||!flatActive)return;
   const rect=canvas.getBoundingClientRect(),pointer=new THREE.Vector2((e.clientX-rect.left)/rect.width*2-1,-((e.clientY-rect.top)/rect.height)*2+1);
   const ray=new THREE.Raycaster();ray.setFromCamera(pointer,camera);if(rayHitsDoor(ray.ray.origin,ray.ray.direction,room.door))openScreenDoor();
  });
  window.addEventListener("garden:door-placed",event=>{
   const {mode,door}=(event as CustomEvent<{mode:"screen"|"ar",door:THREE.Group}>).detail;
   if(mode==="screen"&&door===room.door)screenPortal.appear("screen");else if(mode==="ar"&&door===placementAR.door)arPortal.appear("ar");
  });
  stage("gpu");
  // Upload the small approved texture set before the prologue finishes.
  const textures=new Set<THREE.Texture>();
  for(const m of garden.materials)for(const u of Object.values(m.uniforms))if(u.value instanceof THREE.Texture)textures.add(u.value);
  for(const t of textures)renderer.initTexture(t);
  await avatar.prewarm(renderer,camera);
  await screenPortal.prepare(renderer,camera);await arPortal.prepare(renderer,camera);
  await renderer.compileAsync(room.scene,camera);await renderer.compileAsync(xrScene,xrCamera);
  ktx2.dispose();drawPreview();stage("ready");
  window.addEventListener("resize",()=>{
   if(renderer.xr.isPresenting)return;camera.aspect=innerWidth/innerHeight;if(screenPhase==="inside")camera.fov=gardenFov();camera.updateProjectionMatrix();
   renderer.setPixelRatio(devicePixelRatio||1);renderer.setSize(innerWidth,innerHeight,false);drawPreview();
  });
  async function enterAR(overlay:HTMLElement){
   if(!navigator.xr)throw Error("WebXR is unavailable on this device.");
   const granted=await navigator.xr.requestSession("immersive-ar",{requiredFeatures:["hit-test"],optionalFeatures:xrEstimate?["dom-overlay","local-floor","light-estimation"]:["dom-overlay","local-floor"],domOverlay:{root:overlay}});
   try{
    pauseFlat();arPortal.close();let localFloor=false;
    try{await granted.requestReferenceSpace("local-floor");localFloor=true;}catch{}
    await placementAR.init(granted,localFloor);renderer.xr.enabled=true;renderer.xr.setReferenceSpaceType(localFloor?"local-floor":"local");
    let native=1;try{native=XRWebGLLayer.getNativeFramebufferScaleFactor(granted)||1;}catch{}
    renderer.xr.setFramebufferScaleFactor(native);renderer.setClearColor(0x000000,0);await renderer.xr.setSession(granted);session=granted;lastXR=0;
    if(xrEstimate)void arLighting.start(granted);
    if(debugEnabled){overlay.append(debug);demo.hidden=true;resetMetrics();}
    const select=(event:XRInputSourceEvent)=>{
     if(session!==granted)return;if(!placementAR.isPlaced){placementAR.place();return;}
     const ref=renderer.xr.getReferenceSpace();if(!ref)return;const pose=event.frame.getPose(event.inputSource.targetRaySpace,ref);if(!pose)return;
     const {position,orientation}=pose.transform,origin=new THREE.Vector3(position.x,position.y,position.z);
     const direction=new THREE.Vector3(0,0,-1).applyQuaternion(new THREE.Quaternion(orientation.x,orientation.y,orientation.z,orientation.w));
     if(rayHitsDoor(origin,direction,placementAR.door))arPortal.open();
    };
    granted.addEventListener("select",select);
    renderer.setAnimationLoop((time,frame)=>{
     const began=debugEnabled?performance.now():0;
     const dt=lastXR?Math.min(.1,Math.max(0,(time-lastXR)/1000)):0;lastXR=time;
     const light=arLighting.update(time,dt,frame);if(debugEnabled)renderer.info.reset();
     placementAR.update(frame,renderer.xr.getReferenceSpace());
     // One rendering pass after placement, just as in the validated WebXR lab.
     if(placementAR.isPlaced)arPortal.render(renderer,xrCamera,time,light,!reduced.matches,true);else renderer.render(xrScene,xrCamera);
     if(debugEnabled)lastSubmit=performance.now()-began;
     metrics(time,arPortal);
    });
    granted.addEventListener("end",()=>{
     granted.removeEventListener("select",select);arPortal.close();arLighting.stop();placementAR.dispose();session=null;
     renderer.setAnimationLoop(null);renderer.xr.enabled=false;renderer.setClearColor(0x27241f,1);
     renderer.setPixelRatio(devicePixelRatio||1);renderer.setSize(innerWidth,innerHeight,false);
     if(debugEnabled){document.body.append(debug);demo.hidden=false;resetMetrics();}
     window.dispatchEvent(new Event("garden:ar-ended"));
    },{once:true});
    window.dispatchEvent(new CustomEvent("garden:ar-ready",{detail:{renderer,scene:xrScene,camera:xrCamera,session:granted,placement:placementAR}}));
    return {hasOverlay:!!granted.domOverlayState,localFloor};
   }catch(error){arLighting.stop();placementAR.dispose();await granted.end().catch(()=>{});renderer.xr.enabled=false;renderer.setClearColor(0x27241f,1);throw error;}
  }
  const api={renderer,scene:room.scene,camera,drawPreview,
   startScreenPlacement:startScreen,suspendScreenPlacement:pauseFlat,placeScreenDoor:room.place,resetScreenDoor:startScreen,openScreenDoor,exitScreenTour:startScreen,
   enterAR,activateARPlacement:placementAR.activate,placeARDoor:placementAR.place,openARDoor:arPortal.open,
   resetARDoor:()=>{arPortal.close();placementAR.reset();placementAR.activate();},exitAR:()=>session?.end(),
   get diagnostics(){return {phase:screenPhase,bytes:byteCount,screen:screenPortal.diagnostics,ar:arPortal.diagnostics,frame:avatar.frame,writingDuration:avatar.writingDuration,triangles:renderer.info.render.triangles,calls:renderer.info.render.calls,fps,profile,xrEstimate,xrAvatar,batchedWriting:avatar.batchedWriting,frameTimes:{median,p95,worst,late,cpuMs}};}
  };
  if(debugEnabled)Object.assign(window,{gardenFinal:api});
  return api;
 }catch(error){controller.abort();ktx2.dispose();renderer.dispose();throw error;}
}
export type GardenScene=Awaited<ReturnType<typeof createScene>>;
