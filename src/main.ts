import "./style.css";
import "./prologue.css";
import type { GardenScene, LoadUpdate } from "./createScene";
import type { PlacementMode, PlacementState } from "./placement";

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const button = (id: string) => byId<HTMLButtonElement>(id);
const pages = ["warning", "setup", "dream", "ready"] as const;
type Page = typeof pages[number];
let current: Page | "waking" | "xr-requesting" | "xr-waking" | "xr" = "warning";
let garden: GardenScene | undefined;
let loadAttempt = 0;
let loading = false;
let storyDone = false;
let loaded = false;
let failed = false;
let xrSupported = false;
let audio: AudioContext | undefined;
let soundEnabled = false;
let latestLoad:LoadUpdate|null=null,lastLoadPaint=0;
let motionStatus="off",autoMotionWanted=false,motionPermissionGranted=false,motionPromptPending=false;
const motionCapable=typeof window.DeviceOrientationEvent!=="undefined"&&
  (navigator.maxTouchPoints>0||matchMedia("(pointer:coarse)").matches);
let storyTimers: number[] = [];
let wakeGeneration=0;
let screenState:PlacementState="candidate", xrState:PlacementState="scan-wall";
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
const WAKE_DURATION_MS = 4800;
document.documentElement.style.setProperty("--wake-duration", `${WAKE_DURATION_MS}ms`);
const lines = [...document.querySelectorAll<HTMLElement>(".dream-lines .line")];
const progress = byId<HTMLProgressElement>("load-progress");
const overlay=byId("xr-overlay");
const motionButton=button("motion"),recenterButton=button("recenter"),setupMotion=button("setup-motion");
setupMotion.hidden=!motionCapable;
motionButton.hidden=!motionCapable;recenterButton.hidden=true;
function syncMotion(){
  motionButton.setAttribute("aria-pressed",String(motionStatus==="active"||motionStatus==="waiting"));
  motionButton.textContent=motionStatus==="active"?"Motion on":motionStatus==="waiting"?"Motion connecting...":"Enable motion";
  motionButton.title=motionStatus==="denied"||motionStatus==="unavailable"?"Motion unavailable; drag to look around.":"Toggle motion controls";
  recenterButton.hidden=false;
  setupMotion.setAttribute("aria-pressed",String(autoMotionWanted));
  setupMotion.disabled=motionPromptPending;
  byId("setup-motion-detail").textContent=motionPromptPending?"Requesting motion access...":autoMotionWanted?"Enabled for the on-screen experience.":motionStatus==="denied"?"Permission declined. Drag to look around instead.":"Move your phone to look around on screen.";
}
window.addEventListener("garden:motion-status",event=>{
  motionStatus=(event as CustomEvent<{status:string}>).detail.status;
  if(motionStatus==="denied")autoMotionWanted=false;
  syncMotion();
  if(current==="ready"&&!button("leave-tour").hidden)
    byId("entry-status").textContent=motionStatus==="active"?"Move your phone or drag to look around.":"Drag to look around. Arrow keys also work.";
});
function autoEnableMotion(){if(garden&&motionCapable&&autoMotionWanted)void garden.enableMotion(motionPermissionGranted);}
// Request permission directly from the setup gesture, independently of asset loading
// or XR support. Remember the choice until the user actually enters flat mode.
async function requestMotion(){
  if(!motionCapable||motionPromptPending)return;
  motionPromptPending=true;syncMotion();
  try{
    const ctor=window.DeviceOrientationEvent as typeof DeviceOrientationEvent&{requestPermission?:()=>Promise<string>};
    motionPermissionGranted=!ctor.requestPermission||await ctor.requestPermission()==="granted";
    autoMotionWanted=motionPermissionGranted;
    if(!motionPermissionGranted)motionStatus="denied";
    else{motionStatus="off";if(current==="ready")autoEnableMotion();}
  }catch{motionPermissionGranted=autoMotionWanted=false;motionStatus="denied";}
  finally{motionPromptPending=false;syncMotion();}
}
setupMotion.onclick=()=>{
  if(autoMotionWanted){autoMotionWanted=false;garden?.disableMotion();syncMotion();}
  else void requestMotion();
};
motionButton.onclick=()=>{
  if(!garden||current!=="ready")return;
  if(motionStatus==="active"||motionStatus==="waiting"){
    autoMotionWanted=false;garden.disableMotion();
  }else void requestMotion();
};
recenterButton.onclick=()=>garden?.recenterScreen();
syncMotion();

