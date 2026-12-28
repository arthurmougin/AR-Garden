import * as THREE from "three";
export function initRenderer(){
 const renderer=new THREE.WebGLRenderer({canvas:document.getElementById("ar-garden-canvas") as HTMLCanvasElement,antialias:false,stencil:true,alpha:true,powerPreference:"high-performance"});
 // The validated lab uses native device pixels, not a low-resolution canvas.
 renderer.setPixelRatio(window.devicePixelRatio||1);renderer.setSize(window.innerWidth,window.innerHeight,false);
 renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.NoToneMapping;
 return renderer;
}
