import {clipBounds} from "./src/sound/clip-selection.js";
import {WRITING_RECORDINGS,WRITING_DURATION,MR_DURATION,MR_PERFORMANCE_DURATION} from "./src/sound/writing-timing.js";
import {mountWaveformTrimmer} from "./src/sound/waveform-trimmer.js";
import {rotateListeningPosition} from "./src/sound/garden-mix.js";
import {cueDef,activeCues,customEvents,minCueDelay,WRITING_START,GARDEN_CUE_IDS,BUSSES,STROKES,PREVIEWS,defaultCue,defaults,loadSettings,saveSettings,normalize,STORAGE,HOME_REVEALS,defaultHomeIntro,quickTapTiming} from "./src/sound/sound-catalog.js";
import {SoundEngine,putAudio,getAudio,audioToData} from "./src/sound/sound-engine.js";
import {mountLibrary} from "./sound-library-ui.js";
import {EditHistory} from "./src/sound/edit-history.js";
import {bindFileDrop,hasExternalFiles,isAudioFile,isProjectFile} from "./src/sound/file-drop.js";
const $=id=>document.getElementById(id);
// Migrate existing mixes once, keeping all other user assignments intact.
let seedTheme=false;try{const old=JSON.parse(localStorage.getItem(STORAGE)||"null");seedTheme=!!old?.cues&&!Object.hasOwn(old.cues,"theme");}catch{}
let config=loadSettings(),selected="ui.click",missingOnly=false,playing=false,started=0,position=0,eventIndex=0,iframe=null,appReady=false,jumpPending=null,toastTimer,raf=0;
const def=id=>cueDef(config,id), allCues=()=>activeCues(config);
const history=new EditHistory(config);
const engine=new SoundEngine(config);const escape=s=>String(s).replace(/[&<>"']/g,x=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[x]));
const asset=id=>config.cues[id].asset||(id.startsWith("write.")&&id!=="write.finish"?config.cues["write.base"].asset:"");
function toast(text){$("toast").textContent=text;$("toast").classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>$("toast").classList.remove("show"),4000);}
function log(id,state){if(!$("event-log").children.length)$("event-log").textContent="";const line=document.createElement("div");line.className="log-entry"+(state.startsWith("error")?" error":"");if(def(id)&&!def(id).archived){line.style.cursor="pointer";line.onclick=()=>select(id);}line.textContent=new Date().toLocaleTimeString()+"  "+(def(id)?.name||id)+"  ·  "+state;$("event-log").prepend(line);while($("event-log").children.length>80)$("event-log").lastElementChild.remove();}
engine.onEvent=log;engine.onError=(id,message)=>{log(id,"error: "+message);toast(message);};
function renderHistory(){
 const undo=$("undo"),redo=$("redo");undo.disabled=!history.canUndo;redo.disabled=!history.canRedo;
 undo.title=history.canUndo?"Undo: "+history.undoLabel+" (Ctrl+Z)":"Undo (Ctrl+Z)";
 redo.title=history.canRedo?"Redo: "+history.redoLabel+" (Ctrl+Y / Ctrl+Shift+Z)":"Redo (Ctrl+Y / Ctrl+Shift+Z)";
}
function save(options={}){if(options.record!==false)history.record(config,options);try{saveSettings(config);engine.update(config);$("saved").textContent="Saved locally";}catch(e){$("saved").textContent="Unable to save";toast(e.message);}renderCount();renderHistory();}
function bindRange(el,onInput){el.oninput=onInput;for(const event of ["pointerdown","change","pointercancel","blur","keyup"])el.addEventListener(event,()=>history.endGroup());}
function historyAction(direction){const state=history[direction]();if(!state)return;stopTimeline(false);config=state.config;if(state.cue&&def(state.cue)&&!def(state.cue).archived)selected=state.cue;if(!def(selected))selected="ui.click";save({record:false});renderAll();library.render();toast((direction==="undo"?"Undid: ":"Redid: ")+state.label);}
function historyShortcut(e){
 if(e.defaultPrevented||e.altKey||!(e.ctrlKey||e.metaKey))return;
 const key=e.key.toLowerCase(),direction=key==="z"?(e.shiftKey?"redo":"undo"):key==="y"&&!e.shiftKey?"redo":null;
 if(!direction)return;
 const target=e.target;
 // Keep native text undo for search boxes and in-progress number typing.
 if(target?.closest?.('textarea,[contenteditable="true"],input:not([type]),input[type="text"],input[type="search"]'))return;
 if(target?.matches?.('input[type="number"]')&&target.value!==target.defaultValue)return;
 e.preventDefault();historyAction(direction);
}
$("undo").onclick=()=>historyAction("undo");$("redo").onclick=()=>historyAction("redo");
window.addEventListener("keydown",historyShortcut);
function renderCount(){const assigned=allCues().filter(c=>asset(c.id)).length;$("assigned").textContent=assigned+" / "+allCues().length;$("count").textContent=allCues().length+" sounds";}
async function unlock(){if(!engine.running){try{await engine.unlock();$("unlock").textContent="Audio enabled";void engine.warm();}catch(e){toast("Audio could not start: "+e.message);return false;}}return true;}
$("unlock").onclick=async()=>{if(engine.running){stopTimeline();await engine.mute();$("unlock").textContent="Enable audio";}else await unlock();};
function select(id){if(!def(id)||def(id).archived)return;history.endGroup();selected=id;renderCues();renderInspector();renderTimeline();library?.selected();}
function renderCues(){const query=$("search").value.toLowerCase(),root=$("cue-list");root.replaceChildren();for(const group of BUSSES){const items=allCues().filter(c=>c.group===group&&(!missingOnly||!asset(c.id))&&(!query||[c.id,c.name,c.group].some(v=>v.toLowerCase().includes(query))));if(!items.length)continue;const heading=document.createElement("div");heading.className="group-title";heading.textContent=group;root.append(heading);for(const c of items){const b=document.createElement("button");b.className="cue"+(c.id===selected?" active":"");const q=config.cues[c.id];b.innerHTML='<i class="dot '+(q.asset?"assigned":asset(c.id)?"inherited":"")+'"></i><span class="name">'+escape(c.name)+'</span><small>'+(q.mute?"Muted":c.source==="ui"?"2D":"3D")+'</small>';b.title=c.name+" — drop an audio file to assign";b.onclick=()=>select(c.id);bindFileDrop(b,files=>void dropAudio(files,c.id));root.append(b);}}}
$("search").oninput=renderCues;$("all").onclick=()=>{missingOnly=false;$("all").classList.add("active");$("missing").classList.remove("active");renderCues();};$("missing").onclick=()=>{missingOnly=true;$("missing").classList.add("active");$("all").classList.remove("active");renderCues();};
const fields=[["volume","Volume",0,8,.01,"%"],["delay","Trigger delay",0,10,.01,"s"],["trim","Clip start / trim",0,120,.001,"s"],["clipEnd","Clip end ? 0 = full source",0,3600,.001,"s"],["duration","Play duration · 0 = full clip / loop",0,120,.01,"s"],["fadeIn","Fade in",0,10,.001,"s"],["fadeOut","Fade out",0,10,.01,"s"],["rate","Playback speed / pitch",.25,4,.01,"×"],["variation","Random pitch variation",0,.5,.01,"%"],["refDistance","3D reference distance",.1,100,.1,"m"],["rolloff","Distance falloff",0,4,.05,"×"]];
function displayValue(value,unit){return unit==="%"?Math.round(value*100)+"%":Number(value).toFixed(2)+" "+unit;}
let advancedOpen=false,waveEditor=null;
function renderInspector(){waveEditor=null;const c=def(selected),q=config.cues[selected],root=$("inspector"),inherited=!q.asset&&asset(selected);
 const field=(key)=>{const [k,title,min,max,step,unit]=fields.find(f=>f[0]===key),scale=unit==="%"?100:1;return '<div class="compact-field"><label for="num-'+k+'">'+escape(title)+'</label><div class="number-with-unit"><input id="num-'+k+'" aria-label="'+escape(title)+'" data-number="'+k+'" data-scale="'+scale+'" type="number" min="'+min*scale+'" max="'+Math.max(max,q[k])*scale+'" step="'+step*scale+'" value="'+q[k]*scale+'"><small>'+unit+'</small></div></div>';};
 const timingField=key=>{
  const [k,title,defaultMin,max,step]=fields.find(f=>f[0]===key),min=key==="delay"?minCueDelay(c.id):defaultMin;
  const label=key==="duration"?"Playback duration (0 = auto)":key==="delay"&&min<0?"Timing offset (earlier / later)":title;
  const ceiling=key==="duration"?Math.max(2,c.duration*2,q.duration*2):key==="delay"?Math.max(5,q.delay*2):Math.max(2,q[key]*2);
  return '<div class="timing-slider"><div class="timing-label"><label for="num-'+k+'">'+escape(label)+'</label><div class="number-with-unit"><input id="num-'+k+'" aria-label="'+escape(label)+' in seconds" data-number="'+k+'" data-scale="1" type="number" min="'+min+'" max="'+Math.max(max,q[k])+'" step="'+step+'" value="'+q[k]+'"><small>s</small></div></div><input id="range-'+k+'" aria-label="'+escape(label)+' slider" type="range" min="'+min+'" max="'+Math.min(3600,ceiling)+'" step="'+step+'" value="'+q[k]+'" data-field="'+k+'"></div>';
 };
 const toggle=(key,title)=>'<label class="check"><input type="checkbox" data-bool="'+key+'" '+(q[key]?'checked':'')+'> '+title+'</label>';
 root.innerHTML='<h3>'+escape(c.name)+'</h3><div class="sub">'+escape(c.group+" · "+(q.spatial?"Spatial":"Stereo")+(c.duration?" · "+c.duration.toFixed(2)+"s visual cue":""))+'</div>'+(c.description?'<p class="hint">'+escape(c.description)+'</p>':'')+
 '<div class="filebox"><div class="file-name">'+(q.asset?'♫ '+escape(q.name):inherited?'Using default brush: '+escape(config.cues["write.base"].name):'No audio assigned')+'</div><button id="choose-asset" class="primary">Choose from sound library</button><details class="quick-file"><summary>Drop audio here or choose a file</summary><input id="audio-file" type="file" accept="audio/*,.wav,.mp3,.ogg,.m4a,.flac,.opus" aria-label="Assign audio file"></details><section id="clip-editor" class="clip-editor" hidden aria-label="Source excerpt editor"></section><div class="actions"><button id="audition">▶ Audition</button><button id="stop-cue">Stop</button><button id="clear-cue" '+(!q.asset?'disabled':'')+'>Remove</button></div></div>'+
 '<div class="fields"><div class="field"><label for="range-volume">Volume <output id="out-volume">'+displayValue(q.volume,"%")+'</output></label><input id="range-volume" data-field="volume" type="range" min="0" max="8" step=".01" value="'+q.volume+'"></div><div class="toggles">'+toggle("loop","Loop")+toggle("mute","Mute")+'</div><div class="timing-controls">'+(c.custom?["duration","fadeIn","fadeOut"]:["delay","duration","fadeIn","fadeOut"]).map(timingField).join("")+'</div>'+
 '<details class="advanced-settings" '+(advancedOpen?"open":"")+'><summary>Advanced settings</summary><div class="advanced-inner">'+["trim","clipEnd","rate","variation"].map(field).join("")+'<div class="toggles">'+toggle("spatial","Spatial audio")+'</div>'+["refDistance","rolloff"].map(field).join("")+(c.source==="zone"?'<div class="field"><label>Garden-local source coordinates (m)</label><div class="coordinates">'+["X","Y","Z"].map((axis,i)=>'<label>'+axis+'<input type="number" step=".1" min="-200" max="200" data-coordinate="'+i+'" value="'+q.position[i]+'"></label>').join("")+'</div></div>':'')+'</div></details></div>';
 root.querySelector(".advanced-settings").ontoggle=e=>{advancedOpen=e.target.open;};
 root.querySelector("#choose-asset").onclick=()=>$("assets-tab").click();

 const id=selected;
 if(c.custom){
  const controls=document.createElement("section");controls.className="custom-cue-settings";
  controls.innerHTML='<label for="custom-name">Cue name</label><input id="custom-name" type="text" maxlength="100" value="'+escape(c.name)+'"><label for="custom-time">Start time (s)</label><input id="custom-time" type="number" min="0" max="'+sequenceLength(c.group)+'" step=".001" value="'+c.time+'"><button id="delete-custom" type="button">Delete cue</button>';
  root.querySelector(".timing-controls").prepend(controls);
  controls.querySelector("#custom-name").onchange=e=>{c.name=e.target.value.trim()||c.name;save({label:"Rename cue",cue:id});renderCues();renderInspector();renderTimeline();};
  controls.querySelector("#custom-time").onchange=e=>{if(!Number.isFinite(e.target.valueAsNumber))return;c.time=Math.min(sequenceLength(c.group)-.005,Math.max(0,e.target.valueAsNumber));save({label:"Move cue",cue:id});renderInspector();renderTimeline();};
  controls.querySelector("#delete-custom").onclick=()=>{stopTimeline(false);engine.stop(id);config.customCues=config.customCues.filter(x=>x.id!==id);delete config.cues[id];for(const g of BUSSES)if(config.trackOrder[g])config.trackOrder[g]=config.trackOrder[g].filter(x=>x!==id);selected="ui.click";save({label:"Delete "+c.name,cue:id});renderAll();library.render();};
 }
 if(id==="mrsha.music"){
  const controls=document.createElement("section");controls.className="home-intro-controls";
  controls.innerHTML='<p id="music-end-status" class="hint" aria-live="polite"></p><button id="music-unlimit" type="button">Use full clip (until loop ends)</button>';
  root.querySelector(".timing-controls").append(controls);
  controls.querySelector("#music-unlimit").onclick=()=>{stopTimeline(false);q.duration=0;save({label:"Remove Mrsha music duration limit",cue:id});renderInspector();renderTimeline();};
  updateMrshaMusicTiming();
 }
 const visual=document.createElement("button");visual.textContent=id==="theme"?"Replay intro":"Replay related visual";visual.style.marginTop="8px";root.querySelector(".filebox").append(visual);visual.onclick=()=>{if($("live-view").hidden)$("live-tab").click();const group=def(id).group;if(group==="Music")jump("intro");else if(group==="Menu")jump("home");else if(group==="Prologue")jump("prologue");else if(group==="Door")jump("open");else if(group==="Garden")jump("open");else {const times={"mrsha.music":0,"mrsha.run":0,"mrsha.grass":0,"mrsha.stumble":4,"mrsha.yip":4,"mrsha.tumble":6,"mrsha.land":8,"mrsha.shake":10,"mrsha.react":10};let time=c.custom?c.time+(c.group==="Writing"?WRITING_START:0):times[id]??10.35;if(id==="write.finish")time=WRITING_START+WRITING_DURATION;else if(id.startsWith("write.")&&id!=="write.base"){const i=STROKES.findIndex(([stroke])=>id==="write."+stroke);if(i>=0)time=WRITING_START+STROKES[i][2];}jump("mrsha",Math.max(0,time+(c.custom?0:q.delay)-.12));}};
 if(id==="theme"){
  const controls=document.createElement("section");controls.className="home-intro-controls";controls.setAttribute("aria-label","Home intro timing");
  controls.innerHTML='<div class="home-intro-heading"><h4>Home intro timing</h4><button type="button" id="home-intro-reset">Reset</button></div><p class="hint">Seconds from the start of the music. Replay the intro to hear the result.</p><div class="home-intro-grid"><span></span><span>Start (s)</span><span>Fade (s)</span>'+HOME_REVEALS.map(({id:reveal,label})=>'<span>'+escape(label)+'</span>'+["start","fade"].map(key=>'<input type="number" min="0" max="'+(key==="start"?30:8)+'" step=".05" data-home-reveal="'+reveal+'" data-home-key="'+key+'" id="intro-'+reveal+'-'+key+'" aria-label="'+escape(label+" "+(key==="start"?"start":"fade duration")+" in seconds")+'" value="'+config.homeIntro[reveal][key]+'">').join("")).join("")+'</div><button type="button" id="home-intro-timeline">View timing timeline</button>';
  root.querySelector(".filebox").insertAdjacentElement("afterend",controls);
  controls.querySelectorAll("input").forEach(el=>el.onchange=()=>{
   const reveal=el.dataset.homeReveal,key=el.dataset.homeKey,n=el.valueAsNumber,entry=config.homeIntro[reveal];
   if(Number.isFinite(n))entry[key]=Math.max(0,Math.min(key==="start"?30:8,n));
   el.value=entry[key];el.defaultValue=el.value;
   save({label:"Intro "+HOME_REVEALS.find(r=>r.id===reveal).label+" "+key,cue:"theme"});renderTimeline();
  });
  controls.querySelector("#home-intro-reset").onclick=()=>{config.homeIntro=defaultHomeIntro();save({label:"Reset intro timing",cue:"theme"});renderInspector();renderTimeline();};
  controls.querySelector("#home-intro-timeline").onclick=()=>{$("timeline-tab").click();$("scene").value="Music";$("scene").onchange();};
 }
 bindFileDrop(root.querySelector(".filebox"),files=>void dropAudio(files,id));
 root.querySelector("#audio-file").onchange=e=>{const files=Array.from(e.target.files);e.target.value="";void dropAudio(files,id);};
 root.querySelector("#audition").onclick=async()=>{if(!await unlock())return;if(!asset(id)){toast("Assign a sound file first.");return;}stopTimeline();engine.setSpatial({ui:[0,0,-1],door:[0,0,-1.5],mrsha:[-2,0,-8],writing:[1,1,-6],[id]:[0,0,-Math.max(1,q.refDistance)]},1);void engine.play(id,{duration:q.duration|| (q.loop?6:undefined),force:true,ignoreDelay:true});};
 root.querySelector("#stop-cue").onclick=()=>engine.stop(id);root.querySelector("#clear-cue").onclick=()=>{engine.stop(id);q.asset=q.name="";save({label:"remove audio from "+def(id).name,cue:id});renderCues();renderInspector();renderTimeline();library.render();};
 root.querySelectorAll("[data-bool]").forEach(el=>el.onchange=()=>{q[el.dataset.bool]=el.checked;save({label:el.dataset.bool+" · "+def(id).name,cue:id});renderCues();});
 function change(key,value,source){const f=fields.find(x=>x[0]===key),n=Number(value);if(!Number.isFinite(n))return;if(key==="delay"&&playing)stopTimeline(false);q[key]=Math.max(key==="delay"?minCueDelay(id):f[2],Math.min(Math.max(f[3],q[key]),n));const out=root.querySelector("#out-"+key);if(out)out.textContent=displayValue(q[key],f[5]);const other=source==="range"?root.querySelector('[data-number="'+key+'"]'):root.querySelector('[data-field="'+key+'"]');if(other){if(other.type==="range"&&q[key]>+other.max)other.max=q[key];other.value=q[key];}save({label:f[1]+" · "+def(id).name,cue:id,group:source==="range"?"cue:"+id+":"+key:null});if(key==="trim"||key==="clipEnd")waveEditor?.refresh();if(["delay","duration","trim","clipEnd","rate","fadeIn","fadeOut"].includes(key))renderTimeline();}
 root.querySelectorAll("[data-field]").forEach(el=>bindRange(el,()=>change(el.dataset.field,el.value,"range")));
 root.querySelectorAll("[data-number]").forEach(el=>el.onchange=()=>{const scale=Number(el.dataset.scale)||1;change(el.dataset.number,Number(el.value)/scale,"number");el.value=q[el.dataset.number]*scale;el.defaultValue=el.value;});
 root.querySelectorAll("[data-coordinate]").forEach(el=>el.onchange=()=>{const axis=+el.dataset.coordinate;q.position[axis]=Math.max(-200,Math.min(200,+el.value||0));el.value=q.position[axis];el.defaultValue=el.value;save({label:"3D position · "+def(id).name,cue:id});});drawWave(id);}
async function drawWave(id){
 const a=asset(id),root=$("clip-editor");if(!a||!root)return;
 root.hidden=false;root.textContent="Loading waveform?";
 try{
  const buffer=await engine.decode(a);if(selected!==id||!root.isConnected||asset(id)!==a)return;
  waveEditor=mountWaveformTrimmer(root,{buffer,getCue:()=>config.cues[id],
   onBegin:()=>{history.endGroup();engine.stop(id);},
   onChange:(start,end,duration)=>{
    const q=config.cues[id];q.trim=Number(start.toFixed(3));q.clipEnd=end>=duration-.0005?0:Number(end.toFixed(3));
    for(const key of ["trim","clipEnd"]){const el=$("num-"+key);if(el){el.value=q[key];el.defaultValue=el.value;}}
   },
   onCommit:()=>{save({label:"Trim excerpt ? "+def(id).name,cue:id});renderTimeline();},
   onPreview:async()=>{if(!await unlock())return;stopTimeline();const q=config.cues[id];engine.setSpatial({[id]:[0,0,-Math.max(1,q.refDistance)]},1);void engine.play(id,{force:true,clipOnly:true});}
  });
  renderTimeline();
 }catch(e){if(root.isConnected)root.textContent="Waveform unavailable: "+e.message;}
}
$("reset-cue").onclick=()=>{const q=config.cues[selected],d=defaultCue(def(selected));config.cues[selected]=quickTapTiming(selected,{...d,asset:q.asset,name:q.name});save({label:"reset "+def(selected).name,cue:selected});renderInspector();renderCues();renderTimeline();};
function renderMixer(){$("master").value=config.master;$("master-value").textContent=Math.round(config.master*100)+"%";$("buses").innerHTML=BUSSES.map(b=>'<div class="bus"><label for="bus-'+b+'">'+b+' <output id="vol-'+b+'">'+Math.round(config.buses[b]*100)+'%</output></label><input id="bus-'+b+'" type="range" min="0" max="1.5" step=".01" value="'+config.buses[b]+'"></div>').join("")+'<div class="bus"><label for="mrsha-garden-gain">Garden during Mrsha <output id="mrsha-garden-value">'+Math.round(config.mrshaGardenGain*100)+'%</output></label><input id="mrsha-garden-gain" type="range" min="0" max="1" step=".01" value="'+config.mrshaGardenGain+'"></div>';bindRange($("mrsha-garden-gain"),e=>{config.mrshaGardenGain=+e.target.value;$("mrsha-garden-value").textContent=Math.round(config.mrshaGardenGain*100)+"%";save({label:"Garden during Mrsha",group:"mrsha-garden-gain"});});for(const b of BUSSES)bindRange($("bus-"+b),e=>{config.buses[b]=+e.target.value;$("vol-"+b).textContent=Math.round(config.buses[b]*100)+"%";save({label:b+" mix volume",group:"bus:"+b});});}
bindRange($("master"),e=>{config.master=+e.target.value;$("master-value").textContent=Math.round(config.master*100)+"%";save({label:"master volume",group:"master"});});
function sequenceLength(name){
 let length=PREVIEWS[name].length;
 if(name==="Prologue")length=Math.max(length,config.cues.theme.fadeOut);
 if(name==="Music"){const finish=Math.max(...Object.values(config.homeIntro).map(q=>q.start+q.fade))+config.cues.theme.delay;length=Math.max(length,Math.ceil(finish+2));}
 return length;
}
const scenario=()=>{
 const name=$("scene").value,base=PREVIEWS[name],length=sequenceLength(name);
 const extras=customEvents(config,name);
 if(name==="Mrsha")extras.push(...customEvents(config,"Writing").map(([t,id])=>[t+WRITING_START,id]));
 return {length,events:[...base.events,...extras].sort((a,b)=>a[0]-b[0])};
};
// Display order and authored anchors never determine playback order.
const characterScene=()=>["Mrsha","Writing"].includes($("scene").value);
const monitorGarden=()=>characterScene()&&$("monitor-garden").checked;
$("monitor-garden").onchange=()=>{if(playing)stopTimeline(false);};
let monitorAnchors=null;
fetch("./assets/gaussian-experience/envelope.json").then(r=>r.json()).then(data=>{if(Array.isArray(data.mrsha?.anchors))monitorAnchors=data.mrsha.anchors;}).catch(()=>{});
function playbackEvents(){
 const {events,length}=scenario(),beds=monitorGarden()?GARDEN_CUE_IDS.filter(id=>asset(id)).map(id=>[0,id]):[];
 return {length,events:[...events,...beds].map(([at,id,d])=>[Math.max(0,at+config.cues[id].delay),id,d]).sort((a,b)=>a[0]-b[0])};
}
function displayEvents(){
 const {events,length}=scenario(),order=config.trackOrder[$("scene").value]||[],rank=new Map(order.map((id,i)=>[id,i]));
 return {length,events:[...events].sort((a,b)=>(rank.get(a[1])??Infinity)-(rank.get(b[1])??Infinity))};
}
function reorderTrack(id,target,after=false){
 const ids=displayEvents().events.map(e=>e[1]);if(id===target||!ids.includes(id)||!ids.includes(target))return;
 ids.splice(ids.indexOf(id),1);ids.splice(ids.indexOf(target)+(after?1:0),0,id);
 config.trackOrder[$("scene").value]=ids;save({label:"Reorder "+def(id).name,cue:id});select(id);
}
function moveTrack(step){
 const ids=displayEvents().events.map(e=>e[1]),i=ids.indexOf(selected);
 if(i>=0&&ids[i+step])reorderTrack(selected,ids[i+step],step>0);
}
$("track-up").onclick=()=>moveTrack(-1);$("track-down").onclick=()=>moveTrack(1);
$("add-cue").onclick=()=>{
 const group=$("scene").value;
 $("add-cue-name").value="";$("add-cue-scene").textContent=group;
 $("add-cue-time").max=sequenceLength(group)-.005;
 $("add-cue-time").value=Math.min(sequenceLength(group)-.005,position).toFixed(3);
 $("add-cue-source").value=({Mrsha:"mrsha",Writing:"writing",Door:"door",Garden:"zone"})[group]||"ui";
 $("cue-dialog").showModal();$("add-cue-name").focus();
};
$("cancel-cue").onclick=()=>$("cue-dialog").close();
$("cue-form").onsubmit=e=>{
 e.preventDefault();const name=$("add-cue-name").value.trim();if(!name)return;
 stopTimeline(false);const group=$("scene").value, time=Math.max(0,Math.min(sequenceLength(group)-.005,$("add-cue-time").valueAsNumber||0)),source=$("add-cue-source").value;
 const ids=displayEvents().events.map(e=>e[1]),id="custom."+crypto.randomUUID(),c={id,name,group,time,source,custom:true,duration:0,loop:false};
 config.customCues.push(c);config.cues[id]=defaultCue(c);const i=ids.indexOf(selected);ids.splice(i<0?ids.length:i+1,0,id);config.trackOrder[group]=ids;
 $("cue-dialog").close();save({label:"Add "+name,cue:id});select(id);$("timeline-focus").click();
};
function cueTiming(at,id,authored,length){
 const q=config.cues[id],c=def(id),t=c.custom?c.time+(c.group==="Writing"&&$("scene").value==="Mrsha"?WRITING_START:0):at+q.delay,b=engine.buffers.get(asset(id));
 let natural=Infinity;
 if(b?.getChannelData){const bounds=clipBounds(q,b.duration);natural=(bounds.end-bounds.start)/q.rate;}
 else if(q.clipEnd>q.trim)natural=(q.clipEnd-q.trim)/q.rate;
 const available=id==="mrsha.music"?Math.max(0,MR_PERFORMANCE_DURATION-t):authored;
 const requested=q.duration||available||0,limit=available?Math.min(requested||available,available):requested;
 const full=q.loop?limit||Math.max(.02,length-t):limit?Math.min(limit,natural):Number.isFinite(natural)?natural:.3;
 const dur=Math.max(.005,Math.min(full,Math.max(.005,length-t)));
 return {t,dur,full,fadeIn:Math.min(q.fadeIn,full/2,dur/2),fadeOut:Math.min(q.fadeOut,full/2,dur/2),maxDuration:Math.min(authored||Infinity,q.loop?Infinity:natural)};
}
function updateMrshaMusicTiming(){
 const status=$("music-end-status");if(!status)return;
 const q=config.cues["mrsha.music"],start=q.delay,buffer=engine.buffers.get(asset("mrsha.music"));
 const loopEnd=MR_DURATION,musicLimit=MR_PERFORMANCE_DURATION,brushEnd=WRITING_START+WRITING_DURATION;
 let natural=Infinity;
 if(buffer?.getChannelData){const bounds=clipBounds(q,buffer.duration);natural=(bounds.end-bounds.start)/q.rate;}
 else if(q.clipEnd>q.trim)natural=(q.clipEnd-q.trim)/q.rate;
 const duration=Math.max(0,Math.min(musicLimit-start,q.duration||Infinity,q.loop?Infinity:natural));
 const end=start+duration,fadeStart=end-Math.min(q.fadeOut,duration/2);
 const reason=q.duration>0&&q.duration<=Math.min(musicLimit-start,q.loop?Infinity:natural)+.001?"playback duration limit":!q.loop&&natural<musicLimit-start&&natural<=(q.duration||Infinity)?"source excerpt ends":"performance ends";
 const f=t=>t.toFixed(2)+" s";
 status.textContent=duration<=0?"Music starts after the performance.":(buffer?.getChannelData||Number.isFinite(natural)?"":"Planned: ")+"Fade starts "+f(fadeStart)+" | Ends "+f(end)+" ("+reason+"). Final brush: "+f(brushEnd)+". Loop ends: "+f(loopEnd)+".";
 $("music-unlimit").disabled=q.duration===0;
}
function paintTimingClip(clip,at,id,d,length){
 const p=cueTiming(at,id,d,length),q=config.cues[id],left=Math.min(100,p.t/length*100);
 clip.style.left=left+"%";clip.style.width=Math.max(.0001,p.dur/length*100)+"%";
 clip.title=def(id).name+" | Start "+p.t.toFixed(3)+" s | "+p.dur.toFixed(3)+" s playback";
 const a=clip.querySelector(".clip-fade-in"),b=clip.querySelector(".clip-fade-out");
 if(a)a.style.width=p.fadeIn/p.dur*100+"%";if(b)b.style.width=p.fadeOut/p.dur*100+"%";
 const hi=clip.querySelector('[data-edit="fadeIn"]'),ho=clip.querySelector('[data-edit="fadeOut"]');
 if(hi)hi.style.left=p.fadeIn/p.dur*100+"%";if(ho)ho.style.right=p.fadeOut/p.dur*100+"%";
 return p;
}
function bindTimingClip(clip,bar,at,id,d,length){
 clip.addEventListener("pointerdown",e=>{
  if(e.button!==0)return;e.preventDefault();e.stopPropagation();
  const mode=e.target.closest("[data-edit]")?.dataset.edit||"delay",q=config.cues[id],p=cueTiming(at,id,d,length),rect=bar.getBoundingClientRect();
  if(rect.width<=0)return;stopTimeline(false);history.endGroup();
  const x=e.clientX,start=mode==="duration"?p.dur:mode==="fadeIn"?p.fadeIn:mode==="fadeOut"?p.fadeOut:(def(id).custom?p.t:q.delay);
  let changed=false;
  clip.setPointerCapture(e.pointerId);
  const move=ev=>{
   if(ev.pointerId!==e.pointerId)return;const delta=(ev.clientX-x)/rect.width*length;
   if(!changed&&Math.abs(ev.clientX-x)<2)return;changed=true;
   const custom=def(id).custom,shift=custom&&def(id).group==="Writing"&&$("scene").value==="Mrsha"?WRITING_START:0;
   const cap=mode==="delay"?(custom?Math.min(length-.005,sequenceLength(def(id).group)-.005+shift):Math.max(0,Math.min(30,length-at-.005))):mode==="duration"?Math.max(.005,Math.min(p.maxDuration,length-p.t)):p.dur/2;
   const sign=mode==="fadeOut"?-1:1;
   if(custom&&mode==="delay"){def(id).time=Math.round((Math.max(shift,Math.min(cap,start+delta))-shift)*1000)/1000;if($("custom-time")&&selected===id)$("custom-time").value=def(id).time;}
   else q[mode]=Math.round(Math.max(mode==="duration"?.005:mode==="delay"?minCueDelay(id):0,Math.min(cap,start+sign*delta))*1000)/1000;
   paintTimingClip(clip,at,id,d,length);
   if(selected===id){
    for(const input of [$("num-"+mode),$("range-"+mode)])if(input){if(+input.max<q[mode])input.max=q[mode];if(+input.min>q[mode])input.min=q[mode];input.value=q[mode];}
   }
  };
  const end=ev=>{
   if(ev.pointerId!==e.pointerId)return;
   clip.removeEventListener("pointermove",move);clip.removeEventListener("pointerup",end);clip.removeEventListener("pointercancel",end);clip.removeEventListener("lostpointercapture",end);
   if(clip.hasPointerCapture(e.pointerId))clip.releasePointerCapture(e.pointerId);
   if(changed)save({label:({"delay":"Move cue","duration":"Resize cue","fadeIn":"Fade in","fadeOut":"Fade out"}[mode])+" ? "+def(id).name,cue:id});
   select(id);
  };
  clip.addEventListener("pointermove",move);clip.addEventListener("pointerup",end);clip.addEventListener("pointercancel",end);clip.addEventListener("lostpointercapture",end);
 });
}

let timelineZoom=1;
const timelineViewport=$("timeline"),timelineContent=$("timeline-content");
const clampZoom=n=>Math.max(1,Math.min(32,n));
function timelineGeometry(){
 const label=parseFloat(getComputedStyle(timelineContent).getPropertyValue("--timeline-label-width"))||145;
 const fixed=label+10,width=timelineViewport.clientWidth;
 return {fixed,base:Math.max(1,width-fixed),width};
}
function timelineTicks(length,timeWidth){
 const raw=length*80/Math.max(1,timeWidth),scale=10**Math.floor(Math.log10(Math.max(.0001,raw)));
 const step=([1,2,2.5,5,10].find(n=>n*scale>=raw)||10)*scale;
 const precision=Math.max(0,Math.min(3,Math.ceil(-Math.log10(step))+((step/scale===2.5)?1:0)));
 const ticks=[];
 for(let i=0;i*step<=length+1e-8;i++){const t=i*step;ticks.push('<span class="tick" style="left:'+(t/length*100)+'%">'+t.toFixed(precision)+'s</span>');}
 const ruler=timelineContent.querySelector(".ruler");if(ruler)ruler.innerHTML=ticks.join("");
 timelineContent.style.setProperty("--timeline-tick-width",(step/length*100)+"%");
}
function layoutTimeline(){
 const g=timelineGeometry();if(g.width<=0)return;
 const timeWidth=g.base*timelineZoom;
 timelineContent.style.width=(g.fixed+timeWidth)+"px";
 timelineTicks(scenario().length,timeWidth);
 $("timeline-zoom-value").textContent=Number(timelineZoom.toFixed(1))+"×";
 $("timeline-zoom").value=Math.log2(timelineZoom);
 $("timeline-zoom-out").disabled=timelineZoom<=1.0001;
 $("timeline-zoom-in").disabled=timelineZoom>=31.9999;
 $("timeline-fit").disabled=timelineZoom<=1.0001;
 $("timeline-focus").disabled=!scenario().events.some(([,id])=>id===selected);
}
function setTimelineZoom(value,{clientX,focusTime}={}){
 const g=timelineGeometry(),oldTimeWidth=Math.max(g.base,timelineContent.getBoundingClientRect().width-g.fixed);
 const anchor=Number.isFinite(clientX)?Math.max(0,Math.min(g.base,clientX-timelineViewport.getBoundingClientRect().left-g.fixed)):g.base/2;
 const fraction=Number.isFinite(focusTime)?focusTime/scenario().length:(timelineViewport.scrollLeft+anchor)/oldTimeWidth;
 timelineZoom=clampZoom(value);layoutTimeline();
 timelineViewport.scrollLeft=Math.max(0,fraction*g.base*timelineZoom-anchor);
}
$("timeline-zoom").oninput=e=>setTimelineZoom(2**+e.target.value);
$("timeline-zoom-in").onclick=()=>setTimelineZoom(timelineZoom*1.5);
$("timeline-zoom-out").onclick=()=>setTimelineZoom(timelineZoom/1.5);
$("timeline-fit").onclick=()=>{setTimelineZoom(1);timelineViewport.scrollLeft=0;};
$("timeline-focus").onclick=()=>{
 const {events,length}=scenario(),event=events.find(([,id])=>id===selected);if(!event)return;
 const [at,id,d]=event,t=cueTiming(at,id,d,length),span=Math.max(.65,t.dur*3.5);
 setTimelineZoom(length/span,{focusTime:t.t+t.dur/2});
 const row=[...timelineContent.querySelectorAll(".track")].find(r=>r.dataset.cueId===id);
 if(row){
  const rr=row.getBoundingClientRect(),vr=timelineViewport.getBoundingClientRect(),ruler=timelineContent.querySelector(".timeline-ruler")?.offsetHeight||25;
  if(rr.top<vr.top+ruler)timelineViewport.scrollTop-=vr.top+ruler-rr.top;
  else if(rr.bottom>vr.bottom-16)timelineViewport.scrollTop+=rr.bottom-vr.bottom+20;
 }
};
timelineViewport.addEventListener("wheel",e=>{
 if(e.ctrlKey||e.metaKey){e.preventDefault();setTimelineZoom(timelineZoom*Math.exp(-e.deltaY*.003),{clientX:e.clientX});}
 else if(e.shiftKey&&Math.abs(e.deltaY)>Math.abs(e.deltaX)){e.preventDefault();timelineViewport.scrollLeft+=e.deltaY;}
},{passive:false});
new ResizeObserver(()=>layoutTimeline()).observe(timelineViewport);
function renderTimeline(){updateMrshaMusicTiming();const gardenScene=["Garden","Door"].includes($("scene").value);$("garden-listening").hidden=!gardenScene;$("character-monitor").hidden=!characterScene();const {events,length}=displayEvents();const ids=events.map(e=>e[1]),i=ids.indexOf(selected);$("track-up").disabled=i<=0;$("track-down").disabled=i<0||i===ids.length-1;const root=timelineContent,left=timelineViewport.scrollLeft,top=timelineViewport.scrollTop;$("seek").max=length;root.innerHTML='<div class="timeline-ruler"><div class="ruler-label"></div><div class="ruler"></div></div>';
 if($("scene").value==="Prologue"){
  const q=config.cues.theme,row=document.createElement("div");row.className="track theme-transition-track";
  row.innerHTML='<span class="track-name" title="Previous menu music, only if already playing">App theme fade-out</span><div class="track-bar"><span class="clip theme-fade-clip'+(q.asset&&!q.mute?"":" missing")+'" title="'+escape(q.fadeOut.toFixed(2)+"s fade from the menu; no new music triggered")+'" style="left:0%;width:'+Math.max(.5,Math.min(100,q.fadeOut/length*100))+'%"></span><i class="line" style="left:'+Math.min(100,position/length*100)+'%"></i></div>';
  row.onclick=()=>{select("theme");$("num-fadeOut").focus();};root.append(row);
  const hint=document.createElement("p");hint.className="hint theme-transition-hint";hint.textContent="The theme fades only if it was playing in the menu. Use Real experience to audition that transition.";root.append(hint);
 }
 for(const [at,id,d] of events){
  const q=config.cues[id],row=document.createElement("div");row.className="track"+(selected===id?" current-track":"");row.dataset.cueId=id;
  row.innerHTML='<span class="track-name" title="'+escape(def(id).name)+'">'+escape(def(id).name)+'</span><div class="track-bar"><span class="clip editable-clip '+(asset(id)?"":"missing")+(selected===id?" selected":"")+'"><span class="clip-fade clip-fade-in"></span><span class="clip-fade clip-fade-out"></span>'+(selected===id?'<span class="clip-handle fade-handle fade-in-handle" data-edit="fadeIn" title="Drag fade in"></span><span class="clip-handle fade-handle fade-out-handle" data-edit="fadeOut" title="Drag fade out"></span><span class="clip-handle duration-handle" data-edit="duration" title="Drag playback end"></span>':'')+'</span><i class="line" style="left:'+Math.min(100,position/length*100)+'%"></i></div>';
  const label=row.querySelector(".track-name");label.draggable=true;label.classList.add("reorderable-track");label.style.cursor="grab";label.title=def(id).name+" (drag to reorder)";
  label.addEventListener("dragstart",e=>{e.dataTransfer.setData("application/x-garden-track",id);e.dataTransfer.effectAllowed="move";});
  row.addEventListener("dragover",e=>{if(e.dataTransfer.types.includes("application/x-garden-track")){e.preventDefault();e.dataTransfer.dropEffect="move";row.classList.add("track-drop");}});
  row.addEventListener("dragleave",()=>row.classList.remove("track-drop"));
  row.addEventListener("drop",e=>{row.classList.remove("track-drop");const src=e.dataTransfer.getData("application/x-garden-track");if(src){e.preventDefault();e.stopPropagation();reorderTrack(src,id,e.clientY>row.getBoundingClientRect().top+row.offsetHeight/2);}});
  row.onclick=()=>select(id);root.append(row);const clip=row.querySelector(".editable-clip"),bar=row.querySelector(".track-bar");
  paintTimingClip(clip,at,id,d,length);bindTimingClip(clip,bar,at,id,d,length);
 }
 if($("scene").value==="Music"){
  const delay=config.cues.theme.delay;
  for(const {id,label} of HOME_REVEALS){
   const q=config.homeIntro[id],t=delay+q.start,row=document.createElement("div");row.className="track home-visual-track";
   row.innerHTML='<span class="track-name" title="'+escape(label+" reveal")+'">'+escape(label+" reveal")+'</span><div class="track-bar"><span class="clip home-visual-clip" title="'+escape(q.start.toFixed(2)+"s after music start; "+q.fade.toFixed(2)+"s fade")+'" style="left:'+t/length*100+'%;width:'+Math.max(.5,q.fade/length*100)+'%"></span><i class="line" style="left:'+Math.min(100,position/length*100)+'%"></i></div>';
   row.onclick=()=>{select("theme");$("intro-"+id+"-start").focus();};root.append(row);
  }
 }
 layoutTimeline();timelineViewport.scrollLeft=left;timelineViewport.scrollTop=top;
}
function updateTime(){const len=scenario().length;$("time").textContent=position.toFixed(2)+" / "+len.toFixed(2)+" s";$("seek").value=position;document.querySelectorAll(".line").forEach(el=>el.style.left=position/len*100+"%");}
function stopTimeline(reset=true){playing=false;cancelAnimationFrame(raf);engine.stopAll();engine.setGardenFocus(false);$("play").textContent="▶ Play";if(reset)position=0;updateTime();}
// Approximate the real garden-local entrance and portal rotation in the audio-only audition.
function gardenTimelinePosition(id){const [x,y,z]=config.cues[id].position;return rotateListeningPosition([z,y+.2,-(x+61)],+$("garden-look").value);}
function characterMonitorPosition(){
 const t=position+($("scene").value==="Writing"?WRITING_START:0),p=Math.min(1,t/10);
 if(monitorGarden()&&monitorAnchors?.length){
  // The default flat entrance camera, as measured in the real preview.
  const [x,y,z]=monitorAnchors[Math.min(monitorAnchors.length-1,Math.floor(t/2))];
  return {mrsha:[z,y+.59,-(x+63.44)],writing:[z,y+1.44,-(x+63.44)]};
 }
 return {mrsha:[4-8*p,0,-36+30*p],writing:[-4,1,-6]};
}
function frame(){if(!playing)return;const {events,length}=playbackEvents();position=Math.max(0,engine.ctx.currentTime-started);if(position>=length){stopTimeline();return;}if($("scene").value==="Mrsha")engine.setGardenFocus(monitorGarden()&&position<MR_PERFORMANCE_DURATION);while(eventIndex<events.length&&events[eventIndex][0]<=position+.03){const [t,id,d]=events[eventIndex++];if(id==="mrsha.music"){const duration=MR_PERFORMANCE_DURATION-t;if(duration>0)void engine.play(id,{duration,at:started+t,ignoreDelay:true});}else void engine.play(id,{duration:d,at:started+t,ignoreDelay:true});}engine.setSpatial({...Object.fromEntries(config.customCues.filter(c=>c.source==="zone").map(c=>[c.id,gardenTimelinePosition(c.id)])),door:[0,0,-4],...characterMonitorPosition(),"garden.pond":gardenTimelinePosition("garden.pond"),"garden.leaves":gardenTimelinePosition("garden.leaves")},$("scene").value==="Door"?Math.max(0,Math.min(1,(position-1.25)/2.15)):1);updateTime();raf=requestAnimationFrame(frame);}
$("play").onclick=async()=>{if(playing){stopTimeline(false);return;}if(!await unlock())return;engine.stopAll();engine.setGardenFocus(monitorGarden());const {events,length}=playbackEvents();if(position>=length)position=0;started=engine.ctx.currentTime-position;eventIndex=events.findIndex(e=>e[0]>=position);if(eventIndex<0)eventIndex=events.length;for(let i=0;i<eventIndex;i++){const [at,id,d]=events[i],q=config.cues[id];if(id==="mrsha.music"){
 const duration=MR_PERFORMANCE_DURATION-at,offset=Math.max(0,position-at);
 if(duration>0&&offset<duration&&(q.duration===0||offset<q.duration))void engine.play(id,{duration,offset,at:started+at,ignoreDelay:true});
 }else if(q.loop&&position>at){const duration=d||q.duration||length-at;if(position<at+duration)void engine.play(id,{duration,offset:position-at,at:started+at,ignoreDelay:true});}}playing=true;$("play").textContent="Ⅱ Pause";frame();};
$("garden-look").oninput=()=>{$("garden-look-value").textContent=+$("garden-look").value>0?"Trees / right":+$("garden-look").value<0?"Pond / left":"Ahead";};
$("stop").onclick=()=>stopTimeline();$("scene").onchange=()=>{stopTimeline();timelineViewport.scrollLeft=0;timelineViewport.scrollTop=0;renderTimeline();};$("seek").oninput=e=>{if(playing)stopTimeline(false);position=+e.target.value;updateTime();};$("clear-log").onclick=()=>$("event-log").textContent="Ready.";
function unload(){iframe?.remove();iframe=null;appReady=false;jumpPending=null;$("app-wrap").innerHTML='<div id="placeholder">The real release experience loads only when requested. Enable Sound inside the preview to hear your clips.</div>';}
async function dropAudio(files,id=selected){
 if(!files.length)return;
 if(files.length!==1||!isAudioFile(files[0])){toast("Drop one audio file to assign a cue. To import several, use Assets.");return;}
 if(selected!==id)select(id);
 try{await assignAsset(files[0],undefined,id);}catch{}
}
async function assignAsset(file,key,id=selected){if(!await unlock())return;try{key=await putAudio(file,key);await engine.decode(key);const x=config.cues[id];if(x.asset!==key)x.clipEnd=0;x.asset=key;x.name=file.name;quickTapTiming(id,x);save({label:"assign "+file.name+" to "+def(id).name,cue:id});renderCues();renderInspector();renderTimeline();library.render();toast("Assigned "+file.name+" to "+def(id).name);}catch(err){toast("Cannot decode this audio: "+err.message);throw err;}}
const library=mountLibrary({assign:assignAsset,selectedName:()=>def(selected).name,assignmentCount:id=>allCues().filter(c=>config.cues[c.id].asset===id).length,notify:toast});
const gardenRecordings={
 "garden.wind":"garden/meadow-87289-layered-breeze-loop.wav",
 "garden.pond":"garden/pond-674083-spectral-repair-v2-loop.wav",
 "garden.leaves":"garden/forest-savanna-159606-softened-loop.wav"
};
$("load-garden-recordings").onclick=async()=>{
 const button=$("load-garden-recordings");button.disabled=true;
 try{
  stopTimeline();const res=await fetch("/__sound-library",{cache:"no-store"});
  if(!res.ok)throw Error("Garden sound library unavailable.");
  const {items}=await res.json(),assignments={};
  for(const [id,path] of Object.entries(gardenRecordings)){
   const item=items.find(x=>x.path===path);if(!item)throw Error("Cannot find "+path);
   const response=await fetch("/__sound-library/file?path="+encodeURIComponent(item.path));
   if(!response.ok)throw Error("Cannot read "+item.name);
   const blob=await response.blob(),key=await putAudio(new File([blob],item.name,{type:blob.type}),item.id);
   assignments[id]={asset:key,name:item.name};
  }
  for(const [id,assignment] of Object.entries(assignments)){const q=config.cues[id];if(q.asset!==assignment.asset)q.clipEnd=0;Object.assign(q,assignment,{loop:true,mute:false});if(def(id).source==="zone"&&q.refDistance===15)q.refDistance=defaultCue(def(id)).refDistance;}
  save({label:"Load garden ambience recordings"});renderAll();library.render();toast("Meadow, repaired pond and forest recordings assigned.");
 }catch(e){toast(e.message);}finally{button.disabled=false;}
};

function switchTab(name){const tabs={assets:"Sound library",timeline:"Audio timeline",live:"Real experience"};for(const k of Object.keys(tabs)){$(k+"-tab").classList.toggle("active",k===name);$(k+"-view").hidden=k!==name;}$("workspace-title").textContent=tabs[name];if(name==="assets"){stopTimeline();if(iframe)iframe.contentWindow.postMessage({type:"garden-sound-preview-mute",muted:true},location.origin);void library.refresh();}else {library.stop();if(name==="timeline")unload();else {stopTimeline();if(iframe)iframe.contentWindow.postMessage({type:"garden-sound-preview-mute",muted:false},location.origin);}}}
$("assets-tab").onclick=()=>switchTab("assets");$("timeline-tab").onclick=()=>switchTab("timeline");$("live-tab").onclick=()=>switchTab("live");
const appURL="./index.html?soundLab=1";
$("load-app").onclick=()=>{if(iframe)return;stopTimeline();iframe=document.createElement("iframe");iframe.src=appURL;iframe.title="AR Garden real experience";iframe.allow="autoplay; xr-spatial-tracking; camera; accelerometer; gyroscope";iframe.addEventListener("load",()=>{try{iframe?.contentWindow?.addEventListener("keydown",historyShortcut);}catch{}});$("app-wrap").replaceChildren(iframe);};$("unload-app").onclick=unload;$("open-app").onclick=()=>{stopTimeline();unload();window.open(appURL,"_blank","noopener");};
function jump(action,seconds=0){if(!iframe){$("load-app").click();}const msg={type:"garden-sound-jump",action,seconds};if(!appReady){jumpPending=msg;toast("Loading preview; action queued.");return;}iframe.contentWindow.postMessage(msg,location.origin);}
document.querySelectorAll("[data-jump]").forEach(b=>b.onclick=()=>jump(b.dataset.jump));
window.addEventListener("message",e=>{if(e.origin!==location.origin||e.source!==iframe?.contentWindow)return;if(e.data?.type==="garden-sound-ready"){appReady=true;log("Preview","connected");if(jumpPending){iframe.contentWindow.postMessage(jumpPending,location.origin);jumpPending=null;}}else if(e.data?.type==="garden-sound-event")log(e.data.id,e.data.state);});
$("backup").onclick=async()=>{try{$("backup").disabled=true;toast("Preparing portable project…");const files={};for(const id of new Set(Object.values(config.cues).map(x=>x.asset).filter(Boolean))){const blob=await getAudio(id);if(blob)files[id]={name:blob.name||"audio",data:await audioToData(blob)};}const url=URL.createObjectURL(new Blob([JSON.stringify({format:"ar-garden-sound-project-v1",settings:config,files},null,2)],{type:"application/json"})),a=document.createElement("a");a.href=url;a.download="AR-Garden-Sound-Project.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);toast("Project exported with assigned audio files.");}catch(e){toast(e.message);}finally{$("backup").disabled=false;}};
async function sameAudio(a,b){if(a.size!==b.size)return false;const x=new Uint8Array(await a.arrayBuffer()),y=new Uint8Array(await b.arrayBuffer());return x.every((v,i)=>v===y[i]);}
let projectImporting=false;
async function importProject(files){
 if(!files.length)return;
 if(files.length!==1||!isProjectFile(files[0])){toast("Drop one AR Garden project backup (.json) on Import project.");return;}
 if(projectImporting){toast("A project import is already in progress.");return;}
 const file=files[0];projectImporting=true;$("restore").disabled=true;
 try{const raw=JSON.parse(await file.text());if(raw.format!=="ar-garden-sound-project-v1")throw Error("Not an AR Garden sound project.");stopTimeline();const imported=normalize(raw.settings),aliases=new Map();
 for(const [id,f] of Object.entries(raw.files||{})){
  if(typeof f.data!=="string"||!f.data.startsWith("data:"))continue;
  const blob=await (await fetch(f.data)).blob(),file=new File([blob],f.name||"audio",{type:blob.type}),existing=await getAudio(id);
  // Never overwrite the audio backing an earlier undo snapshot.
  const key=existing?(await sameAudio(existing,file)?id:await putAudio(file)):await putAudio(file,id);aliases.set(id,key);
 }
 for(const q of Object.values(imported.cues))if(aliases.has(q.asset))q.asset=aliases.get(q.asset);
 config=imported;save({label:"import project"});engine.buffers.clear();renderAll();library.render();toast("Project imported.");}catch(err){toast(err.message);}finally{projectImporting=false;$("restore").disabled=false;}}
$("restore").onclick=()=>$("import-file").click();
$("import-file").onchange=e=>{const files=Array.from(e.target.files);e.target.value="";void importProject(files);};
bindFileDrop($("restore"),files=>void importProject(files));
// Files dropped outside an import target must never replace/navigate away from the editor.
document.addEventListener("dragover",e=>{if(hasExternalFiles(e)){e.preventDefault();e.dataTransfer.dropEffect="none";}});
document.addEventListener("drop",e=>{if(hasExternalFiles(e)){e.preventDefault();toast("Drop audio in Assets or on a cue, or drop a project backup on Import project.");}});
function renderAll(){renderCount();renderCues();renderInspector();renderTimeline();renderMixer();updateTime();renderHistory();}
setInterval(()=>$("meter").style.width=Math.min(100,engine.meter()*300)+"%",100);
renderAll();
void library.refresh();
async function assignInitialTheme(){if(!seedTheme)return;const target=config;try{const r=await fetch("/__sound-library",{cache:"no-store"});if(!r.ok)return;const data=await r.json();const item=data.items.find(x=>x.path==="music/The Wandering Inn Unofficial Soundtrack - Main Theme.mp3");if(!item)return;const response=await fetch("/__sound-library/file?path="+encodeURIComponent(item.path));if(!response.ok)return;const blob=await response.blob();const key=await putAudio(new File([blob],item.name,{type:blob.type}),item.id);if(config!==target||config.cues.theme.asset)return;Object.assign(config.cues.theme,{asset:key,name:item.name});save({label:"assign SystemGlitch main theme",cue:"theme"});renderAll();library.render();toast("SystemGlitch main theme assigned to Music.");}catch(e){console.warn("Initial theme assignment:",e);}}
void assignInitialTheme();

// One non-destructive edit: reuse five disk assets, and assign independent excerpts
// of the cleaned terrible recording. All other cue settings and music are left alone.
const writingSeedKey=STORAGE+":writing-recordings-v1";
const writingButton=document.createElement("button");
writingButton.type="button";writingButton.id="load-writing-recordings";
writingButton.textContent="Load Mrsha writing";
$("character-monitor").append(writingButton);
async function loadWritingRecordings({automatic=false}={}){
 if(writingButton.disabled)return;
 writingButton.disabled=true;
 const target=config;
 const before=JSON.stringify(WRITING_RECORDINGS.map(s=>config.cues["write."+s.id]));
 try{
  const res=await fetch("/__sound-library",{cache:"no-store"});
  if(!res.ok)throw Error("Writing sound library unavailable.");
  const {items}=await res.json(),assets=new Map();
  for(const name of new Set(WRITING_RECORDINGS.map(s=>s.file))){
   const item=items.find(x=>x.path==="inbox/"+name);
   if(!item)throw Error("Cannot find "+name);
   const response=await fetch("/__sound-library/file?path="+encodeURIComponent(item.path));
   if(!response.ok)throw Error("Cannot read "+name);
   const blob=await response.blob(),key=await putAudio(new File([blob],item.name,{type:blob.type}),item.id);
   const buffer=await engine.decode(key);
   if(WRITING_RECORDINGS.some(s=>s.file===name&&s.clipEnd>buffer.duration+.001))throw Error("Recording too short: "+name);
   assets.set(name,{asset:key,name:item.name});
  }
  if(config!==target||before!==JSON.stringify(WRITING_RECORDINGS.map(s=>config.cues["write."+s.id])))throw Error("Writing cues changed during loading; use Load Mrsha writing to apply again.");
  stopTimeline(false);
  for(const s of WRITING_RECORDINGS){
   const q=config.cues["write."+s.id];
   Object.assign(q,assets.get(s.file),{trim:s.trim,clipEnd:s.clipEnd,duration:s.duration,delay:0,volume:s.volume,loop:false,mute:false,rate:1,variation:0,fadeIn:.008,fadeOut:.015,spatial:true,refDistance:55,rolloff:1});
  }
  save({label:"Sync Mrsha writing recordings"});
  // Confirm the mix really persisted before marking this one-time migration.
  const stored=JSON.parse(localStorage.getItem(STORAGE)||"{}");
  if(WRITING_RECORDINGS.every(s=>stored.cues?.["write."+s.id]?.asset===assets.get(s.file).asset))localStorage.setItem(writingSeedKey,"1");
  renderAll();library.render();toast("Mrsha writing: 17 synchronized, level-matched cues.");
 }catch(e){if(!automatic)toast(e.message);else console.warn("Writing recordings:",e);}
 finally{writingButton.disabled=false;}
}
writingButton.onclick=()=>void loadWritingRecordings();
try{if(localStorage.getItem(STORAGE)&&!localStorage.getItem(writingSeedKey))void loadWritingRecordings({automatic:true});}catch{}
