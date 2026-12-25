import * as THREE from 'three';
import {rng,P,PROFILE_SIZE} from './surface.js';

const url=n=>new URL('./generated/painted/'+n,import.meta.url).href;
const random=rng(27621);
const DOOR={x:-59.5,z:0};
// The native brush silhouettes use X as their narrow/front axis. Rotate that axis toward the portal.
const faceDoor=(x,z,nx,nz)=>Math.atan2(DOOR.x-x,DOOR.z-z)-Math.atan2(nx,nz);
const r=(a,b)=>a+(b-a)*random();
const temp=new THREE.Object3D();
const mat4=(x,y,z,sx,sy,sz,yaw)=>{temp.position.set(x,y,z);temp.scale.set(sx,sy,sz);temp.rotation.set(0,yaw,0);temp.updateMatrix();return temp.matrix.clone()};
const files=['tree','ivy','ivy-branch','acacia','flower-red','flower-white','mushroom-red-stem','mushroom-red-cap','mushroom-glow-1','mushroom-glow-2','mushroom-glow-3','flower-blue','acacia-detail','mushroom-painted-cream','mushroom-painted-violet'];
export async function makePaintedGarden(loader,surface,legacyFlowers,attachMist,dome){
 const [models,placements]=await Promise.all([Promise.all(files.map(n=>loader.loadAsync(url(n+'.glb')))),fetch(url('placements.json')).then(r=>{if(!r.ok)throw Error('Missing painted placements');return r.json()})]);
 const byName=Object.fromEntries(files.map((n,i)=>[n,models[i].scene]));
 const root=new THREE.Group(),flowerRoot=new THREE.Group(),glowRoot=new THREE.Group();
 root.name='Open Brush artwork';flowerRoot.name='Painted meadow flowers';glowRoot.name='SoftHighlighter mushrooms';
 const flowerAnchors=[],ivyColonies=[],profile=new Float32Array(PROFILE_SIZE);
 const numbers={flowers:0,mushrooms:0,glowingMushrooms:0,ivy:0,acacia:1,tree:1,forest:0,blueFlowers:0};
 function meshParts(n){const parts=[];byName[n].updateMatrixWorld(true);byName[n].traverse(m=>{if(m.isMesh){const g=m.geometry.clone();g.applyMatrix4(m.matrixWorld);if(!g.attributes.normal)g.computeVertexNormals();
   if(n==='ivy'&&g.attributes.color){const c=g.attributes.color;for(let i=0;i<c.count;i++){
    const r=c.getX(i),gg=c.getY(i),b=c.getZ(i),l=.2126*r+.7152*gg+.0722*b;
    if(l>.42){const k=(.42+(l-.42)*.32)/l;c.setXYZ(i,r*k,gg*k,b*k);}
   }}
   parts.push({geo:g,mat:m.material})}});return parts;}
 function material(old,kind){
  let mat=old.clone();
  if(kind==='glow'){
   mat=new THREE.MeshBasicMaterial({name:'SoftHighlighter emission',map:old.map,vertexColors:true,color:new THREE.Color().setRGB(1.7,1.7,1.7),side:THREE.DoubleSide,transparent:true,opacity:.57,depthWrite:false,blending:THREE.AdditiveBlending});
  }else{ mat.side=THREE.DoubleSide;mat.roughness=Number.isFinite(mat.roughness)?THREE.MathUtils.clamp(mat.roughness,.24,1):.9;mat.metalness=0; }
  return attachMist(mat,kind);
 }
 function place(n,matrices,parent,kind,colors){
  for(const p of meshParts(n)){
   const mat=material(p.mat,kind);
   if(colors){const attr=p.geo.attributes.color;if(attr){for(let j=0;j<attr.count;j++)attr.setXYZ(j,1,1,1);attr.needsUpdate=true;}}
   const inst=new THREE.InstancedMesh(p.geo,mat,matrices.length);inst.name=n;
   for(let i=0;i<matrices.length;i++){inst.setMatrixAt(i,matrices[i]);if(colors)inst.setColorAt(i,colors[i])}
   inst.instanceMatrix.needsUpdate=true;
   inst.computeBoundingSphere();if(inst.boundingSphere)inst.boundingSphere.radius+=1.1;
   parent.add(inst);
  }
 }
 function stationary(n,transform,parent,kind){for(const p of meshParts(n)){const obj=new THREE.Mesh(p.geo,material(p.mat,kind));obj.name=n;obj.applyMatrix4(transform);parent.add(obj);}}
 stationary('tree',new THREE.Matrix4(),root,'painted-tree');
 // The old origin was buried five metres below the Sahara plane; anchor the actual lowest vertex to the dry surface.
 const acaciaX=-25.6168,acaciaZ=33.2761,acaciaScale=12.6;
 const acaciaY=(surface.sample(acaciaX,acaciaZ)?.y??.44)+.02198433*acaciaScale-.4;
 const acaciaTransform=mat4(acaciaX,acaciaY,acaciaZ,acaciaScale,acaciaScale,acaciaScale,faceDoor(acaciaX,acaciaZ,-.78917,.61417));
 stationary('acacia',acaciaTransform,root,'painted-tree');
 stationary('acacia-detail',acaciaTransform,root,'painted-tree');
 // Legacy forest geometry is included in painted props, with corrected foliage colours.
 numbers.forest=5;
 // Restore precisely the old 321 flower anchor positions, using authored red & white flowers.
 const pos=legacyFlowers.geometry.attributes.position,reds=[],whites=[],blues=[];
 if(pos.count%20!==0)throw Error('Unexpected flower placeholder topology');
 const min=new THREE.Vector3(),max=new THREE.Vector3(),v=new THREE.Vector3();
 for(let i=0;i<pos.count;i+=20){
   min.set(Infinity,Infinity,Infinity);max.set(-Infinity,-Infinity,-Infinity);
   for(let j=i;j<i+20;j++){v.fromBufferAttribute(pos,j);min.min(v);max.max(v);}
   const x=(min.x+max.x)/2,z=(min.z+max.z)/2,y=surface.sample(x,z)?.y??min.y;
   surface.profileAt(x,z,profile);
   const h=Math.max(.30,(max.y-min.y)*1.24,profile[P.height]*1.65)*r(.85,1.25),yaw=r(0,Math.PI*2);
   const flowerChoice=random(),isWhite=flowerChoice<.40,isBlue=flowerChoice>=.40&&flowerChoice<.65;
   // Red drawing has a naturally narrower corolla: enlarge width separately from stem height.
   const sy=isWhite?h:isBlue?h*1.4:h*1.65,sw=isWhite?h:isBlue?h*1.4:h*1.95;
   flowerAnchors.push({x,y,z,h:sy,red:!isWhite&&!isBlue,blue:isBlue});
   (isWhite?whites:isBlue?blues:reds).push(mat4(x,y+.008,z,sw,sy,sw,yaw));numbers.flowers++;if(isBlue)numbers.blueFlowers++;
 }
 place('flower-red',reds,flowerRoot,'flower-wind');place('flower-white',whites,flowerRoot,'flower-wind');if(blues.length)place('flower-blue',blues,flowerRoot,'flower-wind');
 // Each original cap was paired with its closest original stem to recover location/height.
 const stems=[],caps=[],colors=[],glows=[[],[],[]],glowLights=[],newMushrooms=[[],[]];let opaqueIndex=0;
 // Recover each glowing brush's own hue from the native vertex colors.
 const glowColors=[1,2,3].map(i=>{
   const sum=new THREE.Color(0,0,0);let weight=0;
   byName['mushroom-glow-'+i].traverse(m=>{
     const c=m.geometry?.attributes.color;if(!c)return;
     for(let j=0;j<c.count;j++){
       const r=c.getX(j),g=c.getY(j),b=c.getZ(j),w=Math.max(r,g,b);
       sum.r+=r*w;sum.g+=g*w;sum.b+=b*w;weight+=w;
     }
   });
   if(weight<=0)return new THREE.Color().setRGB(1,.72,.24);
   sum.multiplyScalar(1/Math.max(sum.r,sum.g,sum.b,1e-5));
   return sum.lerp(new THREE.Color().setRGB(1,.88,.68),.16);
 });
 for(const a of placements.mushrooms){
   const y=surface.sample(a.x,a.z)?.y??a.bottom, h=THREE.MathUtils.clamp(a.top-(surface.originalTerrain?.height(a.x,a.z)??y),.6,8.5),yaw=r(0,Math.PI*2);
   // A few bioluminescent specimens, most retain the authored opaque red mushroom.
   if(random()<.25){const i=Math.floor(random()*3),w=r(.8,1.2);const front=[[-.995553,.094206],[-.997455,-.071294],[-.983879,-.178838]][i];
    glows[i].push(mat4(a.x,y,a.z,h*w,h,h*w,faceDoor(a.x,a.z,...front)));numbers.glowingMushrooms++;
    // A soft extended emitter at the luminous cap, not a second sun.
    glowLights.push({x:a.x,y:y+h*.72,z:a.z,radius:THREE.MathUtils.clamp(3+h*1.5,4.5,12.5),core:.42*h+.35,color:glowColors[i]});
   }
   else{
    const w=THREE.MathUtils.clamp(a.width/h,.55,2.1)*r(.85,1.18),stemW=w*r(.58,1.33);
    const depth=r(.8,1.2),variant=opaqueIndex++%5;
    if(variant===1||variant===3){
     const i=variant===1?0:1,baseOffset=i===0?.077018:.066341;
     newMushrooms[i].push(mat4(a.x,y+h*baseOffset,a.z,h*w,h,h*w*depth,yaw));
    }else{stems.push(mat4(a.x,y,a.z,h*stemW,h,h*stemW,yaw));caps.push(mat4(a.x,y,a.z,h*w,h,h*w*depth,yaw));}
    // COLOR_0 in the original GLB is normalized linear RGB. Restore each cap's own color.
    random();r(.8,1.3); // preserve established scatter / shape random stream
    const rgb=a.capRGB??[255,111,46];if(variant!==1&&variant!==3)colors.push(new THREE.Color().setRGB(...rgb.map(c=>c/255)));
    numbers.mushrooms++;
   }
 }
 place('mushroom-red-stem',stems,root,'mushroom');place('mushroom-red-cap',caps,root,'mushroom',colors);
 for(let i=0;i<2;i++)if(newMushrooms[i].length)place(['mushroom-painted-cream','mushroom-painted-violet'][i],newMushrooms[i],root,'mushroom');
 numbers.mushroomCream=newMushrooms[0].length;numbers.mushroomViolet=newMushrooms[1].length;
 for(let i=0;i<3;i++)if(glows[i].length)place('mushroom-glow-'+(i+1),glows[i],glowRoot,'glow');
 // Irregular, seeded ivy colonies. Repeat the authored module along connected meandering stems,
 // raycasting against the actual interior shell, rather than distributing evenly around a ground ring.
 const ivy=[],ir=rng(93681),rr=(a,b)=>a+(b-a)*ir();
 const ray=new THREE.Raycaster(),worldUp=new THREE.Vector3(0,1,0),wallMeshes=[];
 dome.updateMatrixWorld(true);dome.traverse(m=>{if(m.isMesh&&!m.userData.domeTimber)wallMeshes.push(m)});
 const wall=(angle,y)=>{
   ray.set(new THREE.Vector3(0,y,0),new THREE.Vector3(Math.cos(angle),0,Math.sin(angle)));
   return ray.intersectObjects(wallMeshes,false)[0]?.point??null;
 };
 const chosen=[];
 for(let attempt=0;attempt<110&&chosen.length<12;attempt++){
   const a=rr(-Math.PI,Math.PI);
   if(Math.abs(a)>1.65)continue; // avoid near-side walls outside the portal view
   // The mushroom grove may now receive climbing ivy behind it.
   if(chosen.some(b=>Math.abs(Math.atan2(Math.sin(a-b),Math.cos(a-b)))<.22))continue;
   const ground=surface.sample(Math.cos(a)*57.6,Math.sin(a)*57.6);
   if(!ground||ground.wet)continue;
   chosen.push(a);
   const branches=2+Math.floor(rr(0,4)),height=rr(3.0,23);
   ivyColonies.push({angle:a,base:ground.y,height});
   for(let j=0;j<branches;j++){
     let y=ground.y+rr(-.25,2.1),ang=a+rr(-.044,.044),lean=rr(-.014,.014);
     const top=ground.y+height*rr(.38,1.10);
     while(y<top){
       const scale=rr(1.4,2.9),p=wall(ang,y);
       if(!p)break;
       // Tangent frame on the curved inner wall, +Z toward the room.
       const inward=p.clone().negate().normalize();
       const up=worldUp.clone().addScaledVector(inward,-worldUp.dot(inward)).normalize();
       const side=up.clone().cross(inward).normalize();
       const pos=p.clone().addScaledVector(inward,.17+scale*.12);
       const m=new THREE.Matrix4().makeBasis(side,up,inward)
         .multiply(new THREE.Matrix4().makeRotationZ(rr(-.32,.32)))
         .scale(new THREE.Vector3(scale*rr(.72,1.08),scale,scale*.86));
       m.setPosition(pos);ivy.push(m);numbers.ivy++;
       const step=scale*rr(.68,.95);y+=step;ang+=lean*step*.25+rr(-.015,.015);
     }
   }
 }
 // Taller, irregular patches of the same hand-painted ivy. The densest
 // lateral growth is around 25-32m; the upper quarter is mostly exposed timber.
 const tallRandom=rng(422917),tr=(a,b)=>a+(b-a)*tallRandom();
 const originalIvy=ivy.length,allWall=[];
 dome.traverse(m=>{if(m.isMesh)allWall.push(m)});
 const ivyWall=(angle,y)=>{
   ray.set(new THREE.Vector3(0,y,0),new THREE.Vector3(Math.cos(angle),0,Math.sin(angle)));
   const hit=ray.intersectObjects(allWall,false)[0]?.point;
   if(!hit)return null;
   // Roots and leaf planes sit just inside the surface, including the timber ribs.
   return hit.clone().addScaledVector(hit.clone().negate().normalize(),.42);
 };
 function segment(a,b,normal,width,twist){
   const up=b.clone().sub(a),length=up.length();if(length<.1)return;
   up.normalize();
   const inward=normal.clone().addScaledVector(up,-normal.dot(up)).normalize();
   const side=up.clone().cross(inward).normalize(),scale=length/1.03;
   const m=new THREE.Matrix4().makeBasis(side,up,inward)
     .multiply(new THREE.Matrix4().makeRotationZ(twist))
     .scale(new THREE.Vector3(width,scale,width*.85));
   m.setPosition(a);ivy.push(m);numbers.ivy++;
 }
 function climbing(angle,start,top,spread,phase){
   const span=top-start;
   if(span<2)return;
   // Divergent branches keep a connected base but wander across the wooden bays.
   const get=y=>{
     const t=(y-start)/span;
     return ivyWall(angle+spread*t+.045*Math.sin(t*4.8+phase)*Math.sin(t*Math.PI),y);
   };
   let y=start,a=get(y);
   while(a&&y<top-.25){
     const y2=Math.min(top,y+tr(2.35,3.8)),b=get(y2);
     if(!b)break;
     segment(a,b,a.clone().negate().normalize(),tr(2.55,3.9),tr(-.12,.12));
     a=b;y=y2;
   }
 }
 // Reuse a subset of the low colonies as continuous sources for taller vines.
 // Add a few independent colonies between them; no regular ring or uniform belt.
 const tall=[];
 for(let i=0;i<chosen.length;i++)if(i%3!==1)tall.push(chosen[i]+tr(-.035,.035));
 // Deliberate irregular colonies behind the mushroom grove, without touching the fungi.
 for(const a of [-.70,-1.10,-1.49,-.40,.08,.42])if(!tall.some(b=>Math.abs(a-b)<.18))tall.push(a+tr(-.055,.055));
 for(let attempts=0;tall.length<15&&attempts<90;attempts++){
   const a=tr(-Math.PI,Math.PI);
   if(Math.abs(a)>1.65)continue;
   if(tall.some(b=>Math.abs(Math.atan2(Math.sin(a-b),Math.cos(a-b)))<.24))continue;
   tall.push(a);
 }
 for(let i=0;i<tall.length;i++){
   const a=tall[i],ground=surface.sample(Math.cos(a)*57.6,Math.sin(a)*57.6);
   if(!ground||ground.wet)continue;
   const base=ground.y,roll=tr(0,1);
   const top=Math.abs(a)<.62?tr(34,48):roll<.28?tr(10,18):roll<.62?tr(19,28):tr(29,38);
   const phase=tr(0,6.28);
   const lean=tr(-.12,.12);
   climbing(a,base,top,lean,phase);
   climbing(a+tr(-.038,.038),base+tr(0,2.4),top-tr(2,7),-lean+tr(-.08,.08),phase+1.3);
   // Lower stems spread into fuller leafy crowns at mid-height, not a continuous stripe.
   for(let j=0;j<(top<20?2:top<29?3:4);j++){
     const start=Math.max(base+1,top-tr(6,Math.min(18,Math.max(7,top-base-1)))),along=lean*(start-base)/Math.max(1,top-base);
     climbing(a+along+tr(-.045,.045),start,Math.min(top+tr(-1,4),49),tr(.05,.17)*(j%2?1:-1),phase+j*1.6);
   }
   ivyColonies.push({angle:a,base,height:top-base});
 }
 numbers.ivyTall=ivy.length-originalIvy;
 // One hanging tendril, split into a longer central strand and a shorter offshoot.
 // It attaches to the lower face of the actual wooden ring, not an invisible point in the sky.
 const hangingBefore=ivy.length,hangAngle=.36;
 function hanging(angle,drop,phase){
   const point=t=>{
     const a=angle+.045*Math.sin(t*5+phase)*t;
     const radius=12.4-1.6*t+.38*Math.sin(t*8+phase)*t;
     return new THREE.Vector3(radius*Math.cos(a),59.15-drop*t,radius*Math.sin(a));
   };
   const n=Math.ceil(drop/2.25);
   for(let j=0;j<n;j++){
     const a=point(j/n),b=point((j+1)/n),normal=new THREE.Vector3(-Math.cos(angle),.13,-Math.sin(angle));
     segment(a,b,normal,tr(1.7,2.65)*(1-.18*j/n),tr(-.16,.16));
   }
 }
 hanging(hangAngle,13.2,.3);hanging(hangAngle+.038,7.2,2.2);
 numbers.ivyHanging=ivy.length-hangingBefore;
 numbers.ivyColonies=ivyColonies.length;
 // Spatial batches retain instancing while allowing wall sectors outside the
 // narrow AR portal to be frustum-culled rather than submitting all foliage.
 const ivyBins=Array.from({length:8},()=>[]);
 for(const m of ivy){
   const a=Math.atan2(m.elements[14],m.elements[12]);
   if(Math.abs(a)>1.90)continue; // cull the far side of the door's blind sectors
   const bin=Math.min(7,Math.floor((a+Math.PI)/(2*Math.PI)*8));
   ivyBins[bin].push(m);
 }
 for(const batch of ivyBins)if(batch.length){
   // Share native brush art, leaf colours and the existing branch mesh.
   place('ivy-branch',batch,root,'painted-tree');place('ivy',batch,root,'painted-tree');
 }
 root.add(flowerRoot,glowRoot);
 return {root,flowerRoot,glowRoot,numbers,flowerAnchors,ivyColonies,glowLights};
}
