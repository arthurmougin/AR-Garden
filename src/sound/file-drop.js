// Shared external-file drop behavior for all import targets.
const audioExtension=/\.(wav|mp3|ogg|oga|opus|m4a|aac|flac|aif|aiff|webm)$/i;
export const isAudioFile=file=>audioExtension.test(file?.name||"")||String(file?.type||"").startsWith("audio/");
export const isProjectFile=file=>/\.json$/i.test(file?.name||"")||file?.type==="application/json";
export function hasExternalFiles(event){
 const dt=event.dataTransfer;
 return !!dt&&(Array.from(dt.types||[]).includes("Files")||dt.files?.length>0);
}
export function bindFileDrop(element,receive){
 let depth=0;
 const clear=()=>{depth=0;element.classList.remove("drop-active");};
 element.classList.add("file-drop-target");
 element.addEventListener("dragenter",e=>{
  if(!hasExternalFiles(e))return;e.preventDefault();e.stopPropagation();
  depth++;element.classList.add("drop-active");
 });
 element.addEventListener("dragover",e=>{
  if(!hasExternalFiles(e))return;e.preventDefault();e.stopPropagation();
  e.dataTransfer.dropEffect="copy";element.classList.add("drop-active");
 });
 element.addEventListener("dragleave",e=>{
  if(!depth&&!element.classList.contains("drop-active"))return;
  e.stopPropagation();depth=Math.max(0,depth-1);
  if(!depth||e.relatedTarget&&!element.contains(e.relatedTarget))clear();
 });
 element.addEventListener("drop",e=>{
  if(!hasExternalFiles(e))return;e.preventDefault();e.stopPropagation();clear();
  const files=Array.from(e.dataTransfer.files||[]);if(files.length)receive(files);
 });
 element.addEventListener("dragend",clear);
}
