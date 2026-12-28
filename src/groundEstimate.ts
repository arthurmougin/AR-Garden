/** A local-floor origin is a useful prior, not proof of the physical floor.
 * Repeated hit-test observations may correct it in either direction.
 */
export type GroundSource="local-floor"|"wall-ray"|"aimed-floor"|"rebase";
export class GroundEstimate {
 height:number|undefined;
 target:number|undefined;
 confirmed=false;
 source:GroundSource|undefined;
 private candidate:number|undefined;
 private count=0;
 private since=0;
 private lastObservation=-Infinity;
 private lastStep:number|undefined;
 reset(prior?:number,source:GroundSource="local-floor"){
  this.height=this.target=prior;this.confirmed=false;this.source=prior===undefined?undefined:source;
  this.candidate=undefined;this.count=0;this.since=0;this.lastObservation=-Infinity;this.lastStep=undefined;
 }
 observe(y:number,now:number,source:GroundSource){
  if(!Number.isFinite(y)||!Number.isFinite(now))return false;
  if(this.candidate===undefined||now-this.lastObservation>700||Math.abs(y-this.candidate)>.08){
   this.candidate=y;this.count=1;this.since=now;
  }else{
   this.candidate+=(y-this.candidate)*.35;this.count++;
  }
  this.lastObservation=now;
  const delta=this.target===undefined?0:this.candidate-this.target;
  const large=Math.abs(delta)>.15;
  // A large upward correction needs extra evidence: an isolated tabletop
  // is easier to mistake for the floor than a repeated low hit.
  const upward=large&&delta>0&&this.confirmed&&source==="wall-ray";
  const required=upward?7:large?5:3,elapsed=upward?1200:large?800:400;
  if(this.count<required||now-this.since<elapsed)return false;
  this.target=this.candidate;this.confirmed=true;this.source=source;
  if(this.height===undefined)this.height=this.target;
  return true;
 }
 advance(now:number,maxSpeed=.75){
  const dt=this.lastStep===undefined?0:Math.min(.10,Math.max(0,(now-this.lastStep)/1000));
  this.lastStep=now;
  if(this.height===undefined||this.target===undefined)return this.height;
  const delta=this.target-this.height;
  if(Math.abs(delta)<.002)this.height=this.target;
  else this.height+=Math.sign(delta)*Math.min(Math.abs(delta)*(1-Math.exp(-dt/.22)),maxSpeed*dt);
  return this.height;
 }
 get diagnostics(){return {height:this.height??null,target:this.target??null,confirmed:this.confirmed,source:this.source??null,candidate:this.candidate??null,samples:this.count};}
}
