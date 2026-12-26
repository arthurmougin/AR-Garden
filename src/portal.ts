import * as THREE from "three";
import type { GaussianGarden } from "./gaussianGarden";
import type { XREstimatedLight } from "three/addons/webxr/XREstimatedLight.js";
import { DOOR } from "./placement";
import { createDoorMaterialization } from "./doorMaterialization";
import { withDoorOpeningPause } from "./doorOpeningTiming";

/**
 * Fixed rectangular aperture inside the physical frame. The garden is
 * rendered only after the stencil silhouette is written in this aperture.
 * Never move this stencil with the door leaf: the frame stays on the wall.
 */
export const PORTAL_CONFIG = {
  sourceEntrance: new THREE.Vector3(-59.5,-1.809,0),
  gardenYaw: Math.PI / 2,
  openingInset: .035,
  // Extend 12 mm under the inner edge of the frame on each side.
  // This hides hairline gaps caused by AR tracking / depth precision.
  frameOverlap: .012,
} as const;

const maskMaterial = new THREE.MeshBasicMaterial({
  colorWrite:false,
  depthWrite:false,
  depthTest:false,
  side:THREE.DoubleSide,
  stencilWrite:true,
  stencilRef:1,
  stencilFunc:THREE.AlwaysStencilFunc,
  stencilFail:THREE.KeepStencilOp,
  stencilZFail:THREE.KeepStencilOp,
  stencilZPass:THREE.ReplaceStencilOp,
});

function clipToAperture(mat: THREE.Material):THREE.Material {
  const result=mat.clone();
  result.stencilWrite=true;
  result.stencilRef=1;
  result.stencilFunc=THREE.EqualStencilFunc;
  result.stencilFail=THREE.KeepStencilOp;
  result.stencilZFail=THREE.KeepStencilOp;
  result.stencilZPass=THREE.KeepStencilOp;
  return result;
}

