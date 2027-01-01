import * as THREE from "three";
import { addBackKnob } from "./doorBackKnob";
import {GroundEstimate} from "./groundEstimate";

// The original GLB contains a 0.90 x 2.00 m opening and an outer 1.10 x 2.10 m frame.
export const DOOR = {width: .9, height: 2, frameWidth: 1.1, frameHeight: 2.1} as const;
const up = new THREE.Vector3(0, 1, 0);
const front = new THREE.Vector3(0, 0, 1);

function box(w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  return mesh;
}
export function makeDoorHint() {
  const group = new THREE.Group();
  const gold = new THREE.MeshBasicMaterial({color: 0xf0cd88, toneMapped: false});
  const faint = new THREE.MeshBasicMaterial({color: 0xf9d58b, transparent: true, opacity: .85, depthWrite: false, toneMapped: false});
  const outline = new THREE.MeshBasicMaterial({color:0x372b16,transparent:true,opacity:.72,depthWrite:false,toneMapped:false});
  const fill = new THREE.MeshBasicMaterial({color: 0xe9bd6f, transparent: true, opacity: .045, depthWrite: false, side: THREE.DoubleSide, toneMapped: false});
  const w = DOOR.width, h = DOOR.height, t = .009, corner = .12;
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(w, h), fill);
  panel.position.set(0,h/2,.006); group.add(panel);
  for (const x of [-w/2,w/2]) {
    group.add(box(t*2.7,h+.022,.006,outline,x,h/2,.010),box(t,h,.008,faint,x,h/2,.015));
    for (const y of [0,h]) {
      group.add(box(.027,corner+.008,.008,outline,x,y===0?corner/2:h-corner/2,.011),box(.019,corner,.012,gold,x,y===0?corner/2:h-corner/2,.018));
      const xx = x < 0 ? x+corner/2 : x-corner/2;
      group.add(box(corner+.008,.027,.008,outline,xx,y,.011),box(corner,.019,.012,gold,xx,y,.018));
    }
  }
  group.add(box(w+.026,t*2.7,.006,outline,0,h,.009),box(w+.026,.030,.006,outline,0,0,.009),box(w,t,.008,faint,0,h,.015),box(w,.019,.012,gold,0,0,.018));
  // Threshold: the cue belongs at the floor-wall junction, not at the eye-level ray hit.
  group.add(box(.21,.006,.055,gold,0,.009,.047));
  return group;
}

function makeDoor(asset: THREE.Group, animations: THREE.AnimationClip[] = []) {
  const root = new THREE.Group();
  const model = asset.clone(true);
  addBackKnob(model);
  // Gravity Sketch export uses Z for door width, negative X for its front.
  // This adapter rotates the authored scene, without modifying its animated pivots.
  model.rotation.y = Math.PI / 2;
  model.position.z = .033;
  const materials = new Map<THREE.Material,THREE.Material>();
  model.traverse(o => {
    if (!(o instanceof THREE.Mesh)) return;
    const clone = (m: THREE.Material) => {
      if (!materials.has(m)) {
        const c = m.clone();
        // Preserve the artist's PBR factors and maps. Metal reflections are
        // provided by the portal's environment, not by forcing dielectric values.
        materials.set(m,c);
      }
      return materials.get(m)!;
    };
    o.material = Array.isArray(o.material)?o.material.map(clone):clone(o.material);
  });
  // OpenDoor animates both the knob and the hinge in the imported GLB.
  // No procedural leaf grouping: it would fight the authored animation.
  root.userData.openClip = THREE.AnimationClip.findByName(animations,'OpenDoor');
  root.add(model);
  root.visible = false;
  return root;
}

