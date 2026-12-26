import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

export function simplifyDoor(door:THREE.Group){
 door.updateMatrixWorld(true);
 const hinge=door.getObjectByName('Hinge_Pivot__opens_outward_120deg')!;
 const knob=door.getObjectByName('Knob_Pivot__turn_30deg')!;
 if(!hinge||!knob)throw Error('Missing door animation pivots');
 const bounds=(name:string)=>{const mesh=door.getObjectByName(name) as THREE.Mesh;mesh.geometry.computeBoundingBox();return mesh.geometry.boundingBox!.clone().applyMatrix4(mesh.matrixWorld);};
 const sideBars=['bar_left','bar_right'].map(bounds).sort((a,b)=>a.getCenter(new THREE.Vector3()).x-b.getCenter(new THREE.Vector3()).x);
 const top=bounds('bar_top');
 const aperture={left:sideBars[0].max.x,right:sideBars[1].min.x,bottom:0,top:top.min.y,z:Math.min(sideBars[0].max.z,sideBars[1].max.z,top.max.z)-.003};
 if(!(aperture.right-aperture.left>.7&&aperture.right-aperture.left<1.1&&aperture.top>1.8))throw Error('Unexpected door opening '+JSON.stringify(aperture));
 const materials=new Map<THREE.Material,THREE.MeshLambertMaterial>();
 const batches=new Map<THREE.Object3D,Map<THREE.Material,THREE.BufferGeometry[]>>();
 const originals:THREE.Mesh[]=[];let triangles=0;
 const choosePivot=(o:THREE.Object3D)=>{for(let p=o.parent;p&&p!==door;p=p.parent){if(p===knob||p===hinge)return p;}return door;};
 door.traverse(o=>{
   if(!(o instanceof THREE.Mesh)||Array.isArray(o.material))return;
   const source=o.material as THREE.MeshStandardMaterial;
   if(!materials.has(source))materials.set(source,new THREE.MeshLambertMaterial({name:source.name,color:source.color,map:source.map,side:THREE.DoubleSide,toneMapped:false}));
   const mat=materials.get(source)!;
   const pivot=choosePivot(o),matrix=pivot.matrixWorld.clone().invert().multiply(o.matrixWorld);
   const src=o.geometry,geo=new THREE.BufferGeometry(),p=src.getAttribute('position'),n=src.getAttribute('normal'),u=src.getAttribute('uv');
   const pos=new Float32Array(p.count*3),normal=new Float32Array(p.count*3),uv=new Float32Array(p.count*2);
   for(let i=0;i<p.count;i++){pos.set([p.getX(i),p.getY(i),p.getZ(i)],i*3);normal.set(n?[n.getX(i),n.getY(i),n.getZ(i)]:[0,1,0],i*3);uv.set(u?[u.getX(i),u.getY(i)]:[0,0],i*2);}
   const idx=new Uint32Array(src.index?.count??p.count);for(let i=0;i<idx.length;i++)idx[i]=src.index?src.index.getX(i):i;
   if(matrix.determinant()<0)for(let i=0;i<idx.length;i+=3){const t=idx[i+1];idx[i+1]=idx[i+2];idx[i+2]=t;}
   geo.setAttribute('position',new THREE.BufferAttribute(pos,3));geo.setAttribute('normal',new THREE.BufferAttribute(normal,3));geo.setAttribute('uv',new THREE.BufferAttribute(uv,2));geo.setIndex(new THREE.BufferAttribute(idx,1));geo.applyMatrix4(matrix);
   triangles+=idx.length/3;
   const byMaterial=batches.get(pivot)??new Map<THREE.Material,THREE.BufferGeometry[]>();const list=byMaterial.get(mat)??[];list.push(geo);byMaterial.set(mat,list);batches.set(pivot,byMaterial);originals.push(o);
 });
 const invisible=new THREE.MeshBasicMaterial({visible:false});
 // Keep animated nodes, including knob pivot nested under a mesh. Only replace render primitives.
 for(const mesh of originals){mesh.material=invisible;mesh.geometry=new THREE.BufferGeometry();}
 let calls=0;
 for(const [pivot,byMaterial] of batches)for(const [mat,geometries] of byMaterial){
   const merged=mergeGeometries(geometries,false);if(!merged)throw Error('Door merge failed');
   const mesh=new THREE.Mesh(merged,mat);mesh.name='Batched '+mat.name;mesh.renderOrder=20;pivot.add(mesh);
   geometries.forEach(g=>g.dispose());calls++;
 }
 return {aperture,calls,triangles,originalCalls:originals.length,materials:materials.size};
}

