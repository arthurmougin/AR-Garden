import * as THREE from 'three';
import {mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js';

// The isolated fairy ring nearest the entrance, not the second ring deeper in the grove.
export const mushroomRing={x:6.75,z:-48.2,radius:2.9,support:5.7};
const {x:cx,z:cz,radius,support}=mushroomRing;
const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t)};
const norm=Math.hypot(cx+59.5,cz),ax=(cx+59.5)/norm,az=cz/norm;
export function ringLift(x,z){
 const dx=x-cx,dz=z-cz,rad=Math.hypot(dx,dz),away=dx*ax+dz*az;
 return (1-smooth(radius,support,rad))*(.08+1.12*smooth(-2.2,2.4,away));
}
// Full exclusion plus a narrow feather beyond the outer edge (includes a blade overhang buffer).
export function ringGrassCoverage(x,z){return smooth(radius+.3,radius+1.05,Math.hypot(x-cx,z-cz));}

// Locally subdivide the original terrain so the small sculpted mound is not faceted.
// Outside the mound's support, all vertices stay at their original coordinates.
export function sculptMushroomRing(mesh){
 const old=mesh.geometry,source=old.index?old.toNonIndexed():old;
 const p=source.attributes.position,c=source.attributes.color;
 const positions=[],colors=[];
 const v=i=>[p.getX(i),p.getY(i),p.getZ(i),c.getX(i),c.getY(i),c.getZ(i),c.itemSize===4?c.getW(i):1];
 const mid=(a,b)=>a.map((x,i)=>(x+b[i])*.5);
 function emit(a){positions.push(a[0],a[1]+ringLift(a[0],a[2]),a[2]);colors.push(...a.slice(3,3+c.itemSize));}
 function intersects(a,b,d){
  return Math.min(a[0],b[0],d[0])<=cx+support&&Math.max(a[0],b[0],d[0])>=cx-support&&
   Math.min(a[2],b[2],d[2])<=cz+support&&Math.max(a[2],b[2],d[2])>=cz-support;
 }
 function triangle(a,b,d,depth){
  if(depth>0&&intersects(a,b,d)){
   const ab=mid(a,b),bd=mid(b,d),da=mid(d,a);
   triangle(a,ab,da,depth-1);triangle(ab,b,bd,depth-1);triangle(da,bd,d,depth-1);triangle(ab,bd,da,depth-1);
  }else{emit(a);emit(b);emit(d);}
 }
 for(let i=0;i<p.count;i+=3)triangle(v(i),v(i+1),v(i+2),3);
 const output=new THREE.BufferGeometry();
 output.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
 output.setAttribute('color',new THREE.Float32BufferAttribute(colors,c.itemSize));
 mesh.geometry=mergeVertices(output,1e-4);
 mesh.geometry.computeVertexNormals();mesh.geometry.computeBoundingSphere();mesh.geometry.computeBoundingBox();
 output.dispose();if(source!==old)source.dispose();old.dispose();
}
