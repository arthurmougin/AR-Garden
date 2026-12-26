import * as THREE from "three";

export function initRenderer(gaussian=false) {
  const renderer = new THREE.WebGLRenderer({
    canvas: document.getElementById("ar-garden-canvas") as HTMLCanvasElement,
    antialias: !gaussian,
    stencil: true, // required for the magic-window aperture mask
    alpha: true,
    powerPreference: gaussian?"high-performance":"low-power",
  });
  renderer.setPixelRatio(gaussian?(window.devicePixelRatio||1):Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = gaussian?1.12:1.1;
  return renderer;
}
