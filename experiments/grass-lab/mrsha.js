import * as THREE from 'three';
const url=n=>new URL('./generated/mrsha-variants-dec23/'+n,import.meta.url).href;
export async function makeMrshaPreview(loader,surface,attachMist,{finaleOnly=false}={}){
 const manifest=await fetch(url('manifest.json')).then(r=>{if(!r.ok)throw Error('Missing Mrsha manifest');return r.json()});
 const names=finaleOnly?[...new Set(manifest.variants.finale)]:Object.keys(manifest.poses),root=new THREE.Group();
 if(finaleOnly)manifest.variants={finale:manifest.variants.finale};
 let variant=manifest.variants.finale?"finale":manifest.variants.grasspose?"grasspose":manifest.variants.effects?"effects":manifest.variants.latest?"latest":"matched";
 const frameCount=(manifest.variants.finale??manifest.variants.line).length;
 root.name='Mrsha hand-painted frame preview';
 // Compare the same native vertex colors, textures and alpha in four shading modes.
 // Only the selected material is rendered, with no added lights or bloom pass.
 const glow={value:0},materials=[],grassMaterials=[],flowerMaterials=[],writingMeshes=new Map();
 let grassBrightness=.55,flowerBrightness=1;
 const writing=manifest.finaleExport?.writingStrokes??[];
 const writingDelay=manifest.finaleExport?.delay??.35;
 const writingDuration=writing.reduce((t,s)=>t+s.duration,0);
 let writingElapsed=writingDuration,lastWritingElapsed=null;
 function setBrightness(list,v){v=THREE.MathUtils.clamp(Number(v),0,1);for(const {material,color} of list)material.color.copy(color).multiplyScalar(v);return v;}
 function setGrassBrightness(v){grassBrightness=setBrightness(grassMaterials,v);}
 function setFlowerBrightness(v){flowerBrightness=setBrightness(flowerMaterials,v);}
 function revealWriting(elapsed){
   writingElapsed=THREE.MathUtils.clamp(elapsed,0,writingDuration);
   if(writingElapsed===lastWritingElapsed)return;lastWritingElapsed=writingElapsed;
   let start=0;
   for(const stroke of writing){
     const meshes=writingMeshes.get(stroke.material)??[];
     const progress=THREE.MathUtils.clamp((writingElapsed-start)/stroke.duration,0,1);
     for(const mesh of meshes){
       const count=mesh.geometry.index?.count??mesh.geometry.attributes.position.count;
       // Original native triangle order follows the pen path; reveal it in sequence.
       mesh.geometry.setDrawRange(0,Math.floor(count/3*progress)*3);
       mesh.visible=progress>0;
     }
     start+=stroke.duration;
   }
 }
 let renderMode='unlit-mist',emission=.65;
 function materialVariants(source){
   source.side=THREE.DoubleSide;source.roughness=1;
   const flat=new THREE.MeshBasicMaterial({
     color:source.color.clone(),vertexColors:source.vertexColors,map:source.map,
     alphaMap:source.alphaMap,alphaTest:source.alphaTest,opacity:source.opacity,
     transparent:source.transparent,depthWrite:source.depthWrite,depthTest:source.depthTest,
     side:THREE.DoubleSide,toneMapped:false,fog:false
   });
   flat.name=source.name+' / unlit';
   const mist=flat.clone();mist.name=source.name+' / unlit + atmosphere';
   attachMist(mist,'mrsha-unlit');
   const lit=attachMist(source,'mrsha');
   const original=lit.onBeforeCompile;
   lit.onBeforeCompile=function(shader,renderer){
     original.call(this,shader,renderer);
     shader.uniforms.uMrshaGlow=glow;
     shader.fragmentShader='uniform float uMrshaGlow;\n'+shader.fragmentShader;
     // Colored emission is added after scene shading so it works in shadow.
     shader.fragmentShader=shader.fragmentShader.replace(
       'diffuseColor.rgb*mushroomLight(vGardenWorld)',
       'diffuseColor.rgb*(mushroomLight(vGardenWorld)+uMrshaGlow)');
   };
   lit.customProgramCacheKey=()=> 'garden-lab-mrsha-emission-v2';
   lit.needsUpdate=true;
   return {lit,emissive:lit,unlit:flat,'unlit-mist':mist};
 }
 function setRenderMode(mode){
   if(!['lit','unlit','unlit-mist','emissive'].includes(mode))return;
   renderMode=mode;glow.value=mode==='emissive'?emission:0;
   for(const {mesh,variants} of materials)mesh.material=variants[mode];
 }
 const loaded=Object.fromEntries(await Promise.all(names.map(async n=>{
   const g=await loader.loadAsync(url(n+'.glb'));
   g.scene.name=n;g.scene.traverse(m=>{if(!m.isMesh)return;
     const materialName=m.material.name;
     const isPaintedGrass=materialName.startsWith("MrshaPaintedGrass_");
     const isPaintedFlower=materialName.startsWith("MrshaPaintedFlowers_");
     if(materialName.startsWith("MrshaWriting_")){
       if(!writingMeshes.has(materialName))writingMeshes.set(materialName,[]);
       writingMeshes.get(materialName).push(m);
     }
     const variants=materialVariants(m.material);
     if(isPaintedGrass||isPaintedFlower)for(const material of new Set(Object.values(variants)))(isPaintedGrass?grassMaterials:flowerMaterials).push({material,color:material.color.clone()});
     materials.push({mesh:m,variants});m.material=variants[renderMode];
   });root.add(g.scene);return [n,g.scene];
 })));
 const frames=Object.values(loaded);let compact=false,activeFrame=null;
 setGrassBrightness(grassBrightness);setFlowerBrightness(flowerBrightness);
 for(const stroke of writing){
   const meshes=writingMeshes.get(stroke.material)??[];
   const triangles=meshes.reduce((n,m)=>n+(m.geometry.index?.count??m.geometry.attributes.position.count)/3,0);
   if(triangles!==stroke.triangles)throw Error('Missing native writing geometry: '+stroke.material);
 }
 const routes=await fetch(url('routes.json')).then(r=>{if(!r.ok)throw Error('Missing Mrsha route manifest');return r.json()});
 let route='meadow';
 const points=routes[route].map(p=>new THREE.Vector3(...p));
 // The only valid states are the exact authored frames.
 // No translation interpolation, repeated pose synthesis, or automatic reordering.
 const hold=1.1;
 let time=0,frame=0,playing=false,distance=0,inGrass=false;
 let offsets=points.map(p=>p.y-(surface.sample(p.x,p.z)?.y??p.y));
 function setRoute(v){
   if(!['meadow','original'].includes(v))return;
   route=v;points.splice(0,points.length,...routes[v].map(p=>new THREE.Vector3(...p)));
   offsets=points.map(p=>p.y-(surface.sample(p.x,p.z)?.y??p.y));
   playing=false;distance=0;time=0;choose(0);
 }
 function place(){
   if(!distance){root.position.copy(points[frame]);return;}
   // A stationary test marker along the existing path. Do not edit the
   // original anchors, terrain, or any of the user's meshes.
   const x=-59.5+distance, z=surface.path.section(x).center+(inGrass?1.35:0);
   const y=surface.sample(x,z)?.y??points[frame].y;
   root.position.set(x,y+offsets[frame],z);
 }
 const choose=(i,elapsed=writingDuration)=>{
   frame=Math.max(0,Math.min(frameCount-1,i));
   const next=loaded[manifest.variants[variant][frame]];
   if(activeFrame!==next){
     if(compact){if(activeFrame?.parent===root)root.remove(activeFrame);root.add(next);}
     else frames.forEach(f=>f.visible=false);
     next.visible=true;activeFrame=next;
   }
   place();
   if(variant==="finale")revealWriting(elapsed);
 };
 choose(0);
 return {root,points,manifest,frameCount,setCompact(v){compact=Boolean(v);for(const f of frames){if(compact&&f!==activeFrame){root.remove(f);f.visible=false;}else if(!compact&&f.parent!==root){root.add(f);f.visible=f===activeFrame;}}},get variant(){return variant},setVariant(v){if(manifest.variants[v]){variant=v;choose(frame);}},get frame(){return frame},get playing(){return playing},get distance(){return distance},get glow(){return emission},get renderMode(){return renderMode},get grassBrightness(){return grassBrightness},setGrassBrightness,get grassMaterialCount(){return grassMaterials.length},get flowerBrightness(){return flowerBrightness},setFlowerBrightness,get flowerMaterialCount(){return flowerMaterials.length},get writingElapsed(){return writingElapsed},get writingDuration(){return writingDuration},get writingState(){return writing.map(s=>({stroke:s.stroke,count:(writingMeshes.get(s.material)??[]).reduce((n,m)=>n+m.geometry.drawRange.count,0),total:s.triangles*3}))},get route(){return route},setRoute,setRenderMode,
   setDistance(v){distance=Number(v);playing=false;place()},
   setGrassTest(v){inGrass=Boolean(v);playing=false;place()},
   setGlow(v){emission=THREE.MathUtils.clamp(Number(v),0,2);glow.value=renderMode==='emissive'?emission:0;},
   tick(dt){
     if(!playing||!root.visible)return;
     time+=dt;
     if(variant==='finale'){
       const finalStart=(frameCount-1)*hold;
       const elapsed=Math.max(0,time-finalStart-writingDelay);
       choose(Math.min(frameCount-1,Math.floor(time/hold)),elapsed);
       // Keep the completed handwritten finale on screen before restarting.
       if(elapsed>=writingDuration+3){if(this.loopFinale===false){playing=false;return;}time=0;choose(0,0);}
       return;
     }
     if(time>=frameCount*hold){choose(frameCount-1);playing=false;return;}
     choose(Math.floor(time/hold));
   },
   playFinale(){if(variant!=='finale'||distance)return;time=(frameCount-1)*hold;choose(frameCount-1,0);playing=true;},
   setPlaying(v){if(distance&&v)return;if(v&&!playing&&frame===frameCount-1&&(variant!=='finale'||(writingElapsed>=writingDuration&&time<=(frameCount-1)*hold))){time=0;choose(0,0);}playing=v;},
   restart(){time=0;choose(0,0);},
   setPose(i){playing=false;choose(i);time=frame*hold;}
 };
}
