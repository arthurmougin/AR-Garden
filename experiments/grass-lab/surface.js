import * as THREE from 'three';
import {fieldNoise,noise} from './noise.js';
export const lerp=(a,b,t)=>a+(b-a)*t;
export const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
export const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t)};
export function rng(seed=1739){return()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}}
export const wave=(x,z)=>fieldNoise(x,z).height;
export const bounds={min:-62,max:62,size:124};
export const regions={
  entrance:{ground:'#4e693a',root:'#294629',tip:'#7fa34e',height:.23,density:1.19,wind:.68},
  meadow:{ground:'#647c38',root:'#365326',tip:'#a0c364',height:.45,density:1.40,wind:1},
  hill:{ground:'#6c8250',root:'#46623b',tip:'#93ae70',height:.22,density:1.14,wind:.16},
  dry:{ground:'#ae8f57',root:'#816032',tip:'#d1b476',height:.60,density:.30,wind:.81},
  shore:{ground:'#4c7045',root:'#315439',tip:'#8db16a',height:.53,density:1.14,wind:.80},
  jungle:{ground:'#34593d',root:'#234631',tip:'#789d57',height:.65,density:1.04,wind:.48},
  woodland:{ground:'#57653c',root:'#35482b',tip:'#86a35d',height:.33,density:.59,wind:.39},
  mushroom:{ground:'#68583e',root:'#435532',tip:'#82965a',height:.15,density:.32,wind:.25}
};
export const regionNames=Object.keys(regions);
for(const r of Object.values(regions)){for(const k of ['ground','root','tip'])r[k+'Color']=new THREE.Color(r[k]);}
const pathColor=new THREE.Color('#a5a58b'), pondColor=new THREE.Color('#648a9e');
const angle=(x,z,cx,cz,rx,rz)=>Math.hypot((x-cx)/rx,(z-cz)/rz);
// profile layout: density, base height, wind, root RGB, tip RGB, meadow,dry,shore,patch height,patch density,patch colour
export const P={density:0,height:1,wind:2,root:3,tip:6,meadow:9,dry:10,shore:11,patchHeight:12,patchDensity:13,patchColour:14};
export const PROFILE_SIZE=15;
function distanceField(mask,n,dx,invert=false){
 const f=new Float32Array(n*n);
 for(let i=0;i<f.length;i++)f[i]=Boolean(mask[i])!==invert?0:999;
 for(let j=0;j<n;j++)for(let i=0;i<n;i++){
   const k=j*n+i;let v=f[k];
   if(i)v=Math.min(v,f[k-1]+dx);
   if(j)v=Math.min(v,f[k-n]+dx);
   if(i&&j)v=Math.min(v,f[k-n-1]+dx*1.414);
   if(i<n-1&&j)v=Math.min(v,f[k-n+1]+dx*1.414);
   f[k]=v;
 }
 for(let j=n-1;j>=0;j--)for(let i=n-1;i>=0;i--){
   const k=j*n+i;let v=f[k];
   if(i<n-1)v=Math.min(v,f[k+1]+dx);
   if(j<n-1)v=Math.min(v,f[k+n]+dx);
   if(i<n-1&&j<n-1)v=Math.min(v,f[k+n+1]+dx*1.414);
   if(i&&j<n-1)v=Math.min(v,f[k+n-1]+dx*1.414);
   f[k]=v;
 }
 return f;
}
export class ProjectedMesh {
  constructor(mesh, step=4){
    this.step=step;this.cells=new Map();this.triangles=[];
    const p=mesh.geometry.attributes.position, ix=mesh.geometry.index;
    const a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3();
    const get=(i,v)=>v.fromBufferAttribute(p,ix?ix.getX(i):i).applyMatrix4(mesh.matrixWorld);
    for(let i=0;i<(ix?.count??p.count);i+=3){
      get(i,a);get(i+1,b);get(i+2,c);
      const den=(b.z-c.z)*(a.x-c.x)+(c.x-b.x)*(a.z-c.z);
      if(Math.abs(den)<1e-8)continue;
      const t=[a.x,a.y,a.z,b.x,b.y,b.z,c.x,c.y,c.z,1/den];
      const id=this.triangles.push(t)-1;
      for(let x=Math.floor(Math.min(a.x,b.x,c.x)/step); x<=Math.floor(Math.max(a.x,b.x,c.x)/step);x++)
      for(let z=Math.floor(Math.min(a.z,b.z,c.z)/step); z<=Math.floor(Math.max(a.z,b.z,c.z)/step);z++){
        const key=x+','+z;if(!this.cells.has(key))this.cells.set(key,[]);this.cells.get(key).push(id);
      }
    }
  }
  height(x,z){
    let h=-Infinity;
    for(const id of this.cells.get(Math.floor(x/this.step)+','+Math.floor(z/this.step))??[]){
      const [ax,ay,az,bx,by,bz,cx,cy,cz,d]=this.triangles[id];
      const u=((bz-cz)*(x-cx)+(cx-bx)*(z-cz))*d;
      const v=((cz-az)*(x-cx)+(ax-cx)*(z-cz))*d;
      if(u>=-1e-5&&v>=-1e-5&&u+v<=1.00001)h=Math.max(h,u*ay+v*by+(1-u-v)*cy);
    }
    return h;
  }
}
// Reuse the authored winding route, but halve its width and align the
// entrance with the portal. The continuous mask is draped on the terrain.
export class NarrowPath {
 constructor(mesh){
   const projected=new ProjectedMesh(mesh),edges=[];
   let lo=Infinity,hi=-Infinity;
   for(const t of projected.triangles){
     for(const [a,b] of [[0,3],[3,6],[6,0]]){
       let ax=t[a],bx=t[b],az=t[a+2],bz=t[b+2];
       lo=Math.min(lo,ax,bx);hi=Math.max(hi,ax,bx);
       if(ax>bx){[ax,bx]=[bx,ax];[az,bz]=[bz,az];}
       if(bx-ax>1e-7)edges.push([ax,bx,az,bz]);
     }
   }
   this.min=lo;this.max=hi;
   this.count=Math.ceil((hi-lo)/.20)+1;
   this.step=(hi-lo)/(this.count-1);
   this.centers=new Float32Array(this.count);
   this.halfWidths=new Float32Array(this.count);
   for(let i=0;i<this.count;i++){
     const x=clamp(lo+i*this.step,lo+1e-5,hi-1e-5);
     let left=Infinity,right=-Infinity;
     for(const [ax,bx,az,bz] of edges)if(x>=ax&&x<=bx){
       const z=lerp(az,bz,(x-ax)/(bx-ax));
       left=Math.min(left,z);right=Math.max(right,z);
     }
     if(!Number.isFinite(left))throw Error('Missing path cross section at '+x);
     // Keep the first metres straight out of the doorway, and gently merge
     // back into the original path before the meadow.
     this.centers[i]=(left+right)*.5*smooth(-55,-43,x);
     this.halfWidths[i]=(right-left)*.25;
   }
 }
 section(x){
   const f=clamp((x-this.min)/this.step,0,this.count-1),i=Math.floor(f),j=Math.min(i+1,this.count-1),t=f-i;
   return {center:lerp(this.centers[i],this.centers[j],t),halfWidth:lerp(this.halfWidths[i],this.halfWidths[j],t)};
 }
 signedDistance(x,z){
   const {center,halfWidth}=this.section(x);
   return Math.min(halfWidth-Math.abs(z-center),x-this.min,this.max-x);
 }
}
export class GardenSurface{
 constructor(meshes){
   this.terrain=new ProjectedMesh(meshes.terrain);
   this.dry=new ProjectedMesh(meshes.dry);
   this.water=new ProjectedMesh(meshes.pond);
   this.path=new NarrowPath(meshes.path);
   this.res=256;
   this.mapPixels=new Uint8Array(this.res*this.res*4);
   this.kind=new Uint8Array(this.res*this.res);
   this.profiles=new Float32Array(this.res*this.res*PROFILE_SIZE);
   this.buildMap();
 }
 sample(x,z) {
   const t=this.terrain.height(x,z);
   if(!Number.isFinite(t))return null;
   const dryY=this.dry.height(x,z), isDry=Number.isFinite(dryY)&&dryY>=t-.35;
   const y=isDry?Math.max(t,dryY):t;
   const w=this.water.height(x,z), onPath=this.path.signedDistance(x,z)>=0;
   return {y,dry:isDry,wet:w>y-.035,path:onPath,pathY:y};
 }
 cell(x,z){
   const i=clamp(Math.floor((x-bounds.min)/bounds.size*this.res),0,this.res-1),j=clamp(Math.floor((z-bounds.min)/bounds.size*this.res),0,this.res-1);return j*this.res+i;
 }
 pathCoverage(x,z,onPath){
   const sd=this.path.signedDistance(x,z);
   if(sd<-.65)return 1;
   // Narrow, natural margins: same continuous route as the soil shader.
   const edge=sd+(noise(x*.92,z*.92,91)-.5)*.37+(noise(x*2.7,z*2.7,59)-.5)*.13;
   return 1-smooth(-.30,.42,edge);
 }
 biome(x,z){const id=this.kind[this.cell(x,z)];return regionNames[id-1]??'entrance';}
 // Bilinear sample of continuous artist fields, avoiding a region decision at every root.
 profileAt(x,z,out){
   const n=this.res, fx=clamp((x-bounds.min)/bounds.size*n-.5,0,n-1),fz=clamp((z-bounds.min)/bounds.size*n-.5,0,n-1);
   const i=Math.floor(fx),j=Math.floor(fz),i1=Math.min(i+1,n-1),j1=Math.min(j+1,n-1),u=fx-i,v=fz-j;
   const a=(j*n+i)*PROFILE_SIZE,b=(j*n+i1)*PROFILE_SIZE,c=(j1*n+i)*PROFILE_SIZE,d=(j1*n+i1)*PROFILE_SIZE, f=this.profiles;
   for(let k=0;k<PROFILE_SIZE;k++)out[k]=(f[a+k]*(1-u)+f[b+k]*u)*(1-v)+(f[c+k]*(1-u)+f[d+k]*u)*v;
   return out;
 }
 buildMap(){
   const n=this.res,dx=bounds.size/n,len=n*n;
   const samples=new Array(len),wet=new Uint8Array(len),dry=new Uint8Array(len),path=new Uint8Array(len);
   for(let j=0;j<n;j++)for(let i=0;i<n;i++){
     const x=bounds.min+(i+.5)*dx,z=bounds.min+(j+.5)*dx,k=j*n+i,s=this.sample(x,z);samples[k]=s;
     if(s?.wet)wet[k]=1;if(s?.dry)dry[k]=1;if(s?.path)path[k]=1;
   }
   this.waterDistance=distanceField(wet,n,dx);
   const dryOutside=distanceField(dry,n,dx),dryInside=distanceField(dry,n,dx,true);
   
   this.dryDistance=new Float32Array(len);
   this.pathDistance=new Float32Array(len);
   for(let k=0;k<len;k++){this.dryDistance[k]=dryInside[k]-dryOutside[k];this.pathDistance[k]=this.path.signedDistance(bounds.min+(k%n+.5)*dx,bounds.min+(Math.floor(k/n)+.5)*dx);}
   const names=regionNames;
   for(let j=0;j<n;j++)for(let i=0;i<n;i++){
     const k=j*n+i,s=samples[k],x=bounds.min+(i+.5)*dx,z=bounds.min+(j+.5)*dx;
     const fn=fieldNoise(x,z),X=x+fn.wx,Z=z+fn.wz;
     const weights=new Float32Array(names.length);weights[0]=1;
     const apply=(name,w)=>{w=clamp(w);for(let a=0;a<weights.length;a++)weights[a]*=1-w;weights[names.indexOf(name)]+=w;};
     // Organic, overlapping ecological transitions. Only physical masks are exact.
     apply('meadow',1-smooth(.73,1.31,angle(X,Z,0,2,27,22)));
     apply('woodland',smooth(-7,13,X)*smooth(12,28,Z));
     apply('jungle',smooth(10,30,X)*smooth(12,31,Z));
     apply('mushroom',smooth(-9,12,X)*(1-smooth(-34,-18,Z)));
     apply('hill',smooth(15,35,X)*smooth(-.1,2.7,s?.y??0)*(1-smooth(18,34,Math.abs(Z))));
     apply('shore',1-smooth(.7,5.3,this.waterDistance[k]+(fn.density-.5)*2));
     apply('dry',smooth(-5.4,4.0,this.dryDistance[k]+(fn.colour-.5)*3.2));
     let dominant=0,dr=0,ht=0,wind=0,RGB=[0,0,0],tip=[0,0,0],ground=[0,0,0];
     for(let a=0;a<names.length;a++){
       const w=weights[a],r=regions[names[a]];if(w>weights[dominant])dominant=a;
       dr+=r.density*w;ht+=r.height*w;wind+=r.wind*w;
       RGB[0]+=r.rootColor.r*w;RGB[1]+=r.rootColor.g*w;RGB[2]+=r.rootColor.b*w;
       tip[0]+=r.tipColor.r*w;tip[1]+=r.tipColor.g*w;tip[2]+=r.tipColor.b*w;
       ground[0]+=r.groundColor.r*w;ground[1]+=r.groundColor.g*w;ground[2]+=r.groundColor.b*w;
     }
     // Path margin gently thins vegetation, but root rejection uses the actual path triangles.
     const pathMargin=.85+.15*smooth(0,.9,Math.max(0,-this.pathDistance[k]));
     dr*=pathMargin;
     const a=k*PROFILE_SIZE;
     this.profiles.set([dr,ht,wind,...RGB,...tip,weights[names.indexOf('meadow')],weights[names.indexOf('dry')],weights[names.indexOf('shore')],fn.height,fn.density,fn.colour],a);
     const id=s? (s.wet?10:s.path?11:dominant+1):0;this.kind[k]=id;
     const b=k*4;
     for(let v=0;v<3;v++)this.mapPixels[b+v]=Math.round(clamp(ground[v])*255);
     // Alpha stores a continuous path material mask, independent of geometry.
     const pathW=smooth(-.26,.32,this.pathDistance[k]+(fn.colour-.5)*.24);
     this.mapPixels[b+3]=Math.round(pathW*255);
   }
   const texture=new THREE.DataTexture(this.mapPixels,n,n,THREE.RGBAFormat);
   texture.magFilter=THREE.LinearFilter;texture.minFilter=THREE.LinearFilter;texture.needsUpdate=true;
   this.texture=texture;
   // Extra height field for the pond and ground-hugging mist only. No change to
   // the validated scatter, growth map, biome palette or mesh sampling.
   const elevation=new Uint8Array(len*4);
   for(let k=0;k<len;k++){
     elevation[k*4]=Math.round(clamp(((samples[k]?.y??-3)+10)/30)*255);
     elevation[k*4+3]=255;
   }
   this.heightTexture=new THREE.DataTexture(elevation,n,n,THREE.RGBAFormat);
   this.heightTexture.magFilter=this.heightTexture.minFilter=THREE.LinearFilter;
   this.heightTexture.needsUpdate=true;
 }
 drawMap(canvas){
   const c=canvas.getContext('2d'),n=this.res,buf=new ImageData(n,n),color=new THREE.Color();
   for(let i=0;i<n*n;i++){
     const id=this.kind[i],a=i*4;
     if(!id)color.set('#18251b');else if(id===10)color.copy(pondColor);
     else{color.setRGB(this.mapPixels[a]/255,this.mapPixels[a+1]/255,this.mapPixels[a+2]/255);color.lerp(pathColor,this.mapPixels[a+3]/255);}
     color.convertLinearToSRGB();buf.data[a]=Math.round(clamp(color.r)*255);buf.data[a+1]=Math.round(clamp(color.g)*255);buf.data[a+2]=Math.round(clamp(color.b)*255);buf.data[a+3]=255;
   }
   const temp=document.createElement('canvas');temp.width=temp.height=n;temp.getContext('2d').putImageData(buf,0,0);c.drawImage(temp,0,0,canvas.width,canvas.height);
   const map=v=>(v-bounds.min)/bounds.size*canvas.width;
   c.font='bold 12px system-ui';c.fillStyle='#f9f4dd';c.textAlign='left';c.shadowColor='#18251b';c.shadowBlur=3;
   c.fillText('Door →',map(-58),map(0));c.beginPath();c.arc(map(50),map(0),3,0,Math.PI*2);c.fill();c.fillText('Tree',map(28),map(-7));
 }
}
export function densityFor(x,z,p,style,quality,multiplier){
   const d=Math.hypot(x+59.5,z),close=1-smooth(13,42,d),fore=1-smooth(4,17,d),middle=1-smooth(45,105,d);
   // Higher baseline and stronger near coverage; exact pool cap in grass.js.
   const baseline=style==='fine'?39:(style==='cards'||style==='brush')?7.2:13.0;
   let density=baseline*(.49+middle*.67+close*2.25+fore*3.1)*p[P.density]*quality*multiplier;
   const patch=p[P.patchDensity],dry=p[P.dry];
   // More coherent density variation, dry/loamy areas retain exposed ground.
   const dense=lerp(.60,1.45,smooth(.12,.87,patch));
   density*=lerp(dense,smooth(.24,.80,patch)*1.45,dry);
   return density;
}
