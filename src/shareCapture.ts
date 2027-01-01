import * as THREE from "three";
import {shareQuarterTurns} from "./shareOrientation";

// Capture only on an explicit Share request. No persistent screenshots.
const MAX_SIDE=1600;
function dimensions(w:number,h:number){
 const scale=Math.min(1,MAX_SIDE/Math.max(w,h));
 return [Math.max(1,Math.round(w*scale)),Math.max(1,Math.round(h*scale))] as const;
}
function makeCanvas(w:number,h:number){
 const canvas=document.createElement("canvas");canvas.width=w;canvas.height=h;return canvas;
}
function encode(canvas:HTMLCanvasElement,matrix?:ArrayLike<number>){
 const turns=matrix?shareQuarterTurns(matrix):0;
 if(turns){
  const sideways=Math.abs(turns)%2===1;
  const rotated=makeCanvas(sideways?canvas.height:canvas.width,sideways?canvas.width:canvas.height),ctx=rotated.getContext("2d");
  if(ctx){ctx.translate(rotated.width/2,rotated.height/2);ctx.rotate(turns*Math.PI/2);ctx.drawImage(canvas,-canvas.width/2,-canvas.height/2);canvas=rotated;}
 }
 return new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,"image/jpeg",.9));
}
export function captureScreen(canvas:HTMLCanvasElement,matrix?:ArrayLike<number>){
 const [w,h]=dimensions(canvas.width,canvas.height),image=makeCanvas(w,h),ctx=image.getContext("2d");
 if(!ctx)return Promise.resolve(null);
 // Copy synchronously, before the WebGL drawing buffer is invalidated.
 ctx.drawImage(canvas,0,0,w,h);
 return encode(image,matrix);
}

// Snapshot just this view, with the original asymmetric XR projection. Use a
// separate stencil render target: no readback from the immersive framebuffer,
// no preserveDrawingBuffer, and no replacement of the actual XR camera.
export function captureARFrame(renderer:THREE.WebGLRenderer,frame:XRFrame,reference:XRReferenceSpace,scene:THREE.Scene,hasVirtual:boolean){
 const view=frame.getViewerPose(reference)?.views[0] as (XRView & {camera?:Parameters<THREE.WebGLRenderer['xr']['getCameraTexture']>[0] & {width:number;height:number}})|undefined;
 if(!view)return Promise.resolve(null);
 const cameraImage=view.camera?renderer.xr.getCameraTexture(view.camera):undefined;
 if(!cameraImage&&!hasVirtual)return Promise.resolve(null);
 const projection=view.projectionMatrix,aspect=Math.abs(projection[5]/projection[0]);
 if(!Number.isFinite(aspect)||aspect<=0)return Promise.resolve(null);
 const [w,h]=dimensions(aspect>=1?MAX_SIDE:MAX_SIDE*aspect,aspect>=1?MAX_SIDE/aspect:MAX_SIDE);
 const camera=new THREE.PerspectiveCamera();
 camera.matrix.fromArray(view.transform.matrix);
 camera.matrix.decompose(camera.position,camera.quaternion,camera.scale);
 camera.updateMatrixWorld(true);
 camera.projectionMatrix.fromArray(projection);camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
 const target=new THREE.WebGLRenderTarget(w,h,{depthBuffer:true,stencilBuffer:true,format:THREE.RGBAFormat,type:THREE.UnsignedByteType});
 target.texture.colorSpace=THREE.SRGBColorSpace;
 const previous=renderer.getRenderTarget(),oldXR=renderer.xr.enabled,oldAuto=renderer.autoClear,oldColor=renderer.getClearColor(new THREE.Color()),oldAlpha=renderer.getClearAlpha();
 const viewport=renderer.getViewport(new THREE.Vector4()),scissor=renderer.getScissor(new THREE.Vector4()),scissorTest=renderer.getScissorTest();
 const face=renderer.getActiveCubeFace(),mip=renderer.getActiveMipmapLevel();
 const pixels=new Uint8Array(w*h*4);
 const bgScene=new THREE.Scene(),bgCamera=new THREE.Camera();
 const sourceAspect=view.camera?view.camera.width/view.camera.height:aspect;
 const uvScale=new THREE.Vector2(Math.min(1,aspect/sourceAspect),Math.min(1,sourceAspect/aspect));
 const material=new THREE.ShaderMaterial({
  uniforms:{cameraImage:{value:cameraImage},uvScale:{value:uvScale}},
  vertexShader:`varying vec2 vUV;void main(){vUV=uv;gl_Position=vec4(position.xy,0.,1.);}`,
  fragmentShader:`uniform sampler2D cameraImage;uniform vec2 uvScale;varying vec2 vUV;void main(){gl_FragColor=vec4(texture2D(cameraImage,(vUV-.5)*uvScale+.5).rgb,1.);}`,
  depthTest:false,depthWrite:false,toneMapped:false
 });
 const quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2),material);quad.frustumCulled=false;bgScene.add(quad);
 let captured=false;
 try{
  renderer.xr.enabled=false;
  renderer.setRenderTarget(target);renderer.setClearColor(0x161b13,1);renderer.autoClear=true;
  // The granted texture is view-aligned and valid only inside this XR frame.
  if(cameraImage){renderer.render(bgScene,bgCamera);}else renderer.clear(true,true,true);
  renderer.autoClear=false;renderer.clear(false,true,true);
  renderer.render(scene,camera);
  renderer.readRenderTargetPixels(target,0,0,w,h,pixels);
  captured=true;
 }catch(error){console.warn("Share snapshot unavailable",error);}
 finally{
  renderer.setRenderTarget(previous,face,mip);renderer.setClearColor(oldColor,oldAlpha);renderer.autoClear=oldAuto;renderer.xr.enabled=oldXR;
  // Restore the canvas defaults too. Keep XR target's own viewport/scissor
  // selected by setRenderTarget; the next immersive render is still last.
  if(!previous){renderer.setViewport(viewport);renderer.setScissor(scissor);renderer.setScissorTest(scissorTest);}
  quad.geometry.dispose();material.dispose();target.dispose();
 }
 if(!captured)return Promise.resolve(null);
 const image=makeCanvas(w,h),ctx=image.getContext("2d");
 if(!ctx)return Promise.resolve(null);
 // WebGL readback has the opposite vertical row order from Canvas2D.
 const data=ctx.createImageData(w,h),stride=w*4;
 for(let y=0;y<h;y++)data.data.set(pixels.subarray((h-1-y)*stride,(h-y)*stride),y*stride);
 ctx.putImageData(data,0,0);
 return encode(image,view.transform.matrix);
}
