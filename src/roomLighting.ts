import * as THREE from "three";
// Lighting estimation is optional in WebXR. Keep it structural because not
// every browser/@types/webxr build exposes the experimental interface.
type RawEstimate={sphericalHarmonicsCoefficients:ArrayLike<number>;primaryLightDirection:{x:number;y:number;z:number};primaryLightIntensity:{x:number;y:number;z:number}};
type LightingSession=XRSession&{requestLightProbe?:(options?:{reflectionFormat?:string})=>Promise<unknown>;preferredReflectionFormat?:string};
type LightingFrame=XRFrame&{getLightEstimate?:(probe:unknown)=>RawEstimate|null};
const finite=(v:number)=>Number.isFinite(v);
const clamp=THREE.MathUtils.clamp;
export type RoomLight={active:boolean;direction:THREE.Vector3;color:THREE.Color;intensity:number;ambient:number;sh:THREE.SphericalHarmonics3;mode:"estimated"|"fallback"|"demo"};
export class RoomLighting {
 private probe:unknown=null;
 private generation=0;
 private latest=-Infinity;
 private nextSample=0;
 private targetDirection=new THREE.Vector3(-.4,.7,.5).normalize();
 private targetColor=new THREE.Color(1,.88,.65);
 private targetIntensity=.75;
 private targetAmbient=.45;
 private targetSH=new THREE.SphericalHarmonics3();
 readonly state:RoomLight={active:false,direction:new THREE.Vector3(-.4,.7,.5).normalize(),color:new THREE.Color(1,.88,.65),intensity:.75,ambient:.45,sh:new THREE.SphericalHarmonics3(),mode:"fallback"};
 private demo:"warm"|"cool"|"dim"|null=null;
 async start(session:XRSession){
  this.stop();const token=this.generation,s=session as LightingSession;
  if(!s.requestLightProbe)return;
  try{
   const probe=await s.requestLightProbe(s.preferredReflectionFormat?{reflectionFormat:s.preferredReflectionFormat}:undefined);
   if(token===this.generation)this.probe=probe;
  }catch{ /* no supported light-estimation: the authored fallback remains */ }
 }
 stop(){this.generation++;this.probe=null;this.latest=-Infinity;this.nextSample=0;this.demo=null;this.state.active=false;this.state.mode="fallback";this.fallback();}
 // These deterministic overrides are exposed only in the optional debug panel.
 setDemo(mode:"warm"|"cool"|"dim"|null){
  this.demo=mode;
  if(!mode){this.fallback();return;}
  this.targetSH.zero();
  if(mode==="warm"){this.targetDirection.set(-.3,.55,.78).normalize();this.targetColor.setRGB(1,.61,.27);this.targetIntensity=2;this.targetAmbient=.65;}
  else if(mode==="cool"){this.targetDirection.set(.55,.35,.76).normalize();this.targetColor.setRGB(.42,.72,1);this.targetIntensity=1.6;this.targetAmbient=.48;}
  else {this.targetDirection.set(0,.5,.86);this.targetColor.setRGB(.82,.88,1);this.targetIntensity=.10;this.targetAmbient=.08;}
 }
 private fallback(){this.targetDirection.set(-.4,.7,.5).normalize();this.targetColor.setRGB(1,.88,.65);this.targetIntensity=.75;this.targetAmbient=.45;this.targetSH.zero();}
 private accept(value:RawEstimate,now:number){
  const rgb=value.primaryLightIntensity,dir=value.primaryLightDirection,sh=value.sphericalHarmonicsCoefficients;
  if(!rgb||!dir||!sh||sh.length!==27||![rgb.x,rgb.y,rgb.z,dir.x,dir.y,dir.z].every(finite))return;
  for(let i=0;i<27;i++)if(!finite(sh[i]))return;
  const maximum=Math.max(0,rgb.x,rgb.y,rgb.z);
  this.targetColor.setRGB(clamp(rgb.x/Math.max(maximum,.001),0,1),clamp(rgb.y/Math.max(maximum,.001),0,1),clamp(rgb.z/Math.max(maximum,.001),0,1));
  this.targetDirection.set(dir.x,dir.y,dir.z);
  if(this.targetDirection.lengthSq()<.001)this.targetDirection.set(0,.5,1);
  this.targetDirection.normalize();this.targetIntensity=clamp(maximum,0,3.0);
  // Coefficient zero represents the low-frequency ambient component. Retain
  // the measured SH for the door probe; clamp the scale to avoid blown highlights.
  this.targetAmbient=clamp((sh[0]+sh[1]+sh[2])/3,0,2);
  for(let i=0;i<9;i++)this.targetSH.coefficients[i].set(clamp(sh[3*i],-4,4),clamp(sh[3*i+1],-4,4),clamp(sh[3*i+2],-4,4));
  this.latest=now;
 }
 update(now:number,dt:number,frame?:XRFrame,sampleInterval=200){
  if(!this.demo&&this.probe&&frame&&now>=this.nextSample){
   this.nextSample=now+sampleInterval;
   try{const estimate=(frame as LightingFrame).getLightEstimate?.(this.probe);if(estimate)this.accept(estimate,now);}catch{/* fallback on loss */}
  }
  const active=now-this.latest<Math.max(2000,sampleInterval*2.5);
  if(!active&&!this.demo)this.fallback();
  this.state.active=active||!!this.demo;this.state.mode=this.demo?"demo":active?"estimated":"fallback";
  const alpha=1-Math.exp(-Math.max(0,dt)*5);
  this.state.direction.lerp(this.targetDirection,alpha).normalize();this.state.color.lerp(this.targetColor,alpha);
  this.state.intensity=THREE.MathUtils.lerp(this.state.intensity,this.targetIntensity,alpha);
  this.state.ambient=THREE.MathUtils.lerp(this.state.ambient,this.targetAmbient,alpha);
  for(let i=0;i<9;i++)this.state.sh.coefficients[i].lerp(this.targetSH.coefficients[i],alpha);
  return this.state;
 }
}