function show(page: Page) {
  current = page;
  document.body.dataset.stage = page;
  for (const id of pages) byId(id).hidden = id !== page;
  window.scrollTo(0,0);
  byId(page + "-title").focus({preventScroll: true});
}
function syncSound() {
  button("sound").setAttribute("aria-pressed", String(soundEnabled));
  button("mute").textContent = button("ready-mute").textContent = soundEnabled ? "Sound on · Mute" : "Sound off · Enable";
}
function toggleSound() {
  if (soundEnabled) {
    soundEnabled = false;
    void audio?.suspend().catch(() => {});
    syncSound();
    return;
  }
  try {
    audio ??= new AudioContext();
    const context = audio;
    soundEnabled = true;
    syncSound();
    void context.resume().catch(() => { soundEnabled = false; syncSound(); });
  } catch {
    soundEnabled = false;
    syncSound();
  }
}
function chime(index: number) {
  if (!soundEnabled || audio?.state !== "running") return;
  const ctx = audio;
  const now = ctx.currentTime;
  const bell = ctx.createOscillator();
  const gain = ctx.createGain();
  bell.type = "sine";
  bell.frequency.value = [329.63, 440, 392][index] ?? 329.63;
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(.055, now + .045);
  gain.gain.exponentialRampToValueAtTime(.0001, now + .9);
  bell.connect(gain).connect(ctx.destination);
  bell.start(now);
  bell.stop(now + 1);
}
button("sound").onclick = button("mute").onclick = button("ready-mute").onclick = toggleSound;
syncSound();

async function detectXR() {
  try { xrSupported = !!navigator.xr && await navigator.xr.isSessionSupported("immersive-ar"); } catch { xrSupported = false; }
  byId("xr-status").textContent = xrSupported
    ? "Available on this device."
    : "Unavailable · virtual room instead.";
  byId("xr-indicator").classList.toggle("available", xrSupported);
  byId("setup-hint").hidden = !xrSupported;
  syncReady();
}
void detectXR();
button("accept").onclick = () => {
  document.title = "Garden of Sanctuary · Fan experience";
  show("setup");
};
button("back").onclick = () => { document.title = "AR Garden · The Wandering Inn"; show("warning"); };

function syncReady() {
  const ready=loaded&&storyDone&&!failed;
  button("wake").hidden = !ready;
  button("enter-ar").hidden = !(ready&&xrSupported);
  button("wake").textContent = xrSupported ? "Wake up on screen" : "Wake up";
  button("wake").classList.toggle("secondary-button",xrSupported);
  button("skip").hidden = storyDone;
  button("retry").hidden = !(failed&&storyDone);
  // The thin screen-edge progress bar is visible throughout the preload.
  // Detailed status appears only after the prologue if loading is unfinished.
  const waiting=storyDone&&!loaded;
  byId("load-status").hidden=!waiting;
  progress.hidden=loaded||failed;
  byId("load-detail").hidden=!waiting||(!failed&&!new URLSearchParams(location.search).has("debug"));
  if(loaded){progress.value=1;byId("load-detail").textContent="";}
  else if(!failed&&latestLoad)paintLoad(latestLoad);
}
function finishStory() {
  storyTimers.forEach(clearTimeout);
  storyTimers = [];
  lines.forEach(line => line.classList.add("revealed"));
  byId("source").hidden = false;
  storyDone = true;
  syncReady();
}
function runStory() {
  storyTimers.forEach(clearTimeout);
  storyTimers = [];
  storyDone = false;
  lines.forEach(line => line.classList.remove("revealed"));
  byId("source").hidden = true;
  syncReady();
  // Reduced motion removes visual motion, not the deliberate line-by-line pacing.
  [500, 3000, 5900].forEach((delay, index) => {
    storyTimers.push(window.setTimeout(() => {lines[index].classList.add("revealed"); chime(index);}, delay));
  });
  storyTimers.push(window.setTimeout(finishStory, 8400));
}
function paintLoad(p: LoadUpdate) {
  const mb = (bytes: number) => (bytes / (1024 * 1024)).toFixed(1);
  if (p.phase === "download") {
    byId("load-status").textContent = "Loading the garden…";
    if (p.total !== null && p.total > 0) {
      progress.value = Math.min(1, p.bytes / p.total);
      byId("load-detail").textContent = `${mb(p.bytes)} / ${mb(p.total)} MiB`;
    } else {
      progress.removeAttribute("value");
      byId("load-detail").textContent = `${mb(p.bytes)} MiB received`;
    }
  } else if (p.phase === "decode") {
    progress.removeAttribute("value");
    byId("load-status").textContent = "Assembling the garden…";
    byId("load-detail").textContent = "";
  } else if (p.phase === "gpu") {
    progress.removeAttribute("value");
    byId("load-status").textContent = "Preparing the first view…";
    byId("load-detail").textContent = "";
  }
}
function reportLoad(p:LoadUpdate){
  const phaseChanged=latestLoad?.phase!==p.phase;
  latestLoad=p;
  const now=performance.now();
  // Downloads can emit thousands of chunks; throttle the screen-edge indicator.
  if(!loaded&&!failed&&(phaseChanged||now-lastLoadPaint>150)){
    lastLoadPaint=now;paintLoad(p);
  }
}
async function startLoad() {
  if (loading || loaded) return;
  loading = true;
  failed = false;
  latestLoad=null;lastLoadPaint=0;
  const token = ++loadAttempt;
  progress.removeAttribute("value");
  byId("load-status").textContent = "Preparing the garden…";
  byId("load-detail").textContent = "";
  syncReady();
  try {
    const {createScene} = await import("./createScene");
    garden = await createScene(p => { if (token === loadAttempt && !failed) reportLoad(p); });
    loaded = true;
    syncReady();
    window.dispatchEvent(new CustomEvent("garden:assets-ready", {detail: garden}));
  } catch (error) {
    console.error("Garden preparation failed:", error);
    failed = true;
    byId("load-status").textContent = "The garden could not be loaded.";
    byId("load-detail").textContent = "Check your connection or graphics support, then try again.";
    progress.hidden = true;
    syncReady();
  } finally { loading = false; }
}
function begin() {
  wakeGeneration++;
  garden?.suspendScreenPlacement();
  byId("wake-status").textContent="";
  show("dream");
  runStory();
  void startLoad();
}
button("begin").onclick = begin;
button("skip").onclick = finishStory;
button("retry").onclick = () => { void startLoad(); };
// Begin after the first menu paint, with no camera or motion permission.
// begin() only joins the existing attempt; it never duplicates downloads.
requestAnimationFrame(()=>window.setTimeout(()=>void startLoad(),0));