function wallTexture() {
  const cn = document.createElement("canvas");
  cn.width = cn.height = 256;
  const c = cn.getContext("2d")!;
  const image = c.createImageData(256,256);
  let seed = 193;
  const rand = () => {seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
  for (let y=0;y<256;y++) for(let x=0;x<256;x++) {
    const i=(y*256+x)*4;
    const n=rand()*11-5 + 2.5*Math.sin(x*.045)*Math.sin(y*.066);
    image.data[i]=174+n; image.data[i+1]=160+n; image.data[i+2]=138+n; image.data[i+3]=255;
  }
  c.putImageData(image,0,0);
  const texture=new THREE.CanvasTexture(cn);
  texture.colorSpace=THREE.SRGBColorSpace;
  texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
  texture.repeat.set(3.2,1.5);
  return texture;
}

export type PlacementMode = "screen" | "ar";
export type PlacementState = "scan-floor" | "scan-wall" | "candidate" | "placed" | "unavailable";
export type Pose = {position: THREE.Vector3, quaternion: THREE.Quaternion};
function emitState(mode: PlacementMode, state: PlacementState) {
  window.dispatchEvent(new CustomEvent("garden:placement-state",{detail:{mode,state}}));
}
function emitPlaced(mode: PlacementMode, door: THREE.Group) {
  door.updateMatrixWorld(true);
  window.dispatchEvent(new CustomEvent("garden:door-placed",{detail:{mode,door,transform:door.matrixWorld.clone(),opening:DOOR}}));
}

export function makePlacementRoom(asset: THREE.Group, renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, animations: THREE.AnimationClip[] = []) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x27241f);
  camera.position.set(0,1.47,4.5);
  camera.fov=43; camera.lookAt(0,1.18,0); camera.updateProjectionMatrix();
  const wall = new THREE.MeshStandardMaterial({map:wallTexture(), roughness:.98});
  const base = new THREE.MeshStandardMaterial({color:0x49392a, roughness:.88});
  const floor = new THREE.MeshStandardMaterial({color:0x6a4e36, roughness:.86});
  scene.add(box(7.7,3.55,.14,wall,0,1.775,-.075));
  scene.add(box(8,.1,6.6,floor,0,-.055,3.2));
  scene.add(box(7.7,.105,.035,base,0,.0525,.017));
  // Simple, subdued wooden boards and skirting; the room is only a placement backdrop.
  const boards=new THREE.InstancedMesh(new THREE.BoxGeometry(.284,.012,6.55),new THREE.MeshStandardMaterial({color:0xffffff,roughness:.92}),27);
  const boardMatrix=new THREE.Matrix4();
  for(let n=0;n<27;n++){
    const x=-3.9+n*.29;
    const shade=new THREE.Color(0x76583d).multiplyScalar(.84+.16*Math.sin(n*2.7));
    boards.setMatrixAt(n,boardMatrix.makeTranslation(x,-.006,3.25));
    boards.setColorAt(n,shade);
  }
  boards.instanceMatrix.needsUpdate=true;
  if(boards.instanceColor)boards.instanceColor.needsUpdate=true;
  scene.add(boards);
  const side=new THREE.MeshStandardMaterial({color:0x776855,roughness:.97});
  scene.add(box(.12,3.55,5.6,side,-3.9,1.775,2.7),box(.12,3.55,5.6,side,3.9,1.775,2.7));
  scene.add(box(.10,3.55,.115,base,-3.67,1.775,.053),box(.10,3.55,.115,base,3.67,1.775,.053));
  scene.add(new THREE.HemisphereLight(0xffeed7,0x6c5140,2.1));
  const light = new THREE.DirectionalLight(0xffe6bf,2.4);
  light.position.set(-2.6,3.2,2.6);scene.add(light);
  const fill = new THREE.DirectionalLight(0xd8d6d1,.55);fill.position.set(2,2,2);scene.add(fill);
  const hint = makeDoorHint(), door = makeDoor(asset,animations);
  scene.add(hint,door);
  hint.position.set(0,.002,.045);
  const plane = new THREE.Plane(new THREE.Vector3(0,0,1),0);
  const raycaster = new THREE.Raycaster(), point = new THREE.Vector3();
  let active=false, placed=false;
  const draw=()=>{if(!renderer.xr.isPresenting)renderer.render(scene,camera);};
  function aim(clientX:number,clientY:number){
    if (!active || placed) return;
    const rect=renderer.domElement.getBoundingClientRect();
    raycaster.setFromCamera(new THREE.Vector2((clientX-rect.left)/rect.width*2-1,-((clientY-rect.top)/rect.height)*2+1),camera);
    if (!raycaster.ray.intersectPlane(plane,point)) return;
    const hWidth=Math.tan(THREE.MathUtils.degToRad(camera.fov/2))*camera.position.z*camera.aspect;
    const limit=Math.max(0,Math.min(3.15,hWidth-.68));
    hint.position.x=THREE.MathUtils.clamp(point.x,-limit,limit);
    draw();
  }
  const canvas=renderer.domElement;
  canvas.addEventListener("pointermove",e=>{if(e.pointerType==="mouse"||e.buttons)aim(e.clientX,e.clientY);});
  canvas.addEventListener("pointerdown",e=>aim(e.clientX,e.clientY));
  function reset(){
    placed=false;active=true;hint.visible=true;door.visible=false;
    hint.position.set(0,.002,.045);emitState("screen","candidate");draw();
  }
  function place(){
    if(!active||placed)return false;
    door.position.copy(hint.position); door.position.z=.006;
    door.quaternion.copy(hint.quaternion); door.visible=true; hint.visible=false;
    placed=true;emitState("screen","placed");emitPlaced("screen",door);draw();return true;
  }
  function suspend(){ active=false; }
  function resume(){active=true;}
  return {scene, hint, door, draw, reset, place, suspend, resume, get placed(){return placed;}};
}

