// System sharing can obscure the XR session without invalidating its anchor.
// Only suppress visibility-related loss during an explicitly requested share.
const SHARE_RETURN_GRACE_MS=1500;
export class XRShareFocus {
 private active=false;
 private waitingForVisible=false;
 private until=0;
 begin(){this.active=true;this.waitingForVisible=false;this.until=0;}
 finish(time:number,visibility?:string){
  this.active=false;
  this.waitingForVisible=visibility==="hidden"||visibility==="visible-blurred";
  this.until=time+SHARE_RETURN_GRACE_MS;
 }
 obscured(time:number,visibility?:string){
  if(visibility!=="hidden"&&visibility!=="visible-blurred"){
   if(this.waitingForVisible)this.until=0;
   this.waitingForVisible=false;return false;
  }
  if(this.active||this.waitingForVisible||time<=this.until&&this.until>0){
   this.waitingForVisible=true;return true;
  }
  return false;
 }
 reset(){this.active=false;this.waitingForVisible=false;this.until=0;}
}
