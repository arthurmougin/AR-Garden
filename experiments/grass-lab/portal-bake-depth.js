import * as THREE from 'three';
export async function bakePortalDepthOwnership(b){
 const {renderer,scene}=b,n=1024,anchor=new THREE.Vector3(-59.25,b.getFloor()+1.65,0),near=.04,far=270;
 const oldSize=renderer.getSize(new THREE.Vector2()),oldRatio=renderer.getPixelRatio(),oldTarget=renderer.getRenderTarget(),oldAuto=renderer.autoClear;
 const rt=new THREE.WebGLRenderTarget(n,n,{depthBuffer:true});rt.depthTexture=new THREE.DepthTexture(n,n,THREE.UnsignedIntType);
 const pack=new THREE.WebGLRenderTarget(n,n,{depthBuffer:false});
 const screen=new THREE.Scene(),ortho=new THREE.OrthographicCamera(-1,1,1,-1,.1,10);ortho.position.z=1;
 const mat=new THREE.ShaderMaterial({depthWrite:false,depthTest:false,toneMapped:false,uniforms:{dt:{value:rt.depthTexture}},vertexShader:'varying vec2 vUV;void main(){vUV=uv;gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:`varying vec2 vUV;uniform sampler2D dt;void main(){float d=texture2D(dt,vUV).r;float z=.04*270./(270.-(270.-.04)*d);float v=clamp(z/160.,0.,1.)*65535.;gl_FragColor=vec4(floor(v/256.)/255.,floor(mod(v,256.))/255.,0.,1.);}`});
 const plane=new THREE.Mesh(new THREE.PlaneGeometry(2,2),mat);plane.frustumCulled=false;screen.add(plane);
 const encode=buf=>{const a=new Uint8Array(buf);let s='';for(let i=0;i<a.length;i+=32768)s+=String.fromCharCode(...a.subarray(i,i+32768));return btoa(s);};
 const dirs=[[1,0,0],[0,0,1],[0,0,-1],[0,1,0],[0,-1,0]],faces=[];
 try{
   renderer.setPixelRatio(1);renderer.autoClear=true;scene.updateMatrixWorld(true);
   for(const direction of dirs){
     const camera=new THREE.PerspectiveCamera(90,1,near,far);camera.position.copy(anchor);if(direction[1])camera.up.set(direction[1],0,0);camera.lookAt(anchor.clone().add(new THREE.Vector3(...direction)));camera.updateMatrixWorld(true);
     renderer.setRenderTarget(rt);renderer.clear();renderer.render(scene,camera);
     renderer.setRenderTarget(pack);renderer.clear();renderer.render(screen,ortho);
     const px=new Uint8Array(n*n*4);renderer.readRenderTargetPixels(pack,0,0,n,n,px);
     const depth=new Uint16Array(n*n);for(let i=0;i<depth.length;i++)depth[i]=px[i*4]*256+px[i*4+1];faces.push(encode(depth.buffer));console.log('PORTAL depth ownership',direction);
   }
   const positions=[],indices=[],grid=new Map();
   // A continuous authored terrain proxy bridges small holes in depth reprojection.
   const step=.4,countX=36,countZ=70;
   for(let i=0;i<=countX;i++)for(let j=0;j<=countZ;j++){
     const x=-59.5+i*step,z=(j-countZ/2)*step,s=b.surface.sample(x,z);
     if(!s||x*x+z*z>59.56*59.56||Math.hypot(x-anchor.x,z)>14.2)continue;
     grid.set(i+','+j,positions.length/3);positions.push(x,s.y-.018,z);
   }
   for(let i=0;i<countX;i++)for(let j=0;j<countZ;j++){
     const a=grid.get(i+','+j),b=grid.get((i+1)+','+j),c=grid.get(i+','+(j+1)),d=grid.get((i+1)+','+(j+1));
     if(a!==undefined&&b!==undefined&&c!==undefined)indices.push(a,b,c);if(b!==undefined&&d!==undefined&&c!==undefined)indices.push(b,d,c);
   }
   const buf=new ArrayBuffer(8+positions.length*4+indices.length*4);new Uint32Array(buf,0,2).set([positions.length/3,indices.length]);new Float32Array(buf,8,positions.length).set(positions);new Uint32Array(buf,8+positions.length*4,indices.length).set(indices);
   return {faces,anchor:anchor.toArray(),terrain:encode(buf),terrainTriangles:indices.length/3,n};
 }finally{renderer.setRenderTarget(oldTarget);renderer.setPixelRatio(oldRatio);renderer.setSize(oldSize.x,oldSize.y,false);renderer.autoClear=oldAuto;rt.dispose();pack.dispose();plane.geometry.dispose();mat.dispose();}
}

