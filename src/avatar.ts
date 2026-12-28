import * as THREE from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {A,assetURL,getBuffer,getJSON,type Bundle} from "./finalAssets";
type Vec=[number,number,number];
type EnvelopeMeta={anchor:Vec;entrance:Vec;interiorSide:"front"|"back";bounds:[Vec,Vec];mrsha:{grassBrightness:number;flowerBrightness:number;lightStrength:number;lightRadius:number;lightEnabled:boolean;anchors:Vec[]}};
type WritingStroke={material:string;triangles:number;duration:number};
type AvatarManifest={variants:{finale:string[]};finaleExport?:{writingStrokes:WritingStroke[];delay:number}};
type AnyMesh=THREE.Mesh<THREE.BufferGeometry,THREE.Material|THREE.Material[]>;

function stencil(material:THREE.Material,enabled:boolean){
 Object.assign(material,{stencilWrite:enabled,stencilRef:1,stencilFunc:THREE.EqualStencilFunc,stencilFail:THREE.KeepStencilOp,stencilZFail:THREE.KeepStencilOp,stencilZPass:THREE.KeepStencilOp});
}

async function makeAvatar(loader:GLTFLoader,meta:EnvelopeMeta,bundle:Bundle){
 const manifest=getJSON<AvatarManifest>(bundle,A+"mrsha/manifest.json");
 const names=manifest.variants.finale;
 const points=meta.mrsha.anchors.map(p=>new THREE.Vector3(...p));
 if(names.length!==6||points.length!==names.length)throw Error("Expected six authored Mrsha frames");
 const root=new THREE.Group();root.name="Mrsha — original hand-painted finale";
 const writing=manifest.finaleExport?.writingStrokes??[];
 const writingDelay=manifest.finaleExport?.delay??.35;
 const writingDuration=writing.reduce((t,s)=>t+s.duration,0);
 const writingMeshes=new Map<string,AnyMesh[]>();
 const materials:THREE.Material[]=[];
 const frames=await Promise.all(names.map(async name=>{
   const gltf=await loader.parseAsync(getBuffer(bundle,A+"mrsha/"+name+".glb"),assetURL(A+"mrsha/"));
   const group=gltf.scene;group.name=name;
   group.traverse(o=>{
     if(!(o instanceof THREE.Mesh))return;
     const m=o as AnyMesh;
     if(Array.isArray(m.material))throw Error("Unexpected multi-material Mrsha mesh");
     const src=m.material as THREE.MeshStandardMaterial;
     const color=src.color.clone();
     if(src.name.startsWith("MrshaPaintedGrass_"))color.multiplyScalar(meta.mrsha.grassBrightness);
     if(src.name.startsWith("MrshaPaintedFlowers_"))color.multiplyScalar(meta.mrsha.flowerBrightness);
     if(src.name.startsWith("MrshaWriting_")){const list=writingMeshes.get(src.name)??[];list.push(m);writingMeshes.set(src.name,list);}
     // Preserve the actual Open Brush pigment, opacity, textures and authored triangle order.
     const flat=new THREE.MeshBasicMaterial({color,vertexColors:src.vertexColors,map:src.map,alphaMap:src.alphaMap,alphaTest:src.alphaTest,opacity:src.opacity,transparent:src.transparent,depthWrite:src.depthWrite,depthTest:src.depthTest,side:THREE.DoubleSide,toneMapped:false,fog:false});
     m.material=flat;materials.push(flat);
   });
   return group;
 }));
 for(const stroke of writing){
   const count=(writingMeshes.get(stroke.material)??[]).reduce((n,m)=>n+(m.geometry.index?.count??m.geometry.attributes.position.count)/3,0);
   if(count!==stroke.triangles)throw Error("Missing writing geometry "+stroke.material);
 }
 let frame=-1,time=0;
 function choose(i:number,elapsed:number){
   if(i!==frame){if(frame>=0)root.remove(frames[frame]);frame=i;root.add(frames[i]);root.position.copy(points[i]);}
   let start=0;
   for(const stroke of writing){
     const progress=THREE.MathUtils.clamp((elapsed-start)/stroke.duration,0,1);
     for(const m of writingMeshes.get(stroke.material)??[]){
       const count=m.geometry.index?.count??m.geometry.attributes.position.count;
       m.geometry.setDrawRange(0,Math.floor(count/3*progress)*3);m.visible=progress>0;
     }start+=stroke.duration;
   }
 }
 function reset(){time=0;choose(0,0);}
 function tick(dt:number){
   time+=dt;const hold=1.1,finalStart=(frames.length-1)*hold;
   const elapsed=Math.max(0,time-finalStart-writingDelay);
   if(elapsed>=writingDuration+3){reset();return;}
   choose(Math.min(frames.length-1,Math.floor(time/hold)),Math.min(writingDuration,elapsed));
 }
 reset();return {root,materials,reset,tick,points,get frame(){return frame;},get writingDuration(){return writingDuration;}};
}


export async function loadAvatar(loader:GLTFLoader,bundle:Bundle){const meta=getJSON<EnvelopeMeta>(bundle,A+"envelope.json");meta.mrsha.grassBrightness=.8;meta.mrsha.flowerBrightness=1;const avatar=await makeAvatar(loader,meta,bundle);for(const mat of avatar.materials)stencil(mat,true);return {...avatar,get frame(){return avatar.frame;},setStencil(enabled:boolean){for(const mat of avatar.materials)stencil(mat,enabled);}};}
export type Avatar=Awaited<ReturnType<typeof loadAvatar>>;
