import * as THREE from 'three';
const url=n=>new URL('./generated/mrsha-variants-dec23/'+n,import.meta.url).href;
export async function makeMrshaPreview(loader,surface,attachMist){
 const manifest=await fetch(url('manifest.json')).then(r=>{if(!r.ok)throw Error('Missing Mrsha manifest');return r.json()});
 const names=Object.keys(manifest.poses),root=new THREE.Group();
 let variant=manifest.variants.latest?"latest":"matched";
 const frameCount=manifest.variants.line.length;
 root.name='Mrsha hand-painted frame preview';
 // Compare the same native vertex colors, textures and alpha in four shading modes.
 // Only the selected material is rendered, with no added lights or bloom pass.
 const glow={value:0},materials=[];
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
     const variants=materialVariants(m.material);
     materials.push({mesh:m,variants});m.material=variants[renderMode];
   });root.add(g.scene);return [n,g.scene];
 })));
 const frames=Object.values(loaded);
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
 const choose=i=>{
   frame=Math.max(0,Math.min(frameCount-1,i));
   frames.forEach(f=>f.visible=false);
   loaded[manifest.variants[variant][frame]].visible=true;
   place();
 };
 choose(0);
 return {root,points,manifest,frameCount,get variant(){return variant},setVariant(v){if(manifest.variants[v]){variant=v;choose(frame);}},get frame(){return frame},get playing(){return playing},get distance(){return distance},get glow(){return emission},get renderMode(){return renderMode},get route(){return route},setRoute,setRenderMode,
   setDistance(v){distance=Number(v);playing=false;place()},
   setGrassTest(v){inGrass=Boolean(v);playing=false;place()},
   setGlow(v){emission=THREE.MathUtils.clamp(Number(v),0,2);glow.value=renderMode==='emissive'?emission:0;},
   tick(dt){
     if(!playing||!root.visible)return;
     time+=dt;
     if(time>=frameCount*hold){choose(frameCount-1);playing=false;return;}
     choose(Math.floor(time/hold));
   },
   setPlaying(v){if(distance&&v)return;if(v&&!playing&&frame===frameCount-1){time=0;choose(0);}playing=v;},
   restart(){time=0;choose(0);},
   setPose(i){playing=false;choose(i);time=frame*hold;}
 };
}
