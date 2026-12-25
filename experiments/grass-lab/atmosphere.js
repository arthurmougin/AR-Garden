import * as THREE from 'three';
import {terrainNoiseGLSL} from './noise.js';
import {fogGLSL} from './mist.js';

const worldVertex=`varying vec3 vWorld;void main(){vWorld=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);}`;
const roofGLSL=`
uniform sampler2D uRoofWood;
vec3 roofColor(vec3 p){
 vec3 e=normalize(p/vec3(59.6,61.65,59.6));
 float theta=atan(e.z,e.x), latitude=atan(e.y,length(e.xz));
 // Horizontal, aligned courses: the photograph's U axis crosses the plank
 // seams, its V axis follows the grain. Every bay uses the same course heights.
 float bay=theta*32./6.283185307;
 // Fine aligned courses, but sample a different part of the photograph in each
 // structural bay. Group adjacent courses to suggest timber cut from one log.
 float course=latitude*175.;
 float row=floor(course), f=fract(course);
 float bayID=floor(bay+.5), logID=floor(row/5.);
 float seed=gardenHash(vec2(bayID,logID));
 float rowSeed=gardenHash(vec2(bayID+17.,row));
 float plank=floor(rowSeed*7.);
 float u=(plank+.13+.74*f)/7.;
 float along=theta*2.7;
 float v=along*mix(.72,1.34,seed)+rowSeed*7.31;
 vec3 photo=texture2D(uRoofWood,vec2(u,v)).rgb;
 vec3 secondary=texture2D(uRoofWood,vec2(u,along*.39+seed*3.1)).rgb;
 // Lower contrast of repeated photographic grain, while keeping continuous
 // horizontal direction and very thin dark joints rather than large tile blocks.
 vec3 wood=mix(photo,secondary,.36);
 wood=mix(vec3(.23,.17,.12),wood,.72)*vec3(.275,.213,.160);
 float seam=smoothstep(.018,.075,min(f,1.-f));
 wood*=mix(.91,1.,seam)*mix(.91,1.09,seed)*mix(.98,1.02,rowSeed);
 // Contact darkening in the narrow recess alongside each real structural rib.
 float ribDistance=abs(fract(bay)-.5)*length(p.xz)*6.283185307/32.;
 wood*=mix(.49,1.,smoothstep(.24,1.05,ribDistance));
 float rim=smoothstep(42.,60.,p.y);
 vec3 col=wood*gardenShade(p)*(.80+.48*rim)*(.80+.20*uAmbientStrength);
 col+=vec3(.018,.015,.009)*rim*rim;
 return col;
}
`;
export function makeDomeMaterial(shared){
 return new THREE.ShaderMaterial({uniforms:shared,side:THREE.DoubleSide,
 vertexShader:worldVertex,fragmentShader:`varying vec3 vWorld;
 ${terrainNoiseGLSL}
 ${fogGLSL}
 ${roofGLSL}
 void main(){
   vec3 e=normalize(vWorld/vec3(59.6,61.65,59.6));
   // Render the actual inward-facing enclosure. From the portal just outside
   // the original sphere, discard its exterior near wall (the AR mask is the door).
   if(dot(e,cameraPosition-vWorld)>0.)discard;
   gl_FragColor=vec4(gardenMist(roofColor(vWorld)*(1.+mushroomLight(vWorld)),vWorld),1.);
   #include <tonemapping_fragment>
   #include <colorspace_fragment>
 }`});
}

export function makeDomeTimberMaterial(shared){
 return new THREE.ShaderMaterial({uniforms:shared,side:THREE.DoubleSide,
 vertexShader:`attribute float timberShade;varying vec3 vWorld;varying vec2 vTimberUV;varying float vTimberShade;
 void main(){vTimberUV=uv;vTimberShade=timberShade;vWorld=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);}`,
 fragmentShader:`varying vec3 vWorld;varying vec2 vTimberUV;varying float vTimberShade;
 ${terrainNoiseGLSL}
 ${fogGLSL}
 uniform sampler2D uRoofWood;
 void main(){
   vec3 e=normalize(vWorld/vec3(59.6,61.65,59.6));
   if(dot(e,cameraPosition-vWorld)>0.)discard;
   vec3 wood=texture2D(uRoofWood,vTimberUV).rgb*vec3(.329,.240,.169)*vTimberShade;
   float rim=smoothstep(42.,60.,vWorld.y);
   vec3 col=wood*gardenShade(vWorld)*(.80+.48*rim)*(.80+.20*uAmbientStrength);
   col+=vec3(.018,.015,.009)*rim*rim*vTimberShade;
   gl_FragColor=vec4(gardenMist(col*(1.+mushroomLight(vWorld)),vWorld),1.);
   #include <tonemapping_fragment>
   #include <colorspace_fragment>
 }`});
}

