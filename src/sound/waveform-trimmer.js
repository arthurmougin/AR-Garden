import {clipBounds,normalizedSelection} from "./clip-selection.js";
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export function mountWaveformTrimmer(root,{buffer,getCue,onChange,onCommit,onPreview,onBegin}){
 const duration=buffer.duration;
 root.innerHTML='<div class="trim-heading"><strong>Source excerpt</strong><output id="trim-length"></output></div><div class="wave-select"><canvas id="wave" class="wave" width="600" height="120" aria-label="Audio waveform and selected excerpt"></canvas><button type="button" class="trim-handle trim-start" data-boundary="start" aria-label="Drag trim start" title="Trim start"></button><button type="button" class="trim-handle trim-end" data-boundary="end" aria-label="Drag trim end" title="Trim end"></button></div><div class="trim-times"><label>Start (s)<input id="clip-start" type="number" min="0" step=".001" aria-label="Excerpt start in seconds"></label><label>End (s)<input id="clip-end" type="number" min="0" step=".001" aria-label="Excerpt end in seconds"></label></div><div class="trim-actions"><button type="button" id="clip-preview">Preview excerpt</button><button type="button" id="clip-zoom">Zoom selection</button><button type="button" id="clip-reset">Reset</button></div>';
 root.hidden=false;
 const canvas=root.querySelector("canvas"),ctx=canvas.getContext("2d"),track=root.querySelector(".wave-select"),startInput=root.querySelector("#clip-start"),endInput=root.querySelector("#clip-end"),zoom=root.querySelector("#clip-zoom");
 const startHandle=root.querySelector(".trim-start"),endHandle=root.querySelector(".trim-end");
 const channels=Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i));
 let viewStart=0,viewEnd=duration,zoomed=false,peaks=[],maxPeak=.000001,drag=null;
 function measure(){
  const w=canvas.width;peaks=Array(w).fill(0);maxPeak=.000001;
  const from=Math.floor(viewStart*buffer.sampleRate),to=Math.min(buffer.length,Math.ceil(viewEnd*buffer.sampleRate));
  for(let x=0;x<w;x++){
   const a=Math.floor(from+(to-from)*x/w),b=Math.max(a+1,Math.floor(from+(to-from)*(x+1)/w));let p=0;
   for(const data of channels)for(let i=a;i<b&&i<data.length;i+=Math.max(1,Math.floor((b-a)/80)))p=Math.max(p,Math.abs(data[i]));
   peaks[x]=p;maxPeak=Math.max(maxPeak,p);
  }
 }
 function fraction(t){return clamp((t-viewStart)/(viewEnd-viewStart),0,1)}
 function refresh(){
  const {start,end}=clipBounds(getCue(),duration),l=fraction(start),r=fraction(end),w=canvas.width,h=canvas.height;
  ctx.clearRect(0,0,w,h);ctx.fillStyle="#142018";ctx.fillRect(0,0,w,h);ctx.fillStyle="#263f2c";ctx.fillRect(l*w,0,(r-l)*w,h);
  ctx.strokeStyle="#546a57";ctx.beginPath();
  for(let x=0;x<w;x++){if(x>=l*w&&x<=r*w)continue;const p=peaks[x]/maxPeak*h*.44;ctx.moveTo(x,h/2-p);ctx.lineTo(x,h/2+p);}
  ctx.stroke();ctx.strokeStyle="#b9e8ae";ctx.beginPath();
  for(let x=0;x<w;x++){if(x<l*w||x>r*w)continue;const p=peaks[x]/maxPeak*h*.44;ctx.moveTo(x,h/2-p);ctx.lineTo(x,h/2+p);}
  ctx.stroke();
  startHandle.style.left=(l*100)+"%";endHandle.style.left=(r*100)+"%";
  startHandle.setAttribute("aria-label","Trim start, "+start.toFixed(3)+" seconds");endHandle.setAttribute("aria-label","Trim end, "+end.toFixed(3)+" seconds");
  startInput.max=String(Math.max(0,end-.005));endInput.min=String(Math.min(duration,start+.005));endInput.max=String(duration);
  startInput.value=start.toFixed(3);endInput.value=end.toFixed(3);
  root.querySelector("#trim-length").textContent=(end-start).toFixed(3)+" s / "+duration.toFixed(2)+" s";
  zoom.disabled=!zoomed&&(end-start>=duration-.005);
 }
 function change(edge,t){
  const q=clipBounds(getCue(),duration);if(!Number.isFinite(t))return;
  const b=normalizedSelection(edge==="start"?t:q.start,edge==="end"?t:q.end,duration,edge);
  onChange(b.start,b.end,duration);refresh();
 }
 function pointerTime(e){const rect=track.getBoundingClientRect();return viewStart+clamp((e.clientX-rect.left)/rect.width,0,1)*(viewEnd-viewStart);}
 track.addEventListener("pointerdown",e=>{
  if(e.button!==0)return;e.preventDefault();onBegin();
  const t=pointerTime(e),b=clipBounds(getCue(),duration);
  const boundary=e.target.closest("[data-boundary]")?.dataset.boundary||(Math.abs(t-b.start)<Math.abs(t-b.end)?"start":"end");
  drag={id:e.pointerId,boundary};track.setPointerCapture(e.pointerId);change(boundary,t);
 });
 track.addEventListener("pointermove",e=>{if(drag?.id===e.pointerId)change(drag.boundary,pointerTime(e));});
 const done=e=>{if(drag?.id!==e.pointerId)return;drag=null;if(track.hasPointerCapture(e.pointerId))track.releasePointerCapture(e.pointerId);onCommit();};
 track.addEventListener("pointerup",done);track.addEventListener("pointercancel",done);track.addEventListener("lostpointercapture",done);
 for(const handle of [startHandle,endHandle])handle.onkeydown=e=>{
  if(!["ArrowLeft","ArrowRight","Home","End"].includes(e.key))return;e.preventDefault();onBegin();
  const edge=handle.dataset.boundary,b=clipBounds(getCue(),duration),step=e.shiftKey?.1:.01;
  change(edge,e.key==="Home"?0:e.key==="End"?duration:b[edge]+(e.key==="ArrowLeft"?-step:step));onCommit();
 };
 startInput.onchange=()=>{onBegin();change("start",startInput.valueAsNumber);onCommit();};
 endInput.onchange=()=>{onBegin();change("end",endInput.valueAsNumber);onCommit();};
 root.querySelector("#clip-preview").onclick=onPreview;
 root.querySelector("#clip-reset").onclick=()=>{onBegin();onChange(0,duration,duration);viewStart=0;viewEnd=duration;zoomed=false;zoom.textContent="Zoom selection";measure();refresh();onCommit();};
 zoom.onclick=()=>{const {start,end}=clipBounds(getCue(),duration);zoomed=!zoomed;const pad=Math.max(.02,(end-start)*.25);viewStart=zoomed?Math.max(0,start-pad):0;viewEnd=zoomed?Math.min(duration,end+pad):duration;zoom.textContent=zoomed?"Fit waveform":"Zoom selection";measure();refresh();};
 measure();refresh();return {refresh};
}
