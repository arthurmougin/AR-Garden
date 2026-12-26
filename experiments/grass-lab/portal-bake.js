import * as THREE from 'three';
// Offline only. The WebXR viewer receives color plus compact, depth-connected meshes.
export async function bakePortal(b, {resolution=4096, depthSize=64}={}){
 const {renderer,scene}=b;
 const anchor=new THREE.Vector3(-59.25,b.getFloor()+1.65,0);
 const oldSize=renderer.getSize(new THREE.Vector2()),oldRatio=renderer.getPixelRatio(),oldTarget=renderer.getRenderTarget(),oldColor=renderer.getClearColor(new THREE.Color()),oldAlpha=renderer.getClearAlpha(),oldAuto=renderer.autoClear;
 const enc=(buf)=>{const a=new Uint8Array(buf);let s='';for(let i=0;i<a.length;i+=32768)s+=String.fromCharCode(...a.subarray(i,i+32768));return btoa(s);};
 const screen=new THREE.Scene(),ortho=new THREE.OrthographicCamera(-1,1,1,-1,.1,10);
 ortho.position.z=1;
 const quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2));quad.frustumCulled=false;screen.add(quad);
 const vs='varying vec2 vUV;void main(){vUV=uv;gl_Position=vec4(position.xy,0.,1.);}';
 const dmat=new THREE.ShaderMaterial({depthTest:false,depthWrite:false,toneMapped:false, uniforms:{depth:{value:null},n:{value:.04},f:{value:270}},vertexShader:vs,fragmentShader:`varying vec2 vUV;uniform sampler2D depth;uniform float n,f;void main(){float d=texture2D(depth,vUV).r;float z=n*f/(f-(f-n)*d);float v=clamp(z/64.,0.,1.)*65535.;float hi=floor(v/256.);float lo=floor(mod(v,256.));gl_FragColor=vec4(hi/255.,lo/255.,0.,1.);}`});
 const cmat=new THREE.ShaderMaterial({depthTest:false,depthWrite:false,uniforms:{env:{value:null}},vertexShader:vs,fragmentShader:`varying vec2 vUV;uniform samplerCube env;void main(){float lon=(vUV.x-.5)*3.14159265359,lat=(vUV.y-.5)*3.14159265359;vec3 d=vec3(cos(lat)*cos(lon),sin(lat),cos(lat)*sin(lon));gl_FragColor=textureCube(env,d);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`});
 const far=270,n0=.04;
 const depthRT=new THREE.WebGLRenderTarget(depthSize,depthSize,{depthBuffer:true,stencilBuffer:false});
 depthRT.depthTexture=new THREE.DepthTexture(depthSize,depthSize,THREE.UnsignedIntType);
 const packRT=new THREE.WebGLRenderTarget(depthSize,depthSize,{depthBuffer:false});
 const directions=[[1,0,0],[0,0,1],[0,0,-1],[0,1,0],[0,-1,0]];
 function depthMesh(near,limit){
   const positions=[],indices=[],n=depthSize;
   quad.material=dmat;dmat.uniforms.depth.value=depthRT.depthTexture;dmat.uniforms.n.value=near;dmat.uniforms.f.value=far;
   for(const dir of directions){
    const cam=new THREE.PerspectiveCamera(90,1,near,far);cam.position.copy(anchor);
    if(dir[1])cam.up.set(dir[1],0,0);
    cam.lookAt(anchor.clone().add(new THREE.Vector3(...dir)));cam.updateMatrixWorld(true);
    renderer.setRenderTarget(depthRT);renderer.clear();renderer.render(scene,cam);
    renderer.setRenderTarget(packRT);renderer.clear();renderer.render(screen,ortho);
    const pix=new Uint8Array(n*n*4);renderer.readRenderTargetPixels(packRT,0,0,n,n,pix);
    const zvalues=new Float32Array(n*n),qvalues=new Int32Array(n*n).fill(-1);
    for(let y=0;y<n;y++)for(let x=0;x<n;x++){
      const i=y*n+x,z=(pix[i*4]*256+pix[i*4+1])/65535*64;
      zvalues[i]=z;
      if(z>=limit||z<near*.97)continue;
      const p=new THREE.Vector3((2*(x+.5)/n-1)*z,(2*(y+.5)/n-1)*z,-z).applyQuaternion(cam.quaternion).add(anchor);
      if(p.x < -59.53) continue; // Do not project terrain through the wall behind the entrance.
      qvalues[i]=positions.length/3;positions.push(...p.toArray());
    }
    const add=(a,b,c)=>{
      if(qvalues[a]<0||qvalues[b]<0||qvalues[c]<0)return;
      const lo=Math.min(zvalues[a],zvalues[b],zvalues[c]),hi=Math.max(zvalues[a],zvalues[b],zvalues[c]);
      // Preserve silhouettes: don't build stretched triangles across strong depth discontinuities.
      if(hi-lo>Math.max(.16,lo*.17))return;
      indices.push(qvalues[a],qvalues[b],qvalues[c]);
    };
    for(let y=0;y<n-1;y++)for(let x=0;x<n-1;x++){const a=y*n+x,b=a+1,c=a+n,d=c+1; if(Math.abs(zvalues[a]-zvalues[d])<Math.abs(zvalues[b]-zvalues[c])){add(a,b,d);add(a,d,c);}else{add(a,b,c);add(b,d,c);}}
   }
   const pos=new Float32Array(positions),idx=new Uint32Array(indices);
   const payload=new ArrayBuffer(8+pos.byteLength+idx.byteLength),header=new Uint32Array(payload,0,2);header[0]=pos.length/3;header[1]=idx.length;
   new Float32Array(payload,8,pos.length).set(pos);new Uint32Array(payload,8+pos.byteLength,idx.length).set(idx);
   return {buffer:enc(payload),vertices:pos.length/3,triangles:idx.length/3};
 }
 function pano(near,size,cubeSize){
   const cubeRT=new THREE.WebGLCubeRenderTarget(cubeSize,{type:THREE.HalfFloatType,generateMipmaps:false,minFilter:THREE.LinearFilter});
   const cube=new THREE.CubeCamera(near,far,cubeRT);cube.position.copy(anchor);cube.updateMatrixWorld(true);
   renderer.setRenderTarget(null);cube.update(renderer,scene);
   cmat.uniforms.env.value=cubeRT.texture;quad.material=cmat;
   renderer.setRenderTarget(null);renderer.setPixelRatio(1);renderer.setSize(size,size,false);renderer.render(screen,ortho);
   const data=renderer.domElement.toDataURL('image/jpeg',.94).split(',')[1];
   cubeRT.dispose();return data;
 }
 try{
   renderer.autoClear=true;scene.updateMatrixWorld(true);renderer.setPixelRatio(1);
   console.log('PORTAL capture near color');const full=pano(n0,resolution,Math.min(2048,resolution/2));
   console.log('PORTAL near depth');const near=depthMesh(n0,12.02);
   console.log('PORTAL capture mid color');const mid=pano(12,2048,1024);
   console.log('PORTAL mid depth');const middle=depthMesh(12,32.02);
   console.log('PORTAL far color');const background=pano(32,2048,1024);
   // An exact grass-only mask from the authored scene, with opaque occluders still writing depth.
   console.log('PORTAL grass motion mask');
   const grass=b.getGrass()?.root,grassMeshes=new Set(),grassMats=new Set(),materialState=new Map(),renderOrders=new Map();
   grass?.traverse(o=>{if(o.isMesh){grassMeshes.add(o);for(const mat of (Array.isArray(o.material)?o.material:[o.material]))grassMats.add(mat);}});
   const oldBg=scene.background,oldFrag=cmat.fragmentShader;
   let grassMask;
   try{
     scene.background=null;renderer.setClearColor(0,0);
     scene.traverse(o=>{if(!o.isMesh)return;renderOrders.set(o,o.renderOrder);o.renderOrder=grassMeshes.has(o)?100:-100;for(const m of (Array.isArray(o.material)?o.material:[o.material]))if(!materialState.has(m)){materialState.set(m,m.colorWrite);m.colorWrite=grassMats.has(m);}});
     cmat.fragmentShader=oldFrag.replace('gl_FragColor=textureCube(env,d);','float a=textureCube(env,d).a;gl_FragColor=vec4(vec3(a),1.);');cmat.needsUpdate=true;
     grassMask=pano(n0,1024,512);
   }finally{
     scene.background=oldBg;renderer.setClearColor(oldColor,oldAlpha);cmat.fragmentShader=oldFrag;cmat.needsUpdate=true;
     materialState.forEach((v,m)=>m.colorWrite=v);renderOrders.forEach((v,o)=>o.renderOrder=v);
   }
   return {full,mid,background,near,middle,grassMask,metadata:{anchor:anchor.toArray(),entrance:[-59.5,b.getFloor(),0],resolution,depthSize,cutoffs:[12,32],nearTriangles:near.triangles,middleTriangles:middle.triangles}};
 }finally{
   renderer.setRenderTarget(oldTarget);renderer.setPixelRatio(oldRatio);renderer.setSize(oldSize.x,oldSize.y,false);renderer.setClearColor(oldColor,oldAlpha);renderer.autoClear=oldAuto;
   depthRT.dispose();packRT.dispose();dmat.dispose();cmat.dispose();quad.geometry.dispose();
 }
}

