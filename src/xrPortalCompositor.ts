import * as THREE from "three";

// Experimental, phone-sized alternative to rendering directly into an XR
// runtime's framebuffer. The virtual scene owns its depth/stencil attachment;
// the final draw only composites RGBA (transparent outside the portal).
const MAX_SIDE=1024;
export class XRPortalCompositor{
 private readonly camera=new THREE.PerspectiveCamera();
 private readonly blitScene=new THREE.Scene();
 private readonly material=new THREE.ShaderMaterial({
  uniforms:{portalTexture:{value:null}},
  vertexShader:`varying vec2 vUV;void main(){vUV=uv;gl_Position=vec4(position.xy,0.,1.);}`,
  fragmentShader:`uniform sampler2D portalTexture;varying vec2 vUV;
   void main(){gl_FragColor=texture2D(portalTexture,vUV);
   #include <colorspace_fragment>
   }`,
  transparent:false,blending:THREE.NoBlending,depthTest:false,depthWrite:false,stencilWrite:false,toneMapped:false
 });
 private target:THREE.WebGLRenderTarget|null=null;
 private readonly clearColor=new THREE.Color();
 private readonly viewport=new THREE.Vector4();
 private readonly scissor=new THREE.Vector4();
 private readonly bufferSize=new THREE.Vector2();
 private _stencilBits=0;
 get stats(){return {width:this.target?.width??0,height:this.target?.height??0,stencilBits:this._stencilBits};}
 private readonly renderer:THREE.WebGLRenderer;
 constructor(renderer:THREE.WebGLRenderer){
  this.renderer=renderer;
  const quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2),this.material);
  quad.frustumCulled=false;this.blitScene.add(quad);
 }
 release(){
  this.target?.dispose();this.target=null;this.material.uniforms.portalTexture.value=null;this._stencilBits=0;
 }
 render(frame:XRFrame,reference:XRReferenceSpace,outputCamera:THREE.Camera,draw:(camera:THREE.PerspectiveCamera)=>void):boolean{
  // Phone AR is mono. Do not select one eye of a stereo runtime.
  const pose=frame.getViewerPose(reference);
  if(!pose||pose.views.length!==1)return false;
  const view=pose.views[0],projection=view.projectionMatrix;
  let aspect=Math.abs(projection[5]/projection[0]);
  if(!Number.isFinite(aspect)||aspect<=0)return false;
  const r=this.renderer;
  let wh=r.getDrawingBufferSize(this.bufferSize);
  let width=wh.x,height=wh.y;
  try{
   const viewport=frame.session?.renderState?.baseLayer?.getViewport(view);
   if(viewport&&viewport.width>0&&viewport.height>0){width=viewport.width;height=viewport.height;aspect=width/height;}
  }catch{/* use the lens aspect if the polyfill has no viewport */}
  const long=Math.max(1,Math.min(MAX_SIDE,Math.max(width,height)));
  const w=Math.max(1,Math.round(aspect>=1?long:long*aspect)),h=Math.max(1,Math.round(aspect>=1?long/aspect:long));
  const resized=!this.target||this.target.width!==w||this.target.height!==h;
  if(resized){
   this.release();
   this.target=new THREE.WebGLRenderTarget(w,h,{
    depthBuffer:true,stencilBuffer:true,format:THREE.RGBAFormat,type:THREE.UnsignedByteType,
    minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter
   });
   this.target.texture.colorSpace=THREE.LinearSRGBColorSpace;
   this.target.texture.generateMipmaps=false;
   this.material.uniforms.portalTexture.value=this.target.texture;
  }
  const target=this.target!;
  const camera=this.camera;
  camera.matrix.fromArray(view.transform.matrix);
  camera.matrix.decompose(camera.position,camera.quaternion,camera.scale);
  camera.updateMatrixWorld(true);
  camera.projectionMatrix.fromArray(projection);camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();

  const previous=r.getRenderTarget(),face=r.getActiveCubeFace(),mip=r.getActiveMipmapLevel();
  const oldXR=r.xr.enabled,oldAuto=r.autoClear,oldAlpha=r.getClearAlpha(),oldScissorTest=r.getScissorTest();
  r.getClearColor(this.clearColor);r.getViewport(this.viewport);r.getScissor(this.scissor);
  try{
   // Use the frame's real camera matrix, without changing Three's XR camera.
   r.xr.enabled=false;r.setRenderTarget(target);r.setClearColor(0,0);r.autoClear=true;
   if(resized){const gl=r.getContext();this._stencilBits=gl.getParameter(gl.STENCIL_BITS);}
   draw(camera);
  }finally{
   r.setRenderTarget(previous,face,mip);
   if(!previous){r.setViewport(this.viewport);r.setScissor(this.scissor);r.setScissorTest(oldScissorTest);}
   r.setClearColor(this.clearColor,oldAlpha);r.autoClear=oldAuto;r.xr.enabled=oldXR;
  }
  // XR remains responsible for presenting and tracking. This full-screen pass
  // has no stencil/depth requirements in its destination, and preserves alpha.
  try{
   r.autoClear=true;r.setClearColor(0,0);r.render(this.blitScene,outputCamera);
  }finally{r.setClearColor(this.clearColor,oldAlpha);r.autoClear=oldAuto;}
  return true;
 }
}