function drawVisibleRoom(){
  garden?.drawPreview();
  // Static WebGL canvases may lose their cleared buffer when switched from hidden to visible.
  requestAnimationFrame(()=>{if(current==='ready'||current==='waking')garden?.drawPreview();});
}
function showScreen(){
  show("ready");
  autoEnableMotion();
  garden?.startScreenPlacement();
  button("place-screen").hidden=false;
  button("place-ar").hidden=false;
  drawVisibleRoom();
  window.dispatchEvent(new CustomEvent("garden:preview-ready",{detail:garden}));
}
button("wake").onclick=()=>{
  if (!garden||!loaded||!storyDone||current!=="dream")return;
  overlay.hidden=true;
  const generation=++wakeGeneration;
  current="waking";document.body.dataset.stage="waking";
  // This is a real user gesture, required by permission-gated motion APIs.
  autoEnableMotion();
  garden.startScreenPlacement();button("place-screen").hidden=false;drawVisibleRoom();
  const complete=()=>{if(generation===wakeGeneration&&current==="waking"){show("ready");drawVisibleRoom();window.dispatchEvent(new CustomEvent("garden:preview-ready",{detail:garden}));}};
  if(reduceMotion.matches)complete();else window.setTimeout(complete,WAKE_DURATION_MS);
};
button("restart").onclick = begin;

