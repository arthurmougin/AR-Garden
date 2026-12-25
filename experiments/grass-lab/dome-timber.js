import * as THREE from 'three';

// Structural ribs built into the existing shell, with no free-standing supports.
// The beam section is narrow along the shell and deep perpendicular to it.
export const TIMBER={count:32,width:.72,depth:1.60,segments:48,ringInner:11.59,ringOuter:13.12,ringBottom:59.07,ringTop:60.56};
export function buildDomeTimber(dome,material){
 const {count,width,depth,segments,ringInner,ringOuter,ringBottom,ringTop}=TIMBER;
 const wall=[];dome.updateMatrixWorld(true);dome.traverse(m=>{if(m.isMesh)wall.push(m)});
 // Sample one meridian of the actual original shell, not a second approximate sphere.
 const ray=new THREE.Raycaster(),origin=new THREE.Vector3(),dir=new THREE.Vector3(),profile=[];
 const start=-.095,end=Math.atan2(60.35,12.6);
 for(let j=0;j<=segments;j++){
  const phi=start+(end-start)*j/segments;
  dir.set(Math.cos(phi),Math.sin(phi),0);ray.set(origin,dir);
  const hit=ray.intersectObjects(wall,false)[0];
  if(!hit)throw Error('Missing dome meridian at '+phi);
  profile.push([hit.point.x,hit.point.y]);
 }
 const arc=[0];
 for(let j=1;j<profile.length;j++)arc.push(arc[j-1]+Math.hypot(profile[j][0]-profile[j-1][0],profile[j][1]-profile[j-1][1]));
 // Chamfered rectangular section. s = tangential width; d = depth inward.
 const b=.075,w=width/2;
 const section=[[-w+b,-.18],[w-b,-.18],[w,-.18+b],[w,depth-b],[w-b,depth],[-w+b,depth],[-w,depth-b],[-w,-.18+b]];
 const shades=[.52,.72,.69,.88,1.02,.92,.59,.65];
 const positions=[],uvs=[],tones=[],indices=[];
 const vertex=(p,u,v,t)=>{positions.push(...p);uvs.push(u,v);tones.push(t);return positions.length/3-1};
 function quad(a,b,c,d,u,v0,v1,shade){
  const k=vertex(a,u-.032,v0,shade);vertex(b,u+.032,v0,shade);vertex(c,u+.032,v1,shade);vertex(d,u-.032,v1,shade);
  indices.push(k,k+1,k+2,k,k+2,k+3);
 }
 const plankU=[.082,.226,.365,.50,.65,.79,.929];
 for(let i=0;i<count;i++){
  const theta=(i+.5)*Math.PI*2/count,c=Math.cos(theta),s=Math.sin(theta);
  const tone=.92+.13*Math.sin(i*2.399963),u=plankU[i%plankU.length],phase=(i*.618033988)%1;
  const point=(j,k)=>{
   const [r,y]=profile[j],lo=profile[Math.max(0,j-1)],hi=profile[Math.min(segments,j+1)];
   const dr=hi[0]-lo[0],dy=hi[1]-lo[1],l=Math.hypot(dr,dy),nr=dy/l,ny=-dr/l;
   const [side,inward]=section[k],rr=r-inward*nr;
   return [rr*c-side*s,y-inward*ny,rr*s+side*c];
  };
  for(let j=0;j<segments;j++)for(let k=0;k<section.length;k++){
   const k2=(k+1)%section.length;
   quad(point(j,k),point(j,k2),point(j+1,k2),point(j+1,k),u,arc[j]/5.4+phase,arc[j+1]/5.4+phase,shades[k]*tone);
  }
 }
 // Full wooden compression ring. Keep its inner radius equal to the existing opening.
 // A small bevel catches the reflected light at the rim.
 const q=.095,ringSection=[[ringInner+q,ringBottom],[ringOuter-q,ringBottom],[ringOuter,ringBottom+q],[ringOuter,ringTop-q],[ringOuter-q,ringTop],[ringInner+q,ringTop],[ringInner,ringTop-q],[ringInner,ringBottom+q]];
 const ringShade=[.96,.79,.63,.77,.67,.85,1.05,1.03],resolution=192;
 const ringPoint=(i,k)=>{const a=i/resolution*Math.PI*2,[r,y]=ringSection[k];return [r*Math.cos(a),y,r*Math.sin(a)]};
 const perimeter=Math.PI*(ringInner+ringOuter),repeat=Math.round(perimeter/5.4);
 for(let i=0;i<resolution;i++)for(let k=0;k<8;k++){
  const j=(k+1)%8;
  quad(ringPoint(i,k),ringPoint(i,j),ringPoint(i+1,j),ringPoint(i+1,k),.365,i/resolution*repeat,(i+1)/resolution*repeat,ringShade[k]);
 }
 const geo=new THREE.BufferGeometry();
 geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
 geo.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
 geo.setAttribute('timberShade',new THREE.Float32BufferAttribute(tones,1));
 geo.setIndex(indices);geo.computeBoundingSphere();
 const mesh=new THREE.Mesh(geo,material);mesh.name='Curved timber ribs and oculus ring';mesh.userData.domeTimber=true;
 dome.add(mesh);
 return {mesh,ribs:count,triangles:indices.length/3,openingDiameter:ringInner*2};
}
