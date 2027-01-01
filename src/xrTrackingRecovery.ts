// Never run tracking recovery during wall detection, door placement, or opening.
export const shouldMonitorGardenTracking=(placed:boolean,opened:boolean)=>placed&&opened;

// Some implementations report emulatedPosition from the outset; only treat it
// as loss if previously observed positional tracking actually became emulated.
export class XRPostOpenPose {
 private measured=false;
 reset(){this.measured=false;}
 usable(pose:{emulatedPosition?:boolean}|null|undefined,visibility?:string){
  if(!pose||visibility==="hidden"||visibility==="visible-blurred")return false;
  if(pose.emulatedPosition===false)this.measured=true;
  return !this.measured||pose.emulatedPosition!==true;
 }
}
// WebXR may temporarily provide no pose, or only an emulated position.
// Freeze the experience clock until positional tracking and the doorway return.
export const TRACKING_LOSS_GRACE_MS=500;
export type TrackingState = "tracking"|"lost"|"searching"|"relocate";
export class XRTrackingRecovery {
 state:TrackingState="tracking";
 clock=0;
 private lastTime:number|undefined;
 private hintSince:number|undefined;
 private stableAt:number|undefined;
 private visibleAt:number|undefined;
 private lossSince:number|undefined;
 get paused(){return this.state!=="tracking";}
 reset(){this.state="tracking";this.clock=0;this.lastTime=undefined;this.hintSince=undefined;this.stableAt=undefined;this.visibleAt=undefined;this.lossSince=undefined;}
 update(time:number,usable:boolean,placed:boolean,doorVisible:boolean,anchorValid=true){
  time=Math.max(time,this.lastTime??time);
  const priorState=this.state,wasPaused=this.paused;
  const delta=this.lastTime===undefined?0:Math.max(0,time-this.lastTime);
  if(this.lastTime===undefined)this.clock=time;
  this.lastTime=time;
  if(!usable||placed&&!anchorValid){
   this.lossSince??=time;
   this.stableAt=undefined;this.visibleAt=undefined;
   // Do not change the visible state, pause sound, or show the marker for
   // momentary pose dropouts. Once already recovering, remain paused.
   if(wasPaused||time-this.lossSince>=TRACKING_LOSS_GRACE_MS)
    this.state=placed&&!anchorValid?"relocate":"lost";
  }else if(wasPaused){
   this.lossSince=undefined;
   this.stableAt??=time;
   if(placed){
    this.state="searching";
    if(doorVisible&&time-this.stableAt>=350)this.visibleAt??=time;else this.visibleAt=undefined;
   }
   if(time-this.stableAt>=350&&(!placed||(this.visibleAt!==undefined&&time-this.visibleAt>=450))){
    this.state="tracking";this.hintSince=undefined;this.stableAt=undefined;this.visibleAt=undefined;
   }
  }else this.lossSince=undefined;
  if(!this.paused&&!wasPaused)this.clock+=delta;
  if(this.paused&&(priorState!==this.state||this.hintSince===undefined))this.hintSince=time;
  return {state:this.state,clock:this.clock,hint:this.hintSince===undefined?0:Math.floor(Math.max(0,time-this.hintSince)/4000)%3};
 }
}
