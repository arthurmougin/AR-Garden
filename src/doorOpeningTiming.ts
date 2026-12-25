import * as THREE from "three";

/** Add a 0.5 second still hold after the authored 30° knob turn.
 * Original GLB and animation clips remain untouched (including exports).
 * The hinge only starts moving AFTER this pause; interpolation cannot
 * accidentally ease the hinge through the hold.
 */
export const DOOR_KNOB_TURN_END = 0.35;
export const DOOR_HINGE_PAUSE_SECONDS = 0.5;

export function withDoorOpeningPause(
  original: THREE.AnimationClip,
  pauseStart = DOOR_KNOB_TURN_END,
  pauseSeconds = DOOR_HINGE_PAUSE_SECONDS,
): THREE.AnimationClip {
  const tracks = original.tracks.map(track => {
    const stride = track.getValueSize();
    const times = track.times;
    const values = track.values;
    let previousIndex=0;
    while(previousIndex+1<times.length && times[previousIndex+1]<=pauseStart)
      previousIndex++;
    const nextIndex=Math.min(times.length-1,previousIndex+1);
    const t0=times[previousIndex],t1=times[nextIndex];
    const blend=t1>t0?THREE.MathUtils.clamp((pauseStart-t0)/(t1-t0),0,1):0;
    const atPause=new Float32Array(stride);
    if(track.name.endsWith(".quaternion") && stride===4 && blend>0){
      const qa=new THREE.Quaternion().fromArray(values,previousIndex*stride);
      const qb=new THREE.Quaternion().fromArray(values,nextIndex*stride);
      qa.slerp(qb,blend).toArray(atPause);
    }else{
      for(let j=0;j<stride;j++)atPause[j]=THREE.MathUtils.lerp(
        values[previousIndex*stride+j],values[nextIndex*stride+j],blend);
    }
    const outTimes: number[] = [];
    const outValues: number[] = [];
    const add = (time:number, data:ArrayLike<number>,offset=0) => {
      outTimes.push(time);
      for(let j=0;j<stride;j++)outValues.push(data[offset+j]);
    };
    let hadPauseSample = false;
    for(let i=0;i<times.length;i++){
      if(times[i] < pauseStart - 1e-5)add(times[i],values,i*stride);
      else if(Math.abs(times[i]-pauseStart)<1e-5){
        add(pauseStart,values,i*stride);
        hadPauseSample=true;
      }
    }
    if(!hadPauseSample)add(pauseStart,atPause);
    add(pauseStart+pauseSeconds,atPause);
    for(let i=0;i<times.length;i++){
      if(times[i] > pauseStart + 1e-5)add(times[i]+pauseSeconds,values,i*stride);
    }
    const next = track.clone();
    next.times = new Float32Array(outTimes);
    next.values = new Float32Array(outValues);
    next.validate();
    return next;
  });
  return new THREE.AnimationClip(original.name, original.duration+pauseSeconds, tracks);
}
