import {CUES,BY_ID,BUSSES,STROKES,PREVIEWS,defaultCue,defaults,loadSettings,saveSettings,normalize,STORAGE,HOME_REVEALS,defaultHomeIntro,quickTapTiming} from "./src/sound/sound-catalog.js";
import {SoundEngine,putAudio,getAudio,audioToData} from "./src/sound/sound-engine.js";
import {mountLibrary} from "./sound-library-ui.js";
import {EditHistory} from "./src/sound/edit-history.js";
import {bindFileDrop,hasExternalFiles,isAudioFile,isProjectFile} from "./src/sound/file-drop.js";
const $=id=>document.getElementById(id);
// Migrate existing mixes once, keeping all other user assignments intact.
let seedTheme=false;try{const old=JSON.parse(localStorage.getItem(STORAGE)||"null");seedTheme=!!old?.cues&&!Object.hasOwn(old.cues,"theme");}catch{}
let config=loadSettings(),selected="ui.click",missingOnly=false,playing=false,started=0,position=0,eventIndex=0,iframe=null,appReady=false,jumpPending=null,toastTimer,raf=0;
const history=new EditHistory(config);
const engine=new SoundEngine(config);const escape=s=>String(s).replace(/[&<>"']/g,x=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[x]));
const asset=id=>config.cues[id].asset||(id.startsWith("write.")&&id!=="write.finish"?config.cues["write.base"].asset:"");
function toast(text){$("toast").textContent=text;$("toast").classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>$("toast").classList.remove("show"),4000);}
function log(id,state){if(!$("event-log").children.length)$("event-log").textContent="";const line=document.createElement("div");line.className="log-entry"+(state.startsWith("error")?" error":"");if(BY_ID[id]&&!BY_ID[id].archived){line.style.cursor="pointer";line.onclick=()=>select(id);}line.textContent=new Date().toLocaleTimeString()+"  "+(BY_ID[id]?.name||id)+"  ·  "+state;$("event-log").prepend(line);while($("event-log").children.length>80)$("event-log").lastElementChild.remove();}
engine.onEvent=log;engine.onError=(id,message)=>{log(id,"error: "+message);toast(message);};
function renderHistory(){
 const undo=$("undo"),redo=$("redo");undo.disabled=!history.canUndo;redo.disabled=!history.canRedo;
 undo.title=history.canUndo?"Undo: "+history.undoLabel+" (Ctrl+Z)":"Undo (Ctrl+Z)";
 redo.title=history.canRedo?"Redo: "+history.redoLabel+" (Ctrl+Y / Ctrl+Shift+Z)":"Redo (Ctrl+Y / Ctrl+Shift+Z)";
}
function save(options={}){if(options.record!==false)history.record(config,options);try{saveSettings(config);engine.update(config);$("saved").textContent="Saved locally";}catch(e){$("saved").textContent="Unable to save";toast(e.message);}renderCount();renderHistory();}
function bindRange(el,onInput){el.oninput=onInput;for(const event of ["pointerdown","change","pointercancel","blur","keyup"])el.addEventListener(event,()=>history.endGroup());}
function historyAction(direction){const state=history[direction]();if(!state)return;stopTimeline(false);config=state.config;if(state.cue&&BY_ID[state.cue]&&!BY_ID[state.cue].archived)selected=state.cue;save({record:false});renderAll();library.render();toast((direction==="undo"?"Undid: ":"Redid: ")+state.label);}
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
function renderCount(){const assigned=CUES.filter(c=>asset(c.id)).length;$("assigned").textContent=assigned+" / "+CUES.length;$("count").textContent=CUES.length+" sounds";}
async function unlock(){if(!engine.running){try{await engine.unlock();$("unlock").textContent="Audio enabled";void engine.warm();}catch(e){toast("Audio could not start: "+e.message);return false;}}return true;}
$("unlock").onclick=async()=>{if(engine.running){stopTimeline();await engine.mute();$("unlock").textContent="Enable audio";}else await unlock();};
function select(id){if(!BY_ID[id]||BY_ID[id].archived)return;history.endGroup();selected=id;renderCues();renderInspector();renderTimeline();library?.selected();}
function renderCues(){const query=$("search").value.toLowerCase(),root=$("cue-list");root.replaceChildren();for(const group of BUSSES){const items=CUES.filter(c=>c.group===group&&(!missingOnly||!asset(c.id))&&(!query||[c.id,c.name,c.group].some(v=>v.toLowerCase().includes(query))));if(!items.length)continue;const heading=document.createElement("div");heading.className="group-title";heading.textContent=group;root.append(heading);for(const c of items){const b=document.createElement("button");b.className="cue"+(c.id===selected?" active":"");const q=config.cues[c.id];b.innerHTML='<i class="dot '+(q.asset?"assigned":asset(c.id)?"inherited":"")+'"></i><span class="name">'+escape(c.name)+'</span><small>'+(q.mute?"Muted":c.source==="ui"?"2D":"3D")+'</small>';b.title=c.name+" — drop an audio file to assign";b.onclick=()=>select(c.id);bindFileDrop(b,files=>void dropAudio(files,c.id));root.append(b);}}}
$("search").oninput=renderCues;$("all").onclick=()=>{missingOnly=false;$("all").classList.add("active");$("missing").classList.remove("active");renderCues();};$("missing").onclick=()=>{missingOnly=true;$("missing").classList.add("active");$("all").classList.remove("active");renderCues();};
const fields=[["volume","Volume",0,2,.01,"%"],["delay","Trigger delay",0,10,.01,"s"],["trim","Clip start / trim",0,120,.001,"s"],["duration","Play duration · 0 = full clip / loop",0,120,.01,"s"],["fadeIn","Fade in",0,10,.001,"s"],["fadeOut","Fade out",0,10,.01,"s"],["rate","Playback speed / pitch",.25,4,.01,"×"],["variation","Random pitch variation",0,.5,.01,"%"],["refDistance","3D reference distance",.1,100,.1,"m"],["rolloff","Distance falloff",0,4,.05,"×"]];
function displayValue(value,unit){return unit==="%"?Math.round(value*100)+"%":Number(value).toFixed(2)+" "+unit;}
let advancedOpen=false;
function renderInspector(){const c=BY_ID[selected],q=config.cues[selected],root=$("inspector"),inherited=!q.asset&&asset(selected);
 const field=(key)=>{const [k,title,min,max,step,unit]=fields.find(f=>f[0]===key),scale=unit==="%"?100:1;return '<div class="compact-field"><label for="num-'+k+'">'+escape(title)+'</label><div class="number-with-unit"><input id="num-'+k+'" aria-label="'+escape(title)+'" data-number="'+k+'" data-scale="'+scale+'" type="number" min="'+min*scale+'" max="'+Math.max(max,q[k])*scale+'" step="'+step*scale+'" value="'+q[k]*scale+'"><small>'+unit+'</small></div></div>';};
 const toggle=(key,title)=>'<label class="check"><input type="checkbox" data-bool="'+key+'" '+(q[key]?'checked':'')+'> '+title+'</label>';
 root.innerHTML='<h3>'+escape(c.name)+'</h3><div class="sub">'+escape(c.group+" · "+(q.spatial?"Spatial":"Stereo")+(c.duration?" · "+c.duration.toFixed(2)+"s visual cue":""))+'</div>'+(c.description?'<p class="hint">'+escape(c.description)+'</p>':'')+
 '<div class="filebox"><div class="file-name">'+(q.asset?'♫ '+escape(q.name):inherited?'Using default brush: '+escape(config.cues["write.base"].name):'No audio assigned')+'</div><button id="choose-asset" class="primary">Choose from sound library</button><details class="quick-file"><summary>Drop audio here or choose a file</summary><input id="audio-file" type="file" accept="audio/*,.wav,.mp3,.ogg,.m4a,.flac,.opus" aria-label="Assign audio file"></details><canvas id="wave" class="wave" width="600" height="90" aria-label="Audio waveform" '+(!asset(selected)?"hidden":"")+'></canvas><div class="actions"><button id="audition">▶ Audition</button><button id="stop-cue">Stop</button><button id="clear-cue" '+(!q.asset?'disabled':'')+'>Remove</button></div></div>'+
 '<div class="fields"><div class="field"><label for="range-volume">Volume <output id="out-volume">'+displayValue(q.volume,"%")+'</output></label><input id="range-volume" data-field="volume" type="range" min="0" max="2" step=".01" value="'+q.volume+'"></div><div class="toggles">'+toggle("loop","Loop")+toggle("mute","Mute")+'</div><div class="timing-controls">'+["delay","fadeIn","fadeOut"].map(field).join("")+'</div>'+
 '<details class="advanced-settings" '+(advancedOpen?"open":"")+'><summary>Advanced settings</summary><div class="advanced-inner">'+["trim","duration","rate","variation"].map(field).join("")+'<div class="toggles">'+toggle("spatial","Spatial audio")+'</div>'+["refDistance","rolloff"].map(field).join("")+(c.source==="zone"?'<div class="field"><label>Garden-local source coordinates (m)</label><div class="coordinates">'+["X","Y","Z"].map((axis,i)=>'<label>'+axis+'<input type="number" step=".1" min="-200" max="200" data-coordinate="'+i+'" value="'+q.position[i]+'"></label>').join("")+'</div></div>':'')+'</div></details></div>';
 root.querySelector(".advanced-settings").ontoggle=e=>{advancedOpen=e.target.open;};
 root.querySelector("#choose-asset").onclick=()=>$("assets-tab").click();

 const id=selected;const visual=document.createElement("button");visual.textContent=id==="theme"?"Replay intro":"Replay related visual";visual.style.marginTop="8px";root.querySelector(".filebox").append(visual);visual.onclick=()=>{if($("live-view").hidden)$("live-tab").click();const group=BY_ID[id].group;if(group==="Music")jump("intro");else if(group==="Menu")jump("home");else if(group==="Prologue")jump("prologue");else if(group==="Door")jump(id==="door.place"||id==="door.materialize"||id==="door.solid"?"door":"open");else if(group==="Garden")jump("open");else {const times={"mrsha.music":0,"mrsha.run":0,"mrsha.grass":0,"mrsha.stumble":4,"mrsha.tumble":6,"mrsha.land":8,"mrsha.shake":10,"mrsha.react":10};let time=times[id]??10.35;if(id==="write.finish")time=10.35+STROKES.reduce((sum,[,d])=>sum+d,0);else if(id.startsWith("write.")&&id!=="write.base"){const i=STROKES.findIndex(([stroke])=>id==="write."+stroke);if(i>=0)time=10.35+STROKES.slice(0,i).reduce((sum,[,d])=>sum+d,0);}jump("mrsha",Math.max(0,time-.12));}};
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
 root.querySelector("#audition").onclick=async()=>{if(!await unlock())return;if(!asset(id)){toast("Assign a sound file first.");return;}stopTimeline();engine.setSpatial({ui:[0,0,-1],door:[0,0,-1.5],mrsha:[-2,0,-8],writing:[1,1,-6],[id]:[0,0,-Math.max(1,q.refDistance)]},1);void engine.play(id,{duration:q.duration|| (q.loop?6:undefined),force:true});};
 root.querySelector("#stop-cue").onclick=()=>engine.stop(id);root.querySelector("#clear-cue").onclick=()=>{engine.stop(id);q.asset=q.name="";save({label:"remove audio from "+BY_ID[id].name,cue:id});renderCues();renderInspector();renderTimeline();library.render();};
 root.querySelectorAll("[data-bool]").forEach(el=>el.onchange=()=>{q[el.dataset.bool]=el.checked;save({label:el.dataset.bool+" · "+BY_ID[id].name,cue:id});renderCues();});
 function change(key,value,source){const f=fields.find(x=>x[0]===key),n=Number(value);if(!Number.isFinite(n))return;q[key]=Math.max(f[2],Math.min(Math.max(f[3],q[key]),n));const out=root.querySelector("#out-"+key);if(out)out.textContent=displayValue(q[key],f[5]);const other=source==="range"?root.querySelector('[data-number="'+key+'"]'):root.querySelector('[data-field="'+key+'"]');if(other)other.value=q[key];save({label:f[1]+" · "+BY_ID[id].name,cue:id,group:source==="range"?"cue:"+id+":"+key:null});if(key==="delay"||key==="duration"||(id==="theme"&&key==="fadeOut"))renderTimeline();}
 root.querySelectorAll("[data-field]").forEach(el=>bindRange(el,()=>change(el.dataset.field,el.value,"range")));
 root.querySelectorAll("[data-number]").forEach(el=>el.onchange=()=>{const scale=Number(el.dataset.scale)||1;change(el.dataset.number,Number(el.value)/scale,"number");el.value=q[el.dataset.number]*scale;el.defaultValue=el.value;});
 root.querySelectorAll("[data-coordinate]").forEach(el=>el.onchange=()=>{const axis=+el.dataset.coordinate;q.position[axis]=Math.max(-200,Math.min(200,+el.value||0));el.value=q.position[axis];el.defaultValue=el.value;save({label:"3D position · "+BY_ID[id].name,cue:id});});drawWave(id);}
async function drawWave(id){if(!asset(id)||!engine.ctx)return;try{const buffer=await engine.decode(asset(id));if(selected!==id)return;const canvas=$("wave"),ctx=canvas.getContext("2d"),w=canvas.width,h=canvas.height,data=buffer.getChannelData(0);ctx.clearRect(0,0,w,h);ctx.strokeStyle="#9dcc99";ctx.beginPath();for(let x=0;x<w;x++){let peak=0;const a=Math.floor(x*data.length/w),b=Math.max(a+1,Math.floor((x+1)*data.length/w));for(let i=a;i<b;i+=Math.max(1,Math.floor((b-a)/35)))peak=Math.max(peak,Math.abs(data[i]||0));ctx.moveTo(x,h/2-peak*h*.48);ctx.lineTo(x,h/2+peak*h*.48);}ctx.stroke();}catch{}}
$("reset-cue").onclick=()=>{const q=config.cues[selected],d=defaultCue(BY_ID[selected]);config.cues[selected]=quickTapTiming(selected,{...d,asset:q.asset,name:q.name});save({label:"reset "+BY_ID[selected].name,cue:selected});renderInspector();renderCues();renderTimeline();};
function renderMixer(){$("master").value=config.master;$("master-value").textContent=Math.round(config.master*100)+"%";$("buses").innerHTML=BUSSES.map(b=>'<div class="bus"><label for="bus-'+b+'">'+b+' <output id="vol-'+b+'">'+Math.round(config.buses[b]*100)+'%</output></label><input id="bus-'+b+'" type="range" min="0" max="1.5" step=".01" value="'+config.buses[b]+'"></div>').join("");for(const b of BUSSES)bindRange($("bus-"+b),e=>{config.buses[b]=+e.target.value;$("vol-"+b).textContent=Math.round(config.buses[b]*100)+"%";save({label:b+" mix volume",group:"bus:"+b});});}
bindRange($("master"),e=>{config.master=+e.target.value;$("master-value").textContent=Math.round(config.master*100)+"%";save({label:"master volume",group:"master"});});
const scenario=()=>{
 const name=$("scene").value,base=PREVIEWS[name];
 if(name==="Prologue")return {...base,length:Math.max(base.length,config.cues.theme.fadeOut)};
 if(name!=="Music")return base;
 const finish=Math.max(...Object.values(config.homeIntro).map(q=>q.start+q.fade))+config.cues.theme.delay;
 return {...base,length:Math.max(base.length,Math.ceil(finish+2))};
};
function renderTimeline(){const {events,length}=scenario();const root=$("timeline");$("seek").max=length;root.innerHTML='<div class="timeline-ruler"><div></div><div class="ruler">'+Array.from({length:6},(_,i)=>'<span class="tick" style="left:'+(i*20)+'%">'+(i*length/5).toFixed(1)+'s</span>').join("")+'</div></div>';
 if($("scene").value==="Prologue"){
  const q=config.cues.theme,row=document.createElement("div");row.className="track theme-transition-track";
  row.innerHTML='<span class="track-name" title="Previous menu music, only if already playing">App theme fade-out</span><div class="track-bar"><span class="clip theme-fade-clip'+(q.asset&&!q.mute?"":" missing")+'" title="'+escape(q.fadeOut.toFixed(2)+"s fade from the menu; no new music triggered")+'" style="left:0%;width:'+Math.max(.5,Math.min(100,q.fadeOut/length*100))+'%"></span><i class="line" style="left:'+Math.min(100,position/length*100)+'%"></i></div>';
  row.onclick=()=>{select("theme");$("num-fadeOut").focus();};root.append(row);
  const hint=document.createElement("p");hint.className="hint theme-transition-hint";hint.textContent="The theme fades only if it was playing in the menu. Use Real experience to audition that transition.";root.append(hint);
 }
 for(const [at,id,d] of events){const q=config.cues[id],t=at+q.delay,dur=q.duration||d|| (q.loop?length-t:.3);const row=document.createElement("div");row.className="track";row.innerHTML='<span class="track-name" title="'+escape(BY_ID[id].name)+'">'+escape(BY_ID[id].name)+'</span><div class="track-bar"><span class="clip '+(asset(id)?"":"missing")+(selected===id?" selected":"")+'" style="left:'+Math.min(100,t/length*100)+'%;width:'+Math.max(.5,Math.min(100-t/length*100,dur/length*100))+'%"></span><i class="line" style="left:'+Math.min(100,position/length*100)+'%"></i></div>';row.onclick=()=>select(id);root.append(row);}
 if($("scene").value==="Music"){
  const delay=config.cues.theme.delay;
  for(const {id,label} of HOME_REVEALS){
   const q=config.homeIntro[id],t=delay+q.start,row=document.createElement("div");row.className="track home-visual-track";
   row.innerHTML='<span class="track-name" title="'+escape(label+" reveal")+'">'+escape(label+" reveal")+'</span><div class="track-bar"><span class="clip home-visual-clip" title="'+escape(q.start.toFixed(2)+"s after music start; "+q.fade.toFixed(2)+"s fade")+'" style="left:'+t/length*100+'%;width:'+Math.max(.5,q.fade/length*100)+'%"></span><i class="line" style="left:'+Math.min(100,position/length*100)+'%"></i></div>';
   row.onclick=()=>{select("theme");$("intro-"+id+"-start").focus();};root.append(row);
  }
 }
}
function updateTime(){const len=scenario().length;$("time").textContent=position.toFixed(2)+" / "+len.toFixed(2)+" s";$("seek").value=position;document.querySelectorAll(".line").forEach(el=>el.style.left=position/len*100+"%");}
function stopTimeline(reset=true){playing=false;cancelAnimationFrame(raf);engine.stopAll();$("play").textContent="▶ Play";if(reset)position=0;updateTime();}
function frame(){if(!playing)return;const {events,length}=scenario();position=Math.max(0,engine.ctx.currentTime-started);if(position>=length){stopTimeline();return;}while(eventIndex<events.length&&events[eventIndex][0]<=position+.03){const [t,id,d]=events[eventIndex++];if(id==="mrsha.music"){const duration=length-t-config.cues[id].delay;if(duration>0)void engine.play(id,{duration,at:started+t});}else void engine.play(id,{duration:d,at:started+t});}const p=Math.min(1,position/10);engine.setSpatial({door:[0,0,-4],mrsha:[4-8*p,0,-36+30*p],writing:[-4,1,-6],"garden.pond":[-15,0,-20],"garden.leaves":[9,0,-27],"garden.mushrooms":[14,0,-25]},$("scene").value==="Door"?Math.max(0,Math.min(1,(position-3.85)/2.15)):1);updateTime();raf=requestAnimationFrame(frame);}
$("play").onclick=async()=>{if(playing){stopTimeline(false);return;}if(!await unlock())return;engine.stopAll();const {events,length}=scenario();if(position>=length)position=0;started=engine.ctx.currentTime-position;eventIndex=events.findIndex(e=>e[0]>=position);if(eventIndex<0)eventIndex=events.length;for(let i=0;i<eventIndex;i++){const [at,id,d]=events[i],q=config.cues[id];if(id==="mrsha.music"){
 const duration=length-at-q.delay,offset=Math.max(0,position-at-q.delay);
 if(duration>0&&offset<duration&&(q.duration===0||offset<q.duration))void engine.play(id,{duration,offset,at:started+at});
 }else if(q.loop&&position>at+q.delay){const duration=d||q.duration||length-at;if(position<at+duration)void engine.play(id,{duration,offset:position-at,at:started+at});}}playing=true;$("play").textContent="Ⅱ Pause";frame();};
$("stop").onclick=()=>stopTimeline();$("scene").onchange=()=>{stopTimeline();renderTimeline();};$("seek").oninput=e=>{if(playing)stopTimeline(false);position=+e.target.value;updateTime();};$("clear-log").onclick=()=>$("event-log").textContent="Ready.";
function unload(){iframe?.remove();iframe=null;appReady=false;jumpPending=null;$("app-wrap").innerHTML='<div id="placeholder">The real release experience loads only when requested. Enable Sound inside the preview to hear your clips.</div>';}
async function dropAudio(files,id=selected){
 if(!files.length)return;
 if(files.length!==1||!isAudioFile(files[0])){toast("Drop one audio file to assign a cue. To import several, use Assets.");return;}
 if(selected!==id)select(id);
 try{await assignAsset(files[0],undefined,id);}catch{}
}
async function assignAsset(file,key,id=selected){if(!await unlock())return;try{key=await putAudio(file,key);await engine.decode(key);const x=config.cues[id];x.asset=key;x.name=file.name;quickTapTiming(id,x);save({label:"assign "+file.name+" to "+BY_ID[id].name,cue:id});renderCues();renderInspector();renderTimeline();library.render();toast("Assigned "+file.name+" to "+BY_ID[id].name);}catch(err){toast("Cannot decode this audio: "+err.message);throw err;}}
const library=mountLibrary({assign:assignAsset,selectedName:()=>BY_ID[selected].name,assignmentCount:id=>CUES.filter(c=>config.cues[c.id].asset===id).length,notify:toast});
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
