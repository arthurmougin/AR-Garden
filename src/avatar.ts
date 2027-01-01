import * as THREE from "three";
import {WRITING_RECORDINGS,WRITING_DURATION,MR_FINAL_HOLD_SECONDS,MR_REST_SECONDS} from "./sound/writing-timing.js";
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

// All untextured opaque marker strokes in the authored GLBs use RGBA vertex
// colors. Bake their material tint into those exact colors and merge indices.
// Keep the textured alpha-mask brush separate, and never merge incompatible states.
function canBatch(mesh:AnyMesh){
 if(Array.isArray(mesh.material)||!(mesh.material instanceof THREE.MeshBasicMaterial))return false;
 const mat=mesh.material,c=mesh.geometry.getAttribute("color");
 return !!c&&c.itemSize===4&&mat.vertexColors&&!mat.map&&!mat.alphaMap&&!mat.transparent&&mat.opacity===1&&mat.alphaTest===0&&mat.depthTest&&mat.depthWrite&&mat.side===THREE.DoubleSide&&mesh.renderOrder===0&&mesh.children.length===0;
}
function batchMarkers(group:THREE.Group,meshes:AnyMesh[],name:string){
 if(!meshes.length||!meshes.every(canBatch))return null;
 group.updateMatrixWorld(true);
 const inverse=group.matrixWorld.clone().invert(),matrix=new THREE.Matrix4(),point=new THREE.Vector3();
 const verts=meshes.reduce((n,m)=>n+m.geometry.getAttribute("position").count,0);
 const indices=meshes.reduce((n,m)=>n+(m.geometry.index?.count??m.geometry.getAttribute("position").count),0);
 const pos=new Float32Array(verts*3),rgba=new Float32Array(verts*4),idx=new Uint32Array(indices);
 let v=0,i=0;
 for(const mesh of meshes){
   const geo=mesh.geometry,p=geo.getAttribute("position"),c=geo.getAttribute("color"),mat=mesh.material as THREE.MeshBasicMaterial;
   matrix.multiplyMatrices(inverse,mesh.matrixWorld);
   for(let j=0;j<p.count;j++){
     point.set(p.getX(j),p.getY(j),p.getZ(j)).applyMatrix4(matrix);
     pos[(v+j)*3]=point.x;pos[(v+j)*3+1]=point.y;pos[(v+j)*3+2]=point.z;
     rgba[(v+j)*4]=c.getX(j)*mat.color.r;rgba[(v+j)*4+1]=c.getY(j)*mat.color.g;rgba[(v+j)*4+2]=c.getZ(j)*mat.color.b;rgba[(v+j)*4+3]=c.getW(j);
   }
   const count=geo.index?.count??p.count;
   for(let j=0;j<count;j++)idx[i+j]=v+(geo.index?geo.index.getX(j):j);
   v+=p.count;i+=count;
 }
 const geo=new THREE.BufferGeometry();
 geo.setAttribute("position",new THREE.BufferAttribute(pos,3));
 geo.setAttribute("color",new THREE.BufferAttribute(rgba,4));
 geo.setIndex(new THREE.BufferAttribute(idx,1));geo.computeBoundingSphere();
 const mat=new THREE.MeshBasicMaterial({color:0xffffff,vertexColors:true,side:THREE.DoubleSide,toneMapped:false,fog:false});
 const batch=new THREE.Mesh(geo,mat);batch.name=name;
 for(const mesh of meshes)mesh.removeFromParent();
 group.add(batch);return batch;
}

