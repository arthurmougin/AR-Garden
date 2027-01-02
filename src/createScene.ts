import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { KTX2Loader } from "three/addons/loaders/KTX2Loader.js";
import {initRenderer} from "./initRenderer";
import {makePlacementRoom,makeARPlacement,makeDoorHint,DOOR} from "./placement";
import {XRTrackingRecovery,XRPostOpenPose,shouldMonitorGardenTracking,TRACKING_LOSS_GRACE_MS,type TrackingState} from "./xrTrackingRecovery";
import * as soundPreview from "./sound/sound-preview.js";
import {captureScreen,captureARFrame} from "./shareCapture";
import {XRShareFocus} from "./xrShareFocus";
import {XRPortalCompositor} from "./xrPortalCompositor";
import {makeFinalPortal} from "./portal";
import {makeHybridGarden} from "./hybridGarden";
import {loadAvatar} from "./avatar";
import {RoomLighting} from "./roomLighting";
import {GpuPacing} from "./gpuPacing";
import {XRPacing} from "./xrPacing";
import {FlatPose} from "./flatPose";
import {P,assetURL,downloadFinal,getBuffer,type LoadUpdate} from "./finalAssets";
export type {LoadUpdate} from "./finalAssets";

export async function createScene(onProgress:(progress:LoadUpdate)=>void){
 const renderer=initRenderer(),controller=new AbortController();
 const query=new URLSearchParams(location.search);
 const iosTest=location.pathname.endsWith("/ios-door.html")?"door":location.pathname.endsWith("/ios-garden.html")?"garden":null;
 // Named entry points avoid App Clip launchers discarding nested query parameters.
 const diagnostic=query.has("diagnostic"),debugEnabled=query.has("debug")||diagnostic||!!iosTest;
 if(iosTest)query.set("profile","baseline");
 const offscreenTest=iosTest==="garden"&&!query.has("direct");
 const iosCompositor=offscreenTest?new XRPortalCompositor(renderer):null;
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
  const screenPortal=makeFinalPortal(room.door,garden,avatar),arPortal=makeFinalPortal(placementAR.door,garden,avatar,xrAvatar,xrEstimate,.65,"ar");
  const screenLighting=new RoomLighting(),arLighting=new RoomLighting();
  const gpu=new GpuPacing(renderer.getContext() as WebGL2RenderingContext,debugEnabled&&query.has("gpu"));
  let xrView:"garden"|"door"|"camera"=iosTest??"garden";
  let frontOrder=query.get("order")!=="legacy",xrWind=query.get("wind")!=="off";
 const pacing=new XRPacing();
 let lightPolicy:"adaptive"|"live"|"slow"=query.get("light")==="live"?"live":query.get("light")==="slow"?"slow":"adaptive";
 let lightHz=xrEstimate?5:0;
 garden.setDoorSpillEnabled(query.get("spill")!=="off");
 function lightInterval(){return lightPolicy==="slow"||(lightPolicy==="adaptive"&&pacing.state.slow)?1000:200;}
  function applyOrder(){
   garden.setFrontOrder(frontOrder);avatar.setFrontOrder(frontOrder);
   screenPortal.setFrontOrder(frontOrder);arPortal.setFrontOrder(frontOrder);
  }
  applyOrder();
  const reduced=matchMedia("(prefers-reduced-motion: reduce)");
  const canvas=renderer.domElement;
  let session:XRSession|null=null;
  const shareFocus=new XRShareFocus();
  function setShareFocus(active:boolean){if(!session)return;if(active)shareFocus.begin();else shareFocus.finish(performance.now(),session.visibilityState);}
  let pendingPhoto:{resolve:(blob:Blob|null)=>void;timer:number}|null=null;
  function cancelPhoto(){if(pendingPhoto){clearTimeout(pendingPhoto.timer);pendingPhoto.resolve(null);pendingPhoto=null;}}
  function captureShareImage():Promise<Blob|null>{
   if(!session){drawPreview();return captureScreen(canvas,pose.posture==="upright"?camera.matrixWorld.elements:undefined);}
   if(pendingPhoto||tracking.paused)return Promise.resolve(null);
   return new Promise(resolve=>{
    const timer=window.setTimeout(cancelPhoto,1200);
    pendingPhoto={resolve,timer};
   });
  }
  function captureRequestedPhoto(frame:XRFrame|undefined){
   if(!pendingPhoto||!frame||tracking.paused)return;
   const reference=renderer.xr.getReferenceSpace();
   if(!reference)return;
   const request=pendingPhoto;pendingPhoto=null;clearTimeout(request.timer);
   const placed=placementAR.isPlaced;
   try{void captureARFrame(renderer,frame,reference,placed?arPortal.scene:xrScene,placed).then(request.resolve,()=>request.resolve(null));}
   catch(error){console.warn("Share snapshot",error);request.resolve(null);}
  }
  // This recovery layer is deliberately separate from placement/hit testing.
  // It is armed only once the already placed door finishes opening.
  const tracking=new XRTrackingRecovery(),poseQuality=new XRPostOpenPose(),recoveryScene=new THREE.Scene(),recoveryMarker=makeDoorHint();
  recoveryMarker.visible=false;recoveryScene.add(recoveryMarker);
  const localDoorBounds=new THREE.Box3(new THREE.Vector3(-DOOR.frameWidth/2,0,-.045),new THREE.Vector3(DOOR.frameWidth/2,DOOR.frameHeight,.045));
  const doorBounds=new THREE.Box3(),recoveryFrustum=new THREE.Frustum(),recoveryProjection=new THREE.Matrix4(),recoveryView=new THREE.Matrix4();
  let publishedTracking:TrackingState="tracking",publishedHint=-1,recoveryReference:XRReferenceSpace|null=null,anchorValid=true,referenceReset=false,hiddenTrackingTimer=0;
  const monitorGarden=()=>shouldMonitorGardenTracking(placementAR.isPlaced,arPortal.isOpen);
  function publishTracking(state:TrackingState,hint:number){
   if(state===publishedTracking&&(state==="tracking"||hint===publishedHint))return;
   publishedTracking=state;publishedHint=hint;
   soundPreview.setTrackingPaused(state!=="tracking");
   window.dispatchEvent(new CustomEvent("garden:ar-tracking",{detail:{state,hint,placed:placementAR.isPlaced}}));
  }
  function onOpenReferenceReset(event:XRReferenceSpaceEvent){
   if(!monitorGarden())return;
   referenceReset=true;
   // The original placement code already handles a supplied rebase transform.
   // Without one there is no trustworthy original doorway location.
   if(!event.transform)anchorValid=false;
  }
  function resetGardenTracking(){
   clearTimeout(hiddenTrackingTimer);hiddenTrackingTimer=0;
   recoveryReference?.removeEventListener("reset",onOpenReferenceReset);
   recoveryReference=null;anchorValid=true;referenceReset=false;poseQuality.reset();tracking.reset();recoveryMarker.visible=false;
   publishTracking("tracking",0);
  }
  function doorInView(pose:XRViewerPose){
   placementAR.door.updateWorldMatrix(true,false);
   doorBounds.copy(localDoorBounds).applyMatrix4(placementAR.door.matrixWorld);
   return pose.views.some(view=>{
    recoveryProjection.fromArray(view.projectionMatrix);
    recoveryView.fromArray(view.transform.inverse.matrix);
    recoveryFrustum.setFromProjectionMatrix(recoveryProjection.multiply(recoveryView));
    return recoveryFrustum.intersectsBox(doorBounds);
   });
  }
  type ScreenTourPhase="door"|"approach"|"inside";
  let screenPhase:ScreenTourPhase="door",flatActive=false,raf=0,approachStart=0,lastScreen=0,lastXR=0,pausedAt=0;
  const approachFrom=new THREE.Vector3(),approachTo=new THREE.Vector3(),approachQuaternion=new THREE.Quaternion();
  const baseQuaternion=new THREE.Quaternion(),approachFromQuaternion=new THREE.Quaternion();
  const orbitPoint=new THREE.Vector3();
  const thresholdOffset=.065,orbitRadius=.25;
  const lookQuaternion=new THREE.Quaternion(),lookEuler=new THREE.Euler();
  const pose=new FlatPose();
  type MotionStatus="off"|"waiting"|"active"|"denied"|"unavailable";
  let motionStatus:MotionStatus="off",motionListening=false,motionRequest=0,motionTimer=0;
  let touchYaw=0,touchPitch=0,touchRoll=0,cameraYaw=0,cameraPitch=0,cameraRoll=0;
  const drag={active:false,id:-1,x:0,y:0,startX:0,startY:0,moved:false};
  const debug=document.createElement("aside");debug.className="final-debug";debug.hidden=!debugEnabled;
  const debugText=document.createElement("pre");debug.append(debugText);
  let diagnosticError="";
  if(iosTest){
   const report=(message:string)=>{diagnosticError=message.slice(0,200);debugText.textContent+="\n"+diagnosticError;};
   canvas.addEventListener("webglcontextlost",()=>report("WEBGL CONTEXT LOST"));
   canvas.addEventListener("webglcontextrestored",()=>report("WEBGL CONTEXT RESTORED"));
   window.addEventListener("error",event=>report("ERROR: "+event.message));
  }
  const demo=document.createElement("select");demo.setAttribute("aria-label","Lighting simulation");
  for(const [value,title] of [["","Default room light"],["warm","Warm room light"],["cool","Cool room light"],["dim","Dim room light"]]){
   const o=document.createElement("option");o.value=value;o.textContent=title;demo.append(o);
  }
  demo.onchange=()=>{screenLighting.setDemo((demo.value||null) as "warm"|"cool"|"dim"|null);drawPreview();};debug.append(demo);
  const controls=document.createElement("div");controls.className="perf-controls";controls.hidden=true;
  function selector(label:string,items:[string,string][],value:string,change:(v:string)=>void){
   const select=document.createElement("select");select.setAttribute("aria-label",label);
   for(const [v,title] of items){const option=document.createElement("option");option.value=v;option.textContent=title;select.append(option);}
   select.value=value;select.onchange=()=>{change(select.value);resetMetrics();};
   controls.append(select);return select;
  }
  const viewSelect=selector("XR render test",[["garden","Garden + door"],["door","Door only"],["camera","Camera only"]],xrView,v=>{xrView=v as typeof xrView;});
  selector("Draw order",[["legacy","Original order"],["front","Near surfaces first"]],frontOrder?"front":"legacy",v=>{frontOrder=v==="front";applyOrder();});
  selector("Wind",[["on","Wind on"],["off","Wind off"]],xrWind?"on":"off",v=>{xrWind=v==="on";});
  selector("Light sampling",[["adaptive","Adaptive lighting (5/1 Hz)"],["live","Live lighting (5 Hz)"],["slow","Slow lighting (1 Hz)"]],lightPolicy,v=>{lightPolicy=v as typeof lightPolicy;});
  selector("Door spill",[["on","Door light on"],["off","Door light off"]],query.get("spill")==="off"?"off":"on",v=>{garden.setDoorSpillEnabled(v==="on");});
  debug.append(controls);
  if(debugEnabled){document.body.append(debug);renderer.info.autoReset=false;}
  // XR animation timestamp and callback wall clock can differ substantially.
  // Collect both without per-frame allocation or forcing GPU synchronization.
  const intervals=new Float64Array(240),wallIntervals=new Float64Array(240);
  let frameCount=0,fps=0,lastStats=0,previousFrame=0,previousWall=0,submitTotal=0,intervalCount=0,wallCount=0;
  let p95=0,worst=0,median=0,late=0,cpuMs=0,lastSubmit=0,wallP95=0,wallMedian=0,wallWorst=0;
  let previousCallback=0;
  function resetMetrics(){frameCount=0;lastStats=0;previousFrame=0;previousWall=0;submitTotal=0;intervalCount=0;wallCount=0;fps=0;p95=worst=median=late=cpuMs=wallP95=wallMedian=wallWorst=0;gpu.reset();}
  function metrics(now:number,portal:typeof screenPortal){
   if(!debugEnabled)return;
   const callback=previousCallback||performance.now();
   if(!lastStats){lastStats=previousWall=callback;previousFrame=now;return;}
   const interval=now-previousFrame,wallInterval=callback-previousWall;previousFrame=now;previousWall=callback;
   if(!session&&interval>300){resetMetrics();lastStats=previousWall=callback;previousFrame=now;debugText.textContent="SCREEN | idle (on demand)";return;}
   if(interval>0&&intervalCount<intervals.length)intervals[intervalCount++]=interval;
   if(wallInterval>0&&wallCount<wallIntervals.length)wallIntervals[wallCount++]=wallInterval;
   frameCount++;submitTotal+=lastSubmit;
   if(callback-lastStats<1000)return;
   fps=1000*frameCount/(callback-lastStats);cpuMs=submitTotal/Math.max(1,frameCount);
   const sorted=intervals.slice(0,intervalCount).sort(),wall=wallIntervals.slice(0,wallCount).sort();
   median=sorted[Math.floor((sorted.length-1)*.5)]??0;
   p95=sorted[Math.floor((sorted.length-1)*.95)]??0;
   worst=sorted[sorted.length-1]??0;late=0;for(const ms of sorted)if(ms>median*1.5)late++;
   wallMedian=wall[Math.floor((wall.length-1)*.5)]??0;wallP95=wall[Math.floor((wall.length-1)*.95)]??0;wallWorst=wall[wall.length-1]??0;
   lastStats=callback;frameCount=0;submitTotal=0;intervalCount=0;wallCount=0;
   const d=portal.diagnostics,layer=renderer.xr.getBaseLayer() as unknown as {framebufferWidth?:number;framebufferHeight?:number;textureWidth?:number;textureHeight?:number}|null;
   const w=session?layer?.framebufferWidth??layer?.textureWidth??0:canvas.width,h=session?layer?.framebufferHeight??layer?.textureHeight??0:canvas.height;
   const g=gpu.stats;
   debugText.textContent=(session?"XR "+profile+" | "+xrView:"SCREEN")+" | "+fps.toFixed(0)+" callbacks/s\n"+renderer.info.render.calls+" calls | "+Math.round(renderer.info.render.triangles/1000)+"k tris | "+w+"x"+h+"\nXR dt p50 "+median.toFixed(1)+" p95 "+p95.toFixed(1)+" max "+worst.toFixed(1)+"ms\nwall p50 "+wallMedian.toFixed(1)+" p95 "+wallP95.toFixed(1)+" max "+wallWorst.toFixed(1)+"ms\nCPU "+cpuMs.toFixed(1)+"ms | late "+late+" | "+d.lightingMode+(session?" | "+lightHz+"Hz"+(pacing.state.slow?(xrEstimate?" | sustained slow / no-estimation may help":" | sustained slow"):""):"")+(query.has("gpu")?"\nGPU "+(g.available?(g.samples?g.median.toFixed(1)+"/"+g.p95.toFixed(1)+"ms (p50/p95), n="+g.samples:"sampling..."):"n/a"):"");
   if(session){
    const floor=placementAR.diagnostics;
    debugText.textContent+="\nFloor "+(floor.height===null?"scanning":floor.height.toFixed(2)+"m")+
     (floor.target!==null&&floor.height!==null&&Math.abs(floor.target-floor.height)>.02?" -> "+floor.target.toFixed(2)+"m":"")+
     " | "+(floor.confirmed?"confirmed":floor.source??"no estimate");
    if(iosTest){
     const gl=renderer.getContext();
     debugText.textContent+="\nFIXED TEST: "+(offscreenTest?"OFFSCREEN":iosTest.toUpperCase())+" | stencil "+gl.getParameter(gl.STENCIL_BITS)+"b"+
       (iosCompositor?" (offscreen "+iosCompositor.stats.stencilBits+"b "+iosCompositor.stats.width+"x"+iosCompositor.stats.height+")":"")+
       "\n"+(portal.isOpening?"OPENING":portal.isOpen?"OPEN":"CLOSED")+" / "+tracking.state+
       " | XR "+session.visibilityState+" | "+(gl.isContextLost()?"CONTEXT LOST":"GL OK")+
       (diagnosticError?"\n"+diagnosticError:"");
    }
   }
  }
  // Keep the rectilinear projection comfortable in portrait and landscape.
  // Prior 112-degree vertical cap caused exaggerated stretching near edges.
  // Preserve the 58-degree horizontal target where possible, but cap the
  // vertical and horizontal angles. AR keeps the device's real projection.
  const verticalForHorizontal=(degrees:number)=>THREE.MathUtils.radToDeg(2*Math.atan(Math.tan(THREE.MathUtils.degToRad(degrees/2))/camera.aspect));
  const gardenFov=()=>Math.min(80,verticalForHorizontal(86),Math.max(50,verticalForHorizontal(58)));
  function queue(){if(!raf&&flatActive&&!renderer.xr.isPresenting)raf=requestAnimationFrame(t=>{raf=0;drawPreview(t);});}
  function pauseFlat(){if(flatActive)pausedAt=performance.now();flatActive=false;if(raf){cancelAnimationFrame(raf);raf=0;}room.suspend();}
  function limits(){
   const tanV=Math.tan(THREE.MathUtils.degToRad(camera.fov/2)),tanH=tanV*camera.aspect;
   // A rolled portrait viewport can expose a wider horizontal slice.
   const halfH=Math.atan(Math.abs(Math.cos(cameraRoll))*tanH+Math.abs(Math.sin(cameraRoll))*tanV);
   return {yaw:screenPhase==="door"?1.03:Math.max(.15,Math.PI/2-halfH-.045),pitch:screenPhase==="door"?.90:Math.PI/2-.15};
  }
  function applyScreenLook(){
   cameraRoll=pose.posture==="pending"?touchRoll:pose.roll;
   const bounds=limits();
   cameraYaw=THREE.MathUtils.clamp(touchYaw+pose.yaw,-bounds.yaw,bounds.yaw);
   cameraPitch=THREE.MathUtils.clamp(touchPitch+pose.pitch,-bounds.pitch,bounds.pitch);
   lookEuler.set(cameraPitch,cameraYaw,cameraRoll,"YXZ");
   camera.quaternion.copy(baseQuaternion).multiply(lookQuaternion.setFromEuler(lookEuler));
  }
  // The camera follows a shallow viewing arc outside the frame, never crosses
  // the aperture, and looks diagonally through it instead of walking inside.
  function updateThresholdOrbit(weight=1){
   const yaw=cameraYaw,pitch=cameraPitch;
   orbitPoint.set(orbitRadius*Math.sin(yaw),1.58-.08*Math.sin(pitch),
    screenPortal.stats.aperture.z+thresholdOffset+.24*(1-Math.cos(yaw)));
   room.door.localToWorld(orbitPoint);
   camera.position.lerp(orbitPoint,weight);
  }
  const apertureInverse=new THREE.Matrix4(),apertureOrigin=new THREE.Vector3(),apertureRay=new THREE.Vector3();
  // Avoid drawing the virtual room under an entirely covered viewport. The
  // conservative four-corner test retains the room as soon as the frame edge
  // can enter view, with the same native-resolution stencil in either case.
  function apertureCoversScreen(){
   if(!screenPortal.isOpen)return false;
   camera.updateWorldMatrix(true,false);room.door.updateWorldMatrix(true,false);
   apertureInverse.copy(room.door.matrixWorld).invert();
   apertureOrigin.copy(camera.position).applyMatrix4(apertureInverse);
   const a=screenPortal.stats.aperture;
   for(let y=-1;y<=1;y+=2)for(let x=-1;x<=1;x+=2){
    apertureRay.set(x,y,-1).unproject(camera).applyMatrix4(apertureInverse).sub(apertureOrigin);
    if(apertureRay.z>=0)return false;
    const t=(a.z-apertureOrigin.z)/apertureRay.z;
    if(t<1.01)return false;
    apertureRay.multiplyScalar(t).add(apertureOrigin);
    if(apertureRay.x<a.left+.005||apertureRay.x>a.right-.005||apertureRay.y<a.bottom+.07||apertureRay.y>a.top-.005)return false;
   }
   return true;
  }
  function drawScreenPortal(time:number,light:ReturnType<RoomLighting["update"]>){
   const full=apertureCoversScreen();
   if(!full)room.draw();
   screenPortal.render(renderer,camera,time,light,!reduced.matches,full);
  }
  function emitMotion(status:MotionStatus){
   if(motionStatus===status)return;
   motionStatus=status;
   window.dispatchEvent(new CustomEvent("garden:motion-status",{detail:{status,posture:pose.posture}}));
  }
  function orientation(event:DeviceOrientationEvent){
   if(!motionListening||!flatActive||renderer.xr.isPresenting)return;
   const angle=window.screen.orientation?.angle??(window as Window&{orientation?:number}).orientation??0;
   const changed=pose.sample(event.alpha,event.beta,event.gamma,angle);
   if(pose.posture!=="pending"){clearTimeout(motionTimer);emitMotion("active");}
   if(changed)queue();
  }
  async function enableMotion(permissionGranted=false){
   if(motionListening&&motionStatus==="active")return true;
   const ctor=window.DeviceOrientationEvent as (typeof DeviceOrientationEvent&{requestPermission?:()=>Promise<string>})|undefined;
   if(!ctor){emitMotion("unavailable");return false;}
   const token=++motionRequest;
   try{
    // Called directly from the Wake / Motion button gesture for iOS permission.
    if(!permissionGranted&&ctor.requestPermission&&await ctor.requestPermission()!=="granted"){
     if(token===motionRequest)emitMotion("denied");return false;
    }
    if(token!==motionRequest)return false;
    // Maintain the touch view when enabling the sensor. An upright device
    // uses gravity for pitch; a reclined first sample starts at zero pitch.
    pose.reset();motionListening=true;window.addEventListener("deviceorientation",orientation);
    waitForMotion();
    return true;
   }catch{if(token===motionRequest)emitMotion("denied");return false;}
  }
  function disableMotion(){
   motionRequest++;motionListening=false;clearTimeout(motionTimer);window.removeEventListener("deviceorientation",orientation);
   touchYaw=cameraYaw;touchPitch=cameraPitch;touchRoll=cameraRoll;pose.reset();emitMotion("off");queue();
  }
  function waitForMotion(){
   emitMotion("waiting");clearTimeout(motionTimer);
   motionTimer=window.setTimeout(()=>{if(motionStatus==="waiting")emitMotion("unavailable");},3000);
  }
  function recenterScreen(){
   touchYaw=touchPitch=touchRoll=0;pose.reset();if(motionListening)waitForMotion();queue();
  }
  function drawPreview(time=performance.now()){
   if(renderer.xr.isPresenting)return;
   const began=debugEnabled?performance.now():0;if(debugEnabled)previousCallback=began;
   const dt=lastScreen?Math.max(0,Math.min(.1,(time-lastScreen)/1000)):0;lastScreen=time;
   const light=screenLighting.update(time,dt);
   if(debugEnabled)renderer.info.reset();
   gpu.begin();
   if(screenPhase==="door"){
    if(flatActive)applyScreenLook();
    drawScreenPortal(time,light);
    if(screenPortal.isOpening||screenPortal.isAppearing){gpu.end();if(debugEnabled)lastSubmit=performance.now()-began;metrics(time,screenPortal);queue();return;}
    if(screenPortal.isOpen){
      screenPhase="approach";approachStart=time;approachFrom.copy(camera.position);
      room.door.updateWorldMatrix(true,false);
      // Stop 6.5 cm outside the actual aperture (10 cm farther back).
      approachTo.copy(room.door.localToWorld(new THREE.Vector3(0,1.58,screenPortal.stats.aperture.z+thresholdOffset)));
      approachFromQuaternion.copy(baseQuaternion);room.door.getWorldQuaternion(approachQuaternion);window.dispatchEvent(new Event("garden:screen-approaching"));queue();
    }else if(demo.value&&flatActive){queue();}
   }else if(screenPhase==="approach"){
    const duration=reduced.matches?0:2800,t=duration?THREE.MathUtils.clamp((time-approachStart)/duration,0,1):1,eased=t*t*(3-2*t);
    camera.position.copy(approachFrom).lerp(approachTo,eased);
    baseQuaternion.slerpQuaternions(approachFromQuaternion,approachQuaternion,eased);
    // Ease the field of view during the approach, never snap it at the end.
    const expanded=THREE.MathUtils.smoothstep(t,.25,.98);
    camera.fov=THREE.MathUtils.lerp(43,gardenFov(),expanded);camera.updateProjectionMatrix();
    applyScreenLook();
    updateThresholdOrbit(eased);
    drawScreenPortal(time,light);
    if(t>=1){screenPhase="inside";window.dispatchEvent(new Event("garden:screen-exploring"));}
    queue();
   }else{
    applyScreenLook();updateThresholdOrbit();drawScreenPortal(time,light);queue();
   }
   gpu.end();if(debugEnabled)lastSubmit=performance.now()-began;
   metrics(time,screenPortal);
  }
  function resetScreenCamera(){
   if(debugEnabled)resetMetrics();
   drag.active=false;screenPhase="door";camera.position.set(0,1.47,4.5);camera.lookAt(0,1.47,0);camera.fov=43;camera.updateProjectionMatrix();
   baseQuaternion.copy(camera.quaternion);recenterScreen();cameraYaw=cameraPitch=cameraRoll=0;window.dispatchEvent(new Event("garden:screen-tour-ended"));
  }
  function startScreen(autoPlace=true){pauseFlat();pausedAt=0;flatActive=true;lastScreen=0;resetScreenCamera();screenPortal.close();room.reset();if(autoPlace)room.place();drawPreview();}
  function resumeScreen(){if(pausedAt&&screenPhase==="approach")approachStart+=performance.now()-pausedAt;pausedAt=0;flatActive=true;lastScreen=0;room.resume();drawPreview();queue();}
  function openScreenDoor(){if(screenPhase!=="door")return false;const started=screenPortal.open();if(started)drawPreview();return started;}
  function turnCamera(dx:number,dy:number){
   const bounds=limits();
   touchYaw=THREE.MathUtils.clamp(cameraYaw-dx*.0032,-bounds.yaw,bounds.yaw)-pose.yaw;
   touchPitch=THREE.MathUtils.clamp(cameraPitch-dy*.0032,-bounds.pitch,bounds.pitch)-pose.pitch;
   applyScreenLook();queue();
  }
  canvas.addEventListener("pointerdown",e=>{
   if(!flatActive||renderer.xr.isPresenting||!e.isPrimary||(e.pointerType==="mouse"&&e.button!==0))return;
   drag.active=true;drag.id=e.pointerId;drag.x=drag.startX=e.clientX;drag.y=drag.startY=e.clientY;drag.moved=false;
   canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener("pointermove",e=>{
   if(!drag.active||drag.id!==e.pointerId||!flatActive||renderer.xr.isPresenting)return;
   if(!drag.moved&&Math.hypot(e.clientX-drag.startX,e.clientY-drag.startY)<7)return;
   drag.moved=true;
   const dx=e.clientX-drag.x,dy=e.clientY-drag.y;drag.x=e.clientX;drag.y=e.clientY;turnCamera(-dx,-dy);
  });
  const finishDrag=(e:PointerEvent)=>{
   if(drag.id!==e.pointerId)return;drag.active=false;drag.id=-1;
   if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);
  };
  canvas.addEventListener("pointercancel",finishDrag);
  canvas.addEventListener("lostpointercapture",()=>{drag.active=false;drag.id=-1;});
  window.addEventListener("keydown",e=>{
   if(!flatActive||renderer.xr.isPresenting||e.altKey||e.ctrlKey||e.metaKey||e.target instanceof HTMLButtonElement||e.target instanceof HTMLSelectElement)return;
   if(e.key==="ArrowLeft")turnCamera(-24,0);else if(e.key==="ArrowRight")turnCamera(24,0);else if(e.key==="ArrowUp")turnCamera(0,-24);else if(e.key==="ArrowDown")turnCamera(0,24);else return;e.preventDefault();
  });
  function rayHitsDoor(origin:THREE.Vector3,direction:THREE.Vector3,target:THREE.Group){
   target.updateMatrixWorld(true);const inv=target.matrixWorld.clone().invert();
   const o=origin.clone().applyMatrix4(inv),d=direction.clone().transformDirection(inv);if(Math.abs(d.z)<1e-5)return false;
   const t=-o.z/d.z;o.addScaledVector(d,t);return t>0&&Math.abs(o.x)<.56&&o.y>0&&o.y<2.12;
  }
  canvas.addEventListener("pointerup",e=>{
   if(drag.id!==e.pointerId)return;
   const tap=!drag.moved&&Math.hypot(e.clientX-drag.startX,e.clientY-drag.startY)<7;
   finishDrag(e);
   if(!tap||renderer.xr.isPresenting||screenPhase!=="door"||!flatActive)return;
   if(!room.placed){room.place();drawPreview();return;}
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
  function tapAR(x:number,y:number){
   if(!session)return false;
   if(!placementAR.isPlaced)return placementAR.place();
   const view=renderer.xr.getCamera().cameras[0];if(!view)return false;
   const ray=new THREE.Raycaster();ray.setFromCamera(new THREE.Vector2(x,y),view);
   return rayHitsDoor(ray.ray.origin,ray.ray.direction,placementAR.door)&&arPortal.open();
  }
  function renderARPortal(frame:XRFrame|undefined,reference:XRReferenceSpace|null,time:number,light:ReturnType<RoomLighting["update"]>){
   const wind=xrWind&&!reduced.matches;
   if(iosCompositor&&xrView==="garden"&&frame&&reference&&(arPortal.isOpening||arPortal.isOpen)){
    if(iosCompositor.render(frame,reference,xrCamera,viewCamera=>arPortal.render(renderer,viewCamera,time,light,wind,true,xrView)))return;
   }
   arPortal.render(renderer,xrCamera,time,light,wind,true,xrView);
  }
  async function enterAR(overlay:HTMLElement){
   if(!navigator.xr)throw Error("WebXR is unavailable on this device.");
   const granted=await navigator.xr.requestSession("immersive-ar",{requiredFeatures:["hit-test"],optionalFeatures:xrEstimate?["dom-overlay","local-floor","light-estimation","camera-access"]:["dom-overlay","local-floor","camera-access"],domOverlay:{root:overlay}});
   try{
    pauseFlat();let localFloor=false;
    try{await granted.requestReferenceSpace("local-floor");localFloor=true;}catch{}
    await placementAR.init(granted,localFloor);renderer.xr.enabled=true;renderer.xr.setReferenceSpaceType(localFloor?"local-floor":"local");
    let native=1;try{native=XRWebGLLayer.getNativeFramebufferScaleFactor(granted)||1;}catch{}
    renderer.xr.setFramebufferScaleFactor(native);renderer.setClearColor(0x000000,0);await renderer.xr.setSession(granted);arPortal.close();session=granted;lastXR=0;pacing.reset();shareFocus.reset();resetGardenTracking();
    if(xrEstimate)void arLighting.start(granted);
    if(debugEnabled){overlay.append(debug);demo.hidden=true;controls.hidden=!diagnostic;xrView=iosTest??"garden";viewSelect.value=xrView;resetMetrics();}
    const select=(event:XRInputSourceEvent)=>{
     if(session!==granted)return;if(!placementAR.isPlaced){placementAR.place();return;}
     const ref=renderer.xr.getReferenceSpace();if(!ref)return;const pose=event.frame.getPose(event.inputSource.targetRaySpace,ref);if(!pose)return;
     const {position,orientation}=pose.transform,origin=new THREE.Vector3(position.x,position.y,position.z);
     const direction=new THREE.Vector3(0,0,-1).applyQuaternion(new THREE.Quaternion(orientation.x,orientation.y,orientation.z,orientation.w));
     if(rayHitsDoor(origin,direction,placementAR.door))arPortal.open();
    };
    granted.addEventListener("select",select);
    const sessionUnavailable=()=>granted.visibilityState==="hidden"||granted.visibilityState==="visible-blurred";
    const visibilityChanged=()=>{
     clearTimeout(hiddenTrackingTimer);hiddenTrackingTimer=0;
     shareFocus.obscured(performance.now(),granted.visibilityState);
     if(monitorGarden()&&sessionUnavailable()&&!shareFocus.obscured(performance.now(),granted.visibilityState)){
      const result=tracking.update(performance.now(),false,true,false,anchorValid);
      publishTracking(result.state,result.hint);
      // A hidden session can stop delivering frames, so confirm sustained
      // loss on a timer as well. Cancellation before 500 ms is invisible.
      if(!tracking.paused)hiddenTrackingTimer=window.setTimeout(()=>{
       hiddenTrackingTimer=0;
       if(session===granted&&monitorGarden()&&sessionUnavailable()&&!shareFocus.obscured(performance.now(),granted.visibilityState)){
        const next=tracking.update(performance.now(),false,true,false,anchorValid);
        publishTracking(next.state,next.hint);
       }
      },TRACKING_LOSS_GRACE_MS);
     }
    };
    granted.addEventListener("visibilitychange",visibilityChanged);
    renderer.setAnimationLoop((time,frame)=>{
     const began=performance.now();if(debugEnabled)previousCallback=began;
     pacing.tick(began,(granted as XRSession&{frameRate?:number}).frameRate);
     const dt=lastXR?Math.min(.1,Math.max(0,(time-lastXR)/1000)):0;lastXR=time;
     const sampleInterval=lightInterval();lightHz=xrEstimate?1000/sampleInterval:0;
     const light=arLighting.update(time,dt,frame,sampleInterval);if(debugEnabled)renderer.info.reset();
     // Render the photo before the normal XR draw, leaving the headset framebuffer last.
     captureRequestedPhoto(frame);
     if(!monitorGarden()){
      // Original placement, door appearance and opening path, unchanged.
      // No tracking quality checks, recovery state, or extra pose requests here.
      placementAR.update(frame,renderer.xr.getReferenceSpace());
      gpu.begin();
      if(placementAR.isPlaced)renderARPortal(frame,renderer.xr.getReferenceSpace(),time,light);else renderer.render(xrScene,xrCamera);
     }else{
      const reference=renderer.xr.getReferenceSpace();
      if(reference&&reference!==recoveryReference){
       if(recoveryReference){recoveryReference.removeEventListener("reset",onOpenReferenceReset);anchorValid=false;referenceReset=true;}
       recoveryReference=reference;reference.addEventListener("reset",onOpenReferenceReset);
      }
      const pose=frame&&reference?frame.getViewerPose(reference):null;
      const shareObscured=shareFocus.obscured(performance.now(),granted.visibilityState);
      const usable=poseQuality.usable(pose,shareObscured?undefined:granted.visibilityState)&&!referenceReset;
      // Preserve the open garden while the native sheet owns focus. Never
      // ignore a real reference-space reset, invalid anchor, or visible pose loss.
      const keepDuringShare=shareObscured&&!referenceReset&&anchorValid&&!tracking.paused;
      referenceReset=false;
      const result=tracking.update(time,usable||keepDuringShare,true,!!pose&&usable&&tracking.paused&&doorInView(pose),anchorValid);
      publishTracking(result.state,result.hint);
      gpu.begin();
      if(tracking.paused){
       recoveryMarker.visible=usable&&anchorValid&&result.state==="searching";
       if(recoveryMarker.visible){recoveryMarker.position.copy(placementAR.door.position);recoveryMarker.quaternion.copy(placementAR.door.quaternion);}
       renderer.render(recoveryScene,xrCamera);
      }else{
       // In the grace period keep rendering the open portal with the
       // runtime's last usable view, without sampling unreliable floor hits.
       // The audio and animation clocks keep running, so short losses are silent.
       if(usable&&anchorValid)placementAR.update(frame,reference);
       renderARPortal(frame,reference,result.clock,light);
      }
     }
     gpu.end();if(debugEnabled)lastSubmit=performance.now()-began;
     metrics(time,arPortal);
    });
    granted.addEventListener("end",()=>{
     granted.removeEventListener("select",select);granted.removeEventListener("visibilitychange",visibilityChanged);cancelPhoto();iosCompositor?.release();arPortal.close();arLighting.stop();placementAR.dispose();session=null;shareFocus.reset();resetGardenTracking();
     renderer.setAnimationLoop(null);renderer.xr.enabled=false;renderer.setClearColor(0x27241f,1);
     renderer.setPixelRatio(devicePixelRatio||1);renderer.setSize(innerWidth,innerHeight,false);
     if(debugEnabled){document.body.append(debug);demo.hidden=false;controls.hidden=true;resetMetrics();}
     window.dispatchEvent(new Event("garden:ar-ended"));
    },{once:true});
    window.dispatchEvent(new CustomEvent("garden:ar-ready",{detail:{renderer,scene:xrScene,camera:xrCamera,session:granted,placement:placementAR}}));
    return {hasOverlay:!!granted.domOverlayState,localFloor};
   }catch(error){arLighting.stop();placementAR.dispose();await granted.end().catch(()=>{});renderer.xr.enabled=false;renderer.setClearColor(0x27241f,1);throw error;}
  }
  const api={renderer,scene:room.scene,camera,drawPreview,captureShareImage,setShareFocus,enableMotion,disableMotion,recenterScreen,
   startScreenPlacement:startScreen,resumeScreenPlacement:resumeScreen,suspendScreenPlacement:pauseFlat,placeScreenDoor:()=>{const placed=room.place();if(placed)drawPreview();return placed;},resetScreenDoor:()=>startScreen(true),openScreenDoor,exitScreenTour:()=>startScreen(true),
   enterAR,tapAR,adjustARHeight:(delta:number)=>!arPortal.isOpening&&!arPortal.isOpen&&placementAR.adjustHeight(delta),autoARHeight:()=>{if(!arPortal.isOpening&&!arPortal.isOpen)placementAR.autoHeight();},activateARPlacement:placementAR.activate,placeARDoor:placementAR.place,openARDoor:arPortal.open,
   resetARDoor:()=>{arPortal.close();resetGardenTracking();placementAR.reset();placementAR.activate();},exitAR:()=>session?.end(),
   setMrshaEnabled:(enabled:boolean)=>{
    if(session&&tracking.paused)return;
    const active=session?arPortal:screenPortal,idle=session?screenPortal:arPortal;
    idle.setAvatarPreference(enabled);active.setAvatarEnabled(enabled);
   },
   seekSoundLabAvatar:(seconds:number)=>(session?arPortal:screenPortal).seekSoundLabAvatar(seconds),
   setDiagnosticSpill:(enabled:boolean)=>{if(debugEnabled){garden.setDoorSpillEnabled(enabled);drawPreview();}},
   get diagnostics(){return {phase:screenPhase,flatCamera:{position:camera.position.toArray(),quaternion:camera.quaternion.toArray(),doorLocal:room.door.worldToLocal(camera.position.clone()).toArray(),apertureZ:screenPortal.stats.aperture.z,verticalFov:camera.fov,horizontalFov:THREE.MathUtils.radToDeg(2*Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov/2))*camera.aspect)),yaw:cameraYaw,pitch:cameraPitch,roll:cameraRoll,motionStatus,posture:pose.posture},bytes:byteCount,screen:screenPortal.diagnostics,ar:arPortal.diagnostics,mrshaLightPower:garden.uniforms.powerA.value+garden.uniforms.powerB.value,arGround:placementAR.diagnostics,frame:avatar.frame,writingDuration:avatar.writingDuration,poseHold:avatar.poseHold,triangles:renderer.info.render.triangles,calls:renderer.info.render.calls,fps,profile,xrEstimate,xrAvatar,batchedWriting:avatar.batchedWriting,view:xrView,frontOrder,xrWind,lightPolicy,lightHz,pacing:{...pacing.state},frameTimes:{median,p95,worst,late,cpuMs,wallMedian,wallP95,wallWorst,gpu:gpu.stats}};}
  };
  if(debugEnabled)Object.assign(window,{gardenFinal:api});
  return api;
 }catch(error){controller.abort();ktx2.dispose();renderer.dispose();throw error;}
}
export type GardenScene=Awaited<ReturnType<typeof createScene>>;
