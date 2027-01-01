import * as THREE from "three";
import * as soundPreview from "./sound/sound-preview.js";
import {makeDoorHint} from "./placement";
import {withDoorOpeningPause} from "./doorOpeningTiming";
import {simplifyDoor} from "./optimizedDoor";
import type {HybridGarden} from "./hybridGarden";
import type {Avatar} from "./avatar";
import type {RoomLight} from "./roomLighting";

const posePower=[.86,1,1.12,1.35,2.4,2.8];
const FAR=new THREE.Vector3(10000,0,0);
const FALLBACK_COLOR=new THREE.Color(1,.88,.65);
const DEFAULT_PROJECTION=new THREE.Vector2(0,.55);
export const STENCIL_BOTTOM=.06;
export const MRSHA_START_DELAY_SECONDS=10;
export function makeFinalPortal(door:THREE.Group,garden:HybridGarden,avatar:Avatar,showAvatar=true,useRealLighting=true,openingSpeed=1,mode:"screen"|"ar"="screen"){
 const scene=new THREE.Scene();
 // The same exact draw batching and aperture measurements as the approved lab.
 const stats=simplifyDoor(door),a=stats.aperture,overlap=.012;
 const opaqueDoor:THREE.Mesh[]=[];door.traverse(o=>{if(o instanceof THREE.Mesh&&o.renderOrder===20)opaqueDoor.push(o);});
 function setFrontOrder(front:boolean){for(const mesh of opaqueDoor)mesh.renderOrder=front?-95:20;}
 door.parent?.remove(door);scene.add(door);
 // A single screen-space blink, independent of the prologue. The existing
 // authored door material stays intact. The same quad works in flat and XR.
 const BLINK_CLOSE=.09, BLINK_HOLD=.07, BLINK_OPEN=.15, BLINK_DURATION=BLINK_CLOSE+BLINK_HOLD+BLINK_OPEN;
 const eyelidMaterial=new THREE.ShaderMaterial({
  uniforms:{closure:{value:0}},transparent:true,depthTest:false,depthWrite:false,toneMapped:false,
  vertexShader:`varying vec2 vUV; void main(){vUV=uv;gl_Position=vec4(position.xy,0.,1.);}`,
  fragmentShader:`varying vec2 vUV;uniform float closure;void main(){
    float x=abs(vUV.x-.5)*2.;
    float halfGap=(1.-closure)*(.60-.10*x*x);
    float lid=smoothstep(halfGap-.003,halfGap+.003,abs(vUV.y-.5));
    if(closure>=.999)lid=1.;
    if(lid<=.001)discard;
    gl_FragColor=vec4(0.,0.,0.,lid);
  }`
 });
 const eyelids=new THREE.Mesh(new THREE.PlaneGeometry(2,2),eyelidMaterial);
 eyelids.name="Silent placement blink";eyelids.renderOrder=10000;eyelids.frustumCulled=false;eyelids.visible=false;scene.add(eyelids);
 const blinkMarker=makeDoorHint();blinkMarker.visible=false;scene.add(blinkMarker);
 let blinkElapsed=0;
 const reducedMotion=window.matchMedia("(prefers-reduced-motion: reduce)");
 function blinkClosure(t:number){
  if(t<BLINK_CLOSE)return THREE.MathUtils.smoothstep(t,0,BLINK_CLOSE);
  if(t<BLINK_CLOSE+BLINK_HOLD)return 1;
  return 1-THREE.MathUtils.smoothstep(t,BLINK_CLOSE+BLINK_HOLD,BLINK_DURATION);
 }
 const stencilTop=a.top+overlap,stencilBottom=a.bottom+STENCIL_BOTTOM;
 const audioAperture={left:a.left,right:a.right,bottom:stencilBottom,top:a.top,z:a.z};
 const lightAperture=new THREE.Vector4(a.left,a.right,a.bottom,a.top);
 const aperture=new THREE.Mesh(new THREE.PlaneGeometry(a.right-a.left+2*overlap,stencilTop-stencilBottom),new THREE.MeshBasicMaterial({
   colorWrite:false,depthWrite:false,depthTest:false,side:THREE.DoubleSide,
   stencilWrite:true,stencilRef:1,stencilFunc:THREE.AlwaysStencilFunc,stencilFail:THREE.KeepStencilOp,stencilZFail:THREE.KeepStencilOp,stencilZPass:THREE.ReplaceStencilOp
 }));
 aperture.name="Exact frame aperture";aperture.position.set((a.left+a.right)/2,(stencilBottom+stencilTop)/2,a.z);
 aperture.renderOrder=-100;aperture.frustumCulled=false;aperture.visible=false;door.add(aperture);
 const root=new THREE.Group();scene.add(root);
 // The garden and avatar are shared by flat and AR. Reparent when the active
 // mode changes; never duplicate its large GPU textures or pose geometries.
 garden.world.rotation.y=Math.PI/2;
 garden.world.position.copy(garden.entrance).applyAxisAngle(new THREE.Vector3(0,1,0),Math.PI/2).negate();garden.world.position.z+=a.z-.003;
 if(avatar.root.parent!==garden.world)garden.world.add(avatar.root);
 const hemi=new THREE.HemisphereLight(0xffe6c6,0x776b56,1.18),sun=new THREE.DirectionalLight(0xfff0df,.75);
 sun.position.set(-2,3,4);scene.add(hemi,sun);
 const probe=new THREE.LightProbe();probe.intensity=0;if(useRealLighting)scene.add(probe);
 const gardenBounce=new THREE.PointLight(0xe4c888,0,2.5,2);gardenBounce.position.set(0,1.1,-.60);door.add(gardenBounce);
 const clip=door.userData.openClip?withDoorOpeningPause(door.userData.openClip):null;
 if(!clip)throw Error("Missing authored OpenDoor animation");
 const mixer=new THREE.AnimationMixer(door),action=mixer.clipAction(clip);action.setLoop(THREE.LoopOnce,1);action.clampWhenFinished=true;action.setEffectiveTimeScale(openingSpeed);
 const hinge=door.getObjectByName("Hinge_Pivot__opens_outward_120deg");
 if(!hinge)throw Error("Missing hinge pivot");
 const rest=hinge.quaternion.clone();
 let opened=false,opening=false,lastTime:number|undefined,appearanceMode:"screen"|"ar"|null=null;
 // The automatic schedule is armed on opening, not on manually enabling
 // Mrsha. Keep the actual visible/pressed state independent of preference.
 let openedAt:number|undefined,avatarStarted=false,avatarAllowed=showAvatar;
 let previousCountdown:number|null=null,previousEnabled=false;
 function countdown():number|null{
  if(!showAvatar||!opened)return null;
  if(avatarStarted)return 0;
  if(openedAt===undefined)return -1;
  return Math.max(1,Math.ceil(MRSHA_START_DELAY_SECONDS-Math.max(0,((lastTime??openedAt)-openedAt)/1000)));
 }
 function publishAvatarState(){
  const remaining=countdown();
  if(remaining===previousCountdown&&avatarStarted===previousEnabled)return;
  previousCountdown=remaining;previousEnabled=avatarStarted;
  window.dispatchEvent(new CustomEvent("garden:mrsha-state",{detail:{mode,remaining,enabled:avatarStarted}}));
 }
 // Updating the idle portal must never mutate its shared avatar or light.
 function setAvatarPreference(enabled:boolean){avatarAllowed=showAvatar&&enabled;}
 function setAvatarEnabled(enabled:boolean){
  setAvatarPreference(enabled);
  if(!opened||!showAvatar)return;
  if(avatarStarted===avatarAllowed&&openedAt===undefined)return;
  resetAvatar();
  if(avatarAllowed){avatarStarted=true;avatar.root.visible=true;}
  publishAvatarState();
 }
 let lastPose=-1,blend=1,sourcePower=0,targetPower=0;
 const from=new THREE.Vector3(),to=new THREE.Vector3(),posePoint=new THREE.Vector3();
 const invRotation=new THREE.Quaternion(),localDirection=new THREE.Vector3(),color=new THREE.Color(),projection=new THREE.Vector2();
 let openness=0,spillPower=0,lightingMode:RoomLight["mode"]="fallback",inside=false;
 function resetAvatar(){avatar.reset();avatar.root.visible=false;avatarStarted=false;openedAt=undefined;lastPose=-1;blend=1;sourcePower=targetPower=0;garden.setMrsha(FAR,FAR,0,0);}
 function syncRoot(){
  if(!root.position.equals(door.position))root.position.copy(door.position);
  if(!root.quaternion.equals(door.quaternion))root.quaternion.copy(door.quaternion);
  if(!root.scale.equals(door.scale))root.scale.copy(door.scale);
  if(garden.world.parent!==root)root.add(garden.world);
  avatar.root.visible=avatarStarted;
 }
 function appear(mode:"screen"|"ar"){
  if(!door.visible)return;
  // Flat mode auto-places during the existing wake sequence: no second blink.
  // AR placement is an independent, ordinary blink after the marker is placed.
  const instant=reducedMotion.matches||(mode==="screen"&&document.body.dataset.stage==="waking");
  appearanceMode=instant?null:mode;blinkElapsed=0;lastTime=undefined;
  eyelidMaterial.uniforms.closure.value=0;eyelids.visible=!instant;
  blinkMarker.visible=!instant&&mode==="ar";
  blinkMarker.position.copy(door.position);blinkMarker.quaternion.copy(door.quaternion);
  window.dispatchEvent(new CustomEvent("garden:door-appearing",{detail:{mode}}));
  if(instant)window.dispatchEvent(new CustomEvent("garden:door-appeared",{detail:{mode}}));
 }
 function open(){
  if(!door.visible||appearanceMode!==null||opening||opened)return false;
  action.reset().play();opening=true;lastTime=undefined;resetAvatar();
  window.dispatchEvent(new CustomEvent("garden:door-opening"));return true;
 }
 function close(){
  soundPreview.close(mode);
  if(appearanceMode)window.dispatchEvent(new Event("garden:door-appearance-cancelled"));
  appearanceMode=null;blinkElapsed=0;eyelids.visible=false;blinkMarker.visible=false;
  action.stop();mixer.stopAllAction();mixer.setTime(0);
  opening=false;opened=false;lastTime=undefined;openness=0;inside=false;aperture.visible=false;root.visible=false;gardenBounce.intensity=0;resetAvatar();publishAvatarState();
 }
 function tick(time:number,light:RoomLight,wind:boolean){
  const dt=lastTime===undefined?0:Math.min(.10,Math.max(0,(time-lastTime)/1000));lastTime=Math.max(lastTime??time,time);
  if(appearanceMode){
   // Cap the blink step so even a slow frame has a fully closed frame
   // before the marker is replaced by the door.
   blinkElapsed+=Math.min(.045,dt);
   eyelidMaterial.uniforms.closure.value=blinkClosure(blinkElapsed);
   blinkMarker.visible=appearanceMode==="ar"&&blinkElapsed<BLINK_CLOSE;
   blinkMarker.position.copy(door.position);blinkMarker.quaternion.copy(door.quaternion);
   if(blinkElapsed>=BLINK_DURATION){
    const finishedMode=appearanceMode;appearanceMode=null;
    eyelids.visible=false;blinkMarker.visible=false;
    window.dispatchEvent(new CustomEvent("garden:door-appeared",{detail:{mode:finishedMode}}));
   }
  }
  if(opening){mixer.update(dt);if(action.time>=clip!.duration-.001){opening=false;opened=true;openedAt=avatarAllowed?time:undefined;window.dispatchEvent(new CustomEvent("garden:door-opened"));}}
  openness=opened?1:THREE.MathUtils.clamp(hinge!.quaternion.angleTo(rest)/(Math.PI*2/3),0,1);
  const showing=opening||opened;root.visible=showing;aperture.visible=showing&&!inside;
  if(light.active){
   // Directional intensity and real SH drive the lightweight Lambert door.
   hemi.intensity=light.mode==="demo"?Math.max(.09,light.ambient*.8):.24;
   hemi.color.copy(light.color);
   sun.color.copy(light.color);sun.intensity=Math.min(2.2,light.intensity*.78);sun.position.copy(light.direction).multiplyScalar(5);
   probe.sh.copy(light.sh);probe.intensity=light.mode==="estimated"?.42:0;
  }else{
   hemi.color.set(0xffe6c6);hemi.intensity=1.18;sun.color.set(0xfff0df);sun.intensity=.75;sun.position.set(-2,3,4);probe.intensity=0;
  }
  gardenBounce.intensity=.23*openness;lightingMode=light.mode;
  if(!showing){spillPower=0;return;}
  syncRoot();garden.setFrame(time/1000,wind);garden.setStencil(!inside);avatar.setStencil(!inside);
  // Keep the artistic garden lighting baked. Only the door material and the
  // near-ground footprint receive real-room light. Use a sensible diffuse-room
  // direction when the primary estimate points away from the aperture.
  invRotation.copy(root.quaternion).multiply(garden.world.quaternion).invert();
  localDirection.copy(light.direction).applyQuaternion(invRotation).normalize();
  const incidence=Math.max(0,-localDirection.x);
  projection.copy(DEFAULT_PROJECTION);
  if(light.active&&incidence>.15&&localDirection.y>0){
   const blend=THREE.MathUtils.smoothstep(incidence,.15,.65);
   projection.set(THREE.MathUtils.clamp(localDirection.z/incidence,-.52,.52),
    THREE.MathUtils.clamp(localDirection.y/incidence,.35,.95)).lerp(DEFAULT_PROJECTION,1-blend);
  }
  const base=light.active?THREE.MathUtils.clamp(.12+.32*light.ambient+.54*light.intensity,.12,1.5):.88;
  spillPower=base*openness;
  color.copy(light.active?light.color:FALLBACK_COLOR);
  garden.setDoorLight(spillPower,color,projection,lightAperture);
  if(!opened){avatar.root.visible=false;publishAvatarState();return;}
  if(!avatarStarted){
   if(openedAt===undefined||time-openedAt<MRSHA_START_DELAY_SECONDS*1000){
    avatar.root.visible=false;publishAvatarState();return;
   }
   openedAt=undefined;avatarStarted=true;avatar.root.visible=true;
  }else avatar.tick(dt);
  publishAvatarState();
  const strength=2*(posePower[avatar.frame]??1)*.35; // approved strength, calibrated to baked radiance
  posePoint.copy(avatar.root.position);posePoint.y+=.62;
  if(lastPose<0){from.copy(posePoint);to.copy(posePoint);sourcePower=targetPower=strength;blend=1;lastPose=avatar.frame;}
  else if(lastPose!==avatar.frame){from.copy(to);to.copy(posePoint);sourcePower=targetPower;targetPower=strength;blend=0;lastPose=avatar.frame;}
  blend=Math.min(1,blend+dt/.22);const ease=blend*blend*(3-2*blend);
  garden.setMrsha(from,to,sourcePower*(1-ease),targetPower*ease);
 }
 function audioTick(camera:THREE.Camera,time:number){
  if(!soundPreview.enabled)return;
  soundPreview.portal({mode,camera,door,world:garden.world,avatar:avatar.root,avatarTime:avatarStarted?avatar.elapsed:-1,openness,doorTime:action.time,doorSpeed:openingSpeed,opened,opening,appearing:appearanceMode!==null,now:time,aperture:audioAperture,inside});
 }
 function render(renderer:THREE.WebGLRenderer,camera:THREE.Camera,time:number,light:RoomLight,wind=true,standalone=false,view:"garden"|"door"|"camera"="garden"){
  if(!door.visible)return;
  inside=false;tick(time,light,wind);
  const previous=renderer.autoClear,wasRoot=root.visible,wasAperture=aperture.visible;
  if(view!=="garden"){root.visible=false;aperture.visible=false;}
  if(view==="camera"||(appearanceMode!==null&&blinkElapsed<BLINK_CLOSE))door.visible=false;
  if(!standalone){renderer.autoClear=false;renderer.clear(false,true,true);}
  renderer.render(scene,camera);
  audioTick(renderer.xr.isPresenting?(renderer.xr.getCamera().cameras[0]??camera):camera,time);
  door.visible=true;root.visible=wasRoot;aperture.visible=wasAperture;renderer.autoClear=previous;
 }
 function renderInside(renderer:THREE.WebGLRenderer,camera:THREE.Camera,time:number,light:RoomLight,wind=true){
  inside=true;tick(time,light,wind);aperture.visible=false;
  const oldVisible=door.visible,oldClear=renderer.getClearColor(new THREE.Color()),oldAlpha=renderer.getClearAlpha();
  door.visible=false;renderer.setClearColor(0x161b13,1);renderer.render(scene,camera);audioTick(camera,time);door.visible=oldVisible;renderer.setClearColor(oldClear,oldAlpha);
 }
 async function prepare(renderer:THREE.WebGLRenderer,camera:THREE.Camera){
  const was=door.visible;door.visible=true;root.visible=true;aperture.visible=true;syncRoot();
  const wasBlink=eyelids.visible,wasMarker=blinkMarker.visible;eyelids.visible=true;blinkMarker.visible=true;
  const viewport=renderer.getViewport(new THREE.Vector4()),scissor=renderer.getScissor(new THREE.Vector4()),test=renderer.getScissorTest();
  const culled:THREE.Object3D[]=[];
  scene.traverse(o=>{if(o.frustumCulled){culled.push(o);o.frustumCulled=false;}});
  try{
   await renderer.compileAsync(scene,camera);
   renderer.setViewport(0,0,24,24);renderer.setScissor(0,0,24,24);renderer.setScissorTest(true);
   renderer.render(scene,camera);
  }finally{
   renderer.setViewport(viewport);renderer.setScissor(scissor);renderer.setScissorTest(test);
   for(const o of culled)o.frustumCulled=true;
   door.visible=was;root.visible=false;aperture.visible=false;eyelids.visible=wasBlink;blinkMarker.visible=wasMarker;
  }
 }
 function seekSoundLabAvatar(seconds:number){
  if(!soundPreview.labMode||!opened||!showAvatar)return false;
  setAvatarEnabled(true);avatar.seek(seconds);soundPreview.seek(mode,seconds);return true;
 }
 return {scene,door,aperture,stats,render,renderInside,appear,open,close,prepare,setFrontOrder,setAvatarEnabled,setAvatarPreference,seekSoundLabAvatar,
  get isOpen(){return opened;},get isOpening(){return opening;},get isAppearing(){return appearanceMode!==null;},
  get progress(){return action.time/clip!.duration;},get diagnostics(){return {openness,spillPower,lightingMode,avatarFrame:avatarStarted?avatar.frame:-1,avatarVisible:avatarStarted,avatarEnabled:avatarStarted,avatarAllowed,avatarCountdown:countdown(),openingDuration:clip!.duration/openingSpeed,avatarDelay:MRSHA_START_DELAY_SECONDS,apertureBottom:stencilBottom,doorCalls:stats.calls};}
 };
}
