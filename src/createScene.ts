import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { KTX2Loader } from "three/addons/loaders/KTX2Loader.js";
import { initRenderer } from "./initRenderer";
import { makePlacementRoom, makeARPlacement } from "./placement";
import { makePortal } from "./portal";
import { getExperienceManifest } from "./assetManifest";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { XREstimatedLight } from "three/addons/webxr/XREstimatedLight.js";

type AssetName = "garden" | "sky" | "door";
export type LoadUpdate = {
  phase: "download" | "decode" | "gpu" | "ready";
  bytes: number;
  total: number | null;
  completed: number;
};

export async function createScene(onProgress: (progress: LoadUpdate) => void) {
  const manifest = await getExperienceManifest();
  // The actual experience can opt in to a Gaussian profile. Normal builds retain the mesh default.
  const profile=new URLSearchParams(location.search).get("garden");
  const gaussianProfile=profile==="splat"||(profile!=="mesh"&&import.meta.env.VITE_GAUSSIAN_EXPERIENCE==="1");
  const renderer = initRenderer(gaussianProfile);
  // Prefer GPU block compression only when the device advertises a suitable
  // texture-compression extension. Legacy JPEG/PNG works everywhere else.
  const context = renderer.getContext();
  const hasCompressedGPUTextures = renderer.capabilities.isWebGL2 || [
    "WEBGL_compressed_texture_astc",
    "WEBGL_compressed_texture_etc",
    "WEBGL_compressed_texture_etc1",
    "WEBGL_compressed_texture_s3tc",
    "WEBGL_compressed_texture_pvrtc",
    "EXT_texture_compression_bptc",
  ].some(extension => Boolean(context.getExtension(extension)));
  const preferKTX2 = Boolean(hasCompressedGPUTextures && manifest.doorKtx2);
  const assetPaths = {
    garden: manifest.garden,
    sky: manifest.sky,
    door: (preferKTX2 ? manifest.doorKtx2! : manifest.door),
  };
  const controller = new AbortController();
  const keys = (Object.keys(assetPaths) as AssetName[]).filter(key=>!gaussianProfile||key==="door");
  const state = new Map(keys.map(key => [key, {bytes: 0, total: null as number | null, done: false}]));
  const update = (phase: LoadUpdate["phase"]) => {
    const all = [...state.values()];
    onProgress({
      phase,
      bytes: all.reduce((n, item) => n + item.bytes, 0),
      total: all.every(item => item.total !== null) ? all.reduce((n, item) => n + item.total!, 0) : null,
      completed: all.filter(item => item.done).length,
    });
  };
  const loader = new GLTFLoader();
  const ktx2Loader = preferKTX2
    ? new KTX2Loader().setTranscoderPath(import.meta.env.BASE_URL + "basis/").detectSupport(renderer)
    : null;
  if (ktx2Loader) loader.setKTX2Loader(ktx2Loader);
  const load = async (key: AssetName, path = assetPaths[key]) => {
    const url = new URL(import.meta.env.BASE_URL + path, location.href);
    const response = await fetch(url, {signal: controller.signal});
    if (!response.ok) throw new Error(`${key}: HTTP ${response.status}`);
    const status = state.get(key)!;
    status.bytes = 0;
    status.total = null;
    status.done = false;
    const rawTotal = Number(response.headers.get("content-length"));
    status.total = rawTotal > 0 && !response.headers.get("content-encoding") ? rawTotal : null;
    const reader = response.body?.getReader();
    let buffer: ArrayBuffer;
    if (reader) {
      const chunks: Uint8Array[] = [];
      while (true) {
        const {done, value} = await reader.read();
        if (done) break;
        chunks.push(value);
        status.bytes += value.byteLength;
        update("download");
      }
      const merged = new Uint8Array(status.bytes);
      let offset = 0;
      for (const chunk of chunks) { merged.set(chunk, offset); offset += chunk.byteLength; }
      buffer = merged.buffer;
    } else {
      buffer = await response.arrayBuffer();
      status.bytes = buffer.byteLength;
    }
    status.total = status.bytes;
    status.done = true;
    update("download");
    return {key, buffer, base: new URL(".", url).href};
  };
  const camera = new THREE.PerspectiveCamera(43, window.innerWidth / window.innerHeight, .03, 400);
  const xrCamera = new THREE.PerspectiveCamera(70, 1, .02, 400);
  try {
    update("download");
    const fetched = await Promise.all(keys.map(async (key) => {
      try {
        return await load(key);
      } catch (error) {
        if (key !== "door" || !preferKTX2) throw error;
        console.warn("KTX2 door download failed; using compatible GLB", error);
        return load("door", manifest.door);
      }
    }));
    update("decode");
    const parsed = await Promise.all(fetched.map(async ({key, buffer, base}) => {
      try {
        return [key, await loader.parseAsync(buffer, base)] as const;
      } catch (error) {
        if (key !== "door" || !preferKTX2) throw error;
        console.warn("KTX2 door decode failed; using compatible GLB", error);
        const fallback = await load("door", manifest.door);
        return [key, await loader.parseAsync(fallback.buffer, fallback.base)] as const;
      }
    }));
    ktx2Loader?.dispose();
    const loadedAssets = Object.fromEntries(parsed);
    const assets = {garden:new THREE.Group(),sky:new THREE.Group(),...Object.fromEntries(parsed.map(([key,gltf])=>[key,gltf.scene]))} as Record<AssetName, THREE.Group>;
    // No original garden or sky GLB is fetched in the Gaussian profile.
    const gaussian=gaussianProfile?await (await import("./gaussianGarden")).makeGaussianGarden(renderer):undefined;
    if(gaussian)Object.assign(window,{gaussianExperience:gaussian});
    const doorClips = loadedAssets.door.animations;
    // Keep the garden and its shell prepared, completely separate from the real/virtual room.
    // The portal renderer will use them only after the actual door opens.
    const room = makePlacementRoom(assets.door, renderer, camera, doorClips);
    const xrScene = new THREE.Scene();
    const placementAR = makeARPlacement(assets.door,xrScene,doorClips);
    // One small prefiltered reflection environment, shared by both door modes.
    // It does not light the garden, and serves as fallback for XR light estimation.
    const environmentGenerator=new THREE.PMREMGenerator(renderer);
    const environmentRoom=new RoomEnvironment();
    const doorEnvironment=environmentGenerator.fromScene(environmentRoom,.05);
    environmentRoom.dispose();environmentGenerator.dispose();
    const portalSettings = {sourceEntrance:gaussian?.sourceEntrance??new THREE.Vector3(...manifest.gardenEntrance),gardenYaw:manifest.gardenYawRadians,fallbackEnvironment:doorEnvironment.texture,gaussian};
    const screenPortal = makePortal(assets, room.door, portalSettings);
    const arPortal = makePortal(assets, placementAR.door, portalSettings);
    // Placement poses stay independent of animation. Both modes use the same
    // run-time shader; no GLB/material asset is modified.
    window.addEventListener("garden:door-placed", event=>{
      const {mode,door}=(event as CustomEvent<{mode:"screen"|"ar",door:THREE.Group}>).detail;
      if(mode==="screen"&&door===room.door)screenPortal.appear("screen");
      if(mode==="ar"&&door===placementAR.door)arPortal.appear("ar");
    });
    // The light estimate is used only for the door and a small entrance fill.
    // The rest of the garden retains its authored lighting.
    const xrEstimatedLight = new XREstimatedLight(renderer,false);
    xrEstimatedLight.addEventListener("estimationstart",()=>arPortal.setEstimatedLight(xrEstimatedLight));
    xrEstimatedLight.addEventListener("estimationend",()=>arPortal.setEstimatedLight(null));
    // Flat-screen experience: approach, cross the doorway, and look around.
    // This state never runs in immersive AR, where the actual camera remains tracked.
    type ScreenTourPhase="door"|"approach"|"inside";
    let screenPhase:ScreenTourPhase="door";
    let approachStart=0;
    let approachFrom=new THREE.Vector3();
    let approachTo=new THREE.Vector3();
    let approachQuaternion=new THREE.Quaternion();
    const approachDuration=2800;
    let cameraYaw=0,cameraPitch=0;
    const drag={active:false,id:-1,x:0,y:0};
    const canvas=renderer.domElement;
    let insideRAF=0;
    // Explicit test-only FPS HUD for the screen and WebXR DOM overlay.
    const perfEnabled=gaussianProfile&&new URLSearchParams(location.search).has("perf");
    let perfStart=0,perfFrames=0;
    const perfLabels:HTMLDivElement[]=[];
    if(perfEnabled){
      renderer.info.autoReset=false;
      for(const host of [document.body,document.getElementById("xr-overlay")]){
        if(!host)continue;
        const el=document.createElement("div");el.setAttribute("aria-label","Performance");
        Object.assign(el.style,{position:"fixed",right:".5rem",top:"max(.5rem, env(safe-area-inset-top))",zIndex:"9999",background:"rgba(0,0,0,.72)",color:"#fff",font:"11px monospace",padding:"5px 7px",borderRadius:"5px",pointerEvents:"none"});
        host.append(el);perfLabels.push(el);
      }
    }
    function noteFrame(time:number){
      if(!perfEnabled)return;
      if(!perfStart)perfStart=time;perfFrames++;
      if(time-perfStart<600)return;
      const fps=1000*perfFrames/(time-perfStart),mode=renderer.xr.isPresenting?"XR":"FLAT";
      const label=mode+" "+fps.toFixed(0)+" FPS · "+renderer.info.render.calls+" calls · "+Math.round((gaussian?.profile.activeSplats??0)/1000)+"k splats";
      for(const el of perfLabels)el.textContent=label;
      if(perfLabels[0])perfLabels[0].hidden=renderer.xr.isPresenting;
      perfStart=time;perfFrames=0;
    }
    const drawPreview = (time=performance.now()) => {
      if(renderer.xr.isPresenting)return;
      if(perfEnabled)renderer.info.reset();
      if(screenPhase==="door"){
        room.draw();
        screenPortal.render(renderer,camera,time);
        noteFrame(time);
        if(screenPortal.isOpening||screenPortal.isAppearing){
          requestAnimationFrame(drawPreview);
          return;
        }
        if(screenPortal.isOpen){
          screenPhase="approach";
          approachStart=time;
          approachFrom.copy(camera.position);
          room.door.updateWorldMatrix(true,false);
          approachTo.copy(room.door.localToWorld(new THREE.Vector3(0,1.58,-1.15)));
          approachQuaternion.setFromEuler(new THREE.Euler(0,0,0,"YXZ"));
          window.dispatchEvent(new Event("garden:screen-approaching"));
          requestAnimationFrame(drawPreview);
        }
        return;
      }
      if(screenPhase==="approach"){
        const t=Math.max(0,Math.min(1,(time-approachStart)/approachDuration));
        const eased=t*t*(3-2*t);
        camera.position.copy(approachFrom).lerp(approachTo,eased);
        camera.quaternion.slerp(approachQuaternion,eased);
        // Keep the doorway mask until the eye has crossed the threshold.
        const positionInDoor=room.door.worldToLocal(camera.position.clone());
        if(positionInDoor.z>0){
          room.draw();
          screenPortal.render(renderer,camera,time);
        } else {
          screenPortal.renderInside(renderer,camera,time);
        }
        noteFrame(time);
        if(t<1){
          requestAnimationFrame(drawPreview);
        } else {
          screenPhase="inside";
          cameraYaw=0;cameraPitch=0;
          camera.rotation.set(0,0,0,"YXZ");
          if(gaussian){camera.fov=64;camera.updateProjectionMatrix();}
          window.dispatchEvent(new Event("garden:screen-exploring"));
          screenPortal.renderInside(renderer,camera,time);
          if(gaussian&&!insideRAF)insideRAF=requestAnimationFrame(t=>{insideRAF=0;drawPreview(t);});
        }
        return;
      }
      screenPortal.renderInside(renderer,camera,time);
      noteFrame(time);
      if(gaussian&&!insideRAF)insideRAF=requestAnimationFrame(t=>{insideRAF=0;drawPreview(t);});
    };
    const resetScreenCamera=()=>{
      if(insideRAF)cancelAnimationFrame(insideRAF);insideRAF=0;
      drag.active=false;
      screenPhase="door";
      camera.position.set(0,1.47,4.5);
      camera.lookAt(0,1.18,0);
      camera.fov=43;camera.updateProjectionMatrix();
      window.dispatchEvent(new Event("garden:screen-tour-ended"));
    };
    const startScreen = () => {
      resetScreenCamera();
      screenPortal.close();room.reset();room.place();
      drawPreview();
    };
    const resetScreen = startScreen;
    const openScreenDoor = () => {
      if(screenPhase!=="door")return false;
      const started=screenPortal.open();
      if(started)drawPreview();
      return started;
    };
    const exitScreenTour=()=>{startScreen();};
    function turnCamera(dx:number,dy:number){
      cameraYaw-=dx*.0032;
      cameraPitch=THREE.MathUtils.clamp(cameraPitch-dy*.0032,-Math.PI/2+.04,Math.PI/2-.04);
      camera.rotation.set(cameraPitch,cameraYaw,0,"YXZ");
      drawPreview();
    }
    canvas.addEventListener("pointerdown",e=>{
      if(screenPhase!=="inside"||renderer.xr.isPresenting)return;
      drag.active=true;drag.id=e.pointerId;drag.x=e.clientX;drag.y=e.clientY;
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener("pointermove",e=>{
      if(!drag.active||drag.id!==e.pointerId||screenPhase!=="inside")return;
      const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
      drag.x=e.clientX;drag.y=e.clientY;
      turnCamera(dx,dy);
    });
    const finishDrag=(e:PointerEvent)=>{
      if(drag.id!==e.pointerId)return;
      drag.active=false;drag.id=-1;
      if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);
    };
    canvas.addEventListener("pointerup",finishDrag);
    canvas.addEventListener("pointercancel",finishDrag);
    canvas.addEventListener("lostpointercapture",()=>{drag.active=false;drag.id=-1;});
    window.addEventListener("keydown",e=>{
      if(screenPhase!=="inside"||renderer.xr.isPresenting||e.altKey||e.ctrlKey||e.metaKey)return;
      if(e.key==="ArrowLeft")turnCamera(-24,0);
      else if(e.key==="ArrowRight")turnCamera(24,0);
      else if(e.key==="ArrowUp")turnCamera(0,-24);
      else if(e.key==="ArrowDown")turnCamera(0,24);
      else return;
      e.preventDefault();
    });
    function rayHitsDoor(origin:THREE.Vector3, direction:THREE.Vector3, target:THREE.Group) {
      target.updateMatrixWorld(true);
      const inv=target.matrixWorld.clone().invert();
      const o=origin.clone().applyMatrix4(inv), d=direction.clone().transformDirection(inv);
      if(Math.abs(d.z)<1e-5)return false;
      const t=-o.z/d.z;
      o.addScaledVector(d,t);
      return t>0 && Math.abs(o.x)<.56 && o.y>0 && o.y<2.12;
    }
    // Touching the displayed door opens it; the button remains an accessible alternative.
    renderer.domElement.addEventListener("pointerup",e=>{
      if(renderer.xr.isPresenting||!room.placed||screenPhase!=="door")return;
      const rect=renderer.domElement.getBoundingClientRect();
      const pointer=new THREE.Vector2((e.clientX-rect.left)/rect.width*2-1,-((e.clientY-rect.top)/rect.height)*2+1);
      const ray=new THREE.Raycaster();ray.setFromCamera(pointer,camera);
      if(rayHitsDoor(ray.ray.origin,ray.ray.direction,room.door))openScreenDoor();
    });
    update("gpu");
    room.door.visible=true;
    await renderer.compileAsync(room.scene,camera);
    room.door.visible=false;
    drawPreview();
    update("ready");
    window.addEventListener("resize", () => {
      if(renderer.xr.isPresenting)return;
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight, false);
      drawPreview();
    });
    let session: XRSession | null = null;
    async function enterAR(overlay: HTMLElement) {
      if (!navigator.xr) throw new Error("WebXR is unavailable on this device.");
      // Request directly from the Wake in AR gesture. No second camera API is used.
      const granted = await navigator.xr.requestSession("immersive-ar", {
        requiredFeatures: ["hit-test"],
        optionalFeatures: ["dom-overlay","local-floor","light-estimation"],
        domOverlay: {root: overlay},
      });
      try {
        let localFloor = false;
        try { await granted.requestReferenceSpace("local-floor");localFloor=true; } catch { /* fall back to a real floor scan */ }
        await placementAR.init(granted,localFloor);
        renderer.xr.enabled = true;
        renderer.xr.setReferenceSpaceType(localFloor?"local-floor":"local");
        renderer.setClearColor(0x000000,0);
        await renderer.xr.setSession(granted);
        room.suspend();session=granted;
        const select = (event: XRInputSourceEvent) => {
          if(session!==granted)return;
          if(!placementAR.isPlaced){placementAR.place();return;}
          const ref=renderer.xr.getReferenceSpace();
          if(!ref)return;
          const pose=event.frame.getPose(event.inputSource.targetRaySpace,ref);
          if(!pose)return;
          const {position,orientation}=pose.transform;
          const origin=new THREE.Vector3(position.x,position.y,position.z);
          const direction=new THREE.Vector3(0,0,-1).applyQuaternion(
            new THREE.Quaternion(orientation.x,orientation.y,orientation.z,orientation.w));
          if(rayHitsDoor(origin,direction,placementAR.door))arPortal.open();
        };
        granted.addEventListener("select",select);
        perfStart=0;perfFrames=0;
        renderer.setAnimationLoop((_time,frame) => {
          if(perfEnabled)renderer.info.reset();
          placementAR.update(frame,renderer.xr.getReferenceSpace());
          renderer.render(xrScene,xrCamera);
          arPortal.render(renderer,xrCamera,_time);
          noteFrame(_time);
        });
        granted.addEventListener("end", () => {
          granted.removeEventListener("select",select);
          arPortal.close();
          arPortal.setEstimatedLight(null);
          placementAR.dispose();
          session = null;
          renderer.setAnimationLoop(null);
          renderer.xr.enabled=false;
          renderer.setSize(window.innerWidth,window.innerHeight,false);
          window.dispatchEvent(new Event("garden:ar-ended"));
        }, {once: true});
        window.dispatchEvent(new CustomEvent("garden:ar-ready", {
          detail: {renderer, scene: xrScene, camera: xrCamera, session: granted, assets,
            placement:placementAR},
        }));
        return {hasOverlay:!!granted.domOverlayState, localFloor};
      } catch (error) {
        placementAR.dispose();
        await granted.end().catch(() => {});
        renderer.xr.enabled=false;
        throw error;
      }
    }
    return {renderer, scene:room.scene, camera, assets, drawPreview,
      startScreenPlacement:startScreen, suspendScreenPlacement:room.suspend,
      placeScreenDoor:room.place, resetScreenDoor:resetScreen, openScreenDoor,exitScreenTour,
      enterAR, activateARPlacement:placementAR.activate, placeARDoor:placementAR.place,
      openARDoor:arPortal.open, resetARDoor:() => {arPortal.close();placementAR.reset();},
      exitAR: () => session?.end()};
  } catch (error) {
    controller.abort();
    renderer.dispose();
    throw error;
  }
}
export type GardenScene = Awaited<ReturnType<typeof createScene>>;
