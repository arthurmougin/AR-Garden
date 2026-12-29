// Shared cue definitions for the Sound Lab and real experience.
const cue=(id,name,group,source="ui",duration=0,loop=false,description="")=>({id,name,group,source,duration,loop,description});
export const STROKES=[
[1037,.9528208998670928],[1053,1.9690026548010937],[1038,.6349150693061685],[1039,.2430022825635692],[1040,.18248886177830193],[1041,.38387548383658954],[1042,.17971532446743632],[1043,.14885408793460783],[1044,.5238019798287453],[1045,.4656345474988676],[1046,.20024889628746373],[1047,.6335451284440619],[1048,.3049677046708707],[1049,.3846643754161516],[1050,.18531250109730424],[1051,.20715020220167502],[1052,3.3]];
export const WRITING_START=10.35;
export const WRITING_DURATION=STROKES.reduce((s,[,d])=>s+d,0);
export const MR_DURATION=WRITING_START+WRITING_DURATION+3;
export const CUES=[
cue("theme","App theme / background music","Music","ui",0,true,"Soundtrack for the title, credits and setup. Fades out when the prologue begins; restarts only when returning to the menu."),
cue("ui.click","Button click","Menu"),cue("ui.toggle","Toggle / switch","Menu"),cue("ui.confirm","Confirm / placement action","Menu"),cue("ui.back","Back / reset / home","Menu"),
cue("dream","Dream ambience","Prologue","ui",0,true),cue("dream.line.0","Dream line 1","Prologue"),cue("dream.line.1","Dream line 2","Prologue"),cue("dream.line.2","Dream line 3 • skill reveal","Prologue"),cue("wake","Dream dissolution / waking","Prologue","ui",4.8),cue("room","Room / camera ambience","Prologue","ui",0,true),
cue("door.place","Door placement","Door","door"),cue("door.materialize","Magic materialisation","Door","door",2.4),cue("door.solid","Door solidifies","Door","door"),cue("door.knob","Knob turn","Door","door",.35),cue("door.latch","Latch release","Door","door"),cue("door.hinge","Hinge & wooden creak","Door","door"),cue("door.open","Door reaches open position","Door","door"),cue("door.approach","Approach threshold","Door","ui"),
cue("garden","Garden ambience","Garden","ui",0,true,"Crossfades in as the doorway opens"),cue("garden.wind","Wind / grass","Garden","ui",0,true),cue("garden.birds","Birds / insects","Garden","ui",0,true),cue("garden.pond","Pond","Garden","zone",0,true),cue("garden.leaves","Tree / forest","Garden","zone",0,true),cue("garden.mushrooms","Glowing mushrooms","Garden","zone",0,true),
cue("mrsha.music","Mrsha background music","Mrsha","ui",MR_DURATION,false,"Stereo soundtrack from the start of each animation loop through the final writing and pause. Independent of the app theme."),
cue("mrsha.run","Pawsteps / running","Mrsha","mrsha",4,true),cue("mrsha.grass","Grass and flower rustle","Mrsha","mrsha",4,true),cue("mrsha.stumble","Stumble","Mrsha","mrsha"),cue("mrsha.tumble","Tumble","Mrsha","mrsha"),cue("mrsha.land","Soft landing","Mrsha","mrsha"),cue("mrsha.shake","Shake herself off","Mrsha","mrsha"),cue("mrsha.react","Happy reaction / breath","Mrsha","mrsha"),
cue("write.base","Default brush stroke","Writing","writing",0,true,"Assign once to cover every stroke without its own recording"),
...STROKES.map(([id,d],i)=>cue("write."+id,`Stroke ${String(i+1).padStart(2,"0")} · ${id}`+(i===16?" · final sweep":""),"Writing","writing",d,true,"Falls back to Default brush stroke")),
cue("write.finish","Writing complete","Writing","writing")];
// Retain the old assignment in backups and migrations without offering or playing it.
export const ARCHIVED_CUES=[{...cue("menu","Menu ambience","Menu","ui",0,true,"Retired: replaced by the app theme."),archived:true}];
const ALL_CUES=[...CUES,...ARCHIVED_CUES];
export const BY_ID=Object.fromEntries(ALL_CUES.map(c=>[c.id,c]));
export const BUSSES=["Menu","Music","Prologue","Door","Garden","Mrsha","Writing"];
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
export const defaultCue=c=>({asset:"",name:"",volume:c.id==="mrsha.music"?.4:c.group==="Music"?.32:c.group==="Garden"?.45:.8,delay:0,trim:0,duration:c.duration||0,fadeIn:c.id==="mrsha.music"?.15:c.group==="Music"?.6:c.loop?.12:isUiCue(c.id)?.002:.015,fadeOut:c.id==="mrsha.music"?.5:c.group==="Music"?.7:c.loop?.22:.07,rate:1,variation:0,loop:c.loop,spatial:c.source!=="ui",refDistance:c.source==="door"?1.5:15,rolloff:1,position:[...(ZONES[c.id]||[0,0,0])],mute:false});
// Absolute reveal times and fade lengths, in seconds from the theme's scheduled start.
export const HOME_REVEALS=[
 {id:"title",label:"Title",start:.25,fade:1.4},
 {id:"subtitle",label:"Subtitle & ornament",start:1.9,fade:1.4},
 {id:"spoiler",label:"Spoiler warning",start:3.8,fade:1.4},
 {id:"actions",label:"Buttons",start:5.7,fade:1.4},
 {id:"credits",label:"Credits",start:7.25,fade:1.25}
];
export const defaultHomeIntro=()=>Object.fromEntries(HOME_REVEALS.map(({id,start,fade})=>[id,{start,fade}]));
export function defaults(){return {version:2,master:.85,homeIntro:defaultHomeIntro(),buses:Object.fromEntries(BUSSES.map(x=>[x,1])),cues:Object.fromEntries(ALL_CUES.map(c=>[c.id,defaultCue(c)]))};}
const num=(v,d,min,max)=>typeof v==="number"&&Number.isFinite(v)?Math.max(min,Math.min(max,v)):d;
export function normalize(raw={}){const base=defaults();base.master=num(raw.master,base.master,0,1.5);for(const b of BUSSES)base.buses[b]=num(raw.buses?.[b],1,0,1.5);
for(const {id,start,fade} of HOME_REVEALS){base.homeIntro[id].start=num(raw.homeIntro?.[id]?.start,start,0,30);base.homeIntro[id].fade=num(raw.homeIntro?.[id]?.fade,fade,0,8);}
for(const c of ALL_CUES){const d=base.cues[c.id],r=raw.cues?.[c.id]||{};for(const [k,min,max] of [["volume",0,2],["delay",0,30],["trim",0,3600],["duration",0,3600],["fadeIn",0,60],["fadeOut",0,60],["rate",.25,4],["variation",0,.5],["refDistance",.1,100],["rolloff",0,4]])d[k]=num(r[k],d[k],min,max);for(const k of ["loop","spatial","mute"])if(typeof r[k]==="boolean")d[k]=r[k];for(const k of ["asset","name"])if(typeof r[k]==="string")d[k]=r[k];if(Array.isArray(r.position)&&r.position.length===3)d.position=r.position.map((v,i)=>num(v,d.position[i],-200,200));if((raw.version??1)<2)quickTapTiming(c.id,d);}return base;}
export const STORAGE="ar-garden-sound-lab-v1";
export function loadSettings(){try{return normalize(JSON.parse(localStorage.getItem(STORAGE)||"{}"));}catch{return defaults();}}
export function saveSettings(config){localStorage.setItem(STORAGE,JSON.stringify(config));}
export const PREVIEWS={
"Music":{length:30,events:[[0,"theme"]]},
"Menu":{length:8,events:[[0,"theme"],[1,"ui.click"],[2,"ui.toggle"],[3.5,"ui.confirm"],[6,"ui.back"]]},
"Prologue":{length:16,events:[[0,"dream"],[.5,"dream.line.0"],[3,"dream.line.1"],[5.9,"dream.line.2"],[8.4,"wake"],[13.2,"room"]]},
"Door":{length:9,events:[[0,"door.place"],[0,"door.materialize"],[2.4,"door.solid"],[3,"door.knob"],[3.35,"door.latch"],[3.85,"door.hinge"],[3.85,"garden"],[6,"door.open"],[6.1,"door.approach"]]},
"Garden":{length:15,events:[[0,"garden"],[0,"garden.wind"],[0,"garden.birds"],[0,"garden.pond"],[0,"garden.leaves"],[0,"garden.mushrooms"]]},
"Mrsha":{length:MR_DURATION,events:[[0,"mrsha.music",MR_DURATION],[0,"mrsha.run",4],[0,"mrsha.grass",4],[4,"mrsha.stumble"],[6,"mrsha.tumble"],[8,"mrsha.land"],[10,"mrsha.shake"],[10,"mrsha.react"],...STROKES.map(([id,d],i)=>[WRITING_START+STROKES.slice(0,i).reduce((s,[,n])=>s+n,0),"write."+id,d]),[WRITING_START+WRITING_DURATION,"write.finish"]]},
"Writing":{length:WRITING_DURATION+3,events:[...STROKES.map(([id,d],i)=>[STROKES.slice(0,i).reduce((s,[,n])=>s+n,0),"write."+id,d]),[WRITING_DURATION,"write.finish"]]}
};
