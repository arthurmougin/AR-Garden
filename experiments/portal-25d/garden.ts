import * as THREE from 'three';
import type {KTX2Loader} from 'three/addons/loaders/KTX2Loader.js';
export type GardenMode='hybrid'|'panorama'|'depth'|'shells'|'cards'|'multiview'|'door'|'empty';
export const asset=(name:string)=>new URL('assets/portal-25d/'+name,document.baseURI).href;
type Vec=[number,number,number];
type Metadata={anchor:Vec;entrance:Vec;nearTriangles:number;middleTriangles:number;resolution:number;depthSize:number};
type Layer={near:number;far:number;radius:number;file:string;maskFile:string;cardFile?:string};
type Extra={layers:Layer[];views:{file:string;anchor:Vec}[]};
async function json<T>(name:string):Promise<T>{const r=await fetch(asset(name));if(!r.ok)throw Error(name+' '+r.status);return r.json();}
const makeGeometry=async(name:string)=>{
 const response=await fetch(asset(name));if(!response.ok)throw Error(name+' '+response.status);
 const buffer=await response.arrayBuffer(),[vertices,indices]=new Uint32Array(buffer,0,2);
 if(vertices<3||indices<3||8+vertices*12+indices*4!==buffer.byteLength)throw Error('Malformed depth mesh');
 const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.BufferAttribute(new Float32Array(buffer,8,vertices*3),3));geo.setIndex(new THREE.BufferAttribute(new Uint32Array(buffer,8+vertices*12,indices),1));geo.computeBoundingSphere();return geo;
};
export async function makeGarden(loader:KTX2Loader, inset=.50, flowerRelief=true, grassRelief=true){
 const meta=await json<Metadata>('metadata.json'),anchor=new THREE.Vector3(...meta.anchor),entrance=new THREE.Vector3(...meta.entrance),world=new THREE.Group();
 entrance.x+=inset;
 const uniforms={time:{value:0},wind:{value:1},eye:{value:new THREE.Vector3()},lightA:{value:new THREE.Vector3(10000,0,0)},lightB:{value:new THREE.Vector3(10000,0,0)},powerA:{value:0},powerB:{value:0},doorPower:{value:0}};
 const textures=new Map<string,Promise<THREE.Texture>>();
 const tex=(name:string)=>{if(!textures.has(name))textures.set(name,loader.loadAsync(asset(name)).then(t=>{t.colorSpace=THREE.SRGBColorSpace;t.minFilter=THREE.LinearMipmapLinearFilter;t.magFilter=THREE.LinearFilter;t.wrapS=t.wrapT=THREE.ClampToEdgeWrapping;return t;}));return textures.get(name)!;};
 // The approved hybrid must not load the legacy comparison textures.
 let mask:THREE.Texture|null=null,flowerPatch:THREE.Texture|null=null,flowerUV=new THREE.Vector4();
 const needsGroundMap=entrance.x<anchor.x+.13;
 const groundMap=needsGroundMap?await tex('ground-hq.ktx2'):null;
 let legacyReady:Promise<void>|null=null;
 function loadLegacy(){
   return legacyReady??=(async()=>{
     mask=await tex('grassMask.ktx2');
     if(flowerRelief){
       const meta=await json<{uv:[number,number,number,number]}>('flower-relief.json');
       flowerPatch=await tex('flower-relief.ktx2');flowerUV=new THREE.Vector4(...meta.uv);
     }
   })();
 }
 const materials:THREE.ShaderMaterial[]=[];
 const vs='varying vec3 vSource;void main(){vSource=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}';
 function material(texture:THREE.Texture,options:{grassOverride?:THREE.Texture;flowerOverride?:{texture:THREE.Texture;uv:THREE.Vector4};crop?:THREE.Vector4;grassOnly?:boolean;objectMask?:THREE.Texture;cleanBase?:boolean;flowerOnly?:boolean;ground?:boolean;approximate?:boolean;alpha?:boolean;ownership?:THREE.Texture;motion?:boolean;nearLight?:boolean;multiview?:{left:THREE.Texture;right:THREE.Texture;leftAnchor:THREE.Vector3;rightAnchor:THREE.Vector3}}={}){
   const {crop,grassOnly=false,objectMask,cleanBase=false,flowerOnly=false,alpha=false,motion=false,nearLight=false,multiview,ownership,ground=false,approximate=false}=options;
   const localGrass=options.grassOverride??mask,localFlower=options.flowerOverride?.texture??flowerPatch,localFlowerUV=options.flowerOverride?.uv??flowerUV;
   const mat=new THREE.ShaderMaterial({side:THREE.DoubleSide,depthWrite:!approximate,depthTest:true,toneMapped:false,
    stencilWrite:true,stencilRef:1,stencilFunc:THREE.EqualStencilFunc,stencilFail:THREE.KeepStencilOp,stencilZFail:THREE.KeepStencilOp,stencilZPass:THREE.KeepStencilOp,
    uniforms:{tex:{value:texture},grass:{value:localGrass},groundMap:{value:groundMap??localGrass},anchor:{value:anchor},entrance:{value:entrance},...uniforms,
      ...(ownership?{ownership:{value:ownership}}:{}),
      ...(localFlower&&!cleanBase&&!objectMask?{flowerPatch:{value:localFlower},flowerUV:{value:localFlowerUV}}:{}),
      ...(objectMask?{objectMask:{value:objectMask}}:{}),
      ...(crop?{cropUV:{value:crop}}:{}),
      ...(multiview?{left:{value:multiview.left},right:{value:multiview.right},anchorL:{value:multiview.leftAnchor},anchorR:{value:multiview.rightAnchor}}:{})},
    vertexShader:vs,fragmentShader:`varying vec3 vSource;
uniform sampler2D tex,grass,groundMap;
${localFlower&&!cleanBase&&!objectMask?'uniform sampler2D flowerPatch;uniform vec4 flowerUV;':''}
${objectMask?'uniform sampler2D objectMask;':''}
${crop?'uniform vec4 cropUV;':''}
${ownership?'uniform sampler2D ownership;':''}
uniform vec3 anchor,entrance,eye,lightA,lightB;uniform float time,wind,powerA,powerB,doorPower;
${multiview?'uniform sampler2D left,right;uniform vec3 anchorL,anchorR;':''}
vec2 project(vec3 p,vec3 a){vec3 d=normalize(p-a);return vec2(atan(d.z,d.x)/3.14159265359+.5,0.5-asin(clamp(d.y,-1.,1.))/3.14159265359);}
void main(){
 if(vSource.x<entrance.x+.005)discard;
 vec3 d=normalize(vSource-anchor);${ground?'':'if(d.x<-.001)discard;'}
 vec2 uv=project(vSource,anchor);
 ${ownership?'if(texture2D(ownership,uv).r<.37)discard;':''}
 ${objectMask?'if(texture2D(objectMask,uv).a<.16)discard;':''}
 ${grassOnly?'if(texture2D(grass,uv).r<.25)discard;':''}
 ${motion?`float m=texture2D(grass,uv).r*wind;float wave=sin(vSource.x*.28+vSource.z*.46-time*1.65)+.35*sin(vSource.z*.82-time*2.08);vec2 shift=vec2(wave*.00045,cos(vSource.x*.21-time*1.3)*.0002)*m; uv+=shift;`:'float m=0.;float wave=0.;'}
 ${crop?'vec2 sampleUV=(uv-cropUV.xy)/(cropUV.zw-cropUV.xy);':'vec2 sampleUV=uv;'}
 vec4 col=texture2D(tex,sampleUV);
 ${multiview?`float offset=clamp((eye.z-anchor.z)/.65,-1.,1.);float blend=abs(offset);blend=blend*blend*(3.-2.*blend);vec3 normal=normalize(cross(dFdx(vSource),dFdy(vSource)));blend*=1.-smoothstep(.35,.85,abs(normal.y));vec4 alternate=offset<0.?texture2D(left,project(vSource,anchorL)):texture2D(right,project(vSource,anchorR));col=mix(col,alternate,blend);`:''}
 ${localFlower&&!cleanBase&&!objectMask?`vec2 fq=(uv-flowerUV.xy)/(flowerUV.zw-flowerUV.xy);
 if(all(greaterThanEqual(fq,vec2(0.)))&&all(lessThanEqual(fq,vec2(1.)))){
   vec4 fp=texture2D(flowerPatch,fq);
   ${flowerOnly?'if(fp.a<.16)discard;':'float edge=min(min(fq.x,1.-fq.x),min(fq.y,1.-fq.y));col.rgb=mix(col.rgb,fp.rgb,smoothstep(0.,.025,edge));'}
 }${flowerOnly?'else discard;':''}`:''}
 ${alpha?'if(col.a<.32)discard;':''}
 ${ground&&needsGroundMap?`vec2 groundUV=vec2((vSource.x+59.7)/8.,(vSource.z+4.)/8.);float blendGround=(1.-smoothstep(anchor.x-.04,anchor.x+.13,vSource.x))*(1.-smoothstep(3.5,4.,abs(vSource.z)));col.rgb=mix(col.rgb,texture2D(groundMap,clamp(groundUV,0.,1.)).rgb,blendGround);`:''}
 col.rgb*=1.+m*.055*wave;
 ${nearLight?`float fall=max(0.,1.-length(vSource-entrance)/3.2);float a=max(0.,1.-length(vSource-lightA)/5.);float b=max(0.,1.-length(vSource-lightB)/5.);col.rgb+=(col.rgb*.85+vec3(.025))*vec3(1.,.88,.65)*(fall*fall*doorPower+a*a*powerA+b*b*powerB);`:''}
 gl_FragColor=vec4(col.rgb,1.);
 #include <colorspace_fragment>
 }`});
   materials.push(mat);return mat;
 }
 function sphere(radius:number,mat:THREE.Material,order:number){
   const geo=new THREE.SphereGeometry(radius,40,20);geo.translate(...anchor.toArray());const mesh=new THREE.Mesh(geo,mat);mesh.renderOrder=order;return mesh;
 }
 let fallback:THREE.Mesh|null=null;
 const loaded=new Map<GardenMode,Promise<THREE.Group>>();
 const group=new THREE.Group();world.add(group);let visible:THREE.Group|null=null;
 const baseGeo=new Map<string,Promise<THREE.BufferGeometry>>();
 const geometry=(n:string)=>{if(!baseGeo.has(n))baseGeo.set(n,makeGeometry(n));return baseGeo.get(n)!;};
 const populate=async(mode:GardenMode)=>{
   const root=new THREE.Group();
   if(mode==='door'||mode==='empty')return root;
   if(mode==='hybrid'){
     // Clean foundation belongs to the exact reference terrain and dome, not to the card cloud.
     const [foundation,appearance,hybrid,terrainGeo,domeGeo,objectGeo,finalGrass,finalFlower,finalFlowerMeta]=await Promise.all([
       tex('hybrid-foundation.ktx2'),tex('hybrid-appearance.ktx2'),json<{appearanceUV:[number,number,number,number]}>('hybrid.json'),geometry('hybrid-terrain.bin'),geometry('hybrid-dome.bin'),geometry('hybrid-objects.bin'),tex('hybrid-final-grass-mask.ktx2'),flowerRelief?tex('hybrid-final-flower-relief.ktx2'):null,flowerRelief?json<{uv:[number,number,number,number]}>('hybrid-final-flower-relief.json'):null
     ]);
     const crop=new THREE.Vector4(...hybrid.appearanceUV);
     root.add(sphere(135,material(foundation,{cleanBase:true,grassOverride:finalGrass}),-80));
     const domeMesh=new THREE.Mesh(domeGeo,material(foundation,{cleanBase:true,grassOverride:finalGrass}));domeMesh.renderOrder=-75;root.add(domeMesh);
     const groundMesh=new THREE.Mesh(terrainGeo,material(foundation,{cleanBase:true,motion:true,nearLight:true,ground:true,grassOverride:finalGrass}));groundMesh.renderOrder=-65;root.add(groundMesh);
     if(grassRelief){
       const grassMesh=new THREE.Mesh(await geometry('hybrid-grass.bin'),material(foundation,{cleanBase:true,motion:true,nearLight:true,grassOnly:true,grassOverride:finalGrass}));grassMesh.renderOrder=-56;root.add(grassMesh);
     }
     const objects=new THREE.Mesh(objectGeo,material(appearance,{crop,objectMask:foundation,nearLight:true,grassOverride:finalGrass}));objects.renderOrder=-49;root.add(objects);
     if(finalFlower&&finalFlowerMeta){
       const flowers=new THREE.Mesh(await geometry('hybrid-final-flower-relief.bin'),material(appearance,{crop,flowerOnly:true,nearLight:true,grassOverride:finalGrass,flowerOverride:{texture:finalFlower,uv:new THREE.Vector4(...finalFlowerMeta.uv)}}));flowers.renderOrder=-43;root.add(flowers);
     }
     return root;
   }
   await loadLegacy();
   const full=await tex('full-hq.ktx2');
   if(!fallback){fallback=sphere(135,material(full,{motion:true}),-80);fallback.visible=false;world.add(fallback);}
   const floorMat=material(full,{motion:true,nearLight:true,ground:true});
   const floor=new THREE.Mesh(await geometry('ground-near-hq.bin'),floorMat);floor.renderOrder=-55;root.add(floor);
   const farFloorMat=material(full,{motion:true,nearLight:true,ground:true});
   const farFloor=new THREE.Mesh(await geometry('ground-occlusion-hq.bin'),farFloorMat);farFloor.renderOrder=-75;root.add(farFloor);
   if(flowerPatch){
     const flowers=new THREE.Mesh(await geometry('flower-relief.bin'),material(full,{flowerOnly:true,nearLight:true}));
     flowers.renderOrder=-43;root.add(flowers);
   }
   if(mode==='panorama')return root;
   const nearGeo=await geometry('near.bin');let nearMat=material(full,{motion:true,nearLight:true});
   let midMaterial:THREE.ShaderMaterial|null=null;
   if(mode==='multiview'){
     const extras=await json<Extra>('extras.json'),[left,right]=extras.views;
     const [lt,rt]=await Promise.all([tex('view-left-hq.ktx2'),tex('view-right-hq.ktx2')]);
     const mv={left:lt,right:rt,leftAnchor:new THREE.Vector3(...left.anchor),rightAnchor:new THREE.Vector3(...right.anchor)};
     nearMat=material(full,{motion:true,nearLight:true,multiview:mv});
     midMaterial=material(full,{nearLight:true,multiview:mv});
     // Keep the continuous ground and its path on a single central projection.
   }
   const near=new THREE.Mesh(nearGeo,nearMat);near.renderOrder=-50;root.add(near);
   // Continuous first 32 metres rather than slicing the path across spheres.
   const mid=new THREE.Mesh(await geometry('middle.bin'),midMaterial??material(full,{motion:true,nearLight:true}));mid.renderOrder=-60;root.add(mid);
   if(mode==='shells'||mode==='cards'){
     const extra=await json<Extra>('extras-hq.json');
     // Approximate layers represent only distant objects, not the physical ground.
     // They paint color without writing a false occlusion depth for Mrsha.
     const layers=extra.layers.filter(l=>l.near>=12);
     const maps=await Promise.all(layers.map(l=>tex(l.maskFile)));
     for(let i=layers.length-1;i>=0;i--){
       const l=layers[i],mat=material(full,{ownership:maps[i],motion:true,nearLight:true,approximate:true});
       if(mode==='shells'){root.add(sphere(l.radius,mat,-70-i));}
       else if(l.cardFile){const mesh=new THREE.Mesh(await geometry(l.cardFile),mat);mesh.renderOrder=-70-i;root.add(mesh);}
     }
   }
   return root;
 };
 let version=0;
 async function choose(mode:GardenMode){const serial=++version;
   if(!loaded.has(mode))loaded.set(mode,populate(mode).catch(e=>{loaded.delete(mode);throw e;}));
   const next=await loaded.get(mode)!;if(serial!==version)return;
   if(visible)group.remove(visible);group.add(next);visible=next;
   if(fallback)fallback.visible=mode!=='door'&&mode!=='empty'&&mode!=='hybrid';
 }
 function setFrame(t:number,wind:boolean,eye:THREE.Vector3){uniforms.time.value=t;uniforms.wind.value=wind?1:0;uniforms.eye.value.copy(eye);}
 function setLight(a:THREE.Vector3,b:THREE.Vector3,pa:number,pb:number,doorPower:number){uniforms.lightA.value.copy(a);uniforms.lightB.value.copy(b);uniforms.powerA.value=pa;uniforms.powerB.value=pb;uniforms.doorPower.value=doorPower;}
 return {world,meta,entrance,anchor,choose,setFrame,setLight};
}

