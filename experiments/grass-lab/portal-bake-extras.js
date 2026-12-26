import * as THREE from 'three';
export async function bakePortalExtras(b){
 const {renderer,scene}=b,anchor=new THREE.Vector3(-59.25,b.getFloor()+1.65,0);
 const oldSize=renderer.getSize(new THREE.Vector2()),oldRatio=renderer.getPixelRatio(),oldTarget=renderer.getRenderTarget(),oldColor=renderer.getClearColor(new THREE.Color()),oldAlpha=renderer.getClearAlpha(),oldAuto=renderer.autoClear,oldBg=scene.background;
 const screen=new THREE.Scene(),ortho=new THREE.OrthographicCamera(-1,1,1,-1,.1,10);ortho.position.z=1;
 const mat=new THREE.ShaderMaterial({depthWrite:false,depthTest:false,uniforms:{env:{value:null}},vertexShader:'varying vec2 vUV;void main(){vUV=uv;gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:`varying vec2 vUV;uniform samplerCube env;void main(){float lon=(vUV.x-.5)*3.14159265359,lat=(vUV.y-.5)*3.14159265359;vec3 d=vec3(cos(lat)*cos(lon),sin(lat),cos(lat)*sin(lon));gl_FragColor=textureCube(env,d);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`});
 const plane=new THREE.Mesh(new THREE.PlaneGeometry(2,2),mat);plane.frustumCulled=false;screen.add(plane);
 function capture(pos,near,far,size,alpha){
   const cubeRT=new THREE.WebGLCubeRenderTarget(size>=3072?1536:1024,{type:THREE.HalfFloatType,generateMipmaps:false,minFilter:THREE.LinearFilter});
   const cube=new THREE.CubeCamera(near,far,cubeRT);cube.position.copy(pos);cube.updateMatrixWorld(true);
   renderer.setRenderTarget(null);cube.update(renderer,scene);mat.uniforms.env.value=cubeRT.texture;
   renderer.setRenderTarget(null);renderer.setPixelRatio(1);renderer.setSize(size,size,false);renderer.render(screen,ortho);
   const img=renderer.domElement.toDataURL(alpha?'image/png':'image/jpeg',.94).split(',')[1];cubeRT.dispose();return img;
 }
 const specs=[[.04,1.3,.85],[1.3,3,2.3],[3,6,5],[6,12,10],[12,32,23],[32,270,72]];
 const layers=[],views=[],images={};
 try{
   renderer.autoClear=true;scene.background=null;renderer.setClearColor(0,0);scene.updateMatrixWorld(true);
   for(let i=0;i<specs.length;i++){
     const [near,far,radius]=specs[i],name='shell-'+i;
     console.log('PORTAL layer',i,near,far);images[name+'.png']=capture(anchor,near,far,2048,true);
     layers.push({near,far,radius,file:name+'.ktx2'});
   }
   scene.background=oldBg;renderer.setClearColor(oldColor,oldAlpha);
   for(const [name,z] of [['left',-.65],['right',.65]]){
     const eye=anchor.clone();eye.z+=z;console.log('PORTAL multiview',name);
     images['view-'+name+'.jpg']=capture(eye,.04,270,3072,false);
     views.push({file:'view-'+name+'.ktx2',anchor:eye.toArray()});
   }
   return {images,extras:{layers,views}};
 }finally{renderer.setRenderTarget(oldTarget);renderer.setPixelRatio(oldRatio);renderer.setSize(oldSize.x,oldSize.y,false);renderer.setClearColor(oldColor,oldAlpha);renderer.autoClear=oldAuto;scene.background=oldBg;plane.geometry.dispose();mat.dispose();}
}

