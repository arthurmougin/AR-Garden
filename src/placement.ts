import * as THREE from "three";
import { addBackKnob } from "./doorBackKnob";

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
  return {scene, hint, door, draw, reset, place, suspend, get placed(){return placed;}};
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
  let source:XRHitTestSource|undefined;
  let downSource:XRHitTestSource|undefined;
  let downRaySpace:XRReferenceSpace|undefined;
  let downSession:XRSession|undefined;
  let rayPending=false, lastRayTime=0;
  const lastRayPoint=new THREE.Vector3(1e6,1e6,1e6);
  let floorY:number|undefined;
  let fromFloorSpace=false, enabled=false, placed=false, valid=false, lastState:PlacementState|undefined;
  const viewer=new THREE.Vector3(), viewerQ=new THREE.Quaternion(), hitNormal=new THREE.Vector3(), hitPoint=new THREE.Vector3();
  const hitMatrix=new THREE.Matrix4(), forward=new THREE.Vector3(0,0,-1);
  function state(next:PlacementState){ if(lastState!==next){lastState=next;emitState("ar",next);} }
  async function init(session:XRSession, localFloor:boolean){
    dispose();
    fromFloorSpace=localFloor;floorY=localFloor?0:undefined;
    downSession=session;
    downRaySpace=await session.requestReferenceSpace(localFloor?"local-floor":"local");
    const space=await session.requestReferenceSpace("viewer");
    source=await session.requestHitTestSource?.({space,entityTypes:["plane"]});
    if(!source)throw new Error("Plane hit testing is unavailable.");
    state(floorY===undefined?"scan-floor":"scan-wall");
  }
  function activate(){enabled=true;state(floorY===undefined?"scan-floor":"scan-wall");}
  function update(frame:XRFrame|undefined, reference:XRReferenceSpace|null){
    if(!enabled||!source||!frame||!reference||placed)return;
    const view=frame.getViewerPose(reference);
    if(!view){valid=false;hint.visible=false;reticle.visible=false;state('unavailable');return;}
    viewer.set(view.transform.position.x,view.transform.position.y,view.transform.position.z);
    viewerQ.set(view.transform.orientation.x,view.transform.orientation.y,view.transform.orientation.z,view.transform.orientation.w);
    reticle.position.copy(viewer).add(forward.clone().applyQuaternion(viewerQ).multiplyScalar(1.3));
    reticle.quaternion.copy(viewerQ);reticle.visible=true;
    // If the device supports arbitrary rays, sample the floor 10 cm in front of
    // the wall. This avoids requiring the user to aim at the exact intersection.
    const downHit=downSource && frame.getHitTestResults(downSource)[0]?.getPose(reference);
    if(downHit) {
      const downMatrix=new THREE.Matrix4().fromArray(Array.from(downHit.transform.matrix));
      const n=new THREE.Vector3().setFromMatrixColumn(downMatrix,1).normalize();
      const p=new THREE.Vector3().setFromMatrixPosition(downMatrix);
      if(n.dot(up)>.85 && p.y<viewer.y-.45 && p.y>viewer.y-3.5) {
        floorY=fromFloorSpace && Math.abs(p.y)<.22 ? 0 : p.y;
      }
    }
    const hit=frame.getHitTestResults(source)[0]?.getPose(reference);
    valid=false;hint.visible=false;
    if(hit){
      hitMatrix.fromArray(hit.transform.matrix);
      hitNormal.setFromMatrixColumn(hitMatrix,1).normalize();
      hitPoint.setFromMatrixPosition(hitMatrix);
      if(floorY===undefined && Math.abs(hitNormal.y)<.25 && downSession && downRaySpace
        && !rayPending && (performance.now()-lastRayTime>450)
        && lastRayPoint.distanceTo(hitPoint)>.15){
        const normal=hitNormal.clone(); normal.y=0;normal.normalize();
        const toViewer=viewer.clone().sub(hitPoint);toViewer.y=0;
        if(normal.dot(toViewer)<0)normal.negate();
        const origin=hitPoint.clone().addScaledVector(normal,.10);
        origin.y+=.10;
        lastRayPoint.copy(hitPoint);
        lastRayTime=performance.now();
        rayPending=true;
        const old=downSource;
        // An unsupported local-space ray is nonfatal: floor scan still works.
        const currentSession=downSession!;
        const currentRaySpace=downRaySpace!;
        const downRequest = currentSession.requestHitTestSource!({
          space:currentRaySpace,
          entityTypes:["plane"],
          offsetRay:new XRRay(
            {x:origin.x,y:origin.y,z:origin.z},
            {x:0,y:-1,z:0,w:0}
          ),
        });
        if(downRequest) void downRequest.then(next=>{
          if(downSession){downSource=next;old?.cancel();}
          else next.cancel();
        }).catch(()=>{}).finally(()=>{rayPending=false;});
        else rayPending=false;
      }
      // A floor scan is needed only if local-floor is not provided. Refine the estimate
      // on a clearly horizontal, low surface when local-floor is available.
      if(hitNormal.dot(up)>.85 && hitPoint.y<viewer.y-.60){
        if((!fromFloorSpace&&floorY===undefined)||(fromFloorSpace&&Math.abs(hitPoint.y)<.20))floorY=hitPoint.y;
      }
      if(floorY!==undefined){
        const pose=wallPose(hit.transform.matrix,viewer,floorY);
        if(pose){
          hint.position.copy(pose.position);hint.quaternion.copy(pose.quaternion);
          hint.visible=true;reticle.visible=false;valid=true;
        }
      }
    }
    state(valid?"candidate":floorY===undefined?"scan-floor":"scan-wall");
  }
  function place(){
    if(!enabled||!valid||placed)return false;
    door.position.copy(hint.position);door.quaternion.copy(hint.quaternion);
    door.visible=true;hint.visible=false;reticle.visible=false;valid=false;placed=true;
    state("placed");emitPlaced("ar",door);return true;
  }
  function reset(){
    placed=false;valid=false;door.visible=false;hint.visible=false;
    state(floorY===undefined?"scan-floor":"scan-wall");
  }
  function dispose(){
    try {source?.cancel();downSource?.cancel();} catch { /* session may already have ended */ }
    downSource=undefined;downRaySpace=undefined;downSession=undefined;
    rayPending=false;lastRayTime=0;lastRayPoint.set(1e6,1e6,1e6);
    source=undefined;enabled=false;valid=false;placed=false;
    floorY=undefined;lastState=undefined;hint.visible=false;reticle.visible=false;door.visible=false;
  }
  return {init,activate,update,place,reset,dispose,hint,door,get isPlaced(){return placed;}};
}
