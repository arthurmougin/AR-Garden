// Shared cue definitions for the Sound Lab and real experience.
const cue=(id,name,group,source="ui",duration=0,loop=false,description="")=>({id,name,group,source,duration,loop,description});
import {WRITING_RECORDINGS,WRITING_DURATION,WRITING_START,MR_DURATION,MR_PERFORMANCE_DURATION} from "./writing-timing.js";
export {WRITING_DURATION,WRITING_START,MR_DURATION,MR_PERFORMANCE_DURATION};
export const STROKES=WRITING_RECORDINGS.map(s=>[s.id,s.duration,s.start]);
// Labels correspond to the individual Open Brush geometry in the finale manifest.
const WRITING_STROKE_LABELS={
 1037:"The",
 1053:"Great",
 1038:"And",
 1039:"Terrible: T - stem",
 1040:"Terrible: T - crossbar",
 1041:"Terrible: E1 - stem + top",
 1042:"Terrible: E1 - middle",
 1043:"Terrible: E1 - bottom",
 1044:"Terrible: R1",
 1045:"Terrible: R2",
 1046:"Terrible: I",
 1047:"Terrible: B",
 1048:"Terrible: L",
 1049:"Terrible: E2 - stem + bottom",
 1050:"Terrible: E2 - middle",
 1051:"Terrible: E2 - top",
 1052:"Underline + arrow",
};
export const CUES=[
cue("theme","App theme / background music","Music","ui",0,true,"Soundtrack for the title, credits and setup. Fades out when the prologue begins; restarts only when returning to the menu."),
cue("ui.click","Button click","Menu"),cue("ui.toggle","Toggle / switch","Menu"),cue("ui.confirm","Confirm action","Menu"),cue("ui.back","Back / reset / home","Menu"),
cue("dream","Dream ambience","Prologue","ui",0,true),cue("dream.line.0","Dream line 1","Prologue"),cue("dream.line.1","Dream line 2","Prologue"),cue("dream.line.2","Dream line 3 • skill reveal","Prologue"),cue("wake","Dream dissolution / waking","Prologue","ui",4.8),cue("room","Room / camera ambience","Prologue","ui",0,true),
cue("door.knob","Knob turn","Door","door",.35),cue("door.latch","Latch release","Door","door"),cue("door.hinge","Hinge & wooden creak","Door","door"),
cue("garden.wind","Meadow / wind in grass","Garden","ui",0,true,"Continuous stereo bed; first sound through the opening."),cue("garden.pond","Pond","Garden","zone",0,true,"Water becomes clearer when looking toward the pond."),cue("garden.leaves","Forest / savanna foliage","Garden","zone",0,true,"Leaf rustle becomes clearer when looking toward the trees."),
cue("mrsha.music","Mrsha background music","Mrsha","ui",MR_PERFORMANCE_DURATION,false,"Stereo soundtrack through the final writing and original hold, followed by a three-second garden-only pause. Independent of the app theme."),
cue("mrsha.run","Pawsteps / running","Mrsha","mrsha",4,true),cue("mrsha.grass","Grass and flower rustle","Mrsha","mrsha",4,true),cue("mrsha.stumble","Stumble / physical scuff","Mrsha","mrsha"),cue("mrsha.yip","Surprise yip","Mrsha","mrsha",0,false,"Independent vocal reaction when Mrsha trips; trim to a single yip."),cue("mrsha.tumble","Tumble","Mrsha","mrsha"),cue("mrsha.land","Soft landing","Mrsha","mrsha"),cue("mrsha.shake","Shake herself off","Mrsha","mrsha"),cue("mrsha.react","Happy reaction / breath","Mrsha","mrsha"),
cue("write.base","Default brush stroke","Writing","writing",0,true,"Assign once to cover every stroke without its own recording"),
...STROKES.map(([id,d],i)=>cue("write."+id,WRITING_STROKE_LABELS[id]??`Stroke ${String(i+1).padStart(2,"0")}`,"Writing","writing",d,true,"Falls back to Default brush stroke")),
cue("write.finish","Writing complete","Writing","writing")];
// Retain the old assignment in backups and migrations without offering or playing it.
export const ARCHIVED_CUES=[
 cue("menu","Menu ambience","Menu","ui",0,true,"Retired: replaced by the app theme."),
 cue("door.place","Door placement","Door","door"),
 cue("door.materialize","Magic materialisation","Door","door",2.4),
 cue("door.solid","Door solidifies","Door","door"),
 cue("door.open","Door reaches open position","Door","door"),
 cue("door.approach","Approach threshold","Door","ui"),
 cue("garden","Garden ambience","Garden","ui",0,true,"Retired: replaced by meadow."),
 cue("garden.birds","Birds / insects","Garden","ui",0,true,"Retired: no native wildlife."),
 cue("garden.mushrooms","Glowing mushrooms","Garden","zone",0,true,"Retired: mushrooms are silent.")
].map(c=>({...c,archived:true}));
const ALL_CUES=[...CUES,...ARCHIVED_CUES];
export const BY_ID=Object.fromEntries(ALL_CUES.map(c=>[c.id,c]));
export const BUSSES=["Menu","Music","Prologue","Door","Garden","Mrsha","Writing"];
export const GARDEN_CUE_IDS=["garden.wind","garden.pond","garden.leaves"];
export const ZONES={"garden.pond":[-37,0,-12],"garden.leaves":[5,0,18],"garden.mushrooms":[21,0,-20]};
export const UI_CUE_IDS=["ui.click","ui.toggle","ui.confirm","ui.back"];
export const isUiCue=id=>UI_CUE_IDS.includes(id);
// Keep the recording itself and any intentional custom trim or attack settings.
export function quickTapTiming(id,q){
 if(isUiCue(id)&&/452621__kyles__tap-b-doux/i.test(q.name+" "+q.asset)){
  if(q.trim===0)q.trim=.003;
  if(q.fadeIn===.015)q.fadeIn=.002;
 }
 return q;
}
export const defaultCue=c=>({asset:"",name:"",volume:c.id==="room"?.72:c.id==="mrsha.music"?.4:c.group==="Music"?.32:c.group==="Garden"?.45:.8,delay:0,trim:0,clipEnd:0,duration:c.id==="mrsha.music"?0:c.duration||0,fadeIn:c.id==="room"?2.5:c.id==="mrsha.music"?.15:c.group==="Music"?.6:c.loop?.12:isUiCue(c.id)?.002:.015,fadeOut:c.id==="mrsha.music"?.5:c.group==="Music"?.7:c.loop?.22:.07,rate:1,variation:0,loop:c.loop,spatial:c.source!=="ui",refDistance:c.id==="garden.pond"?25:(c.id==="garden.leaves"||c.id==="mrsha.tumble")?55:c.source==="door"?1.5:15,rolloff:1,position:[...(ZONES[c.id]||[0,0,0])],mute:false});
// Absolute reveal times and fade lengths, in seconds from the theme's scheduled start.
export const HOME_REVEALS=[
 {id:"title",label:"Title",start:.25,fade:1.4},
 {id:"subtitle",label:"Subtitle & ornament",start:1.9,fade:1.4},
 {id:"spoiler",label:"Spoiler warning",start:3.8,fade:1.4},
 {id:"actions",label:"Buttons",start:5.7,fade:1.4},
 {id:"credits",label:"Credits",start:7.25,fade:1.25}
];
export const defaultHomeIntro=()=>Object.fromEntries(HOME_REVEALS.map(({id,start,fade})=>[id,{start,fade}]));
// Without a soundtrack, reveal each group half a second after the previous one.
export const silentHomeIntro=()=>Object.fromEntries(HOME_REVEALS.map(({id},index)=>[id,{start:index*.5,fade:.5}]));
export const cueDef=(config,id)=>BY_ID[id]||config.customCues?.find(c=>c.id===id);
export const activeCues=config=>[...CUES,...(config.customCues||[])];
export const customEvents=(config,group)=>(config.customCues||[]).filter(c=>c.group===group).map(c=>[c.time,c.id]).sort((a,b)=>a[0]-b[0]);
export function defaults(){return {version:4,mrshaGardenGain:.5,customCues:[],trackOrder:{},master:.85,homeIntro:defaultHomeIntro(),buses:Object.fromEntries(BUSSES.map(x=>[x,1])),cues:Object.fromEntries(ALL_CUES.map(c=>[c.id,defaultCue(c)]))};}
const num=(v,d,min,max)=>typeof v==="number"&&Number.isFinite(v)?Math.max(min,Math.min(max,v)):d;
// Clocked sounds can be advanced before their authored animation cue. Interaction
// sounds and scene-start beds cannot precede their actual triggering action.
export function minCueDelay(id){
 const group=BY_ID[id]?.group;
 if(group==="Mrsha"||group==="Writing"){
  const at=PREVIEWS[group].events.find(e=>e[1]===id)?.[0]??0;
  return -at;
 }
 if(id==="door.latch")return -.35;
 if(id==="door.hinge")return -.85;
 return 0;
}
export function normalize(raw={}){const base=defaults();base.master=num(raw.master,base.master,0,1.5);base.mrshaGardenGain=num(raw.mrshaGardenGain,base.mrshaGardenGain,0,1);for(const b of BUSSES)base.buses[b]=num(raw.buses?.[b],1,0,1.5);
for(const {id,start,fade} of HOME_REVEALS){base.homeIntro[id].start=num(raw.homeIntro?.[id]?.start,start,0,30);base.homeIntro[id].fade=num(raw.homeIntro?.[id]?.fade,fade,0,8);}
const seen=new Set(Object.keys(BY_ID));
for(const c of Array.isArray(raw.customCues)?raw.customCues:[]){
 if(!c||typeof c.id!=="string"||!/^custom[.][a-zA-Z0-9-]+$/.test(c.id)||seen.has(c.id)||!BUSSES.includes(c.group))continue;
 seen.add(c.id);const source=["ui","door","mrsha","writing","zone"].includes(c.source)?c.source:"ui";
 const def={id:c.id,name:typeof c.name==="string"&&c.name.trim()?c.name.trim().slice(0,100):"Custom cue",group:c.group,source,custom:true,time:num(c.time,0,0,3600),duration:0,loop:false};
 base.customCues.push(def);base.cues[c.id]=defaultCue(def);
}
for(const group of BUSSES)if(Array.isArray(raw.trackOrder?.[group]))base.trackOrder[group]=[...new Set(raw.trackOrder[group].filter(id=>seen.has(id)))];
for(const c of [...ALL_CUES,...base.customCues]){const d=base.cues[c.id],r=raw.cues?.[c.id]||{};for(const [k,min,max] of [["volume",0,8],["delay",minCueDelay(c.id),30],["trim",0,3600],["clipEnd",0,3600],["duration",0,3600],["fadeIn",0,60],["fadeOut",0,60],["rate",.25,4],["variation",0,.5],["refDistance",.1,100],["rolloff",0,4]])d[k]=num(r[k],d[k],min,max);for(const k of ["loop","spatial","mute"])if(typeof r[k]==="boolean")d[k]=r[k];for(const k of ["asset","name"])if(typeof r[k]==="string")d[k]=r[k];if(Array.isArray(r.position)&&r.position.length===3)d.position=r.position.map((v,i)=>num(v,d.position[i],-200,200));if(c.custom)d.delay=0;if((raw.version??1)<2)quickTapTiming(c.id,d);
 // Music should follow the available clip and the live loop, not a stored
 // duration copied from the old visual sequence. Preserve explicitly edited limits.
 if((raw.version??1)<4&&c.id==="mrsha.music"&&[24.25,MR_PERFORMANCE_DURATION,MR_DURATION].some(v=>Math.abs(d.duration-v)<.006))d.duration=0;
 // Migrate only the former default distance, preserving any manually tuned range.
 if((raw.version??1)<3&&c.id==="mrsha.tumble"&&d.spatial&&r.refDistance===15){
  d.refDistance=55;
  // The inspected rolling recording was intentionally boosted as a diagnostic.
  // With the calibrated distance its former test gain is no longer necessary.
  if(r.name==="rolling.wav"&&Math.abs(d.volume-1.81)<.005)d.volume=1.4;
 }
 }return base;}
