export type LoadUpdate = {
  phase:"download"|"decode"|"gpu"|"ready";
  bytes:number;
  total:number|null;
  completed:number;
};
export const P="assets/portal-25d/";
export const A="assets/gaussian-experience/";
export const finalFiles=[
  P+"door-lite.glb",P+"metadata.json",P+"hybrid.json",P+"hybrid-foundation.ktx2",
  P+"hybrid-appearance.ktx2",P+"hybrid-terrain.bin",P+"hybrid-dome.bin",P+"hybrid-objects.bin",
  P+"hybrid-grass.bin",P+"hybrid-final-grass-mask.ktx2",P+"hybrid-final-flower-relief.json",
  P+"hybrid-final-flower-relief.ktx2",P+"hybrid-final-flower-relief.bin",
  A+"envelope.json",A+"mrsha/manifest.json",...Array.from({length:6},(_,i)=>A+"mrsha/finale-0"+(i+1)+".glb")
];
export const assetURL=(path:string)=>{
 const url=new URL(import.meta.env.BASE_URL+path,location.href);
 // The card buffer is deliberately not content-named. Bust the old cached
 // mushroom geometry only; all approved textures and other assets are reused.
 if(path===P+"hybrid-objects.bin")url.searchParams.set("v","e3ce606e");
 return url.href;
};
export type Bundle=Map<string,ArrayBuffer>;
export const getBuffer=(bundle:Bundle,path:string)=>{
 const b=bundle.get(path);if(!b)throw Error("Missing runtime asset "+path);return b;
};
export function getJSON<T>(bundle:Bundle,path:string):T{return JSON.parse(new TextDecoder().decode(getBuffer(bundle,path))) as T;}
export async function downloadFinal(onProgress:(p:LoadUpdate)=>void,signal:AbortSignal){
 const state=new Map(finalFiles.map(path=>[path,{bytes:0,total:null as number|null,done:false}]));
 const files:Bundle=new Map();
 function report(){const all=[...state.values()];onProgress({phase:"download",bytes:all.reduce((a,b)=>a+b.bytes,0),total:all.every(s=>s.total!==null)?all.reduce((a,b)=>a+b.total!,0):null,completed:all.filter(s=>s.done).length});}
 let next=0;
 async function worker(){
  while(next<finalFiles.length){
   const path=finalFiles[next++],item=state.get(path)!;
   const response=await fetch(assetURL(path),{signal});if(!response.ok)throw Error(path+": HTTP "+response.status);
   const size=Number(response.headers.get("content-length"));item.total=size>0&&!response.headers.get("content-encoding")?size:null;report();
   const reader=response.body?.getReader();
   if(reader){
    const chunks:Uint8Array[]=[];while(true){const {done,value}=await reader.read();if(done)break;chunks.push(value);item.bytes+=value.byteLength;report();}
    const data=new Uint8Array(item.bytes);let offset=0;for(const c of chunks){data.set(c,offset);offset+=c.byteLength;}files.set(path,data.buffer);
   }else{const b=await response.arrayBuffer();item.bytes=b.byteLength;files.set(path,b);}
   item.total=item.bytes;item.done=true;report();
  }
 }
 report();await Promise.all(Array.from({length:4},()=>worker()));
 const bytes=[...state.values()].reduce((a,b)=>a+b.bytes,0);
 return {files,bytes};
}
