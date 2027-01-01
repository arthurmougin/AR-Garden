import "./style.css";
import "./prologue.css";
import * as soundPreview from "./sound/sound-preview.js";
import type { GardenScene, LoadUpdate } from "./createScene";
import type { PlacementMode, PlacementState } from "./placement";

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const button = (id: string) => byId<HTMLButtonElement>(id);
const pages = ["warning", "credits", "setup", "dream", "ready"] as const;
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
let wakeGeneration=0,arRequestPending=false;
let arExitDestination:"home"|"screen"|null=null,arDoorLocked=false;
let hintTimeout=0,trackingHadFadedHint=false;
function clearHintTimeout(){clearTimeout(hintTimeout);hintTimeout=0;}
function fadeHint(mode:"ready"|"xr"){
  clearHintTimeout();
  hintTimeout=window.setTimeout(()=>{
    if(current===mode)(mode==="ready"?byId("ready"):overlay).classList.add("portal-open");
  },5500);
}
let xrState:PlacementState="scan-wall";
let placementAdviceTimer=0;
function clearPlacementAdvice(){clearTimeout(placementAdviceTimer);placementAdviceTimer=0;}
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
const WAKE_DURATION_MS = 4800;
document.documentElement.style.setProperty("--wake-duration", `${WAKE_DURATION_MS}ms`);
const lines = [...document.querySelectorAll<HTMLElement>(".dream-lines .line")];
const progress = byId<HTMLProgressElement>("load-progress");
const overlay=byId("xr-overlay");
const dreamEcho=byId("xr-dream-echo");
function clearDreamEcho(){dreamEcho.hidden=true;dreamEcho.replaceChildren();overlay.classList.remove("wake-from-dream");}
function prepareDreamEcho(){
  clearDreamEcho();
  if(reduceMotion.matches)return;
  const copy=byId("dream").querySelector(".dream-center")!.cloneNode(true) as HTMLElement;
  copy.querySelectorAll("[id]").forEach(el=>el.removeAttribute("id"));
  copy.querySelectorAll("[aria-live]").forEach(el=>el.removeAttribute("aria-live"));
  copy.querySelectorAll("a").forEach(el=>el.removeAttribute("href"));
  dreamEcho.append(copy);dreamEcho.hidden=false;overlay.classList.add("wake-from-dream");
}
const mrshaModes=["flat","xr"] as const;
for(const mode of mrshaModes){
  button(mode+"-mrsha").onclick=()=>{
    if(!garden||current!==(mode==="flat"?"ready":"xr"))return;
    const toggle=button(mode+"-mrsha");
    garden.setMrshaEnabled(toggle.getAttribute("aria-pressed")!=="true");
  };
}
window.addEventListener("garden:mrsha-state",event=>{
  const {mode,remaining,enabled}=(event as CustomEvent<{mode:"screen"|"ar",remaining:number|null,enabled:boolean}>).detail;
  const prefix=mode==="screen"?"flat":"xr",control=byId(prefix+"-mrsha-control"),toggle=button(prefix+"-mrsha"),counter=byId(prefix+"-mrsha-countdown"),status=byId(prefix+"-mrsha-status");
  control.hidden=remaining===null;
  toggle.setAttribute("aria-pressed",String(enabled));
  toggle.title=enabled?"Hide Mrsha":remaining!==null&&remaining>0?"Show Mrsha now":"Show Mrsha";
  counter.hidden=remaining===null||remaining<=0;
  counter.textContent=remaining!==null&&remaining>0?String(remaining):"";
  const message=remaining===null?"":remaining<0?"Mrsha hidden.":remaining>0?"Mrsha will appear automatically. Activate now to skip the countdown.":"Mrsha animation playing.";
  if(status.textContent!==message)status.textContent=message;
});
const motionButton=button("motion"),recenterButton=button("recenter"),setupMotion=button("setup-motion");
setupMotion.hidden=false;
motionButton.hidden=!motionCapable;recenterButton.hidden=!motionCapable||motionStatus==="unavailable"||motionStatus==="denied";
function syncMotion(){
  motionButton.setAttribute("aria-pressed",String(autoMotionWanted));
  motionButton.disabled=!motionCapable||motionPromptPending;
  motionButton.title=motionStatus==="denied"||motionStatus==="unavailable"?"Motion unavailable; drag to look around.":autoMotionWanted?"Disable motion controls":"Enable motion controls";
  motionButton.setAttribute("aria-label","Motion controls");
  motionButton.dataset.active=String(autoMotionWanted);
  recenterButton.hidden=!motionCapable||motionStatus==="unavailable"||motionStatus==="denied";
  setupMotion.setAttribute("aria-pressed",String(autoMotionWanted));
  setupMotion.disabled=!motionCapable||motionPromptPending;
  byId("setup-motion-detail").textContent=!motionCapable?"Not available on this device. Drag to look around.":motionPromptPending?"Requesting motion access...":autoMotionWanted?"Enabled for the on-screen experience.":motionStatus==="denied"?"Permission declined. Drag to look around instead.":"Move your phone to look around on screen.";
}
window.addEventListener("garden:motion-status",event=>{
  motionStatus=(event as CustomEvent<{status:string}>).detail.status;
  if(motionStatus==="denied")autoMotionWanted=false;
  syncMotion();
  if(current==="ready"&&button("place-screen").hidden)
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
  if(autoMotionWanted){autoMotionWanted=false;garden.disableMotion();syncMotion();}
  else void requestMotion();
};
recenterButton.onclick=()=>garden?.recenterScreen();
syncMotion();

function show(page: Page) {
  soundPreview.cancelHomeIntro();
  byId("warning").classList.remove("home-intro-animated");
  if(page!=="warning"&&!byId("audio-choice").hidden)dismissAudioChoice();
  byId("dream").inert=false;
  current = page;
  document.body.dataset.stage = page;
  for (const id of pages) byId(id).hidden = id !== page;
  window.scrollTo(0,0);
  byId(page + "-title").focus({preventScroll: true});
}
function syncSound() {
  button("sound").setAttribute("aria-pressed", String(soundEnabled));
  for(const id of ["home-mute","mute","ready-mute","xr-mute"]){
    const control=button(id);
    control.setAttribute("aria-pressed",String(soundEnabled));
    control.title=soundEnabled?"Mute sound":"Enable sound";
    control.querySelector("svg")!.innerHTML='<path d="M11 5 6 9H3v6h3l5 4V5Z"/>'+(soundEnabled?'<path d="M15 8a5 5 0 0 1 0 8m3-11a9 9 0 0 1 0 14"/>':'<path d="m16 9 5 6m0-6-5 6"/>');
  }

}
let audioChoicePending=false,audioChoiceGeneration=0,soundRequest=0;
function resetAudioChoice(){
  audioChoiceGeneration++;audioChoicePending=false;
  const yes=button("audio-enable");yes.disabled=false;yes.textContent="Enable sound";
  delete yes.dataset.loading;yes.removeAttribute("aria-busy");yes.style.removeProperty("--audio-progress");
  byId("audio-loading-announcement").textContent="";
  button("audio-silent").disabled=false;
  byId("audio-choice-status").textContent="";byId("audio-choice-status").hidden=true;
}
function dismissAudioChoice(){resetAudioChoice();byId("audio-choice").hidden=true;byId("entry").hidden=false;button("home-mute").hidden=false;}
function toggleSound(uiFeedback=false,onProgress?:(update:soundPreview.AudioLoadProgress)=>void) {
  const request=++soundRequest;
  if(soundPreview.enabled){
    if(soundEnabled){soundEnabled=false;soundPreview.deactivate();syncSound();}
    else {soundEnabled=true;syncSound();return soundPreview.activate(uiFeedback,onProgress).catch(()=>{if(request===soundRequest){soundEnabled=false;soundPreview.deactivate();syncSound();}});}
    return;
  }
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
    return context.resume().catch(() => { if(request===soundRequest){soundEnabled = false; syncSound();} });
  } catch {
    soundEnabled = false;
    syncSound();
  }
}
function chime(index: number) {
  if(soundPreview.enabled){soundPreview.line(index);return;}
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
button("sound").onclick = button("home-mute").onclick = button("mute").onclick = button("ready-mute").onclick = button("xr-mute").onclick = ()=>toggleSound(true);
async function chooseInitialSound(enable:boolean){
  if(!enable){
    if(soundEnabled)toggleSound();
    dismissAudioChoice();soundPreview.prepareHomeIntro(false);byId("warning").focus({preventScroll:true});
    return;
  }
  if(audioChoicePending)return;
  const attempt=++audioChoiceGeneration;
  audioChoicePending=true;
  const yes=button("audio-enable"),status=byId("audio-choice-status");
  yes.disabled=true;yes.setAttribute("aria-busy","true");
  const announce=byId("audio-loading-announcement");
  const setProgress=(update:soundPreview.AudioLoadProgress)=>{
    if(attempt!==audioChoiceGeneration||!audioChoicePending)return;
    const label=update.phase==="preparing"?"Preparing sound...":update.phase==="ready"?"Sound ready":"Loading sound...";
    if(yes.textContent!==label)yes.textContent=label;
    if(announce.textContent!==label)announce.textContent=label;
    yes.dataset.loading=update.progress===null?"indeterminate":"determinate";
    if(update.progress!==null)yes.style.setProperty("--audio-progress",Math.round(update.progress*1000)/10+"%");
    else yes.style.removeProperty("--audio-progress");
  };
  setProgress({phase:"unlocking",progress:null});
  status.hidden=true;status.textContent="";
  // Keep the silent option usable. On a genuine failure, offer a retry rather
  // than opening the title with audio that may start several seconds later.
  let timer=0;
  try{
    const ready=await Promise.race([
      Promise.resolve(soundEnabled?undefined:toggleSound(false,setProgress)).then(()=>true),
      new Promise<boolean>(resolve=>{timer=window.setTimeout(()=>resolve(false),20000);})
    ]);
    if(attempt!==audioChoiceGeneration)return;
    if(!ready||!soundEnabled||!soundPreview.homeThemeReady()){
      if(soundEnabled)toggleSound();
      resetAudioChoice();status.hidden=false;status.textContent="Sound could not start. Try again or continue silently.";
      yes.focus({preventScroll:true});return;
    }
    // Make the elements renderable, then attach the audio-clock animation
    // in the very same task, before the browser can paint the title.
    dismissAudioChoice();soundPreview.prepareHomeIntro(true);byId("warning").focus({preventScroll:true});
  }finally{clearTimeout(timer);}
}
button("audio-enable").onclick=()=>chooseInitialSound(true);
button("audio-silent").onclick=()=>chooseInitialSound(false);
button("audio-enable").focus({preventScroll:true});
syncSound();

const shareUrl="https://arthurmougin.github.io/AR-Garden/";
let sharePending=false,shareTimer=0;
const shareButtons=["home-share","flat-share","xr-share"];
function clearShareStatus(){
  clearTimeout(shareTimer);
  for(const id of shareButtons)byId(id+"-status").textContent="";
}
function downloadShareImage(photo:File){
  const url=URL.createObjectURL(photo),link=document.createElement("a");
  link.href=url;link.download=photo.name;document.body.append(link);link.click();link.remove();
  window.setTimeout(()=>URL.revokeObjectURL(url),30000);
}
async function nativeGardenShare(payload:ShareData){
  garden?.setShareFocus(true);
  try{await navigator.share(payload);}
  finally{garden?.setShareFocus(false);}
}
async function shareGarden(id:string){
  if(sharePending)return;
  sharePending=true;clearShareStatus();
  for(const name of shareButtons)button(name).disabled=true;
  const status=byId(id+"-status");
  try{
    const payload={title:"The Garden of Sanctuary | AR Garden",text:"What if a magical door could open onto the Garden of Sanctuary? Discover it in your own space in this free, unofficial fan experience inspired by The Wandering Inn. Open the door and meet Mrsha!",url:shareUrl};
    let photo:File|null=null,saved=false;
    // The title screen has no garden view; its Share remains a link.
    if(id!=="home-share"&&garden){
      status.textContent="Taking picture...";
      try{
        const blob=await garden.captureShareImage();
        if(blob?.size)photo=new File([blob],"AR-Garden.jpg",{type:"image/jpeg"});
      }catch(error){console.warn("Share picture",error);}
      status.textContent="";
    }
    if(photo&&typeof navigator.share==="function"&&navigator.canShare?.({files:[photo]})){
      try{await nativeGardenShare({...payload,files:[photo]});return;}
      catch(error){if((error as Error)?.name==="AbortError")return;}
    }
    // Old browsers/desktops and share targets that reject file sharing:
    // keep the photo available as a local download and share the link normally.
    if(photo){garden?.setShareFocus(true);try{downloadShareImage(photo);saved=true;}finally{garden?.setShareFocus(false);}}
    if(typeof navigator.share==="function"){
      try{await nativeGardenShare(payload);if(saved){status.textContent="Picture saved.";shareTimer=window.setTimeout(clearShareStatus,9000);}return;}
      catch(error){if((error as Error)?.name==="AbortError")return;}
    }
    try{
      if(!navigator.clipboard)throw Error("Clipboard unavailable");
      await navigator.clipboard.writeText(shareUrl);status.textContent=saved?"Picture saved. Link copied.":"Link copied.";
    }catch{status.textContent=(saved?"Picture saved. ":"")+"Share this link: "+shareUrl;}
    shareTimer=window.setTimeout(clearShareStatus,9000);
  }finally{sharePending=false;for(const name of shareButtons)button(name).disabled=false;}
}
for(const id of shareButtons)button(id).onclick=()=>void shareGarden(id);

async function detectXR() {
  try { xrSupported = !!navigator.xr && await navigator.xr.isSessionSupported("immersive-ar"); } catch { xrSupported = false; }
  byId("xr-status").textContent = xrSupported
    ? "Available on this device."
    : "Unavailable · virtual room instead.";
  byId("xr-indicator").classList.toggle("available", xrSupported);
  byId("setup-hint").hidden=false;
  byId("setup-hint").textContent=xrSupported?"Camera access is requested only if you choose AR.":"Your device can still explore the garden on screen.";
  syncModeControls();
  syncReady();
}
function syncModeControls(){
  const enter=button("flat-enter-ar");enter.disabled=!xrSupported||arRequestPending;
  enter.hidden=!xrSupported;
  enter.title=xrSupported?"Explore in augmented reality":"Immersive AR is not available on this device.";
}
syncModeControls();
void detectXR();
button("accept").onclick = () => {
  document.title = "Garden of Sanctuary · Fan experience";
  show("setup");
};
button("back").onclick = () => { document.title = "AR Garden"; show("warning"); };
function syncCredits(){
  if(location.hash==="#credits"&&(current==="warning"||current==="credits"))show("credits");
  else if(current==="credits")show("warning");
}
window.addEventListener("hashchange",syncCredits);
syncCredits();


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
function showHome(){
  clearHintTimeout();clearShareStatus();wakeGeneration++;
  storyTimers.forEach(clearTimeout);storyTimers=[];storyDone=false;
  garden?.suspendScreenPlacement();
  // Stop real sensor events while on the title screen, preserving the user's
  // chosen preference for the next visit.
  garden?.disableMotion();
  byId("ready").classList.remove("portal-open");
  byId("wake-status").textContent="";byId("flat-status").textContent="";
  if(location.hash)history.replaceState(history.state,"",location.pathname+location.search);
  document.title="AR Garden";
  show("warning");syncReady();
}
button("flat-home").onclick=()=>{if(current==="ready")showHome();};
function showScreen(){
  clearHintTimeout();clearShareStatus();show("ready");
  autoEnableMotion();
  garden?.startScreenPlacement();
  button("place-screen").hidden=false;
  button("leave-tour").hidden=true;
  byId("flat-status").textContent="";syncModeControls();
  drawVisibleRoom();
  window.dispatchEvent(new CustomEvent("garden:preview-ready",{detail:garden}));
}
button("wake").onclick=()=>{
  if (!garden||!loaded||!storyDone||current!=="dream")return;
  overlay.hidden=true;
  const generation=++wakeGeneration;
  byId("dream").inert=true;
  current="waking";document.body.dataset.stage="waking";
  // This is a real user gesture, required by permission-gated motion APIs.
  autoEnableMotion();
  garden.startScreenPlacement();button("place-screen").hidden=false;button("leave-tour").hidden=true;syncModeControls();drawVisibleRoom();
  const complete=()=>{if(generation===wakeGeneration&&current==="waking"){show("ready");drawVisibleRoom();window.dispatchEvent(new CustomEvent("garden:preview-ready",{detail:garden}));}};
  if(reduceMotion.matches)complete();else window.setTimeout(complete,WAKE_DURATION_MS);
};


window.addEventListener("garden:placement-state", event=>{
  const {mode,state}=(event as CustomEvent<{mode:PlacementMode,state:PlacementState}>).detail;
  if(mode==="screen"){
    if(state!=="placed")return;
    clearHintTimeout();byId("ready").classList.remove("portal-open");
    byId("ready-title").textContent="A doorway awaits.";
    byId("entry-status").textContent="Drag to look around.";
    button("leave-tour").hidden=true;
    button("place-screen").textContent="Open door";
    button("place-screen").hidden=false;
    button("place-screen").disabled=false;
  }else{
    if(arDoorLocked)return;
    xrState=state;clearPlacementAdvice();
    button("reset-ar").hidden=false;
    button("place-ar").hidden=false;
    overlay.classList.remove("portal-open");
    const descriptions:Record<PlacementState,[string,string]> = {
      "scan-floor":["Find the floor","Aim at the floor near the wall so the door rests on the ground."],
      "scan-wall":["Find a wall","Aim at a vertical wall with visible details. A golden rectangle marks a possible doorway."],
      candidate:["Place the doorway","Tap to place the golden rectangle. Drag up or down to adjust its height."],
      placed:["A doorway awaits.","Tap the door to open it, or drag vertically to adjust its height."],
      unavailable:["Tracking unavailable","Take a small step back and look around slowly. Try a wall with more visual detail."],
    };
    byId("xr-placement-title").textContent=descriptions[state][0];
    byId("xr-placement-detail").textContent=descriptions[state][1];
    button("place-ar").disabled=state!=="candidate"&&state!=="placed";
    button("place-ar").textContent=state==="placed"?"Open door":"Place door";
    if(state==="scan-floor"||state==="scan-wall"||state==="unavailable"){
      placementAdviceTimer=window.setTimeout(()=>{
        if(current==="xr"&&xrState===state&&!arDoorLocked){
          byId("xr-placement-detail").textContent="Try a wall with more visual details, or tap Screen to explore without AR.";
        }
      },10000);
    }
  }
});
window.addEventListener("garden:ar-tracking",event=>{
  const {state,hint}=(event as CustomEvent<{state:"tracking"|"lost"|"searching"|"relocate",hint:number}>).detail;
  const recovering=state!=="tracking",wasRecovering=overlay.classList.contains("tracking-paused");
  if(recovering&&!wasRecovering){
    trackingHadFadedHint=overlay.classList.contains("portal-open");
    clearHintTimeout();
    overlay.classList.remove("portal-open");
  }
  overlay.classList.toggle("tracking-paused",recovering);
  byId("xr-tracking-recovery").hidden=!recovering;
  button("xr-mrsha").disabled=recovering;
  button("reset-ar").disabled=recovering;
  if(recovering){
    xrDrag=null;
    const title=state==="relocate"?"Door location lost":state==="searching"?"Find your doorway":"Tracking lost";
    const lostHints=["Take a small step back, if it is safe, and point at a textured part of the room.","Slowly look around the room, then back toward the doorway.","If tracking keeps failing, look toward a wall with more visual details, or tap Screen to continue without AR."];
    const searchHints=["Look around slowly for the golden rectangle where you placed the door.","If you are too close to the wall, take a small step back if it is safe.","Still cannot find the doorway? Tap Screen to continue exploring without AR."];
    byId("xr-tracking-title").textContent=title;
    byId("xr-tracking-detail").textContent=state==="relocate"?"The original doorway could not be recovered. Tap Screen to explore the garden without AR.":(state==="searching"?searchHints:lostHints)[hint];
    button("place-ar").disabled=true;
  }else{
    if(wasRecovering&&current==="xr"&&arDoorLocked){
      if(trackingHadFadedHint)overlay.classList.add("portal-open");else fadeHint("xr");
    }
    trackingHadFadedHint=false;
    button("place-ar").disabled=xrState!=="candidate"&&xrState!=="placed"||document.body.classList.contains("placement-blinking");
  }
});
button("place-screen").onclick=()=>{
  if(current!=="ready")return;
  garden?.openScreenDoor();
};
button("leave-tour").onclick=()=>{if(current==="ready")garden?.resetScreenDoor();};
button("place-ar").onclick=()=>{
  if(current!=="xr")return;
  if(xrState==="placed")garden?.openARDoor();else garden?.placeARDoor();
};
// DOM overlay handles pointer gestures; suppress the corresponding XR select
// to distinguish a drag from a tap. Non-DOM-overlay devices keep native select.
const gesture=byId("xr-gesture");
overlay.addEventListener("beforexrselect",event=>{
  if((event.target as HTMLElement|null)?.closest("button,select,#xr-gesture,.share-status"))event.preventDefault();
});
let xrDrag:{id:number;x:number;y:number;lastY:number;dragged:boolean;vertical:boolean}|null=null;
gesture.addEventListener("pointerdown",e=>{
  if(current!=="xr"||arDoorLocked||!e.isPrimary||(e.pointerType==="mouse"&&e.button!==0))return;
  xrDrag={id:e.pointerId,x:e.clientX,y:e.clientY,lastY:e.clientY,dragged:false,vertical:false};
  gesture.setPointerCapture(e.pointerId);
});
gesture.addEventListener("pointermove",e=>{
  const d=xrDrag;if(!d||d.id!==e.pointerId||current!=="xr"||arDoorLocked)return;
  const dx=e.clientX-d.x,dy=e.clientY-d.y;
  if(!d.dragged&&Math.hypot(dx,dy)>10){d.dragged=true;d.vertical=Math.abs(dy)>Math.abs(dx)*1.15;}
  if(d.dragged&&d.vertical){
    const delta=-(e.clientY-d.lastY)*1.9/Math.max(300,gesture.clientHeight);
    if(garden?.adjustARHeight(delta)){button("auto-height").hidden=false;byId("height-status").textContent="Manual height";}
    d.lastY=e.clientY;
  }
});
gesture.addEventListener("pointerup",e=>{
  const d=xrDrag;if(!d||d.id!==e.pointerId)return;xrDrag=null;
  if(gesture.hasPointerCapture(e.pointerId))gesture.releasePointerCapture(e.pointerId);
  if(current==="xr"&&!arDoorLocked&&!d.dragged&&Math.hypot(e.clientX-d.x,e.clientY-d.y)<10){
    const r=gesture.getBoundingClientRect();garden?.tapAR(2*(e.clientX-r.left)/r.width-1,1-2*(e.clientY-r.top)/r.height);
  }
});
gesture.addEventListener("pointercancel",()=>{xrDrag=null;});
gesture.addEventListener("lostpointercapture",()=>{xrDrag=null;});
async function startAR(){
  const origin=current;
  if(!garden||!loaded||!xrSupported||arRequestPending||(origin!=="dream"&&origin!=="ready")||(origin==="dream"&&!storyDone))return;
  const generation=++wakeGeneration;
  clearHintTimeout();clearShareStatus();arDoorLocked=false;
  arRequestPending=true;syncModeControls();button("enter-ar").disabled=button("wake").disabled=true;
  button("place-ar").hidden=false;button("reset-ar").hidden=false;overlay.classList.remove("portal-open");
  byId("height-status").textContent="";button("auto-height").hidden=true;
  byId("wake-status").textContent="Requesting camera access...";
  byId("flat-status").textContent="Requesting camera access...";
  if(origin==="dream")prepareDreamEcho();else clearDreamEcho();
  current="xr-requesting";document.body.dataset.stage="xr-requesting";overlay.hidden=false;
  try {
    const result=await garden.enterAR(overlay);
    if(generation!==wakeGeneration)return;
    const complete=()=>{
      if(generation!==wakeGeneration)return;
      clearDreamEcho();current="xr";document.body.dataset.stage="xr";
      garden?.activateARPlacement();
    };
    // Only the prologue has the wake animation. From flat, switch directly.
    if(origin==="ready"||reduceMotion.matches||!result.hasOverlay)complete();
    else {
      current="xr-waking";document.body.dataset.stage="xr-waking";
      window.setTimeout(complete,WAKE_DURATION_MS);
    }
  }catch(error){
    console.warn("AR could not start:", error);
    if(generation!==wakeGeneration)return;
    clearDreamEcho();overlay.hidden=true;
    if(origin==="ready"){
      show("ready");autoEnableMotion();garden.resumeScreenPlacement();
      byId("flat-status").textContent="AR did not start. You can try again.";
      if(button("place-screen").hidden)fadeHint("ready");
    }else{
      show("dream");byId("wake-status").textContent="AR did not start. Try again, or wake up on screen.";
    }
  }finally{
    arRequestPending=false;syncModeControls();button("enter-ar").disabled=button("wake").disabled=false;
  }
}
button("enter-ar").onclick=button("flat-enter-ar").onclick=()=>void startAR();
button("reset-ar").onclick=()=>{
  if(current!=="xr"||overlay.classList.contains("tracking-paused"))return;
  arDoorLocked=false;clearHintTimeout();clearPlacementAdvice();xrDrag=null;byId("height-status").textContent="";button("auto-height").hidden=true;overlay.classList.remove("portal-open");
  garden?.resetARDoor();button("place-ar").hidden=false;button("reset-ar").hidden=false;
};
button("auto-height").onclick=()=>{if(current==="xr"&&!arDoorLocked){garden?.autoARHeight();button("auto-height").hidden=true;byId("height-status").textContent="";button("reset-ar").focus({preventScroll:true}); }};
function leaveAR(destination:"home"|"screen"){
  if(current!=="xr"||arExitDestination)return;
  arExitDestination=destination;
  button("xr-home").disabled=button("exit-ar").disabled=true;
  const onError=(error:unknown)=>{
    console.warn("AR could not end:",error);
    if(arExitDestination!==destination||current!=="xr")return;
    arExitDestination=null;
    button("xr-home").disabled=button("exit-ar").disabled=false;
    byId("height-status").textContent="Could not leave AR. Please try again.";
  };
  try{
    const ending=garden?.exitAR();
    if(!ending)throw Error("No active AR session");
    void ending.catch(onError);
  }catch(error){onError(error);}
}
button("exit-ar").onclick=()=>leaveAR("screen");
button("xr-home").onclick=()=>leaveAR("home");
window.addEventListener("garden:ar-ended",()=>{
  wakeGeneration++;arDoorLocked=false;clearHintTimeout();clearPlacementAdvice();clearShareStatus();
  const destination=arExitDestination;arExitDestination=null;
  button("xr-home").disabled=button("exit-ar").disabled=false;
  clearDreamEcho();overlay.hidden=true;overlay.classList.remove("portal-open","tracking-paused");byId("xr-tracking-recovery").hidden=true;button("xr-mrsha").disabled=false;button("reset-ar").disabled=false;xrDrag=null;byId("height-status").textContent="";button("auto-height").hidden=true;
  // Only an explicit Home request changes the normal fallback to flat mode.
  if(destination==="home")showHome();else showScreen();
});

window.addEventListener("garden:door-opening",()=>{
  if(current==="ready"||current==="waking"){
    byId("ready-title").textContent="The garden is opening...";
    byId("entry-status").textContent="A window into another world.";
    button("leave-tour").hidden=false;
    if(document.activeElement===button("place-screen"))button("leave-tour").focus({preventScroll:true});
    button("place-screen").hidden=true;
  }else if(current==="xr"){
    arDoorLocked=true;xrDrag=null;if(document.activeElement===button("auto-height"))button("reset-ar").focus({preventScroll:true});button("auto-height").hidden=true;byId("height-status").textContent="";
    byId("xr-placement-title").textContent="The garden is opening...";
    byId("xr-placement-detail").textContent="Look through the doorway.";
    button("reset-ar").hidden=false;
    if(document.activeElement===button("place-ar"))button("reset-ar").focus({preventScroll:true});
    button("place-ar").hidden=true;
  }
});
window.addEventListener("garden:door-opened",()=>{
  if(current==="ready"||current==="waking"){
    byId("ready-title").textContent="Garden of Sanctuary";
    byId("entry-status").textContent="Look through the doorway.";
  }else if(current==="xr"){
    byId("xr-placement-title").textContent="Garden of Sanctuary";
    byId("xr-placement-detail").textContent="Move around the doorway to explore.";
    arDoorLocked=true;fadeHint("xr");button("reset-ar").hidden=false;
  }
});
window.addEventListener("garden:screen-approaching",()=>{
  if(current!=="ready")return;
  byId("ready-title").textContent="Approaching the garden...";
  byId("entry-status").textContent="Look around as you approach the threshold.";
  button("leave-tour").hidden=false;
});
window.addEventListener("garden:screen-exploring",()=>{
  if(current!=="ready")return;
  byId("ready-title").textContent="Garden of Sanctuary";
  byId("entry-status").textContent=motionStatus==="active"?"Move your phone or drag to look around.":"Drag to look around. Arrow keys also work.";
  button("place-screen").hidden=true;button("leave-tour").hidden=false;fadeHint("ready");
});
window.addEventListener("garden:screen-tour-ended",()=>{
  clearHintTimeout();byId("ready").classList.remove("portal-open");button("leave-tour").hidden=true;button("place-screen").hidden=false;button("place-screen").disabled=true;
});

window.addEventListener("garden:door-appearing",event=>{
  const {mode}=(event as CustomEvent<{mode:"screen"|"ar"}>).detail;
  if(mode==="screen"){
    document.body.classList.add("placement-blinking");
    byId("ready-title").textContent="";
    byId("entry-status").textContent="";
    button("place-screen").disabled=true;
  }else{
    document.body.classList.add("placement-blinking");
    byId("xr-placement-title").textContent="";
    byId("xr-placement-detail").textContent="";
    button("place-ar").disabled=true;
  }
});
window.addEventListener("garden:door-appearance-cancelled",()=>document.body.classList.remove("placement-blinking"));
window.addEventListener("garden:door-appeared",event=>{
  document.body.classList.remove("placement-blinking");
  const {mode}=(event as CustomEvent<{mode:"screen"|"ar"}>).detail;
  if(mode==="screen"){
    button("place-screen").disabled=false;
    byId("ready-title").textContent="A doorway awaits.";
    byId("entry-status").textContent=motionStatus==="active"?"Move your phone or drag to look around.":"Drag to look around.";
  }else{
    button("place-ar").disabled=false;
    byId("xr-placement-title").textContent="A doorway awaits.";
    byId("xr-placement-detail").textContent="Tap the door to open it. Drag vertically to adjust height.";
  }
});

/** Sound Lab-only shortcuts, deliberately unavailable during ordinary visits. */
if(soundPreview.labMode){
  let pendingAction="",pendingSeconds=0,jumpGeneration=0;
  const result=(message:string)=>window.parent.postMessage({type:"garden-sound-event",id:"Preview",state:message},location.origin);
  const jump=(action:string,seconds=0)=>{
    const generation=++jumpGeneration;
    if(action==="intro"){if(soundEnabled)toggleSound();resetAudioChoice();showHome();byId("entry").hidden=true;byId("audio-choice").hidden=false;button("audio-enable").focus({preventScroll:true});return;}
    if(action==="home"){dismissAudioChoice();showHome();return;}
    if(action==="prologue"){begin();return;}
    if(!garden||!loaded){pendingAction=action;pendingSeconds=seconds;result("Loading experience; shortcut queued.");return;}
    if(action==="door"){storyTimers.forEach(clearTimeout);storyTimers=[];showScreen();return;}
    if(action==="open"||action==="mrsha"){
      if(action==="mrsha"&&current==="ready"&&garden.seekSoundLabAvatar(seconds))return;
      const afterOpen=()=>{if(generation===jumpGeneration&&action==="mrsha")garden?.seekSoundLabAvatar(seconds);};
      const open=()=>{if(generation!==jumpGeneration)return;window.addEventListener("garden:door-opened",afterOpen,{once:true});garden?.openScreenDoor();};
      if(current==="ready"&&!garden.diagnostics.screen.avatarCountdown&&garden.openScreenDoor()){window.addEventListener("garden:door-opened",afterOpen,{once:true});return;}
      window.addEventListener("garden:door-appeared",open,{once:true});storyTimers.forEach(clearTimeout);storyTimers=[];showScreen();return;
    }
  };
  window.addEventListener("message",e=>{if(e.origin!==location.origin||e.source!==window.parent)return;if(e.data?.type==="garden-sound-jump")jump(e.data.action,Number(e.data.seconds)||0);else if(e.data?.type==="garden-sound-preview-mute"&&soundEnabled){if(e.data.muted)soundPreview.deactivate();else void soundPreview.activate().catch(()=>{});}});
  window.addEventListener("garden:assets-ready",()=>{if(pendingAction){const a=pendingAction;pendingAction="";jump(a,pendingSeconds);}});
  window.parent.postMessage({type:"garden-sound-ready"},location.origin);
}
