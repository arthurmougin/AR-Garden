// Shared playback for the public release and the opt-in Sound Lab editor preview.
import {SoundEngine} from "./sound-engine.js";
import productionMix from "./production-mix.json";
import {customEvents,loadSettings,normalize,activeCues,STORAGE,STROKES,WRITING_START,WRITING_DURATION,MR_PERFORMANCE_DURATION,defaultHomeIntro,silentHomeIntro,UI_CUE_IDS,GARDEN_CUE_IDS} from "./sound-catalog.js";
import {attachUIFeedback} from "./ui-feedback.js";
import {doorwayListenerMix} from "./garden-mix.js";
export const labMode=import.meta.env.DEV&&new URLSearchParams(location.search).get("soundLab")==="1";
const releaseConfig=normalize(productionMix.settings);
export const enabled=labMode||productionMix.schema==="garden-production-audio-v1";
// Only the opening soundtrack blocks the consent dialog. Other sounds keep
// their bounded background preload and don't inflate this progress indicator.
let openingLoad=null;
function reportOpeningAsset(id,phase,progress){
 if(openingLoad?.asset===id&&openingLoad.generation===activationGeneration)openingLoad.report({phase,progress});
}
async function releaseAsset(id){
 if(!Object.hasOwn(productionMix.assets,id))throw Error("Unknown production recording "+id);
 const response=await fetch(new URL(import.meta.env.BASE_URL+id,location.href));
 if(!response.ok)throw Error("Audio download "+response.status+": "+id);
 if(id!==releaseConfig.cues.theme.asset)return response.blob();
 // The manifest gives the byte count even when the response omits Content-Length.
 // Reserve the final tenth for decoding and scheduling the soundtrack.
 const total=productionMix.assets[id].bytes;
 if(!response.body?.getReader||!total){
  reportOpeningAsset(id,"downloading",null);
  const blob=await response.blob();reportOpeningAsset(id,"preparing",.9);return blob;
 }
 const reader=response.body.getReader(),chunks=[];
 let received=0;
 try{
  for(;;){
   const {done,value}=await reader.read();if(done)break;
   if(value){chunks.push(value);received+=value.byteLength;reportOpeningAsset(id,"downloading",Math.min(.9,.9*received/total));}
  }
 }finally{reader.releaseLock();}
 reportOpeningAsset(id,"preparing",.9);
 return new Blob(chunks,{type:response.headers.get("Content-Type")||"application/octet-stream"});
}
export const engine=enabled?(labMode?new SoundEngine():new SoundEngine(releaseConfig,releaseAsset)):null;
const stage=()=>document.body.dataset.stage||"warning";
const activeMode=()=>stage()==="xr"||stage()==="xr-waking"||stage()==="xr-requesting"?"ar":"screen";
let trackingPaused=false;
// Suspending the shared clock preserves the exact positions of music, loops
// and pending cues, including a brush stroke interrupted by tracking loss.
export function setTrackingPaused(paused){
 if(trackingPaused===paused)return;
 trackingPaused=paused;
 if(engine?.running&&engine.ctx){
  const operation=paused?engine.ctx.suspend():engine.ctx.resume();
  void operation.catch(error=>console.warn("AR audio tracking pause",error));
 }
}
const play=(id,options)=>void engine?.play(id,options);
function ensureRoom(){if(engine?.running&&!engine.voices.has("room")&&!engine.pending?.has("room"))play("room");}
function playUI(id){
 if(trackingPaused||!engine?.running||engine.config.cues[id].mute)return false;
 const cue=engine.assetFor(id)?id:"ui.click";
 if(engine.config.cues[cue].mute||!engine.assetFor(cue))return false;
 play(cue);return true;
}
let themeAsset="",activationGeneration=0;
let lastStage="",lastMode="",lastDoor=-1,lastAvatar=-1,lastWriting=-1,finished=false,lastUpdate=0,ambience=false,mrshaMusicNeedsStart=true;
const gardenCues=GARDEN_CUE_IDS;
const mrshaCues=["mrsha.music","mrsha.run","mrsha.grass","mrsha.stumble","mrsha.yip","mrsha.tumble","mrsha.land","mrsha.shake","mrsha.react"];
function send(id,state){if(labMode&&window.parent!==window)window.parent.postMessage({type:"garden-sound-event",id,state},location.origin);}
function resetMrsha(){engine?.stopGroup("Mrsha");engine?.stopGroup("Writing");lastAvatar=-1;lastWriting=-1;finished=false;mrshaMusicNeedsStart=true;}
function startMrshaMusic(time){
 if(!engine?.running)return;
 const q=engine.config.cues["mrsha.music"],duration=MR_PERFORMANCE_DURATION-q.delay,offset=Math.max(0,time-q.delay);
 // Schedule against the animation clock, including mid-animation preview seeks.
 if(duration>0&&offset<duration&&(q.duration===0||offset<q.duration)){
  play("mrsha.music",{duration,offset,at:engine.ctx.currentTime-time});
 }
}
function resetGarden(){engine?.stopGroup("Garden");engine?.stopGroup("Door");resetMrsha();lastDoor=-1;ambience=false;lastUpdate=0;portalStart=null;portalLast=-1;engine?.setGardenFocus(false);engine?.setSpatial({},0,true);}
const themeStages=new Set(["warning","credits","setup"]);
// Production warms only the current and upcoming scenes, with bounded decoding.
// Evict long beds after leaving their scene; active voices own their buffers until
// their fades finish. Returning to a previous scene reloads from HTTP cache.
let productionWarmGeneration=0;
function warmProductionStage(s){
 if(labMode||!engine?.running)return;
 const generation=++productionWarmGeneration;
 const groups=themeStages.has(s)?["Music","Menu","Prologue"]:s==="dream"||s==="waking"||s==="xr-waking"?["Menu","Prologue","Door","Garden","Mrsha","Writing"]:["Menu","Door","Garden","Mrsha","Writing","Prologue"];
 let ids=activeCues(engine.config).filter(c=>groups.includes(c.group)).map(c=>c.id);
 if(themeStages.has(s))ids=ids.filter(id=>id!=="room");
 else if(!["dream","waking","xr-waking"].includes(s))ids=ids.filter(id=>!["dream","dream.line.0","dream.line.1","dream.line.2","wake"].includes(id));
 const keep=new Set(ids.map(id=>engine.assetFor(id)));
 for(const asset of [...engine.buffers.keys()])if(!keep.has(asset))engine.buffers.delete(asset);
 void engine.warm(ids,2,()=>generation===productionWarmGeneration&&engine.running);
}

