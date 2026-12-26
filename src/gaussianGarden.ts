import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { SparkRenderer, SplatMesh } from "@sparkjsdev/spark";

const asset=(file:string)=>new URL(import.meta.env.BASE_URL+"assets/gaussian-experience/"+file,location.href).href;
type Vec=[number,number,number];
type EnvelopeMeta={anchor:Vec;entrance:Vec;interiorSide:"front"|"back";bounds:[Vec,Vec];mrsha:{grassBrightness:number;flowerBrightness:number;lightStrength:number;lightRadius:number;lightEnabled:boolean;anchors:Vec[]}};
type WritingStroke={material:string;triangles:number;duration:number};
type AvatarManifest={variants:{finale:string[]};finaleExport?:{writingStrokes:WritingStroke[];delay:number}};
type AnyMesh=THREE.Mesh<THREE.BufferGeometry,THREE.Material|THREE.Material[]>;

function stencil(material:THREE.Material,enabled:boolean){
 Object.assign(material,{stencilWrite:enabled,stencilRef:1,stencilFunc:THREE.EqualStencilFunc,stencilFail:THREE.KeepStencilOp,stencilZFail:THREE.KeepStencilOp,stencilZPass:THREE.KeepStencilOp});
}

async function makeAvatar(loader:GLTFLoader,meta:EnvelopeMeta){
 const manifest:AvatarManifest=await fetch(asset("mrsha/manifest.json")).then(r=>{if(!r.ok)throw Error("Mrsha manifest "+r.status);return r.json()});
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
   const gltf=await loader.loadAsync(asset("mrsha/"+name+".glb"));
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

export async function makeGaussianGarden(renderer:THREE.WebGLRenderer){
 const meta:EnvelopeMeta=await fetch(asset("envelope.json")).then(r=>{if(!r.ok)throw Error("Envelope metadata "+r.status);return r.json()});
 const loader=new GLTFLoader();
 const [shell,texture,avatar]=await Promise.all([loader.loadAsync(asset("shell.glb")),new THREE.TextureLoader().loadAsync(asset("envelope.jpg")),makeAvatar(loader,meta)]);
 texture.colorSpace=THREE.SRGBColorSpace;texture.wrapS=THREE.RepeatWrapping;texture.wrapT=THREE.ClampToEdgeWrapping;texture.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
 const root=new THREE.Group();root.name="157k Gaussian Garden — source coordinates";
 const shellMaterial=new THREE.ShaderMaterial({
   name:"Baked envelope with interior depth",
   side:meta.interiorSide==="back"?THREE.BackSide:THREE.FrontSide,
   depthWrite:true,depthTest:true,toneMapped:false,
   uniforms:{panorama:{value:texture},anchor:{value:new THREE.Vector3(...meta.anchor)}},
   vertexShader:"varying vec3 vSource;void main(){vSource=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
   fragmentShader:`uniform sampler2D panorama;uniform vec3 anchor;varying vec3 vSource;void main(){vec3 d=normalize(vSource-anchor);vec2 uv=vec2(atan(d.z,d.x)/6.28318530718+.5,asin(clamp(d.y,-1.,1.))/3.14159265359+.5);gl_FragColor=texture2D(panorama,uv);
#include <colorspace_fragment>
}`
 });
 shell.scene.traverse(o=>{if(o instanceof THREE.Mesh){o.material=shellMaterial;o.renderOrder=-2;}});
 shell.scene.name="Baked dome + ivy (depth occlusion)";
 const spark=new SparkRenderer({renderer,enableLod:false,lodSplatCount:157000,maxStdDev:3,accumExtSplats:true});
 spark.name="Single Spark renderer";
 const splat=new SplatMesh({url:asset("garden-157k.spz"),lod:false,nonLod:true,extSplats:true});
 splat.name="Restored ground 156789 splats";
 await splat.initialized;
 const shader=spark.material;
 const light={from:{value:new THREE.Vector3()},to:{value:new THREE.Vector3()},a:{value:0},b:{value:0},radius:{value:meta.mrsha.lightRadius},door:{value:new THREE.Vector3()},doorPower:{value:0}};
 const fromWorld={value:new THREE.Vector3()},toWorld={value:new THREE.Vector3()},doorWorld={value:new THREE.Vector3()};
 Object.assign(shader.uniforms,{gardenLightFrom:fromWorld,gardenLightTo:toWorld,gardenLightA:light.a,gardenLightB:light.b,gardenLightRadius:light.radius,gardenDoor:doorWorld,gardenDoorA:light.doorPower});
 const original=shader.vertexShader;
 if(!original.includes("vRgba = rgba;")||!original.includes("float scale1 = min(maxPixelRadius, adjustedStdDev * sqrt(eigen1));"))throw Error("Unsupported Spark shader signature");
 shader.vertexShader=original.replace("uniform vec2 renderSize;","uniform vec3 gardenLightFrom,gardenLightTo,gardenDoor; uniform float gardenLightA,gardenLightB,gardenLightRadius,gardenDoorA; uniform float falloff;\nuniform vec2 renderSize;")
 .replace("vRgba = rgba;",`if(gardenLightA>0.0||gardenLightB>0.0||gardenDoorA>0.0){
 vec3 pa=center-gardenLightFrom,pb=center-gardenLightTo,pd=center-gardenDoor;
 float r2=max(.01,gardenLightRadius*gardenLightRadius);
 float fa=max(0.0,1.0-dot(pa,pa)/r2),fb=max(0.0,1.0-dot(pb,pb)/r2),fd=max(0.0,1.0-dot(pd,pd)/16.);
 float bounce=gardenLightA*fa*fa+gardenLightB*fb*fb+gardenDoorA*fd*fd;
 if(bounce>0.0)rgba.rgb+=(max(rgba.rgb,vec3(.12))*1.8+vec3(.035))*vec3(1.,.92,.78)*bounce;
 }vRgba = rgba;`)
 .replace("float scale1 = min(maxPixelRadius, adjustedStdDev * sqrt(eigen1));",`if(rgba.a<=1.0 && falloff==1.0 && minAlpha>0.0 && adjustedStdDev*sqrt(eigen1)<=maxPixelRadius){
 adjustedStdDev=min(adjustedStdDev,sqrt(max(0.0,-2.0*log(minAlpha/max(rgba.a,minAlpha)))));
 vSplatUv=position.xy*adjustedStdDev;
 }float scale1 = min(maxPixelRadius, adjustedStdDev * sqrt(eigen1));`);
 shader.forceSinglePass=true;shader.needsUpdate=true;shader.depthTest=true;
 const prior=spark.onBeforeRender;
 spark.onBeforeRender=function(...args:Parameters<typeof prior>){
   prior.call(this,...args);
   root.updateWorldMatrix(true,false);
   fromWorld.value.copy(light.from.value).applyMatrix4(root.matrixWorld);
   toWorld.value.copy(light.to.value).applyMatrix4(root.matrixWorld);
   doorWorld.value.copy(light.door.value).applyMatrix4(root.matrixWorld);
   if(!this.display.extSplats){fromWorld.value.sub(this.display.viewOrigin);toWorld.value.sub(this.display.viewOrigin);doorWorld.value.sub(this.display.viewOrigin);}
 };
 root.add(shell.scene,splat,avatar.root);
 let parent:THREE.Group|null=null,activeScene:THREE.Scene|null=null,lastTime=0,lastPose=-1,mix=1,sourcePower=0,targetPower=0,stencilState:boolean|null=null;
 const posePower=[.86,1,1.12,1.35,2.4,2.8],lightPoint=new THREE.Vector3();
 light.door.value.set(meta.entrance[0]+.3,meta.entrance[1]+1.2,meta.entrance[2]);
 function attach(scene:THREE.Scene,space:THREE.Group){
   if(parent===space&&activeScene===scene)return;
   space.add(root);scene.add(spark);parent=space;activeScene=scene;
   lastTime=0;stencilState=null;avatar.reset();lastPose=-1;
 }
 function setStencil(enabled:boolean){
   if(stencilState===enabled)return;stencilState=enabled;
   stencil(shellMaterial,enabled);stencil(shader,enabled);for(const mat of avatar.materials)stencil(mat,enabled);
 }
 function reset(){avatar.reset();lastTime=0;lastPose=-1;}
 function update(time:number,doorStrength:number){
   const dt=lastTime?Math.min(.10,Math.max(0,(time-lastTime)/1000)):0;lastTime=time;
   avatar.tick(dt);
   lightPoint.copy(avatar.root.position);lightPoint.y+=.62;
   const strength=meta.mrsha.lightEnabled?meta.mrsha.lightStrength*(posePower[avatar.frame]??1):0;
   if(lastPose<0){light.from.value.copy(lightPoint);light.to.value.copy(lightPoint);sourcePower=targetPower=strength;mix=1;lastPose=avatar.frame;}
   else if(lastPose!==avatar.frame){light.from.value.copy(light.to.value);light.to.value.copy(lightPoint);sourcePower=targetPower;targetPower=strength;mix=0;lastPose=avatar.frame;}
   mix=Math.min(1,mix+dt/.20);const t=mix*mix*(3-2*mix);
   light.a.value=sourcePower*(1-t);light.b.value=targetPower*t;
   light.doorPower.value=Math.max(0,Math.min(.35,doorStrength));
 }
 return {root,spark,splat,avatar,sourceEntrance:new THREE.Vector3(...meta.entrance),attach,setStencil,reset,update,
   get profile(){return {activeSplats:spark.activeSplats,sorting:spark.sorting,drawCalls:renderer.info.render.calls,frame:avatar.frame,depthWrite:shellMaterial.depthWrite,interiorSide:meta.interiorSide,pixelRatio:renderer.getPixelRatio()};}};
}
export type GaussianGarden=Awaited<ReturnType<typeof makeGaussianGarden>>;
