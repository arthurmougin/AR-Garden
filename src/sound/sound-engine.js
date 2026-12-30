import {BY_ID,BUSSES,loadSettings,UI_CUE_IDS,isUiCue} from "./sound-catalog.js";
let dbPromise;
function db(){return dbPromise??=new Promise((resolve,reject)=>{const r=indexedDB.open("AR-Garden-SoundLab",1);r.onupgradeneeded=()=>r.result.createObjectStore("audio");r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
export async function putAudio(file,id=crypto.randomUUID()){const d=await db();await new Promise((ok,no)=>{const t=d.transaction("audio","readwrite");t.objectStore("audio").put(file,id);t.oncomplete=ok;t.onerror=()=>no(t.error);});return id;}
export async function getAudio(id){const d=await db();return new Promise((ok,no)=>{const r=d.transaction("audio").objectStore("audio").get(id);r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);});}
export function audioToData(blob){return new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=no;r.readAsDataURL(blob);});}
export class SoundEngine{
 constructor(config=loadSettings()){this.config=config;this.voices=new Map();this.buffers=new Map();this.positions={};this.openness=1;this.sceneGain=1;this.running=false;this.generation=0;this.onEvent=()=>{};this.onError=()=>{};}
 async unlock(){const generation=this.generation;if(!this.ctx){this.ctx=new AudioContext({latencyHint:"interactive"});this.master=this.ctx.createGain();this.master.connect(this.ctx.destination);this.analyser=this.ctx.createAnalyser();this.master.connect(this.analyser);this.analyser.fftSize=256;this.buses={};for(const b of BUSSES){const g=this.ctx.createGain();g.connect(this.master);this.buses[b]=g;}this.update(this.config);}await this.ctx.resume();if(generation===this.generation)this.running=true;}
 update(config){this.config=config;if(!this.ctx)return;const t=this.ctx.currentTime;this.master.gain.setTargetAtTime(config.master,t,.03);for(const b of BUSSES)this.buses[b].gain.setTargetAtTime(config.buses[b],t,.03);for(const v of this.voices.values()){const q=config.cues[v.id];if(q)v.level.gain.setTargetAtTime(q.mute?0:q.volume,t,.04);}}
 async decode(asset){if(!asset)return null;if(!this.buffers.has(asset)){
  const pending=(async()=>{const file=await getAudio(asset);if(!file)throw Error("Audio file is missing; assign or import it again.");return this.ctx.decodeAudioData(await file.arrayBuffer());})().then(buffer=>{if(this.buffers.get(asset)===pending)this.buffers.set(asset,buffer);return buffer;}).catch(err=>{if(this.buffers.get(asset)===pending)this.buffers.delete(asset);throw err;});
  this.buffers.set(asset,pending);
 }return this.buffers.get(asset);}
 async warmUI(){if(!this.ctx)return;await Promise.allSettled([...new Set(UI_CUE_IDS.map(id=>this.assetFor(id)).filter(Boolean))].map(id=>this.decode(id)));}
 assetFor(id){const q=this.config.cues[id];return q?.asset||(id.startsWith("write.")&&id!=="write.finish"?this.config.cues["write.base"].asset:"");}
 async warm(){if(!this.ctx)return;await Promise.allSettled([...new Set(Object.keys(this.config.cues).filter(k=>!BY_ID[k]?.archived).map(k=>this.assetFor(k)).filter(Boolean))].map(id=>this.decode(id)));}
 setSpatial(positions,openness=1){this.positions=positions;this.openness=Math.max(0,Math.min(1,openness));for(const v of this.voices.values())this.positionVoice(v);}
 positionVoice(v){if(!this.ctx)return;const q=this.config.cues[v.id],c=BY_ID[v.id],p=this.positions[v.id]||this.positions[c.source]||[0,0,-1],t=this.ctx.currentTime;
 if(v.panner){v.panner.positionX.setTargetAtTime(p[0],t,.05);v.panner.positionY.setTargetAtTime(p[1],t,.05);v.panner.positionZ.setTargetAtTime(p[2],t,.05);v.panner.refDistance=q.refDistance;v.panner.rolloffFactor=q.rolloff;}
 v.gate.gain.setTargetAtTime(c.group==="Garden"?this.openness:1,t,.08);}
 async play(id,{duration,at,offset=0,force=false}={}){if(!this.running||!this.ctx)return;const q=this.config.cues[id],c=BY_ID[id];if(!q||!c||c.archived||q.mute&&!force)return;const asset=this.assetFor(id);this.onEvent(id,asset?"trigger":"unassigned");if(!asset)return;
 const generation=this.generation;const token=Symbol(id);this.pending??=new Map();this.pending.set(id,token);let buffer;try{const cached=this.buffers.get(asset);buffer=cached?.getChannelData?cached:await this.decode(asset);}catch(e){this.onError(id,e.message);return;}if(generation!==this.generation||this.pending.get(id)!==token||!this.running)return;
 this.stop(id,.03,false);const ctx=this.ctx,source=ctx.createBufferSource(),env=ctx.createGain(),level=ctx.createGain(),gate=ctx.createGain();source.buffer=buffer;source.playbackRate.value=q.rate*(1+(Math.random()*2-1)*q.variation);source.loop=q.loop;
 const start= Math.max(ctx.currentTime+(isUiCue(id)?.001:.008),(at??ctx.currentTime)+q.delay);
 const trim=Math.max(0,Math.min(buffer.duration-.001,q.trim));if(source.loop){source.loopStart=trim;source.loopEnd=buffer.duration;}
 const requested=q.duration||duration||0;const limit=duration?Math.min(requested||duration,duration):requested;const natural=(buffer.duration-trim)/source.playbackRate.value;
 const total=limit?(q.loop?limit:Math.min(limit,natural)):q.loop?Infinity:natural;
 if(offset>=total)return;const remaining=total-offset;const sampleOffset=source.loop?trim+(offset*source.playbackRate.value)%(buffer.duration-trim):trim+offset*source.playbackRate.value;
 const inTime=Math.min(q.fadeIn,remaining/2),outTime=Math.min(q.fadeOut,remaining/2);
 env.gain.setValueAtTime(offset>inTime||inTime===0?1:0,start);if(inTime>0&&offset<=inTime)env.gain.linearRampToValueAtTime(1,start+inTime);
 if(Number.isFinite(remaining)){env.gain.setValueAtTime(1,Math.max(start+inTime,start+remaining-outTime));env.gain.linearRampToValueAtTime(0,start+remaining);}
 level.gain.value=q.volume;gate.gain.value=c.group==="Garden"?this.openness:1;
 let panner;if(q.spatial){panner=ctx.createPanner();panner.panningModel="HRTF";panner.distanceModel="inverse";panner.refDistance=q.refDistance;panner.rolloffFactor=q.rolloff;panner.maxDistance=200;source.connect(env).connect(level).connect(panner).connect(gate);}else source.connect(env).connect(level).connect(gate);
 gate.connect(this.buses[c.group]);const voice={id,source,env,level,gate,panner,start};this.voices.set(id,voice);this.positionVoice(voice);source.onended=()=>{if(this.voices.get(id)===voice){this.voices.delete(id);this.onEvent(id,"end");}for(const n of [source,env,level,panner,gate])n?.disconnect();};
 try{source.start(start,sampleOffset);if(Number.isFinite(remaining))source.stop(start+remaining+.005);}catch(e){this.voices.delete(id);this.onError(id,e.message);}}
 stop(id,fade,clear=true){if(clear)this.pending?.delete(id);const v=this.voices.get(id);if(!v)return;this.voices.delete(id);const t=this.ctx.currentTime,d=Math.max(.005,fade??this.config.cues[id].fadeOut);try{
 if(v.start>t){v.source.stop(t);return;}
 const gain=v.env.gain;
 // Safari and older Web Audio implementations may not support cancelAndHoldAtTime.
 if(typeof gain.cancelAndHoldAtTime==="function")gain.cancelAndHoldAtTime(t);
 else{const current=gain.value;gain.cancelScheduledValues(t);gain.setValueAtTime(current,t);}
 gain.linearRampToValueAtTime(0,t+d);v.source.stop(t+d+.005);
 }catch{try{v.source.stop();}catch{}}}
 stopGroup(group){for(const id of Object.keys(this.config.cues))if(BY_ID[id].group===group)this.stop(id);}
 stopAllExcept(...ids){const keep=new Set(ids);for(const id of this.pending?.keys()||[])if(!keep.has(id))this.pending.delete(id);for(const id of [...this.voices.keys()])if(!keep.has(id))this.stop(id);}
 stopAll(){this.generation++;this.pending?.clear();for(const id of [...this.voices.keys()])this.stop(id);}
 async mute(){this.running=false;this.stopAll();if(this.ctx)await this.ctx.suspend();}
 meter(){if(!this.analyser)return 0;const data=new Uint8Array(this.analyser.fftSize);this.analyser.getByteTimeDomainData(data);return Math.sqrt(data.reduce((s,n)=>s+((n-128)/128)**2,0)/data.length);}
}
