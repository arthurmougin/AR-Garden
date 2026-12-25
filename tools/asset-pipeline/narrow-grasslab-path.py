from pathlib import Path
import shutil
root=Path(__file__).resolve().parents[2];lab=root/'experiments/grass-lab'
backup=lab/'generated/before-narrow-path';backup.mkdir(exist_ok=True)
for name in ['surface.js','main.js','lighting.js']:
 if not (backup/name).exists():shutil.copy2(lab/name,backup/name)
p=lab/'surface.js';s=p.read_text(encoding='utf-8')
def rep(a,b):
 global s
 assert a in s,a
 s=s.replace(a,b,1)
rep('export class GardenSurface{','''// Reuse the authored winding route, but halve its width and align the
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
export class GardenSurface{''')
rep('this.path=new ProjectedMesh(meshes.path);','this.path=new NarrowPath(meshes.path);')
rep('const w=this.water.height(x,z), path=this.path.height(x,z);\n   return {y,dry:isDry,wet:w>y-.035,path:path>=y-.22 && path<y+1.4,pathY:path};','const w=this.water.height(x,z), onPath=this.path.signedDistance(x,z)>=0;\n   return {y,dry:isDry,wet:w>y-.035,path:onPath,pathY:y};')
a=s.index('   const n=this.res,',s.index(' pathCoverage('));b=s.index('\n }',a)
s=s[:a]+'''   const sd=this.path.signedDistance(x,z);
   if(sd<-.65)return 1;
   // Narrow, natural margins: same continuous route as the soil shader.
   const edge=sd+(noise(x*.92,z*.92,91)-.5)*.37+(noise(x*2.7,z*2.7,59)-.5)*.13;
   return 1-smooth(-.30,.42,edge);'''+s[b:]
rep('const pathOutside=distanceField(path,n,dx),pathInside=distanceField(path,n,dx,true);','')
rep('for(let k=0;k<len;k++){this.dryDistance[k]=dryInside[k]-dryOutside[k];this.pathDistance[k]=pathInside[k]-pathOutside[k];}','for(let k=0;k<len;k++){this.dryDistance[k]=dryInside[k]-dryOutside[k];this.pathDistance[k]=this.path.signedDistance(bounds.min+(k%n+.5)*dx,bounds.min+(Math.floor(k/n)+.5)*dx);}')
rep('smooth(0,1.8,pathOutside[k])','smooth(0,.9,Math.max(0,-this.pathDistance[k]))')
rep('smooth(-.52,1.25,this.pathDistance[k]+(fn.colour-.5)*.55)','smooth(-.26,.32,this.pathDistance[k]+(fn.colour-.5)*.24)')
p.write_text(s,encoding='utf-8')
p=lab/'main.js';s=p.read_text(encoding='utf-8')
rep('surface=new GardenSurface(meshes);surface.originalTerrain=originalTerrain;surface.drawMap($(\'map\'));','surface=new GardenSurface(meshes);surface.originalTerrain=originalTerrain;\n  // The actual soil and grass now share the same narrowed mask. Avoid\n  // rendering the old broad path sheet (or casting its stale shadow).\n  meshes.path.visible=false;surface.drawMap($(\'map\'));\n  diagnostics.path={section:x=>surface.path.section(x),door:surface.path.section(-59.5)};')
rep('doorFloor=surface.sample(-58.5,0)?.y??-2;','doorFloor=surface.sample(-59.5,0)?.y??-2;')
p.write_text(s,encoding='utf-8')
p=lab/'lighting.js';s=p.read_text(encoding='utf-8')
rep("['terrain','dry','path','props','flowers']","['terrain','dry','props','flowers']")
p.write_text(s,encoding='utf-8')
print('Path mask narrowed and portal aligned; source GLB unchanged.')