export const STORAGE="ar-garden-sound-lab-v1";
export function loadSettings(){try{return normalize(JSON.parse(localStorage.getItem(STORAGE)||"{}"));}catch{return defaults();}}
export function saveSettings(config){localStorage.setItem(STORAGE,JSON.stringify(config));}
export const PREVIEWS={
"Music":{length:30,events:[[0,"theme"]]},
"Menu":{length:8,events:[[0,"theme"],[1,"ui.click"],[2,"ui.toggle"],[3.5,"ui.confirm"],[6,"ui.back"]]},
"Prologue":{length:16,events:[[0,"dream"],[.5,"dream.line.0"],[3,"dream.line.1"],[5.9,"dream.line.2"],[8.4,"wake"],[13.2,"room"]]},
"Door":{length:6,events:[[.4,"door.knob"],[.75,"door.latch"],[1.25,"door.hinge"],...GARDEN_CUE_IDS.map(id=>[1.25,id])]},
"Garden":{length:15,events:GARDEN_CUE_IDS.map(id=>[0,id])},
"Mrsha":{length:MR_DURATION,events:[[0,"mrsha.music",MR_PERFORMANCE_DURATION],[0,"mrsha.run",4],[0,"mrsha.grass",4],[4,"mrsha.stumble"],[4,"mrsha.yip"],[6,"mrsha.tumble"],[8,"mrsha.land"],[10,"mrsha.shake"],[10,"mrsha.react"],...STROKES.map(([id,d,start])=>[WRITING_START+start,"write."+id,d]),[WRITING_START+WRITING_DURATION,"write.finish"]]},
"Writing":{length:WRITING_DURATION+3,events:[...STROKES.map(([id,d,start])=>[start,"write."+id,d]),[WRITING_DURATION,"write.finish"]]}
};