async function makeAvatar(loader:GLTFLoader,meta:EnvelopeMeta,bundle:Bundle){
 const manifest=getJSON<AvatarManifest>(bundle,A+"mrsha/manifest.json");
 const names=manifest.variants.finale;
 const points=meta.mrsha.anchors.map(p=>new THREE.Vector3(...p));
 if(names.length!==6||points.length!==names.length)throw Error("Expected six authored Mrsha frames");
 const root=new THREE.Group();root.name="Mrsha — original hand-painted finale";
 const writing=manifest.finaleExport?.writingStrokes??[];
 const writingDelay=manifest.finaleExport?.delay??.35;
 const writingDuration=writing.length?WRITING_DURATION:0;
 const finalHold=MR_FINAL_HOLD_SECONDS+MR_REST_SECONDS;
 if(writing.length&&(writing.length!==WRITING_RECORDINGS.length||writing.some((s,i)=>s.material!=="MrshaWriting_"+WRITING_RECORDINGS[i].id)))throw Error("Writing geometry no longer matches the recording schedule");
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
 const strokes=writing.map((stroke,i)=>({...stroke,start:WRITING_RECORDINGS[i].start,duration:WRITING_RECORDINGS[i].duration,meshes:writingMeshes.get(stroke.material)??[]}));
 // The 17 strokes can be emitted in a single draw call by concatenating
 // their indices in exactly manifest order. The reveal still respects every
 // authored stroke's duration and triangle order.
 const ordered=strokes.flatMap(stroke=>stroke.meshes);
 const writingBatch=strokes.length&&strokes.every(stroke=>stroke.meshes.length===1)&&ordered.every(canBatch)?
   batchMarkers(frames[frames.length-1],ordered,"Timed lettering ? one draw"):null;
 if(writingBatch){writingBatch.geometry.setDrawRange(0,0);writingBatch.visible=false;}
 const excluded=new Set(ordered);
 if(writingBatch)excluded.add(writingBatch);
 for(const group of frames){
   const staticMarkers:AnyMesh[]=[];
   group.traverse(o=>{if(o instanceof THREE.Mesh&&!excluded.has(o as AnyMesh)&&canBatch(o as AnyMesh))staticMarkers.push(o as AnyMesh);});
   if(staticMarkers.length>1)batchMarkers(group,staticMarkers,"Batched opaque pose markers");
 }
 // Only active materials are needed for stencil updates and prewarming.
 materials.length=0;const unique=new Set<THREE.Material>();
 for(const group of frames)group.traverse(o=>{if(o instanceof THREE.Mesh&&!Array.isArray(o.material))unique.add(o.material);});
 materials.push(...unique);
 let frame=-1,time=0,lastElapsed=-1;
 function choose(i:number,elapsed:number){
   if(i!==frame){if(frame>=0)root.remove(frames[frame]);frame=i;root.add(frames[i]);root.position.copy(points[i]);}
   if(lastElapsed===elapsed)return;
   lastElapsed=elapsed;
   if(writingBatch){
     let drawn=0;
     for(const stroke of strokes){
       const progress=THREE.MathUtils.clamp((elapsed-stroke.start)/stroke.duration,0,1);
       drawn+=Math.floor(stroke.triangles*progress)*3;
     }
     if(writingBatch.geometry.drawRange.count!==drawn)writingBatch.geometry.setDrawRange(0,drawn);
     writingBatch.visible=drawn>0;return;
   }
   for(const stroke of strokes){
     const progress=THREE.MathUtils.clamp((elapsed-stroke.start)/stroke.duration,0,1);
     for(const m of stroke.meshes){
       const count=m.geometry.index?.count??m.geometry.attributes.position.count;
       const drawn=Math.floor(count/3*progress)*3;
       if(m.geometry.drawRange.count!==drawn)m.geometry.setDrawRange(0,drawn);
       if(m.visible!==(drawn>0))m.visible=drawn>0;
     }
   }
 }
 function reset(){time=0;choose(0,0);}
 function seek(seconds:number){time=Math.max(0,Math.min(seconds,(frames.length-1)*2+writingDelay+writingDuration+finalHold-.01));const elapsed=Math.max(0,time-(frames.length-1)*2-writingDelay);choose(Math.min(frames.length-1,Math.floor(time/2)),Math.min(writingDuration,elapsed));}
 function tick(dt:number){
   time+=dt;const hold=2,finalStart=(frames.length-1)*hold;
   const elapsed=Math.max(0,time-finalStart-writingDelay);
   if(elapsed>=writingDuration+finalHold){reset();return;}
   choose(Math.min(frames.length-1,Math.floor(time/hold)),Math.min(writingDuration,elapsed));
 }
 async function prewarm(renderer:THREE.WebGLRenderer,camera:THREE.Camera){
   // compileAsync alone does not upload vertex/index buffers. Render every
   // authored pose/hidden stroke during the loading screen, at tiny scissor.
   const warm=new THREE.Scene(),savedFrame=frame;
   const saved:{mesh:AnyMesh;visible:boolean;cull:boolean}[]=[];
   const ranges=new Map<THREE.BufferGeometry,{start:number;count:number}>();
   for(const group of frames){
     warm.add(group);group.traverse(o=>{
       if(!(o instanceof THREE.Mesh))return;
       const mesh=o as AnyMesh;
       saved.push({mesh,visible:mesh.visible,cull:mesh.frustumCulled});
       if(!ranges.has(mesh.geometry))ranges.set(mesh.geometry,{...mesh.geometry.drawRange});
       mesh.visible=true;mesh.frustumCulled=false;mesh.geometry.setDrawRange(0,Infinity);
     });
   }
   const viewport=renderer.getViewport(new THREE.Vector4()),scissor=renderer.getScissor(new THREE.Vector4()),test=renderer.getScissorTest();
   try{
     await renderer.compileAsync(warm,camera);
     renderer.setViewport(0,0,24,24);renderer.setScissor(0,0,24,24);renderer.setScissorTest(true);
     renderer.render(warm,camera);
   }finally{
     renderer.setViewport(viewport);renderer.setScissor(scissor);renderer.setScissorTest(test);
     for(const item of saved){item.mesh.visible=item.visible;item.mesh.frustumCulled=item.cull;}
     for(const [geo,range] of ranges)geo.setDrawRange(range.start,range.count);
     warm.clear();if(savedFrame>=0)root.add(frames[savedFrame]);
   }
 }
 function setFrontOrder(front:boolean){for(const group of frames)group.traverse(o=>{if(o instanceof THREE.Mesh)o.renderOrder=front?-75:0;});}
 reset();return {root,materials,reset,tick,seek,prewarm,setFrontOrder,points,get frame(){return frame;},get elapsed(){return time;},get poseHold(){return 2;},get writingDuration(){return writingDuration;},get batchedWriting(){return !!writingBatch;}};
}


export async function loadAvatar(loader:GLTFLoader,bundle:Bundle){const meta=getJSON<EnvelopeMeta>(bundle,A+"envelope.json");meta.mrsha.grassBrightness=.8;meta.mrsha.flowerBrightness=1;const avatar=await makeAvatar(loader,meta,bundle);for(const mat of avatar.materials)stencil(mat,true);let stencilEnabled=true;
 return {...avatar,get frame(){return avatar.frame;},get elapsed(){return avatar.elapsed;},setStencil(enabled:boolean){if(stencilEnabled===enabled)return;stencilEnabled=enabled;for(const mat of avatar.materials)stencil(mat,enabled);}};}
export type Avatar=Awaited<ReturnType<typeof loadAvatar>>;
