// Source bounds are independent of cue scheduling duration, delay and playback rate.
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export function clipBounds(q,duration){
 const size=Math.max(0,duration),gap=Math.min(size,.005);
 const end=q.clipEnd>0?clamp(q.clipEnd,gap,size):size;
 return {start:clamp(q.trim||0,0,Math.max(0,end-gap)),end};
}
export function normalizedSelection(start,end,duration,edge){
 const gap=Math.min(duration,.005);
 if(edge==="start")start=clamp(start,0,Math.max(0,end-gap));
 else end=clamp(end,start+gap,duration);
 return {start,end};
}
