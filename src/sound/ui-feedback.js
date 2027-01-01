// Real interaction feedback independent of the scene lifecycle.
// The doorway itself provides feedback: neither placement nor opening adds a UI tap.
const wakeButtons=new Set(["wake","enter-ar","place-screen","place-ar"]);
const audioControls=new Set(["sound","mute","home-mute","ready-mute","xr-mute","audio-enable","audio-silent"]);
const backButtons=new Set(["back","credits-back","skip","flat-home","xr-home","leave-tour","reset-ar","exit-ar"]);
const toggleButtons=new Set(["setup-motion","motion","flat-mrsha","xr-mrsha","auto-height"]);
const confirmButtons=new Set(["accept","begin","flat-enter-ar","retry","recenter"]);
export function cueForControl(id=""){
 if(wakeButtons.has(id)||audioControls.has(id))return null;
 if(backButtons.has(id))return "ui.back";
 if(toggleButtons.has(id))return "ui.toggle";
 if(confirmButtons.has(id))return "ui.confirm";
 return "ui.click";
}
export function attachUIFeedback(doc,trigger){
 const pressed=new WeakMap();
 function targetOf(event){
  const element=event.target?.closest?.('button,a[href],[role="button"],input[type="button"],input[type="submit"]');
  if(!element||element.disabled||element.matches(":disabled")||element.closest('[hidden],[inert],[aria-disabled="true"]'))return null;
  return element;
 }
 doc.addEventListener("pointerdown",event=>{
  if(event.button!==0||event.isPrimary===false)return;
  const target=targetOf(event);if(!target)return;
  const cue=cueForControl(target.id);if(!cue)return;
  if(event.pointerType==="touch"&&target.matches("a[href]:not([role=button])"))return;
  if(trigger(cue))pressed.set(target,performance.now());
 },true);
 doc.addEventListener("pointercancel",event=>{const target=targetOf(event);if(target)pressed.delete(target);},true);
 doc.addEventListener("click",event=>{
  if(event.button!==0&&event.button!==undefined)return;
  const target=targetOf(event);if(!target)return;
  const cue=cueForControl(target.id);if(!cue)return;
  const time=pressed.get(target);pressed.delete(target);
  if(event.detail>0&&time!==undefined&&performance.now()-time<2000)return;
  trigger(cue);
 },true);
}