export function makeWaterMaterial(shared,raw){
 return new THREE.ShaderMaterial({uniforms:{...shared,uRaw:raw},side:THREE.DoubleSide,
 vertexShader:worldVertex,fragmentShader:`varying vec3 vWorld;uniform float uRaw,uWind;
 ${terrainNoiseGLSL}
 ${fogGLSL}
 ${roofGLSL}
 vec2 rippleGradient(vec2 p,float t){
   vec2 d1=vec2(.91,.42),d2=vec2(-.37,.93),d3=vec2(.69,-.72),d4=vec2(-.87,-.49);
   float warp=gardenNoise(p*.21)*2.1;
   return d1*cos(dot(p,d1)*2.1+t*.68+warp)*.035
        + d2*cos(dot(p,d2)*3.65-t*.87+warp*.7)*.024
        + d3*cos(dot(p,d3)*7.4+t*1.32+warp)*.018
        + d4*cos(dot(p,d4)*12.4-t*1.65+warp*.4)*.009;
 }
 void main(){
   vec2 p=vWorld.xz;
   vec3 V=normalize(cameraPosition-vWorld);
   float wind=mix(.40,1.15,clamp(uWind/1.75,0.,1.4));
   vec2 grad=rippleGradient(p,uTime)*wind;
   vec3 N=normalize(vec3(-grad.x,1.,-grad.y));
   float NoV=clamp(dot(N,V),0.,1.);
   float depth=max(0.,vWorld.y-gardenGround(p));
   // Underwater colour, shore-to-depth attenuation and the actual roof reflection.
   float attenuation=1.-exp(-depth*.95);
   float mottling=gardenNoise(gardenWarp(p)*.92);
   vec3 sediment=mix(vec3(.075,.090,.038),vec3(.105,.114,.057),mottling);
   vec3 body=mix(sediment,vec3(.012,.065,.060),attenuation);
   body*=uAmbientTint*gardenShade(vWorld)*1.6+uSunTint*.48*apertureLight(vWorld)+mushroomLight(vWorld);
   vec3 R=reflect(-V,N);
   float timeToOpening=(uAperture.x-vWorld.y)/max(.001,R.y);
   vec2 roof=p+R.xz*timeToOpening;
   float sky=R.y>.005?1.-smoothstep(uAperture.y-1.6,uAperture.y+1.6,length(roof)):0.;
   // The roof is not open sky. Only the opening can give a bright reflected image.
   // Intersect the reflected ray with the same ellipsoidal wood enclosure.
   vec3 ro=vWorld/vec3(59.6,61.65,59.6),rd=R/vec3(59.6,61.65,59.6);
   float A=dot(rd,rd),B=dot(ro,rd),C=dot(ro,ro)-1.;
   float t=(-B+sqrt(max(0.,B*B-A*C)))/max(A,1.e-8);
   vec3 hit=vWorld+R*max(0.,t);
   vec3 enclosed=roofColor(hit)*1.25+vec3(.014,.025,.022)*uAmbientStrength;
   // Reflected micro-ripples remain readable even when the pond is shaded.
   enclosed*=.91+.18*gardenNoise(p*2.2+grad*7.);
   vec3 reflection=mix(enclosed,vec3(.78,.89,.82),sky);
   float fresnel=.025+.975*pow(1.-NoV,5.);
   float reflectedWeight=max(.26,fresnel);
   float sun=apertureLight(vWorld);
   if(sun>.001)sun*=gardenShadowFast(vWorld);
   vec3 H=normalize(V+uSunDirection);
   float spec=pow(max(0.,dot(H,N)),155.)*.95*sun;
   // Small refracted highlights in sunlit shallows, no artificial foam.
   float shallows=exp(-depth*2.7)*sun;
   float caustic=pow(max(0.,sin(dot(p,vec2(4.4,3.8))+uTime*.65+grad.x*24.)),7.)*.10*shallows;
   vec3 col=mix(body,reflection,reflectedWeight)+uSunTint*(spec+caustic);
   col=mix(col,vec3(.051,.078,.165),uRaw);
   gl_FragColor=vec4(gardenMist(col,vWorld),1.);
   #include <tonemapping_fragment>
   #include <colorspace_fragment>
 }`});
}

// An understated sample of the glowing fungal strands mentioned in chapter 7.07.
// This is a separate preview object; the hand-modelled mushrooms are untouched.
export function makeFungus(surface){
 const group=new THREE.Group();group.name='Bioluminescent strand study';
 const mat=new THREE.MeshBasicMaterial({color:new THREE.Color().setRGB(.14,.66,.42),toneMapped:true});
 for(const [x,z] of [[15,-39],[22,-43],[28,-43],[7,-43],[37,-37],[17,-49]]){
   for(let j=0;j<4;j++){
     const x0=x+Math.sin(j*2.4)*.46,z0=z+Math.cos(j*2.4)*.47,s=surface.sample(x0,z0);
     if(!s||s.wet)continue;
     const a=j*2.399,pts=[];
     for(let k=0;k<6;k++){
       const t=k/5,dx=Math.cos(a)*t*.52,dz=Math.sin(a)*t*.52;
       const h=surface.sample(x0+dx,z0+dz)?.y??s.y;
       pts.push(new THREE.Vector3(x0+dx,h+.025+Math.sin(t*Math.PI)*.11,z0+dz));
     }
     const g=new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts),8,.013,4,false);
     group.add(new THREE.Mesh(g,mat));
   }
 }
 // 24 strands, merged into one draw by the caller if desired. No point lights.
 return group;
}