let portalStart=null,portalLast=-1,stageClock=null,stageLast=-1,stageGroup=null,customClockFrame=0;
function triggerCustom(group,now,last,shift=0){for(const [at,id] of customEvents(engine.config,group))if(cross(now,last,at+shift))play(id);}
function runStageClock(){
 customClockFrame=0;if(!engine?.running||!stageGroup)return;
 const elapsed=engine.ctx.currentTime-stageClock;
 if(stageGroup==="Menu"){triggerCustom("Menu",elapsed,stageLast);triggerCustom("Music",elapsed,stageLast);}
 else triggerCustom(stageGroup,elapsed,stageLast);
 stageLast=elapsed;customClockFrame=requestAnimationFrame(runStageClock);
}
function syncCustomClock(s,force){
 const group=themeStages.has(s)?"Menu":s==="dream"||s==="waking"||s==="xr-waking"?"Prologue":null;
 if(group===stageGroup&&!force)return;
 cancelAnimationFrame(customClockFrame);customClockFrame=0;
 for(const c of engine.config.customCues)if(c.group===stageGroup||stageGroup==="Menu"&&c.group==="Music")engine.stop(c.id);
 stageGroup=group;stageLast=-1;stageClock=engine.ctx.currentTime;
 if(group)runStageClock();
}
function syncTheme(force=false){
 if(!engine?.running)return;
 const q=engine.config.cues.theme;
 // An existing menu soundtrack fades out at the stage boundary. No new theme
 // trigger is scheduled in the prologue, room, garden or Mrsha animation.
 if(!themeStages.has(stage())){
  const voice=engine.voices.get("theme");
  if(themeAsset||voice){
   engine.stop("theme",q.fadeOut);
   if(voice&&voice.start<=engine.ctx.currentTime)send("theme","fade out ("+q.fadeOut.toFixed(2)+"s)");
   themeAsset="";
  }
  return;
 }
 const id=q.mute?"":q.asset;
 if(!id){if(themeAsset)engine.stop("theme");themeAsset="";return;}
 if(force||themeAsset!==id){themeAsset=id;engine.stop("theme");return engine.play("theme");}
}
function syncStage(force=false){if(!engine?.running)return;const s=stage();if(!force&&s===lastStage)return;const previous=lastStage;lastStage=s;const themeStart=syncTheme(force);
 if(["warning","credits","setup"].includes(s)){if(!["warning","credits","setup"].includes(previous)||force){engine.stopAllExcept("theme",...UI_CUE_IDS);resetGarden();}}
 else if(s==="dream"){engine.stopAllExcept("theme",...UI_CUE_IDS);resetGarden();play("dream");}
 else if(s==="waking"||s==="xr-waking"){engine.stop("dream");play("wake",{duration:4.8});}
 else if(s==="ready"||s==="xr"){engine.stop("dream");engine.stop("wake");if(activeMode()!==lastMode){resetGarden();lastMode=activeMode();}ensureRoom();}
 syncCustomClock(s,force);if(!force)warmProductionStage(s);return themeStart;
}
export async function activate(uiFeedback=false,onProgress){
 if(!engine)return;
 const generation=++activationGeneration;
 onProgress?.({phase:"unlocking",progress:null});
 try{
  await engine.unlock();
  if(generation!==activationGeneration||!engine.running)return;
  if(trackingPaused)await engine.ctx.suspend();
  if(generation!==activationGeneration||!engine.running)return;
  engine.update(labMode?loadSettings():releaseConfig);
  if(onProgress){
   const q=engine.config.cues.theme,asset=!q.mute?q.asset:"";
   openingLoad={generation,asset,report:onProgress};
   const cached=engine.buffers.get(asset);
   const phase=labMode||!asset||cached?"preparing":"downloading";
   const progress=!asset||cached?.getChannelData? .9:labMode||cached?null:0;
   onProgress({phase,progress});
  }
  // Prioritise the opening music; avoid competing with all of the garden assets.
  const themeStart=syncStage(true),uiReady=engine.warmUI();
  await themeStart;
  if(generation!==activationGeneration||!engine.running)return;
  if(homeThemeReady())onProgress?.({phase:"ready",progress:1});
  if(labMode)void engine.warm();else warmProductionStage(stage());
  if(uiFeedback){await uiReady;if(generation===activationGeneration)playUI("ui.toggle");}
 }finally{if(openingLoad?.generation===generation)openingLoad=null;}
}
// An unassigned or deliberately muted theme is a valid silent opening.
// An assigned theme must actually have a scheduled voice before revealing the title.
export function homeThemeReady(){
 if(!engine)return true;
 const q=engine.config.cues.theme;
 return engine.running&&(!q.asset||q.mute||engine.voices.has("theme"));
}
// Prepare once per opening, using the scheduled audio clock when there is a theme.
let homeIntroFrame=0;
export function cancelHomeIntro(){cancelAnimationFrame(homeIntroFrame);homeIntroFrame=0;}
// Estimate the clock of the samples reaching the output device where supported.
// The rendering clock is the fallback on devices without output timestamps.
function playbackClock(ctx){
 if(ctx.state==="running"&&typeof ctx.getOutputTimestamp==="function"){
  const stamp=ctx.getOutputTimestamp(),age=(performance.now()-stamp.performanceTime)/1000;
  if(stamp.performanceTime>0&&Number.isFinite(stamp.contextTime)&&age>=0&&age<.25)
   return Math.min(ctx.currentTime,stamp.contextTime+age);
 }
 return ctx.currentTime;
}
export function prepareHomeIntro(syncToTheme=false){
 cancelHomeIntro();
 const home=document.getElementById("warning");if(!home)return;
 const voice=syncToTheme&&engine?.running?engine.voices.get("theme"):null;
 const timing=voice?(labMode?loadSettings().homeIntro:enabled?releaseConfig.homeIntro:defaultHomeIntro()):silentHomeIntro();
 const ctx=voice&&engine.ctx;
 const origin=ctx?playbackClock(ctx):0;
 const offset=ctx?voice.start-origin:0;
 home.style.setProperty("--home-intro-offset",offset+"s");
 home.querySelectorAll("[data-home-reveal]").forEach(el=>{
  const q=timing[el.dataset.homeReveal];if(!q)return;
  el.style.setProperty("--home-reveal-start",q.start+"s");
  el.style.setProperty("--home-reveal-fade",q.fade+"s");
 });
 home.classList.add("home-intro-animated");
 // The CSS timings remain editable, including the theme's trigger delay. While
 // music plays, drive the actual animation times from its audio clock instead
 // of letting CSS and audio accumulate independent timing errors.
 if(!ctx||typeof home.getAnimations!=="function")return;
 const animations=[...home.querySelectorAll("[data-home-reveal]")].flatMap(el=>el.getAnimations().filter(a=>a.animationName==="home-intro-reveal"));
 if(!animations.length)return; // Reduced motion, or no Web Animations support.
 const end=Math.max(...animations.map(a=>a.effect.getComputedTiming().endTime));
 for(const a of animations){a.pause();a.currentTime=0;}
 let elapsed=0,wall=performance.now(),following=true;
 const tick=()=>{
  if(!home.classList.contains("home-intro-animated")||stage()!=="warning"){homeIntroFrame=0;return;}
  const now=performance.now();
  // If the visitor mutes the music, finish the intro from its current point
  // on the wall clock, rather than freezing or replaying already revealed items.
  if(following&&(!engine.running||engine.voices.get("theme")!==voice))following=false;
  elapsed=following?Math.max(elapsed,(playbackClock(ctx)-origin)*1000):elapsed+Math.max(0,now-wall);
  wall=now;
  for(const a of animations)a.currentTime=Math.min(end,elapsed);
  if(elapsed<end)homeIntroFrame=requestAnimationFrame(tick);
  else homeIntroFrame=0;
 };
 tick();
}
export function deactivate(){openingLoad=null;productionWarmGeneration++;cancelAnimationFrame(customClockFrame);customClockFrame=0;stageGroup=null;activationGeneration++;void engine?.mute();lastStage="";themeAsset="";resetGarden();}
export function line(index){if(enabled)play("dream.line."+index);}
let cameraPoint,worldPoint;
function relative(camera,obj,point){worldPoint??=obj.position.clone();cameraPoint??=obj.position.clone();worldPoint.set(...point);obj.localToWorld(worldPoint);cameraPoint.copy(worldPoint);camera.worldToLocal(cameraPoint);return cameraPoint.toArray();}
function cross(t,last,n){return t>=n&&last<n;}
export function portal({mode,camera,door,world,avatar,avatarTime,openness,doorTime,doorSpeed,opened,opening,appearing,now,aperture,inside=false}){
 if(trackingPaused||!engine?.running||activeMode()!==mode||!["ready","waking","xr","xr-waking"].includes(stage()))return;
 if(lastMode!==mode){resetGarden();lastMode=mode;}
 if(now-lastUpdate>45||lastUpdate===0){camera.updateWorldMatrix(true,false);door.updateWorldMatrix(true,false);world.updateWorldMatrix(true,false);avatar.updateWorldMatrix(true,false);
 const positions={door:relative(camera,door,[0,1.05,0]),mrsha:relative(camera,avatar,[0,.25,0]),writing:relative(camera,avatar,[0,1.1,0])};
 for(const id of ["garden.pond","garden.leaves"])positions[id]=relative(camera,world,engine.config.cues[id].position);
 for(const c of engine.config.customCues)if(c.source==="zone")positions[c.id]=relative(camera,world,engine.config.cues[c.id].position);
 engine.setSpatial(positions,openness,true,aperture?doorwayListenerMix(camera,door,aperture,openness,inside):undefined);lastUpdate=now;}
 if(opening||opened){
 if(!ambience){ambience=true;for(const id of gardenCues)play(id);}
 if(portalStart===null)portalStart=now;
 const portalTime=Math.max(0,(now-portalStart)/1000);
 triggerCustom("Door",portalTime,portalLast);triggerCustom("Garden",portalTime,portalLast);portalLast=portalTime;
 // Keep the room voice looping even at zero gain. Returning from the threshold
 // restores the same bed rather than triggering a new clip or fade-in.
 for(const [at,id] of [[.35,"door.latch"],[.85,"door.hinge"]]){
  const offset=engine.config.cues[id].delay;
  if(cross(doorTime,lastDoor,Math.max(0,at+Math.min(0,offset))))play(id,offset<0?{ignoreDelay:true}:undefined);
 }
 lastDoor=doorTime;
 } else if(!appearing&&ambience){resetGarden();ensureRoom();}
 engine.setGardenFocus(avatarTime>=0&&avatarTime<MR_PERFORMANCE_DURATION&&opened);
 if(avatarTime<0){if(lastAvatar>=0)resetMrsha();return;}
 if(lastAvatar<0||avatarTime<lastAvatar){
  resetMrsha();
  if(avatarTime>.2)lastAvatar=avatarTime-.01;
 }
 if(mrshaMusicNeedsStart){
  for(const id of ["mrsha.run","mrsha.grass"]){
   const q=engine.config.cues[id],start=q.delay,offset=Math.max(0,avatarTime-start);
   if(offset<4)play(id,{duration:4,offset,at:engine.ctx.currentTime-avatarTime+start,ignoreDelay:true});
  }
  mrshaMusicNeedsStart=false;startMrshaMusic(avatarTime);
 }
 for(const [at,id] of [[4,"mrsha.stumble"],[4,"mrsha.yip"],[6,"mrsha.tumble"],[8,"mrsha.land"],[10,"mrsha.shake"],[10,"mrsha.react"]]){
  const start=Math.max(0,at+engine.config.cues[id].delay);
  if(cross(avatarTime,lastAvatar,start))play(id,{ignoreDelay:true});
 }
 for(const [stroke,duration,authored] of STROKES){
  const id="write."+stroke,start=WRITING_START+authored+engine.config.cues[id].delay;
  const offset=Math.max(0,avatarTime-start);
  if(cross(avatarTime,lastAvatar,start)&&offset<duration)play(id,{duration,offset,ignoreDelay:true});
 }
 const finish=WRITING_START+WRITING_DURATION+engine.config.cues["write.finish"].delay;
 if(cross(avatarTime,lastAvatar,finish))play("write.finish",{ignoreDelay:true});
 triggerCustom("Mrsha",avatarTime,lastAvatar);triggerCustom("Writing",avatarTime,lastAvatar,WRITING_START);
 lastAvatar=avatarTime;
}
export function seek(mode,seconds){if(enabled&&activeMode()===mode){resetMrsha();lastAvatar=seconds-.01;if(seconds===0)lastAvatar=-1;}}
export function close(mode){if(enabled&&activeMode()===mode)resetGarden();}
if(engine){engine.onEvent=send;engine.onError=(id,message)=>{send(id,"error: "+message);console.warn("Sound Lab",id,message);};
 new MutationObserver(()=>syncStage()).observe(document.body,{attributes:true,attributeFilter:["data-stage"]});
 if(labMode)window.addEventListener("storage",event=>{if(event.key===STORAGE){engine.update(loadSettings());syncTheme();void engine.warm();}});
 window.addEventListener("garden:door-appearing",()=>{syncStage();lastMode=activeMode();});
 window.addEventListener("garden:door-opening",()=>play("door.knob"));
 window.addEventListener("garden:screen-tour-ended",()=>{resetGarden();if(stage()==="ready")ensureRoom();});
 attachUIFeedback(document,playUI);
 window.addEventListener("pagehide",()=>deactivate());
}
