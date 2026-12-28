// Use the wall clock, not predicted display timestamps. No GPU readback,
 // no browser-specific APIs, no per-frame array allocations.
export type PacingState={fps:number;target:number;lateRatio:number;slow:boolean;windows:number};
export class XRPacing {
 readonly state:PacingState={fps:0,target:0,lateRatio:0,slow:false,windows:0};
 private start=-1;private previous=-1;private count=0;private late=0;
 private bad=0;private good=0;
 reset(){Object.assign(this.state,{fps:0,target:0,lateRatio:0,slow:false,windows:0});this.start=this.previous=-1;this.count=this.late=this.bad=this.good=0;}
 tick(now:number,reportedRate?:number){
  if(this.start<0){this.start=this.previous=now;return;}
  const dt=now-this.previous;this.previous=now;if(dt<=0)return;
  // Do not mistake a suspended/backgrounded tab for continuous poor pacing.
  if(dt>1000){this.start=now;this.count=this.late=0;return;}
  const target=reportedRate&&reportedRate>=24?reportedRate:this.state.target||60;
  if(dt>1700/target)this.late++;
  this.count++;
  const elapsed=now-this.start;if(elapsed<2000)return;
  const fps=1000*this.count/elapsed,lateRatio=this.late/Math.max(1,this.count);
  // Some devices provide a stable 30 Hz session rather than 60 Hz. Learn the
  // best sustained cadence, or use the session's declared rate if exposed.
  const learned=fps>=105?120:fps>=80?90:fps>=52?60:fps>=38?45:30;
  this.state.target=reportedRate&&reportedRate>=24?reportedRate:Math.max(this.state.target,learned);
  this.state.fps=fps;this.state.lateRatio=lateRatio;this.state.windows++;
  const bad=fps<Math.max(24,this.state.target*.76)||(this.state.windows>1&&lateRatio>.20&&fps<this.state.target*.9);
  if(bad){this.bad++;this.good=0;}else{this.good++;this.bad=0;}
  if(this.bad>=2)this.state.slow=true;
  if(this.good>=3)this.state.slow=false;
  this.start=now;this.count=this.late=0;
 }
}
