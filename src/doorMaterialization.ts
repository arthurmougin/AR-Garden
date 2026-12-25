import * as THREE from "three";

/**
 * Lightweight, shared medieval-fantasy materialisation effect.
 *
 * The shader evaluates the door's REAL world transform, so the reveal travels
 * bottom-to-top even when the frame/leaf/knob have independent GLB pivots.
 * Materials remain PBR and keep their original maps and metallic/roughness.
 */
export function createDoorMaterialization(door: THREE.Group) {
  const reveal = {value:1};
  const clock = {value:0};
  const inverse = {value:new THREE.Matrix4()};
  const seen = new Set<THREE.Material>();

  door.traverse(node => {
    if (!(node instanceof THREE.Mesh)) return;
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    for (const material of materials) {
      if (seen.has(material)) continue;
      seen.add(material);
      const previousCompile = material.onBeforeCompile.bind(material);
      const previousKey = material.customProgramCacheKey.bind(material);
      material.onBeforeCompile = (shader: Parameters<THREE.Material["onBeforeCompile"]>[0]) => {
        previousCompile(shader);
        shader.uniforms.uDoorReveal = reveal;
        shader.uniforms.uDoorTime = clock;
        shader.uniforms.uDoorInverse = inverse;
        shader.vertexShader = shader.vertexShader.replace(
          "void main() {",
          "varying vec3 vDoorLocal;\nuniform mat4 uDoorInverse;\nvoid main() {",
        ).replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\n vDoorLocal = (uDoorInverse * modelMatrix * vec4(transformed,1.0)).xyz;",
        );
        shader.fragmentShader = shader.fragmentShader.replace(
          "void main() {",
          `varying vec3 vDoorLocal;
uniform float uDoorReveal;
uniform float uDoorTime;
void main() {`,
        ).replace(
          "#include <clipping_planes_fragment>",
          `#include <clipping_planes_fragment>
  // Slowly inscribe the door upwards, with a tiny flickering edge.
  float doorNoise = sin(vDoorLocal.x*37.0 + vDoorLocal.z*23.0 + uDoorTime*3.1)
                   * sin(vDoorLocal.y*26.0 - uDoorTime*2.7) * .022;
  float doorFrontier = -.12 + clamp(uDoorReveal,0.0,1.0)*2.42 + doorNoise;
  if(uDoorReveal < .999 && vDoorLocal.y > doorFrontier) discard;
  float doorGlow = uDoorReveal >= .999 ? 0.0 :
    (1.0 - smoothstep(0.0,.13,doorFrontier - vDoorLocal.y));
  doorGlow *= (0.76 + .24*sin(uDoorTime*18.0 + vDoorLocal.x*31.0));`,
        ).replace(
          "#include <tonemapping_fragment>",
          "gl_FragColor.rgb += vec3(.82,.36,.065) * doorGlow * .75;\n#include <tonemapping_fragment>",
        );
      };
      material.customProgramCacheKey = () => previousKey() + ":garden-rune-reveal-v1";
      material.needsUpdate = true;
    }
  });

  // One very small GPU points object instead of multiple light sources or
  // postprocessing passes. All points belong to the placed door transform.
  const count=22,positions=new Float32Array(count*3);
  const seeds=new Float32Array(count);
  for(let i=0;i<count;i++) seeds[i]=((i*73+19)%127)/127;
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute("position",new THREE.BufferAttribute(positions,3));
  const particles=new THREE.Points(geometry,new THREE.PointsMaterial({
    // Muted amber embers, not blown-out additive white specks.
    color:0xa96a29, size:.015, sizeAttenuation:true,
    transparent:true,opacity:.5,depthWrite:false,
    blending:THREE.NormalBlending,
  }));
  particles.name="Door materialisation — golden embers";
  particles.visible=false;
  door.add(particles);
  const duration=2.4;
  let active=false,elapsed=0;

  function begin(){
    elapsed=0;
    active=true;
    reveal.value=0;
    particles.visible=true;
    update(0);
  }
  function reset(){
    active=false;elapsed=0;
    reveal.value=1;
    particles.visible=false;
  }
  function update(dt:number){
    if (!active)return;
    elapsed=Math.min(duration,elapsed+dt);
    const t=elapsed/duration;
    reveal.value=t*t*(3-2*t);
    clock.value+=dt;
    const frontier=-.12+reveal.value*2.42;
    for(let i=0;i<count;i++){
      const s=seeds[i],edge=i%3;
      positions[3*i]=edge===0?-.49:edge===1?.49:(s-.5)*1.0;
      positions[3*i+1]=THREE.MathUtils.clamp(frontier+(s-.5)*.24,0,2.1);
      positions[3*i+2]=.04+.012*Math.sin(clock.value*3+i*1.7);
    }
    geometry.attributes.position.needsUpdate=true;
    if(elapsed>=duration)reset();
  }
  function updateMatrix(){
    door.updateMatrixWorld(true);
    inverse.value.copy(door.matrixWorld).invert();
  }
  return {begin,reset,update,updateMatrix,get isActive(){return active;}};
}
