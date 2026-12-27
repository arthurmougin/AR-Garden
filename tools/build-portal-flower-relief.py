"""Build a small parallax layer for the exact authored flowers, using HQ RGB and GPU depth."""
from pathlib import Path
from PIL import Image,ImageFilter
import numpy as np,json,struct,math,subprocess
import os
root=Path(os.environ.get('PORTAL_ASSETS','public/assets/portal-25d'));work=Path(os.environ.get('PORTAL_WORK','.gaussian-work/portal-hq'));dw=Path(os.environ.get('PORTAL_DEPTH','.gaussian-work/portal-depth-hq'))
mask=Image.open(work/'flowers-mask.png').convert('L');N=mask.width
box=mask.getbbox();assert box and mask.height==N
# Allow for lateral reprojection; preserve exactly the native angular resolution.
x0=max(0,(box[0]-64)//4*4);y0=max(0,(box[1]-64)//4*4)
x1=min(N,math.ceil((box[2]+64)/4)*4);y1=min(N,math.ceil((box[3]+64)/4)*4)
crop=(x0,y0,x1,y1);m=np.asarray(mask.crop(crop))
clean=Image.open(work/'flowers-clean.png').convert('RGB').crop(crop).convert('RGBA')
clean.putalpha(mask.crop(crop));clean.save(work/'flower-relief.png')
meta=json.loads((dw/'depth.json').read_text());n=meta['n'];anchor=np.array(meta['anchor'],np.float32)
flowers=np.array(json.loads((work/'flowers-anchors.json').read_text())['flowers'],np.float32)
centers=flowers[:,:3].copy();centers[:,1]+=flowers[:,3]*.60
v=centers-anchor;distances=np.linalg.norm(v,axis=1);dirs=v/distances[:,None];uv=np.stack([np.arctan2(dirs[:,2],dirs[:,0])/np.pi+.5,.5-np.arcsin(dirs[:,1])/np.pi],axis=1)*N
face=[np.fromfile(dw/f'face-{i}.bin',dtype='<u2').reshape(n,n) for i in range(5)]
def rays(x,y):
 lon=(np.asarray(x)/N-.5)*np.pi;lat=(.5-np.asarray(y)/N)*np.pi
 return np.stack([np.cos(lat)*np.cos(lon),np.sin(lat),np.cos(lat)*np.sin(lon)],axis=-1)
def depths(rr):
 dx,dy,dz=rr.T;maxd=np.maximum(np.maximum(dx,np.abs(dy)),np.abs(dz));depth=np.zeros(len(rr))
 for i,(f,r,u) in enumerate([(dx,dz,dy),(dz,-dx,dy),(-dz,dx,dy),(dy,-dz,dx),(-dy,-dz,-dx)]):
  sel=(f>=maxd-1e-6)&(f>0)
  a=np.clip(((r[sel]/f[sel]*.5+.5)*n).astype(int),0,n-1);b=np.clip(((u[sel]/f[sel]*.5+.5)*n).astype(int),0,n-1)
  depth[sel]=face[i][b,a]/65535*160/f[sel]
 return depth
pos=[];idx=[];stats=[];fallback=0
def tile(a,b,c,d):
 global fallback
 aa=m[b:d,a:c];ys,xs=np.where(aa>35)
 if not len(xs):return
 xs=xs+x0+a+.5;ys=ys+y0+b+.5
 D=depths(rays(xs,ys));mid=np.array([np.median(xs),np.median(ys)])
 nearest=np.argmin(np.sum((uv-mid)**2,axis=1));ref=distances[nearest]
 valid=D[(D>35)&(D<105)&(abs(D-ref)<12)]
 if len(valid)>=3:
  q10,q90=np.percentile(valid,[10,90])
  if c-a>6 and d-b>6 and q90-q10>2.5:
   u=(a+c)//2;v=(b+d)//2
   for r in [(a,b,u,v),(u,b,c,v),(a,v,u,d),(u,v,c,d)]:tile(*r)
   return
  radial=float(np.median(valid))
 else:
  radial=float(ref);fallback+=1
 # Cards follow local optical depth, not the hill or a common distant plane.
 # Actual visible pixels only, with a tiny forward bias to keep the surface from z-fighting.
 radial-=.10
 lx=max(a,float(xs.min()-x0)-1.5);rx=min(c,float(xs.max()-x0)+1.5)
 ty=max(b,float(ys.min()-y0)-1.5);by=min(d,float(ys.max()-y0)+1.5)
 rr=rays(np.array([lx,rx,rx,lx])+x0,np.array([ty,ty,by,by])+y0)
 k=len(pos);pos.extend(anchor+rr*radial);idx.extend([k,k+1,k+2,k,k+2,k+3]);stats.append(radial)
for y in range(0,m.shape[0],12):
 for x in range(0,m.shape[1],12):
  tile(x,y,min(x+12,m.shape[1]),min(y+12,m.shape[0]))
assert pos and len(stats)>100
p=np.asarray(pos,dtype='<f4');i=np.asarray(idx,dtype='<u4')
(root/'flower-relief.bin').write_bytes(struct.pack('<II',len(p),len(i))+p.tobytes()+i.tobytes())
exe=Path('C:/Program Files/KTX-Software/bin/toktx.exe')
subprocess.run([str(exe),'--t2','--genmipmap','--filter','lanczos3','--target_type','RGBA','--assign_oetf','srgb','--assign_primaries','bt709','--encode','uastc','--uastc_quality','3','--zcmp','18',str(root/'flower-relief.ktx2'),str(work/'flower-relief.png')],check=True)
out={'uv':[x0/N,y0/N,x1/N,y1/N],'size':[x1-x0,y1-y0],'triangles':len(i)//3,'cards':len(stats),'depthRange':[float(min(stats)),float(max(stats))],'depthMedian':float(np.median(stats)),'anchorFallbackCards':fallback,'flowerCount':len(flowers)}
(root/'flower-relief.json').write_text(json.dumps(out,indent=2))
print('FLOWER RELIEF',out, 'bytes',(root/'flower-relief.ktx2').stat().st_size,flush=True)