window.addEventListener("garden:placement-state", event=>{
  const {mode,state}=(event as CustomEvent<{mode:PlacementMode,state:PlacementState}>).detail;
  if(mode==="screen"){
    screenState=state;
    byId("ready-title").textContent=state==="placed"?"A doorway awaits.":"Choose a spot on the wall.";
    byId("entry-status").textContent=state==="placed"?"Tap the door to open it.":"Choose a spot for the doorway.";
    button("place-screen").textContent=state==="placed"?"Open door":"Place door";
  }else{
    xrState=state;
    button("reset-ar").hidden=state!=="placed";
    button("place-ar").hidden=false;
    overlay.classList.remove("portal-open");
    const descriptions:Record<PlacementState,[string,string]> = {
      "scan-floor":["Find the floor","Aim at the floor near the wall so the door rests on the ground."],
      "scan-wall":["Find a wall","Move your device slowly and aim at a clear vertical wall."],
      candidate:["Place the doorway","The golden outline marks the opening. Tap to place it at the wall and floor."],
      placed:["A doorway awaits.","Tap the door to open it."],
      unavailable:["Tracking unavailable","Try moving slowly or return to the virtual room."],
    };
    byId("xr-placement-title").textContent=descriptions[state][0];
    byId("xr-placement-detail").textContent=descriptions[state][1];
    button("place-ar").disabled=state!=="candidate"&&state!=="placed";
    button("place-ar").textContent=state==="placed"?"Open door":"Place door";
  }
});
button("place-screen").onclick=()=>{
  if(current!=="ready")return;
  if(screenState==="placed")garden?.openScreenDoor();else garden?.placeScreenDoor();
};
button("leave-tour").onclick=()=>garden?.exitScreenTour();
button("place-ar").onclick=()=>{
  if(current!=="xr")return;
  if(xrState==="placed")garden?.openARDoor();else garden?.placeARDoor();
};
overlay.addEventListener("beforexrselect",event=>{
  if((event.target as HTMLElement|null)?.closest("button,select"))event.preventDefault();
});
button("enter-ar").onclick=async()=>{
  if(!garden||!loaded||!storyDone||!xrSupported||current!=="dream")return;
  const generation=++wakeGeneration;
  button("enter-ar").disabled=button("wake").disabled=true;
  button("place-ar").hidden=false;
  button("reset-ar").hidden=true;overlay.classList.remove("portal-open");
  byId("wake-status").textContent="Requesting camera access…";
  // Keep the eyelids closed until the immersive camera feed is actually available.
  current="xr-requesting";document.body.dataset.stage="xr-requesting";overlay.hidden=false;
  try {
    const result=await garden.enterAR(overlay);
    if(generation!==wakeGeneration)return;
    const complete=()=>{
      if(generation!==wakeGeneration)return;
      current="xr";document.body.dataset.stage="xr";
      garden?.activateARPlacement();
    };
    if(reduceMotion.matches||!result.hasOverlay)complete();
    else {
      current="xr-waking";document.body.dataset.stage="xr-waking";
      window.setTimeout(complete,WAKE_DURATION_MS);
    }
  }catch(error){
    console.warn("AR could not start:", error);
    overlay.hidden=true;
    show("dream");
    byId("wake-status").textContent="AR did not start. Try again, or wake up on screen.";
  }finally{
    button("enter-ar").disabled=button("wake").disabled=false;
  }
};
button("reset-ar").onclick=()=>{if(current==="xr"){garden?.resetARDoor();button("place-ar").hidden=false;button("reset-ar").hidden=true;overlay.classList.remove("portal-open");}};
button("exit-ar").onclick=()=>{autoEnableMotion();void garden?.exitAR()?.catch(console.warn);};
window.addEventListener("garden:ar-ended",()=>{
  wakeGeneration++;
  overlay.hidden=true;overlay.classList.remove("portal-open");
  showScreen();
});

window.addEventListener("garden:door-opening",()=>{
  byId("ready-title").textContent="The garden is opening…";
  byId("entry-status").textContent="A window into another world.";
  button("place-screen").hidden=true;
  button("place-ar").hidden=true;
  if(current==="xr"){byId("xr-placement-title").textContent="The garden is opening?";byId("xr-placement-detail").textContent="Look through the doorway.";button("reset-ar").hidden=true;}
});
window.addEventListener("garden:door-opened",()=>{
  byId("ready-title").textContent="Garden of Sanctuary";
  byId("entry-status").textContent="Look through the doorway.";
  if(current==="xr"){byId("xr-placement-title").textContent="Garden of Sanctuary";byId("xr-placement-detail").textContent="Move around the doorway to explore.";overlay.classList.add("portal-open");button("reset-ar").hidden=false;}
});
window.addEventListener("garden:screen-approaching",()=>{
  if(current!=="ready")return;
  byId("ready-title").textContent="Approaching the garden...";
  byId("entry-status").textContent="Look around as you approach the threshold.";
  button("leave-tour").hidden=true;
});
window.addEventListener("garden:screen-exploring",()=>{
  if(current!=="ready")return;
  byId("ready-title").textContent="Garden of Sanctuary";
  byId("entry-status").textContent=motionStatus==="active"?"Move your phone or drag to look around.":"Drag to look around. Arrow keys also work.";
  button("place-screen").hidden=true;
  button("leave-tour").hidden=false;
});
window.addEventListener("garden:screen-tour-ended",()=>{
  button("leave-tour").hidden=true;
  button("place-screen").hidden=false;
});

window.addEventListener("garden:door-appearing",event=>{
  const {mode}=(event as CustomEvent<{mode:"screen"|"ar"}>).detail;
  if(mode==="screen"){
    byId("ready-title").textContent="A doorway takes shape…";
    byId("entry-status").textContent="Golden threads weave the door into being.";
    button("place-screen").disabled=true;
  }else{
    byId("xr-placement-title").textContent="A doorway takes shape…";
    byId("xr-placement-detail").textContent="A little magic gathers against the wall.";
    button("place-ar").disabled=true;
  }
});
window.addEventListener("garden:door-appeared",event=>{
  const {mode}=(event as CustomEvent<{mode:"screen"|"ar"}>).detail;
  if(mode==="screen"){
    button("place-screen").disabled=false;
    byId("ready-title").textContent="A doorway awaits.";
    byId("entry-status").textContent="Tap the door to open it. Drag to look around.";
  }else{
    button("place-ar").disabled=false;
    byId("xr-placement-title").textContent="A doorway awaits.";
    byId("xr-placement-detail").textContent="Tap the door to open it.";
  }
});