// Convert a hit-test pose's +Y normal into a vertical door transform, facing the viewer.
// A vertical wall and a separately established floor height are required.
export function wallPose(matrix: ArrayLike<number>, viewer: THREE.Vector3, floorY: number): Pose | null {
  const m = new THREE.Matrix4().fromArray(Array.from(matrix));
  const hit = new THREE.Vector3().setFromMatrixPosition(m);
  const normal = new THREE.Vector3().setFromMatrixColumn(m,1).normalize();
  if(Math.abs(normal.y)>.25 || hit.y<floorY-.15 || hit.y>floorY+3.6)return null;
  normal.y=0;normal.normalize();
  const toward=viewer.clone().sub(hit);toward.y=0;
  if(normal.dot(toward)<0)normal.negate();
  if(toward.length()<.45||toward.length()>8)return null;
  const position=new THREE.Vector3(hit.x,floorY,hit.z).addScaledVector(normal,.035);
  return {position,quaternion:new THREE.Quaternion().setFromUnitVectors(front,normal)};
}
export function makeARPlacement(asset: THREE.Group, scene: THREE.Scene, animations: THREE.AnimationClip[] = []) {
  const hint=makeDoorHint(),door=makeDoor(asset,animations);
  hint.visible=false;scene.add(hint,door);
  scene.add(new THREE.HemisphereLight(0xfff0d7,0x7d7466,2.3));
  const sun=new THREE.DirectionalLight(0xffedd3,1.7);sun.position.set(1,3,2);scene.add(sun);
  // An unobtrusive centre aiming ring also works without DOM overlay support.
  const reticle=new THREE.Mesh(new THREE.RingGeometry(.012,.017,28),
    new THREE.MeshBasicMaterial({color:0xe9c786,side:THREE.DoubleSide,toneMapped:false,transparent:true,opacity:.8,depthTest:false}));
  reticle.visible=false;scene.add(reticle);
  let source:XRHitTestSource|undefined,downSource:XRHitTestSource|undefined;
  let downSession:XRSession|undefined,viewerSpace:XRReferenceSpace|undefined,activeReference:XRReferenceSpace|null=null;
  let aimGeneration=0;
  let rayPending=false,rayGeneration=0,lastRayTime=-Infinity,lastSampleTime=-Infinity,retryRayAfter=0;
  let fromFloorSpace=false,enabled=false,placed=false,valid=false,anchorValid=true,lastState:PlacementState|undefined;
  let referenceRevision=0;
  const ground=new GroundEstimate();
  let manualHeight:number|undefined,lastWall=false;
  const viewer=new THREE.Vector3(),viewerQ=new THREE.Quaternion(),hitNormal=new THREE.Vector3(),hitPoint=new THREE.Vector3();
  const hitMatrix=new THREE.Matrix4(),forward=new THREE.Vector3(0,0,-1);
  const target=new THREE.Vector3(),normal=new THREE.Vector3(),rayPoint=new THREE.Vector3(),rayOrigin=new THREE.Vector3();
  const sampleMatrix=new THREE.Matrix4(),samplePoint=new THREE.Vector3(),sampleNormal=new THREE.Vector3();
  const pendingRayPoint=new THREE.Vector3();
  const rebaseMatrix=new THREE.Matrix4(),rebaseRotation=new THREE.Quaternion();
  function state(next:PlacementState){if(lastState!==next){lastState=next;emitState("ar",next);}}
  const horizontalDistance=(a:THREE.Vector3,b:THREE.Vector3)=>Math.hypot(a.x-b.x,a.z-b.z);
  function cancelAim(){
    aimGeneration++;try{source?.cancel();}catch{/* session ended */}source=undefined;
  }
  async function acquireAim(session:XRSession,space:XRReferenceSpace){
    const token=++aimGeneration;
    const next=await session.requestHitTestSource?.({space,entityTypes:["plane"]});
    if(!next)throw new Error("Plane hit testing is unavailable.");
    if(token!==aimGeneration||downSession!==session||placed){next.cancel();return;}
    source=next;
  }
  function cancelDown(){
    rayGeneration++;rayPending=false;lastRayTime=-Infinity;lastSampleTime=-Infinity;retryRayAfter=0;
    try{downSource?.cancel();}catch{/* session ended */}
    downSource=undefined;
  }
  function onReferenceReset(event:XRReferenceSpaceEvent){
    cancelDown();valid=false;hint.visible=false;
    // The reset transform describes the new origin in the previous coordinates.
    // Rebase the placed doorway if that relation is available; never re-aim it.
    if(placed)referenceRevision++;
    if(placed&&!event.transform)anchorValid=false;
    if(placed&&event.transform){
      rebaseMatrix.fromArray(event.transform.inverse.matrix);
      door.position.applyMatrix4(rebaseMatrix);
      rebaseRotation.setFromRotationMatrix(rebaseMatrix);
      door.quaternion.premultiply(rebaseRotation).normalize();
    }
    ground.reset(placed?door.position.y:fromFloorSpace?0:undefined,placed?"rebase":"local-floor");
    if(manualHeight!==undefined)manualHeight=placed?door.position.y:undefined;
  }
  function useReference(reference:XRReferenceSpace){
    if(activeReference===reference)return;
    activeReference?.removeEventListener("reset",onReferenceReset);
    if(activeReference){if(placed){anchorValid=false;referenceRevision++;}cancelDown();ground.reset(placed?door.position.y:fromFloorSpace?0:undefined,placed?"rebase":"local-floor");}
    activeReference=reference;reference.addEventListener("reset",onReferenceReset);
  }
  async function init(session:XRSession,localFloor:boolean){
    dispose();
    fromFloorSpace=localFloor;ground.reset(localFloor?0:undefined);
    downSession=session;
    viewerSpace=await session.requestReferenceSpace("viewer");
    await acquireAim(session,viewerSpace);
    state(ground.height===undefined?"scan-floor":"scan-wall");
  }
  function activate(){enabled=true;state(ground.height===undefined?"scan-floor":"scan-wall");}
  function requestWallRay(reference:XRReferenceSpace,now:number){
    const session=downSession;
    if(!session?.requestHitTestSource||rayPending||now<retryRayAfter||now-lastRayTime<600)return;
    // Hit-test sources are live. Keep the same ray when looking at one wall
    // location; only reissue it when the aimed threshold actually moves.
    if(downSource&&horizontalDistance(target,rayPoint)<.22)return;
    // Start just above the actual viewer, not above an untrusted floor
    // estimate (which could put the ray above the physical ceiling).
    const origin=rayOrigin.copy(target);origin.y=viewer.y+.15;
    pendingRayPoint.copy(target);lastRayTime=now;rayPending=true;
    const token=++rayGeneration;
    try{
      const request=session.requestHitTestSource({space:reference,entityTypes:["plane"],
        offsetRay:new XRRay({x:origin.x,y:origin.y,z:origin.z},{x:0,y:-1,z:0,w:0})});
      if(!request){rayPending=false;retryRayAfter=now+3000;return;}
      void request.then(next=>{
        if(token!==rayGeneration||downSession!==session||activeReference!==reference){next.cancel();return;}
        try{downSource?.cancel();}catch{/* old source ended */}
        downSource=next;rayPoint.copy(pendingRayPoint);
      }).catch(()=>{if(token===rayGeneration)retryRayAfter=performance.now()+3000;})
        .finally(()=>{if(token===rayGeneration)rayPending=false;});
    }catch{rayPending=false;retryRayAfter=now+3000;}
  }
  function plausibleFloor(y:number){return Number.isFinite(y)&&y<viewer.y-.25&&y>viewer.y-3.5;}
  function sampleWallFloor(frame:XRFrame,reference:XRReferenceSpace){
    if(!downSource||horizontalDistance(rayPoint,target)>.36)return undefined;
    let lowest:number|undefined;
    // A downward ray can hit furniture before the floor. If the runtime
    // provides several horizontal planes, keep the lowest plausible one.
    for(const result of frame.getHitTestResults(downSource)){
      const sample=result.getPose(reference);if(!sample)continue;
      sampleMatrix.fromArray(sample.transform.matrix);
      sampleNormal.setFromMatrixColumn(sampleMatrix,1).normalize();
      if(sampleNormal.dot(up)<.85)continue;
      samplePoint.setFromMatrixPosition(sampleMatrix);
      if(!plausibleFloor(samplePoint.y)||horizontalDistance(samplePoint,rayPoint)>.35)continue;
      if(lowest===undefined||samplePoint.y<lowest)lowest=samplePoint.y;
    }
    return lowest;
  }
  function update(frame:XRFrame|undefined,reference:XRReferenceSpace|null){
    if(!enabled||!frame||!reference||(!placed&&!source))return;
    useReference(reference);
    const view=frame.getViewerPose(reference);
    if(!view||view.emulatedPosition){if(!placed){valid=false;hint.visible=false;reticle.visible=false;state("unavailable");}return;}
    const now=performance.now();
    viewer.set(view.transform.position.x,view.transform.position.y,view.transform.position.z);
    viewerQ.set(view.transform.orientation.x,view.transform.orientation.y,view.transform.orientation.z,view.transform.orientation.w);
    let hasWall=false,aimedFloor:number|undefined;
    if(placed){
      // Keep the ray just in front of the placed door even if the viewer turns
      // away. Only Y can change after placement; XZ and rotation remain locked.
      normal.copy(front).applyQuaternion(door.quaternion);normal.y=0;normal.normalize();
      target.copy(door.position).addScaledVector(normal,.15);hasWall=true;
    }else{
      reticle.position.copy(forward).applyQuaternion(viewerQ).multiplyScalar(1.3).add(viewer);
      reticle.quaternion.copy(viewerQ);reticle.visible=true;
      const hit=source&&frame.getHitTestResults(source)[0]?.getPose(reference);
      if(hit){
        hitMatrix.fromArray(hit.transform.matrix);
        hitNormal.setFromMatrixColumn(hitMatrix,1).normalize();
        hitPoint.setFromMatrixPosition(hitMatrix);
        if(hitNormal.dot(up)>.85&&plausibleFloor(hitPoint.y))aimedFloor=hitPoint.y;
        else if(Math.abs(hitNormal.y)<.25){
          normal.copy(hitNormal);normal.y=0;normal.normalize();
          target.copy(viewer).sub(hitPoint);target.y=0;
          const distance=target.length();
          if(distance>=.45&&distance<=8){
            if(normal.dot(target)<0)normal.negate();
            target.copy(hitPoint).addScaledVector(normal,.15);hasWall=true;
          }
        }
      }
    }
    // Always refine, even when local-floor supplied an initial y=0.
    // Poll measurements at 5 Hz; the compositor/render loop stays independent.
    if(hasWall)requestWallRay(reference,now);
    if(now-lastSampleTime>=195){
      lastSampleTime=now;
      const measured=aimedFloor??(hasWall?sampleWallFloor(frame,reference):undefined);
      if(measured!==undefined)ground.observe(measured,now,aimedFloor!==undefined?"aimed-floor":"wall-ray");
    }
    lastWall=hasWall;
    const estimated=ground.advance(now,placed ? .50 : .85);
    const floorY=manualHeight??estimated;
    if(placed){
      if(floorY!==undefined)door.position.y=floorY;
      return;
    }
    valid=false;hint.visible=false;
    if(hasWall&&floorY!==undefined){
      const pose=wallPose(hitMatrix.elements,viewer,floorY);
      if(pose){
        hint.position.copy(pose.position);hint.quaternion.copy(pose.quaternion);
        hint.visible=true;reticle.visible=false;valid=true;
      }
    }
    state(valid?"candidate":floorY===undefined?"scan-floor":"scan-wall");
  }
  function place(){
    if(!enabled||!valid||placed)return false;
    door.position.copy(hint.position);door.quaternion.copy(hint.quaternion);
    door.visible=true;hint.visible=false;reticle.visible=false;valid=false;placed=true;
    // The viewer hit test is no longer needed. Keep only the live floor ray
    // during the garden experience, preserving the previous native ray budget.
    cancelAim();state("placed");emitPlaced("ar",door);return true;
  }
  function adjustHeight(delta:number){
    if(!enabled||(!placed&&!lastWall)||!Number.isFinite(delta))return false;
    const base=manualHeight??(placed?door.position.y:ground.height??viewer.y-1.6);
    manualHeight=THREE.MathUtils.clamp(base+delta,viewer.y-3.5,viewer.y+1);
    if(placed)door.position.y=manualHeight;
    else if(hint.visible)hint.position.y=manualHeight;
    return true;
  }
  function autoHeight(){if(manualHeight!==undefined&&ground.target!==undefined)ground.height=manualHeight;manualHeight=undefined;}
  function reset(){
    placed=false;valid=false;anchorValid=true;door.visible=false;hint.visible=false;manualHeight=undefined;lastWall=false;
    cancelDown();
    state(ground.height===undefined?"scan-floor":"scan-wall");
    if(!source&&downSession&&viewerSpace)void acquireAim(downSession,viewerSpace).catch(()=>{if(!placed&&downSession)state("unavailable");});
  }
  function dispose(){
    cancelAim();cancelDown();activeReference?.removeEventListener("reset",onReferenceReset);activeReference=null;
    downSession=undefined;viewerSpace=undefined;enabled=false;valid=false;placed=false;anchorValid=true;referenceRevision=0;
    ground.reset();manualHeight=undefined;lastWall=false;lastState=undefined;hint.visible=false;reticle.visible=false;door.visible=false;
  }
  return {init,activate,update,place,reset,dispose,adjustHeight,autoHeight,hint,door,observeReference:useReference,get referenceRevision(){return referenceRevision;},get isPlaced(){return placed;},get active(){return enabled;},get anchorValid(){return anchorValid;},
    get diagnostics(){return {...ground.diagnostics,manualHeight:manualHeight??null,rayActive:!!downSource,rayPending,placed,doorPosition:door.position.toArray()};}};
}
