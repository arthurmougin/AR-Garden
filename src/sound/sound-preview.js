// Opt-in bridge for the real production scene. Ordinary visits remain unchanged.
import {SoundEngine} from "./sound-engine.js";
import {loadSettings,STORAGE,STROKES,WRITING_START,WRITING_DURATION,MR_DURATION,defaultHomeIntro,UI_CUE_IDS} from "./sound-catalog.js";
import {attachUIFeedback} from "./ui-feedback.js";
export const enabled=new URLSearchParams(location.search).get("soundLab")==="1";
export const engine=enabled?new SoundEngine():null;
const stage=()=>document.body.dataset.stage||"warning";
const activeMode=()=>stage()==="xr"||stage()==="xr-waking"||stage()==="xr-requesting"?"ar":"screen";
const play=(id,options)=>void engine?.play(id,options);
function playUI(id){
 if(!engine?.running||engine.config.cues[id].mute)return false;
 const cue=engine.assetFor(id)?id:"ui.click";
 if(engine.config.cues[cue].mute||!engine.assetFor(cue))return false;
 play(cue);return true;
}
let themeAsset="",activationGeneration=0;
let lastStage="",lastMode="",lastDoor=0,lastAvatar=-1,lastWriting=-1,finished=false,lastUpdate=0,ambience=false,mrshaMusicNeedsStart=true;
const gardenCues=["garden","garden.wind","garden.birds","garden.pond","garden.leaves","garden.mushrooms"];
const mrshaCues=["mrsha.music","mrsha.run","mrsha.grass","mrsha.stumble","mrsha.tumble","mrsha.land","mrsha.shake","mrsha.react"];
function send(id,state){if(window.parent!==window)window.parent.postMessage({type:"garden-sound-event",id,state},location.origin);}
function resetMrsha(){engine?.stopGroup("Mrsha");engine?.stopGroup("Writing");lastAvatar=-1;lastWriting=-1;finished=false;mrshaMusicNeedsStart=true;}
function startMrshaMusic(time){
 if(!engine?.running)return;
 const q=engine.config.cues["mrsha.music"],duration=MR_DURATION-q.delay,offset=Math.max(0,time-q.delay);
 // Schedule against the animation clock, including mid-animation preview seeks.
 if(duration>0&&offset<duration&&(q.duration===0||offset<q.duration)){
  play("mrsha.music",{duration,offset,at:engine.ctx.currentTime-time});
 }
}
function resetGarden(){engine?.stopGroup("Garden");engine?.stopGroup("Door");resetMrsha();lastDoor=0;ambience=false;}
const themeStages=new Set(["warning","credits","setup"]);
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
 else if(s==="ready"||s==="xr"){engine.stop("dream");engine.stop("wake");if(activeMode()!==lastMode){resetGarden();lastMode=activeMode();}play("room");}
 return themeStart;
}
export async function activate(uiFeedback=false){
 if(!engine)return;
 const generation=++activationGeneration;
 await engine.unlock();
 if(generation!==activationGeneration||!engine.running)return;
 engine.update(loadSettings());
 // Prioritise the opening music; avoid competing with all of the garden assets.
 const themeStart=syncStage(true),uiReady=engine.warmUI();
 await themeStart;
 if(generation!==activationGeneration||!engine.running)return;
 void engine.warm();
 if(uiFeedback){await uiReady;if(generation===activationGeneration)playUI("ui.toggle");}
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
 const timing=enabled?loadSettings().homeIntro:defaultHomeIntro();
 const voice=syncToTheme&&engine?.running?engine.voices.get("theme"):null;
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
export function deactivate(){activationGeneration++;void engine?.mute();lastStage="";themeAsset="";resetGarden();}
export function line(index){if(enabled)play("dream.line."+index);}
let cameraPoint,worldPoint;
function relative(camera,obj,point){worldPoint??=obj.position.clone();cameraPoint??=obj.position.clone();worldPoint.set(...point);obj.localToWorld(worldPoint);cameraPoint.copy(worldPoint);camera.worldToLocal(cameraPoint);return cameraPoint.toArray();}
function cross(t,last,n){return t>=n&&last<n;}
export function portal({mode,camera,door,world,avatar,avatarTime,openness,doorTime,doorSpeed,opened,opening,appearing,now}){
 if(!engine?.running||activeMode()!==mode||!["ready","waking","xr","xr-waking"].includes(stage()))return;
 if(lastMode!==mode){resetGarden();lastMode=mode;}
 if(now-lastUpdate>45||lastUpdate===0){camera.updateWorldMatrix(true,false);door.updateWorldMatrix(true,false);world.updateWorldMatrix(true,false);avatar.updateWorldMatrix(true,false);
 const positions={door:relative(camera,door,[0,1.05,0]),mrsha:relative(camera,avatar,[0,.25,0]),writing:relative(camera,avatar,[0,1.1,0])};
 for(const id of ["garden.pond","garden.leaves","garden.mushrooms"])positions[id]=relative(camera,world,engine.config.cues[id].position);
 engine.setSpatial(positions,openness);lastUpdate=now;}
 if(opening||opened){
 if(!ambience){ambience=true;engine.stop("room");for(const id of gardenCues)play(id);}
 if(cross(doorTime,lastDoor,.35))play("door.latch");
 if(cross(doorTime,lastDoor,.85))play("door.hinge");
 lastDoor=doorTime;
 } else if(!appearing&&ambience){resetGarden();play("room");}
 if(avatarTime<0){if(lastAvatar>=0)resetMrsha();return;}
 if(lastAvatar<0||avatarTime<lastAvatar){resetMrsha();if(avatarTime<4){play("mrsha.run",{duration:4-avatarTime});play("mrsha.grass",{duration:4-avatarTime});}if(avatarTime>.2)lastAvatar=avatarTime-.01;}
 if(mrshaMusicNeedsStart){mrshaMusicNeedsStart=false;startMrshaMusic(avatarTime);}
 for(const [at,id] of [[4,"mrsha.stumble"],[6,"mrsha.tumble"],[8,"mrsha.land"],[10,"mrsha.shake"],[10,"mrsha.react"]])if(cross(avatarTime,lastAvatar,at))play(id);
 if(avatarTime>=4&&lastAvatar<4){engine.stop("mrsha.run");engine.stop("mrsha.grass");}
 let start=WRITING_START;
 for(let i=0;i<STROKES.length;i++){const [id,duration]=STROKES[i];if(cross(avatarTime,lastAvatar,start)){if(lastWriting>=0)engine.stop("write."+STROKES[lastWriting][0],.025);lastWriting=i;play("write."+id,{duration:Math.min(duration,start+duration-avatarTime)});}start+=duration;}
 if(!finished&&avatarTime>=WRITING_START+WRITING_DURATION){finished=true;play("write.finish");}
 lastAvatar=avatarTime;
}
export function seek(mode,seconds){if(enabled&&activeMode()===mode){resetMrsha();lastAvatar=seconds-.01;if(seconds===0)lastAvatar=-1;}}
export function close(mode){if(enabled&&activeMode()===mode)resetGarden();}
if(engine){engine.onEvent=send;engine.onError=(id,message)=>{send(id,"error: "+message);console.warn("Sound Lab",id,message);};
 new MutationObserver(()=>syncStage()).observe(document.body,{attributes:true,attributeFilter:["data-stage"]});
 window.addEventListener("storage",event=>{if(event.key===STORAGE){engine.update(loadSettings());syncTheme();void engine.warm();}});
 window.addEventListener("garden:door-appearing",()=>{syncStage();lastMode=activeMode();play("door.place");play("door.materialize",{duration:2.4});});
 window.addEventListener("garden:door-appeared",()=>play("door.solid"));
 window.addEventListener("garden:door-opening",()=>play("door.knob"));
 window.addEventListener("garden:door-opened",()=>play("door.open"));
 window.addEventListener("garden:screen-approaching",()=>play("door.approach"));
 window.addEventListener("garden:screen-tour-ended",()=>{resetGarden();if(stage()==="ready")play("room");});
 attachUIFeedback(document,playUI);
 window.addEventListener("pagehide",()=>deactivate());
}
