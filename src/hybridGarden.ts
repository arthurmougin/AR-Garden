import * as THREE from "three";
import type {KTX2Loader} from "three/addons/loaders/KTX2Loader.js";
import {P,getBuffer,getJSON,type Bundle} from "./finalAssets";
type Vec=[number,number,number];
type Metadata={anchor:Vec;entrance:Vec};
type UV=[number,number,number,number];
export async function makeHybridGarden(loader:KTX2Loader,bundle:Bundle){
 const meta=getJSON<Metadata>(bundle,P+"metadata.json");
 const anchor=new THREE.Vector3(...meta.anchor),entrance=new THREE.Vector3(...meta.entrance);entrance.x+=.50;
 const world=new THREE.Group();world.name="Approved hybrid garden";
 const materials:THREE.ShaderMaterial[]=[];
 const uniforms={
  time:{value:0},wind:{value:1},anchor:{value:anchor},entrance:{value:entrance},
  lightA:{value:new THREE.Vector3(10000,0,0)},lightB:{value:new THREE.Vector3(10000,0,0)},
  powerA:{value:0},powerB:{value:0},lightRadius:{value:5},
  doorPower:{value:0},doorTint:{value:new THREE.Color(1,.88,.65)},doorDirection:{value:new THREE.Vector3(-1,0,0)},doorDirect:{value:0},
 };
 function tex(name:string){return new Promise<THREE.Texture>((resolve,reject)=>{
  loader.parse(getBuffer(bundle,P+name),t=>{t.colorSpace=THREE.SRGBColorSpace;t.minFilter=THREE.LinearMipmapLinearFilter;t.magFilter=THREE.LinearFilter;t.wrapS=t.wrapT=THREE.ClampToEdgeWrapping;resolve(t);},reject);
 });}
 function geometry(name:string){
  const b=getBuffer(bundle,P+name),[vertices,indices]=new Uint32Array(b,0,2);
  if(vertices<3||indices<3||8+vertices*12+indices*4!==b.byteLength)throw Error("Malformed hybrid geometry "+name);
  const geo=new THREE.BufferGeometry();geo.setAttribute("position",new THREE.BufferAttribute(new Float32Array(b,8,vertices*3),3));geo.setIndex(new THREE.BufferAttribute(new Uint32Array(b,8+vertices*12,indices),1));geo.computeBoundingSphere();return geo;
 }
 const [foundation,appearance,mask,flowerMask]=await Promise.all([tex("hybrid-foundation.ktx2"),tex("hybrid-appearance.ktx2"),tex("hybrid-final-grass-mask.ktx2"),tex("hybrid-final-flower-relief.ktx2")]);
 const crop=new THREE.Vector4(...getJSON<{appearanceUV:UV}>(bundle,P+"hybrid.json").appearanceUV);
 const flowerUV=new THREE.Vector4(...getJSON<{uv:UV}>(bundle,P+"hybrid-final-flower-relief.json").uv);
 const vertex=(nearLight:boolean)=>`varying vec3 vSource;
 ${nearLight?`varying float vDoorSpill;
 uniform vec3 entrance,doorDirection;
 uniform float doorDirect,doorPower;`:''}
 void main(){
  vSource=position;
  ${nearLight?`vDoorSpill=0.;
  float dx=position.x-entrance.x;
  if(dx>=0. && dx<3.2 && doorPower>0.){
    float h=position.y-entrance.y,side=position.z-entrance.z;
    float fall=1.-dx/3.2;
    float ambient=(1.-smoothstep(.45+dx*.17,.65+dx*.44,abs(side)))*
      (1.-smoothstep(2.+dx*.14,2.4+dx*.35,h));
    float spill=ambient;
    if(doorDirect>0.){
      float slope=dx/max(.18,-doorDirection.x);
      float ps=side+slope*doorDirection.z,ph=h+slope*doorDirection.y;
      float blur=.12+dx*.12;
      float directional=(1.-smoothstep(.45,.45+blur,abs(ps)))*
        smoothstep(-blur,0.,ph)*(1.-smoothstep(2.,2.+blur,ph));
      spill=mix(ambient,directional,doorDirect);
    }
    vDoorSpill=fall*fall*spill;
  }`:''}
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
 }`;
 function material(texture:THREE.Texture,options:{crop?:boolean;grassOnly?:boolean;objectMask?:boolean;flowerOnly?:boolean;ground?:boolean;motion?:boolean;nearLight?:boolean}={}){
  const {crop:cropped=false,grassOnly=false,objectMask=false,flowerOnly=false,ground=false,motion=false,nearLight=false}=options;
  const mat=new THREE.ShaderMaterial({side:THREE.DoubleSide,depthWrite:true,depthTest:true,toneMapped:false,
   stencilWrite:true,stencilRef:1,stencilFunc:THREE.EqualStencilFunc,stencilFail:THREE.KeepStencilOp,stencilZFail:THREE.KeepStencilOp,stencilZPass:THREE.KeepStencilOp,
   uniforms:{tex:{value:texture},grass:{value:mask},...uniforms,...(cropped?{cropUV:{value:crop}}:{}),...(objectMask?{objectMask:{value:foundation}}:{}),...(flowerOnly?{flowerPatch:{value:flowerMask},flowerUV:{value:flowerUV}}:{})},
   vertexShader:vertex(nearLight),fragmentShader:`varying vec3 vSource;
uniform sampler2D tex,grass;
${objectMask?'uniform sampler2D objectMask;':''}
${cropped?'uniform vec4 cropUV;':''}
${flowerOnly?'uniform sampler2D flowerPatch;uniform vec4 flowerUV;':''}
uniform vec3 anchor,entrance,lightA,lightB,doorTint,doorDirection;
uniform float time,wind,powerA,powerB,lightRadius,doorPower,doorDirect;
${nearLight?`varying float vDoorSpill;
float localLight(vec3 center,float power){
 if(power<=0.)return 0.;
 vec3 delta=vSource-center;
 float r2=lightRadius*lightRadius,d2=dot(delta,delta);
 if(d2>=r2)return 0.;
 float fall=1.-sqrt(d2/r2);
 return fall*fall*power;
}`:''}
vec2 projectDirection(vec3 d){return vec2(atan(d.z,d.x)/3.14159265359+.5,0.5-asin(clamp(d.y,-1.,1.))/3.14159265359);}
void main(){
 if(vSource.x<entrance.x+.005)discard;
 vec3 d=normalize(vSource-anchor);${ground?'':'if(d.x<-.001)discard;'}
 vec2 uv=projectDirection(d);
 ${objectMask?'if(texture2D(objectMask,uv).a<.16)discard;':''}
 ${grassOnly||motion?'float grassMask=texture2D(grass,uv).r;':''}
 ${grassOnly?'if(grassMask<.25)discard;':''}
 ${motion?`float m=grassMask*wind;float wave=0.;
 if(m>0.001){wave=sin(vSource.x*.28+vSource.z*.46-time*1.65)+.35*sin(vSource.z*.82-time*2.08);vec2 shift=vec2(wave*.00045,cos(vSource.x*.21-time*1.3)*.0002)*m;uv+=shift;}`:'float m=0.;float wave=0.;'}
 ${cropped?'vec2 sampleUV=(uv-cropUV.xy)/(cropUV.zw-cropUV.xy);':'vec2 sampleUV=uv;'}
 vec4 col=texture2D(tex,sampleUV);
 ${flowerOnly?`vec2 fq=(uv-flowerUV.xy)/(flowerUV.zw-flowerUV.xy);
 if(any(lessThan(fq,vec2(0.)))||any(greaterThan(fq,vec2(1.)))||texture2D(flowerPatch,fq).a<.16)discard;`:''}
 col.rgb*=1.+m*.055*wave;
 ${nearLight?`
 // The directional entrance footprint is interpolated per vertex. Mrsha's
 // light is evaluated only within each 5 m sphere, on affected fragments.
 float mrsha=localLight(lightA,powerA)+localLight(lightB,powerB);
 col.rgb+=(col.rgb*.85+vec3(.025))*(doorTint*doorPower*vDoorSpill+vec3(1.,.88,.65)*mrsha);`:''}
 gl_FragColor=vec4(col.rgb,1.);
 #include <colorspace_fragment>
 }`});
  materials.push(mat);return mat;
 }
 const backdrop=new THREE.SphereGeometry(135,40,20);backdrop.translate(...anchor.toArray());
 const ordered:{mesh:THREE.Mesh;legacy:number;front:number}[]=[];
 function add(geo:THREE.BufferGeometry,mat:THREE.Material,legacy:number,front:number){const mesh=new THREE.Mesh(geo,mat);mesh.renderOrder=legacy;world.add(mesh);ordered.push({mesh,legacy,front});}
 add(backdrop,material(foundation),-80,-50);
 add(geometry("hybrid-dome.bin"),material(foundation),-75,-60);
 add(geometry("hybrid-terrain.bin"),material(foundation,{motion:true,nearLight:true,ground:true}),-65,-70);
 add(geometry("hybrid-grass.bin"),material(foundation,{motion:true,nearLight:true,grassOnly:true}),-56,-90);
 add(geometry("hybrid-objects.bin"),material(appearance,{crop:true,objectMask:true,nearLight:true}),-49,-80);
 add(geometry("hybrid-final-flower-relief.bin"),material(appearance,{crop:true,flowerOnly:true,nearLight:true}),-43,-85);
 // Front-to-back saves fragment work where solid near geometry hides the dome.
 // Keep a legacy order for controlled visual/performance comparisons.
 function setFrontOrder(front:boolean){for(const item of ordered)item.mesh.renderOrder=front?item.front:item.legacy;}
 let stencilEnabled=true;
 function setStencil(enabled:boolean){if(stencilEnabled===enabled)return;stencilEnabled=enabled;for(const m of materials)m.stencilWrite=enabled;}
 function setFrame(t:number,wind:boolean){uniforms.time.value=t;uniforms.wind.value=wind?1:0;}
 function setMrsha(a:THREE.Vector3,b:THREE.Vector3,pa:number,pb:number){
  uniforms.lightA.value.copy(a);uniforms.lightB.value.copy(b);uniforms.powerA.value=pa;uniforms.powerB.value=pb;
 }
 function setDoorLight(power:number,color:THREE.Color,sourceDirection:THREE.Vector3,direct:number){
  uniforms.doorPower.value=power;uniforms.doorTint.value.copy(color);uniforms.doorDirection.value.copy(sourceDirection);uniforms.doorDirect.value=direct;
 }
 return {world,anchor,entrance,materials,setStencil,setFrame,setMrsha,setDoorLight,setFrontOrder,uniforms};
}
export type HybridGarden=Awaited<ReturnType<typeof makeHybridGarden>>;
