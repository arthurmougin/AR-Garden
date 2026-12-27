import * as THREE from 'three';
// Capture offline only. Full-quality source, MSAA on the cube faces, opaque RGB output.
export async function bakePortalHQ(b, opts={}){
 const {renderer,scene,dome,sky,artwork,meshes}=b;
 const anchor=new THREE.Vector3(-59.25,b.getFloor()+1.65,0),entrance=new THREE.Vector3(-59.5,b.getFloor(),0);
 const oldSize=renderer.getSize(new THREE.Vector2()),oldRatio=renderer.getPixelRatio(),oldTarget=renderer.getRenderTarget(),oldColor=renderer.getClearColor(new THREE.Color()),oldAlpha=renderer.getClearAlpha(),oldAuto=renderer.autoClear,oldBg=scene.background;
 const screen=new THREE.Scene(),ortho=new THREE.OrthographicCamera(-1,1,1,-1,.1,10);ortho.position.z=1;
 const quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2));quad.frustumCulled=false;screen.add(quad);
 const vs='varying vec2 vUV;void main(){vUV=uv;gl_Position=vec4(position.xy,0.,1.);}';
 const mat=new THREE.ShaderMaterial({depthWrite:false,depthTest:false,uniforms:{f0:{value:null},f1:{value:null},f2:{value:null},f3:{value:null},f4:{value:null},maskOnly:{value:0}},vertexShader:vs,fragmentShader:`varying vec2 vUV;uniform sampler2D f0,f1,f2,f3,f4;uniform float maskOnly;
 void main(){
  float lon=(vUV.x-.5)*3.14159265359,lat=(vUV.y-.5)*3.14159265359;
  vec3 d=vec3(cos(lat)*cos(lon),sin(lat),cos(lat)*sin(lon)),a=abs(d);
  vec4 c;
  if(d.x>=a.y&&d.x>=a.z)c=texture2D(f0,vec2(d.z,d.y)/d.x*.5+.5);
  else if(a.z>=a.y){if(d.z>0.)c=texture2D(f1,vec2(-d.x,d.y)/d.z*.5+.5);else c=texture2D(f2,vec2(d.x,d.y)/(-d.z)*.5+.5);}
  else if(d.y>0.)c=texture2D(f3,vec2(-d.z,d.x)/d.y*.5+.5);
  else c=texture2D(f4,vec2(-d.z,-d.x)/(-d.y)*.5+.5);
  if(maskOnly>.5){gl_FragColor=vec4(vec3(c.a),1.);return;}
  gl_FragColor=vec4(c.rgb,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
 }`});
 const copy=new THREE.ShaderMaterial({depthWrite:false,depthTest:false,toneMapped:false,uniforms:{src:{value:null}},vertexShader:vs,fragmentShader:'varying vec2 vUV;uniform sampler2D src;void main(){gl_FragColor=texture2D(src,vUV);}'});
 const gl=renderer.getContext();
 const cubeSize=opts.cubeSize??3072,msaa=Math.min(4,gl.getParameter(gl.MAX_SAMPLES)||0);
 function pano(pos,size,face,samples){
  // Three's cubemap framebuffer does not support MSAA resolve. Reuse a 2D MSAA
  // target and copy each resolved face into a single-sample color texture.
  const source=new THREE.WebGLRenderTarget(face,face,{type:THREE.HalfFloatType,generateMipmaps:false,minFilter:THREE.LinearFilter,samples});
  const targets=[],dirs=[[1,0,0],[0,0,1],[0,0,-1],[0,1,0],[0,-1,0]];
  try{
   for(let i=0;i<dirs.length;i++){
    const d=dirs[i],cam=new THREE.PerspectiveCamera(90,1,.04,270);cam.position.copy(pos);
    if(d[1])cam.up.set(d[1],0,0);cam.lookAt(pos.clone().add(new THREE.Vector3(...d)));cam.updateMatrixWorld(true);
    renderer.setRenderTarget(source);renderer.clear();renderer.render(scene,cam);
    const t=new THREE.WebGLRenderTarget(face,face,{type:THREE.HalfFloatType,depthBuffer:false,minFilter:THREE.LinearFilter,generateMipmaps:false});
    quad.material=copy;copy.uniforms.src.value=source.texture;renderer.setRenderTarget(t);renderer.render(screen,ortho);targets.push(t);mat.uniforms['f'+i].value=t.texture;
   }
   quad.material=mat;renderer.setRenderTarget(null);renderer.setPixelRatio(1);renderer.setSize(size,size,false);if(gl.drawingBufferWidth!==size||gl.drawingBufferHeight!==size)throw Error('Capture canvas clamped to '+gl.drawingBufferWidth+'x'+gl.drawingBufferHeight);renderer.render(screen,ortho);
   return renderer.domElement.toDataURL('image/png').split(',')[1];
  }finally{renderer.setRenderTarget(null);source.dispose();targets.forEach(t=>t.dispose());}
 }
 // Encode a compact indexed grid. The physically continuous terrain is sampled
 // from the original terrain and sits below the authored ground / Mrsha roots.
 const encode=(buf)=>{const a=new Uint8Array(buf);let s='';for(let i=0;i<a.length;i+=32768)s+=String.fromCharCode(...a.subarray(i,i+32768));return btoa(s);};
 function pack(pos,idx){const p=new Float32Array(pos),i=new Uint32Array(idx),buf=new ArrayBuffer(8+p.byteLength+i.byteLength);new Uint32Array(buf,0,2).set([p.length/3,i.length]);new Float32Array(buf,8,p.length).set(p);new Uint32Array(buf,8+p.byteLength,i.length).set(i);return {buffer:encode(buf),triangles:i.length/3};}
 function grid(x0,x1,z0,z1,step,bias=0,threshold=false){
  const nx=Math.ceil((x1-x0)/step),nz=Math.ceil((z1-z0)/step),pos=[],idx=[],lookup=new Int32Array((nx+1)*(nz+1)).fill(-1);
  for(let i=0;i<=nx;i++)for(let j=0;j<=nz;j++){
   const x=x0+(x1-x0)*i/nx,z=z0+(z1-z0)*j/nz;
   let s=b.surface.sample(x,z);
   // The edge of the source disk lies a few cm behind the frame. Bridge only the real aperture.
   if(threshold&&Math.abs(z)<.8&&x<entrance.x+.2&&!s)s=b.surface.sample(entrance.x+.25,z)??{y:entrance.y};
   if(!s||(!threshold&&x*x+z*z>59.57*59.57))continue;
   let y=s.y-bias;
   if(threshold&&x<entrance.x+.65&&Math.abs(z)<.85){const t=THREE.MathUtils.smoothstep(x,entrance.x+.04,entrance.x+.65);y=THREE.MathUtils.lerp(entrance.y-.006,y,t);}
   lookup[i*(nz+1)+j]=pos.length/3;pos.push(x,y,z);
  }
  for(let i=0;i<nx;i++)for(let j=0;j<nz;j++){
   const a=lookup[i*(nz+1)+j],c=lookup[i*(nz+1)+j+1],b=lookup[(i+1)*(nz+1)+j],d=lookup[(i+1)*(nz+1)+j+1];
   if(a>=0&&b>=0&&c>=0)idx.push(a,b,c);if(b>=0&&d>=0&&c>=0)idx.push(b,d,c);
  }
  return pack(pos,idx);
 }
 function groundTexture(){
  const bounds=[-59.7,-51.7,-4,4],cx=(bounds[0]+bounds[1])*.5,cz=0,side=2048;
  const camera=new THREE.OrthographicCamera(-4,4,4,-4,.04,100);camera.position.set(cx,12,cz);camera.up.set(0,0,-1);camera.lookAt(cx,entrance.y,cz);camera.updateMatrixWorld(true);
  const states=new Map(),keep=new Set([meshes.terrain,meshes.path,meshes.dry,meshes.pond]);
  for(const o of scene.children){states.set(o,o.visible);if(!o.isLight&&!keep.has(o))o.visible=false;}
  // All source terrain children must remain; scene roots may be grouped.
  for(const o of keep){let t=o;while(t&&t!==scene){if(!states.has(t))states.set(t,t.visible);t.visible=true;t=t.parent;}}
  const rt=new THREE.WebGLRenderTarget(side,side,{type:THREE.UnsignedByteType,samples:msaa,depthBuffer:true});
  rt.texture.colorSpace=THREE.SRGBColorSpace;
  try{
   renderer.setRenderTarget(rt);renderer.setClearColor(0x5d5135,1);renderer.clear();renderer.render(scene,camera);
   const p=new Uint8Array(side*side*4);renderer.readRenderTargetPixels(rt,0,0,side,side,p);const c=document.createElement('canvas');c.width=c.height=side;const ctx=c.getContext('2d');const data=ctx.createImageData(side,side);
   for(let y=0;y<side;y++)data.data.set(p.subarray((side-1-y)*side*4,(side-y)*side*4),y*side*4);for(let i=3;i<data.data.length;i+=4)data.data[i]=255;ctx.putImageData(data,0,0);
   return {png:c.toDataURL('image/png').split(',')[1],bounds};
  }finally{states.forEach((v,o)=>o.visible=v);renderer.setClearColor(oldColor,oldAlpha);rt.dispose();renderer.setRenderTarget(null);}
 }
 try{
  renderer.autoClear=true;renderer.setPixelRatio(1);scene.updateMatrixWorld(true);
  console.log('PORTAL HQ capture',cubeSize,msaa,gl.getParameter(gl.MAX_CUBE_MAP_TEXTURE_SIZE));
  if(opts.diagnostic){return {png:pano(anchor,2048,1024,msaa),msaa};}
  if(opts.colorOnly)return {png:pano(anchor,5120,3072,msaa),msaa};
  if(opts.grassDetail){
   const grass=b.getGrass()?.root,grassMeshes=new Set(),grassMats=new Set(),matState=new Map(),orders=new Map();
   grass?.traverse(o=>{if(o.isMesh){grassMeshes.add(o);for(const m of (Array.isArray(o.material)?o.material:[o.material]))grassMats.add(m);}});
   if(!grassMeshes.size)throw Error('No grass for mask');
   try{
    scene.background=null;renderer.setClearColor(0,0);
    scene.traverse(o=>{if(!o.isMesh)return;orders.set(o,o.renderOrder);o.renderOrder=grassMeshes.has(o)?10000:-10000;for(const m of (Array.isArray(o.material)?o.material:[o.material])){if(!matState.has(m))matState.set(m,m.colorWrite);m.colorWrite=grassMats.has(m);}});
    mat.uniforms.maskOnly.value=1;return {mask:pano(anchor,2048,1536,msaa),msaa};
   }finally{orders.forEach((v,o)=>o.renderOrder=v);matState.forEach((v,m)=>m.colorWrite=v);mat.uniforms.maskOnly.value=0;scene.background=oldBg;renderer.setClearColor(oldColor,oldAlpha);}
  }
  if(opts.hybridDetail){
   const flowerMeshes=new Set(),props=new Set(),all=new Map(),orders=new Map(),matState=new Map();
   const visible=o=>{for(let p=o;p&&p!==scene;p=p.parent)if(!p.visible)return false;return true;};
   for(const root of [b.artwork.flowerRoot,b.legacyFlowers])root?.traverse(o=>{if(o.isMesh&&visible(o))flowerMeshes.add(o);});
   b.artwork.root.traverse(o=>{if(o.isMesh&&visible(o)&&!flowerMeshes.has(o)&&!/^ivy/i.test(o.name))props.add(o);});
   for(const root of [b.paintedProps,b.legacyProps])root?.traverse(o=>{if(o.isMesh&&visible(o))props.add(o);});
   if(!props.size||!flowerMeshes.size)throw Error('Missing authored object layers');
   // Export the exact already-sculpted reference mesh, including pond/dry surface overlays.
   function meshPacket(meshList){
    const ps=[],is=[],v=new THREE.Vector3();
    for(const o of meshList){
     o.updateMatrixWorld(true);const g=o.geometry,attr=g.attributes.position,base=ps.length/3,ix=g.index;
     for(let i=0;i<attr.count;i++){v.fromBufferAttribute(attr,i).applyMatrix4(o.matrixWorld);ps.push(v.x,v.y,v.z);}
     for(let i=0;i<(ix?.count??attr.count);i++)is.push(base+(ix?ix.getX(i):i));
    }return pack(ps,is);
   }
   const terrainMeshes=[b.meshes.terrain,b.meshes.dry,b.meshes.pond].filter(o=>o?.isMesh&&visible(o));
   const terrain=meshPacket(terrainMeshes);
   const domeMeshes=[];dome.traverse(o=>{if(o.isMesh&&visible(o))domeMeshes.push(o);});
   const shell=domeMeshes[0];if(!shell)throw Error('Dome shell not available');
   const domePacket=meshPacket([shell]);
   let foundation,mask;
   const hidden=[...props,...flowerMeshes];
   try{
    hidden.forEach(o=>{all.set(o,o.visible);o.visible=false;});
    foundation=pano(anchor,5120,3072,msaa);
    all.forEach((v,o)=>o.visible=v);
    const propMats=new Set();
    props.forEach(o=>{for(const m of (Array.isArray(o.material)?o.material:[o.material]))propMats.add(m);});
    scene.background=null;renderer.setClearColor(0,0);
    scene.traverse(o=>{if(!o.isMesh)return;orders.set(o,o.renderOrder);o.renderOrder=props.has(o)?10000:-10000;for(const m of (Array.isArray(o.material)?o.material:[o.material])){if(!matState.has(m))matState.set(m,m.colorWrite);m.colorWrite=propMats.has(m);}});
    mat.uniforms.maskOnly.value=1;mask=pano(anchor,5120,3072,msaa);
   }finally{
    all.forEach((v,o)=>o.visible=v);orders.forEach((v,o)=>o.renderOrder=v);matState.forEach((v,m)=>m.colorWrite=v);
    mat.uniforms.maskOnly.value=0;scene.background=oldBg;renderer.setClearColor(oldColor,oldAlpha);
   }
   return {foundation,mask,terrain,dome:domePacket,anchor:anchor.toArray(),msaa,
    objects:[...props].map(o=>({name:o.name,instances:o.count??1})),
    terrainMeshes:terrainMeshes.map(o=>({name:o.name,triangles:(o.geometry.index?.count??o.geometry.attributes.position.count)/3})),
    domeMeshes:domeMeshes.map(o=>({name:o.name,triangles:(o.geometry.index?.count??o.geometry.attributes.position.count)/3}))};
  }
  if(opts.flowerDetail){
   const flower=b.artwork.flowerRoot, original=b.legacyFlowers;
   const sources=[flower,original].filter(o=>o?.visible);
   if(!sources.length)throw Error('No visible authored flower layer');
   const flowerMeshes=new Set(),flowerMats=new Set(),matState=new Map(),orders=new Map();
   for(const root of sources)root.traverse(o=>{if(o.isMesh){flowerMeshes.add(o);for(const m of (Array.isArray(o.material)?o.material:[o.material]))flowerMats.add(m);}});
   let clean,mask;
   try{
    sources.forEach(o=>o.visible=false);
    clean=pano(anchor,5120,3072,msaa);
    sources.forEach(o=>o.visible=true);
    scene.background=null;renderer.setClearColor(0,0);
    scene.traverse(o=>{if(!o.isMesh)return;orders.set(o,o.renderOrder);o.renderOrder=flowerMeshes.has(o)?10000:-10000;for(const m of (Array.isArray(o.material)?o.material:[o.material])){if(!matState.has(m))matState.set(m,m.colorWrite);m.colorWrite=flowerMats.has(m);}});
    mat.uniforms.maskOnly.value=1;
    mask=pano(anchor,5120,3072,msaa);
   }finally{
    sources.forEach(o=>o.visible=true);matState.forEach((v,m)=>m.colorWrite=v);orders.forEach((v,o)=>o.renderOrder=v);
    mat.uniforms.maskOnly.value=0;scene.background=oldBg;renderer.setClearColor(oldColor,oldAlpha);
   }
   return {clean,mask,anchor:anchor.toArray(),msaa,flowers:(b.artwork.flowerAnchors??[]).map(a=>[a.x,a.y,a.z,a.h*b.params.flowerScale])};
  }
  const ground=groundTexture();
  const near=grid(-59.53,-45.5,-14,14,.32,.035,true);
  const threshold=grid(-59.53,-56,-2.5,2.5,.10,.018,true);
  const occlusion=grid(-59.2,59.2,-59.2,59.2,1.2,.15,false);
  const pose=opts.pose??'center',pos=anchor.clone();if(pose==='left')pos.z-=.65;if(pose==='right')pos.z+=.65;
  const png=pano(pos,pose==='center'?5120:4096,pose==='center'?cubeSize:Math.min(2560,cubeSize),msaa);
  return {png,pose,anchor:pos.toArray(),msaa,ground,near,threshold,occlusion};
 }finally{renderer.setRenderTarget(oldTarget);renderer.setPixelRatio(oldRatio);renderer.setSize(oldSize.x,oldSize.y,false);renderer.setClearColor(oldColor,oldAlpha);renderer.autoClear=oldAuto;scene.background=oldBg;quad.geometry.dispose();mat.dispose();copy.dispose();}
}
