import * as THREE from "three";

export function initRenderer() {
  const renderer = new THREE.WebGLRenderer({
    canvas: document.getElementById("ar-garden-canvas") as HTMLCanvasElement,
    antialias: true,
    stencil: true, // required for the magic-window aperture mask
    alpha: true,
    powerPreference: "low-power",
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  return renderer;
}