export function makePortal(
  assets:{garden:THREE.Group;sky:THREE.Group},
  door:THREE.Group,
  options:{sourceEntrance:THREE.Vector3;gardenYaw:number;fallbackEnvironment?:THREE.Texture;gaussian?:GaussianGarden}={
    sourceEntrance:PORTAL_CONFIG.sourceEntrance,gardenYaw:PORTAL_CONFIG.gardenYaw,
  },
){
  const stencilScene=new THREE.Scene();
  const gardenScene=new THREE.Scene();
  const doorScene=new THREE.Scene();
  doorScene.environment=options.fallbackEnvironment??null;
  doorScene.environmentIntensity=.85;

  const aperture=new THREE.Group();
  const shape=new THREE.Mesh(
    new THREE.PlaneGeometry(DOOR.width+2*PORTAL_CONFIG.frameOverlap,DOOR.height+2*PORTAL_CONFIG.frameOverlap),
    maskMaterial,
  );
  shape.position.set(0,DOOR.height/2,-PORTAL_CONFIG.openingInset);
  shape.frustumCulled=false;
  aperture.add(shape);
  stencilScene.add(aperture);

  const worldRoot=new THREE.Group();
  const originalSpace=new THREE.Group();
  originalSpace.rotation.y=options.gardenYaw;
  originalSpace.position.copy(options.sourceEntrance)
    .applyAxisAngle(new THREE.Vector3(0,1,0),options.gardenYaw)
    .negate();
  const gardenModel=assets.garden.clone(true);
  const skyModel=assets.sky.clone(true);
  // The simplified shell overlaps the entrance in its exported geometry.
  // Draw it as a backdrop, never as a depth occluder for the foreground.
  skyModel.traverse(node=>{
    if(!(node instanceof THREE.Mesh))return;
    node.renderOrder=-100;
    node.material=Array.isArray(node.material)
      ? node.material.map(m=>{const c=m.clone();c.depthWrite=false;return c;})
      : node.material.clone();
    if(!Array.isArray(node.material))node.material.depthWrite=false;
  });
  if(!options.gaussian)originalSpace.add(skyModel,gardenModel);
  originalSpace.traverse(node=>{
    if(!(node instanceof THREE.Mesh))return;
    node.material=Array.isArray(node.material)
      ? node.material.map(clipToAperture):clipToAperture(node.material);
    node.frustumCulled=false;
  });
  worldRoot.add(originalSpace);
  gardenScene.add(worldRoot);

  // The garden is lit independently of the real room: do not add the XR
  // light probe to gardenScene or replace its interior atmosphere.
  // Use the Lab's validated baseline (hill preset, azimuth 1°, tilt
  // 35°, ambient 2.9). Lab's custom fog / shadow shaders remain separate
  // and will require the full lab-runtime export to reproduce exactly.
  const gardenBounce=new THREE.HemisphereLight(0xc3cbb0,0x7d7155,.66*2.9);
  const gardenSun=new THREE.DirectionalLight(0xffe6bd,3.45);
  const a=THREE.MathUtils.degToRad(1),tilt=THREE.MathUtils.degToRad(35);
  gardenSun.position.set(-Math.cos(a)*Math.sin(tilt),Math.cos(tilt),-Math.sin(a)*Math.sin(tilt)).multiplyScalar(100);
  if(!options.gaussian)originalSpace.add(gardenBounce,gardenSun);

  // A subtle spill only within ~2 metres of the doorway.
  const entranceFill=new THREE.PointLight(0xffe6cc,0,2.2,2);
  gardenScene.add(entranceFill);

  // Keep the frame and swinging door in front of the portal.
  door.parent?.remove(door);
  doorScene.add(door);
  const materialization=createDoorMaterialization(door);
  let appearanceMode:"screen"|"ar"|null=null;
  const fallbackHemi=new THREE.HemisphereLight(0xffe8d2,0x665c4c,1.6);
  const fallbackSun=new THREE.DirectionalLight(0xffeed9,1.3);
  fallbackSun.position.set(-2,3,3);
  doorScene.add(fallbackHemi,fallbackSun);
  let estimated:XREstimatedLight|null=null;

  function setEstimatedLight(light:XREstimatedLight|null){
    if(estimated===light)return;
    if(estimated)doorScene.remove(estimated);
    estimated=light;
    if(estimated)doorScene.add(estimated);
    // Keep minimal fallback illumination if estimates are unavailable/low.
    fallbackHemi.intensity=estimated?.lightProbe? .25 : 1.6;
    fallbackSun.intensity=estimated?.lightProbe? .20 : 1.3;
    doorScene.environment=estimated?.environment??options.fallbackEnvironment??null;
    entranceFill.intensity=estimated?.lightProbe?.intensity ? .18 : 0;
  }

  const sourceClip=door.userData.openClip as THREE.AnimationClip|undefined;
  const clip=sourceClip?withDoorOpeningPause(sourceClip):undefined;
  if(!clip)console.warn("Animated door clip OpenDoor not found in loaded GLB");
  const mixer=new THREE.AnimationMixer(door);
  const action=clip?mixer.clipAction(clip):null;
  if(action){
    action.loop=THREE.LoopOnce;
    action.clampWhenFinished=true;
  }
  let opened=false,opening=false,lastTime:number|undefined;
  let stencilEnabled=true;
  function enableStencil(enabled:boolean){
    if(stencilEnabled===enabled)return;
    stencilEnabled=enabled;
    originalSpace.traverse(node=>{
      if(!(node instanceof THREE.Mesh))return;
      const materials=Array.isArray(node.material)?node.material:[node.material];
      for(const material of materials)material.stencilWrite=enabled;
    });
  }
  function renderInside(renderer:THREE.WebGLRenderer,camera:THREE.Camera,time=performance.now()){
    // Once the visitor crosses the threshold, the garden fills the viewport.
    // No room, door, or stencil is drawn in first-person exploration.
    options.gaussian?.attach(gardenScene,originalSpace);
    options.gaussian?.setStencil(false);
    options.gaussian?.update(time,.14);
    enableStencil(false);
    const previous=renderer.getClearColor(new THREE.Color());
    const alpha=renderer.getClearAlpha();
    renderer.setClearColor(0x161b13,1);
    renderer.render(gardenScene,camera);
    renderer.setClearColor(previous,alpha);
  }

  function appear(mode:"screen"|"ar"){
    if(!door.visible)return;
    appearanceMode=mode;
    materialization.begin();
    window.dispatchEvent(new CustomEvent("garden:door-appearing",{detail:{mode}}));
  }
  function open(){
    if(!door.visible||materialization.isActive||opening||opened||!action)return false;
    action.reset();
    action.play();
    opening=true;
    lastTime=undefined;
    window.dispatchEvent(new CustomEvent("garden:door-opening"));
    return true;
  }
  function close(){
    options.gaussian?.reset();
    materialization.reset();
    appearanceMode=null;
    action?.stop();
    mixer.stopAllAction();
    // Return the authored hinges and knob to the closed rest pose.
    if(clip){
      mixer.setTime(0);
      door.traverse(node=>{
        if(node.name==="Hinge_Pivot__opens_outward_120deg"||node.name==="Knob_Pivot__turn_30deg")
          node.quaternion.identity();
      });
    }
    opening=false;opened=false;lastTime=undefined;
  }
  function animate(now:number){
    if(lastTime===undefined)lastTime=now;
    const dt=Math.max(0,Math.min(.10,(now-lastTime)/1000));
    lastTime=now;
    const wasAppearing=materialization.isActive;
    materialization.update(dt);
    if(wasAppearing&&!materialization.isActive && appearanceMode){
      window.dispatchEvent(new CustomEvent("garden:door-appeared",{detail:{mode:appearanceMode}}));
      appearanceMode=null;
    }
    if(!opening||!action||!clip)return;
    mixer.update(dt);
    if(action.time>=clip.duration-0.001){
      opening=false;opened=true;
      window.dispatchEvent(new CustomEvent("garden:door-opened"));
    }
  }

  function render(renderer:THREE.WebGLRenderer,camera:THREE.Camera,time:number){
    animate(time);
    if(!door.visible)return;

    door.updateMatrixWorld(true);
    materialization.updateMatrix();
    aperture.position.copy(door.position);
    aperture.quaternion.copy(door.quaternion);
    aperture.scale.copy(door.scale);

    worldRoot.position.copy(door.position);
    worldRoot.quaternion.copy(door.quaternion);
    worldRoot.scale.copy(door.scale);
    worldRoot.translateZ(-PORTAL_CONFIG.openingInset);

    if(estimated){
      // Three.js updates the estimates each XR frame. Limit their influence
      // to the door + a short-range glow, not the garden's distant scenery.
      const estimateIntensity=Math.max(0,Math.min(estimated.directionalLight.intensity,2));
      entranceFill.color.copy(estimated.directionalLight.color);
      entranceFill.intensity=estimateIntensity*.18;
      entranceFill.position.copy(door.position);
      entranceFill.quaternion.copy(door.quaternion);
      entranceFill.translateZ(-.2);
    }

    enableStencil(true);
    const oldAutoClear=renderer.autoClear;
    renderer.autoClear=false;
    if(opening||opened){
      options.gaussian?.attach(gardenScene,originalSpace);
      options.gaussian?.setStencil(true);
      options.gaussian?.update(time,estimated?entranceFill.intensity:.14);
      // Keep the camera/room colour intact, clearing only depth and stencil.
      // No garden pixel can be drawn where the aperture stencil is zero.
      renderer.clear(false,true,true);
      renderer.render(stencilScene,camera);
      renderer.render(gardenScene,camera);
    }
    renderer.clearDepth();
    renderer.render(doorScene,camera);
    renderer.autoClear=oldAutoClear;
  }
  return {
    render,renderInside,appear,open,close,setEstimatedLight,
    get isOpen(){return opened;},
    get isOpening(){return opening;},
    get isAppearing(){return materialization.isActive;},
    get progress(){return action&&clip?action.time/clip.duration:0;},
  };
}
