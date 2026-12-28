// Disk-backed source library for the local sound design editor.
export function mountLibrary({assign,selectedName,assignmentCount,notify}){
 const $=id=>document.getElementById(id);
 let items=[],folder="",categories=[],activePath="";
 const endpoint="/__sound-library";
 const fileUrl=item=>endpoint+"/file?path="+encodeURIComponent(item.path);
 const size=n=>n<1024*1024?Math.max(1,Math.round(n/1024))+" KB":(n/(1024*1024)).toFixed(1)+" MB";
 function selected(){ $("asset-target").textContent=selectedName(); }
 function render(){
  selected();const search=$("asset-search").value.toLowerCase(),cat=$("asset-category").value,root=$("asset-list");
  root.replaceChildren();const visible=items.filter(item=>(cat==="all"||item.category===cat)&&item.path.toLowerCase().includes(search));
  $("asset-count").textContent=visible.length+" of "+items.length+" files";
  if(!visible.length){const empty=document.createElement("div");empty.className="asset-empty";empty.textContent=items.length?"No matching sounds. Change the search or folder.":"Your library is empty. Download audio into the folder above, or drop files here.";root.append(empty);return;}
  for(const item of visible){
   const row=document.createElement("div");row.className="asset-row"+(activePath===item.path?" is-active":"");
   const info=document.createElement("div");info.className="asset-info";const name=document.createElement("strong");name.textContent=item.name;name.title=item.path;const meta=document.createElement("small");const used=assignmentCount(item.id);meta.textContent=item.category+" • "+size(item.size)+(used?" • "+used+" assigned":"");info.append(name,meta);
   const preview=document.createElement("button");preview.type="button";preview.textContent=activePath===item.path&&!$("asset-player").paused?"Stop":"Play";preview.setAttribute("aria-label","Preview "+item.name);
   preview.onclick=async()=>{const player=$("asset-player");if(activePath===item.path&&!player.paused){player.pause();render();return;}activePath=item.path;player.src=fileUrl(item);player.hidden=false;$("asset-now").textContent=item.name;try{await player.play();}catch(e){notify("Cannot preview: "+e.message);}render();};
   const use=document.createElement("button");use.type="button";use.className="primary";use.textContent="Assign";use.setAttribute("aria-label","Assign "+item.name+" to selected cue");
   use.onclick=async()=>{use.disabled=true;use.textContent="Assigning…";try{const response=await fetch(fileUrl(item));if(!response.ok)throw Error("Unable to read "+item.name);const blob=await response.blob();const file=new File([blob],item.name,{type:blob.type});await assign(file,item.id);render();}catch(e){notify(e.message);}finally{use.disabled=false;use.textContent="Assign";}};
   row.append(info,preview,use);root.append(row);
  }
 }
 async function refresh(){try{$("asset-status").textContent="Scanning…";const r=await fetch(endpoint,{cache:"no-store"});if(!r.ok)throw Error("The disk library is available in the local Sound Lab server.");const data=await r.json();items=data.items;folder=data.folder;categories=data.categories;$("asset-folder").value=folder;$("asset-status").textContent="Local folder connected";const filter=$("asset-category"),before=filter.value;filter.replaceChildren(new Option("All folders","all"),...categories.map(c=>new Option(c,c)));for(const c of new Set(items.map(x=>x.category)))if(!categories.includes(c))filter.add(new Option(c,c));filter.value=[...filter.options].some(o=>o.value===before)?before:"all";
 const upload=$("asset-import-category"),old=upload.value;upload.replaceChildren(...categories.map(c=>new Option(c,c)));if(categories.includes(old))upload.value=old;render();}catch(e){$("asset-status").textContent="Folder unavailable";notify(e.message);}}
 async function importFiles(files){if(!files.length)return;const cat=$("asset-import-category").value||"inbox";$("asset-status").textContent="Importing…";let ok=0;for(const f of files){try{const r=await fetch(endpoint+"/upload?category="+encodeURIComponent(cat)+"&name="+encodeURIComponent(f.name),{method:"POST",headers:{"X-Sound-Lab":"1","Content-Type":"application/octet-stream"},body:f});const data=await r.json();if(!r.ok)throw Error(data.error||"Upload failed");ok++;}catch(e){notify(f.name+": "+e.message);}}await refresh();if(ok)notify(ok+" file"+(ok===1?"":"s")+" copied to "+cat+".");}
 $("asset-refresh").onclick=refresh;$("asset-search").oninput=render;$("asset-category").onchange=render;
 $("asset-copy-folder").onclick=async()=>{try{await navigator.clipboard.writeText(folder);notify("Folder path copied.");}catch{$("asset-folder").select();notify("Folder selected. Press Ctrl+C.");}};
 $("asset-import").onclick=()=>$("asset-files").click();$("asset-files").onchange=e=>{void importFiles([...e.target.files]);e.target.value="";};
 $("asset-list").ondragover=e=>{e.preventDefault();$("asset-list").classList.add("drop-active");};$("asset-list").ondragleave=()=>$("asset-list").classList.remove("drop-active");$("asset-list").ondrop=e=>{e.preventDefault();$("asset-list").classList.remove("drop-active");void importFiles([...e.dataTransfer.files]);};
 $("asset-player").onended=render;$("asset-player").onpause=render;
 function stop(){const p=$("asset-player");p.pause();p.hidden=true;activePath="";$("asset-now").textContent="";render();}
 return {refresh,render,selected,stop};
}
