"""Native terrain, clean high-quality foundation and one depth-fitted authored object card cloud."""
from pathlib import Path
from PIL import Image,ImageFilter
import numpy as np,json,struct,math,subprocess,shutil,hashlib
import os
root=Path(os.environ.get('PORTAL_ASSETS','public/assets/portal-25d'));work=Path(os.environ.get('PORTAL_WORK','.gaussian-work/portal-hq'));dw=Path(os.environ.get('PORTAL_DEPTH','.gaussian-work/portal-depth-hq'))
meta=json.loads((dw/'depth.json').read_text());source=json.loads((work/'hybrid-source.json').read_text())
n=meta['n'];anchor=np.array(meta['anchor'],np.float32)
assert np.allclose(anchor,source['anchor'])
mask=Image.open(work/'hybrid-mask.png').convert('L');N=mask.width
assert mask.height==N==5120
m=np.asarray(mask)
boxes=mask.getbbox();assert boxes
print('OBJECT MASK',boxes,'visible coverage',round(float((m>32).mean())*100,3),flush=True)
foundation=Image.open(work/'hybrid-foundation.png').convert('RGBA');foundation.putalpha(mask);foundation.save(work/'hybrid-foundation-alpha.png')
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
pos=[];idx=[];stats=[];fits=0
def tile(x0,y0,x1,y1):
 global fits
 sub=m[y0:y1,x0:x1];ys,xs=np.where(sub>36)
 if not len(xs):return
 # Use masked optical depths, not the surroundings. Work at the original 5K angular resolution.
 xs=xs+x0+.5;ys=ys+y0+.5
 if len(xs)>900:
  st=math.ceil(len(xs)/900);sx=xs[::st];sy=ys[::st]
 else:sx=xs;sy=ys
 rr=rays(sx,sy);D=depths(rr);valid=(D>.2)&(D<145)
 if not valid.any():return
 q10,med,q90=np.percentile(D[valid],[10,50,90])
 if min(x1-x0,y1-y0)>8 and ((q90-q10)>max(.7,med*.09) or (med<20 and min(x1-x0,y1-y0)>16)):
  mx=(x0+x1)//2;my=(y0+y1)//2
  for a,b,c,d in [(x0,y0,mx,my),(mx,y0,x1,my),(x0,my,mx,y1),(mx,my,x1,y1)]:tile(a,b,c,d)
  return
 # Masking removes background pixels. A robust planar fit preserves the orientation of large objects.
 valid &= abs(D-med)<max(.6,med*.14)
 p=rr[valid]*D[valid,None];center=rays(np.array([(x0+x1)/2]),np.array([(y0+y1)/2]))[0]
 if len(p)<1:return
 radial=float(np.median(D[valid]))
 # Include antialiased edge pixels; do not extend beyond the tile into other geometry.
 lx=max(x0,xs.min()-1.5);rx=min(x1,xs.max()+1.5);ty=max(y0,ys.min()-1.5);by=min(y1,ys.max()+1.5)
 corner=rays(np.array([lx,rx,rx,lx]),np.array([ty,ty,by,by]))
 ds=np.full(4,radial-.08)
 if len(p)>=12:
  central=np.median(p,axis=0)
  try:
   _,_,vh=np.linalg.svd(p-central,full_matrices=False);normal=vh[-1]
   if np.dot(normal,center)<0:normal=-normal
   h=float(np.dot(normal,central));den=corner@normal
   ts=(h-.06)/np.maximum(.001,den)
   if np.dot(normal,center)>.35 and min(ts)>radial*.8 and max(ts)<radial*1.2:
    ds=ts;fits+=1
  except np.linalg.LinAlgError:pass
 k=len(pos);pos.extend(anchor+corner*ds[:,None]);idx.extend([k,k+1,k+2,k,k+2,k+3]);stats.append(radial)
for y in range((boxes[1]//32)*32,boxes[3],32):
 for x in range((boxes[0]//32)*32,boxes[2],32):
  tile(x,y,min(x+32,N),min(y+32,N))
assert len(stats)>100
p=np.asarray(pos,dtype='<f4');i=np.asarray(idx,dtype='<u4')
(root/'hybrid-objects.bin').write_bytes(struct.pack('<II',len(p),len(i))+p.tobytes()+i.tobytes())
for name in ['terrain','dome']:shutil.copy2(work/f'hybrid-{name}.bin',root/f'hybrid-{name}.bin')
# Keep the entire HQ angular definition. Alpha is the authored visible prop silhouette;
# RGB is the clean environment without those props or the painted meadow flowers.
exe=Path('C:/Program Files/KTX-Software/bin/toktx.exe')
target=root/'hybrid-foundation.ktx2'
subprocess.run([str(exe),'--t2','--genmipmap','--filter','lanczos3','--target_type','RGBA','--assign_oetf','srgb','--assign_primaries','bt709','--encode','etc1s','--clevel','4','--qlevel','255','--threads','6',str(target),str(work/'hybrid-foundation-alpha.png')],check=True)
out={**source,'objectTriangles':len(i)//3,'cards':len(stats),'fittedCards':fits,'objectDepthRange':[float(min(stats)),float(max(stats))],'foundationSize':[N,N],'foundationBytes':target.stat().st_size}
(root/'hybrid.json').write_text(json.dumps(out,indent=2))
# Transport chunks are reassembled into one normal GPU-compressed KTX2 before deployment.
partsdir=root/'hybrid-texture-parts';partsdir.mkdir(exist_ok=True)
data=target.read_bytes();parts=[]
for n,start in enumerate(range(0,len(data),850000)):
 part=f'hybrid-foundation.ktx2.{n:02}.part';(partsdir/part).write_bytes(data[start:start+850000]);parts.append(part)
(partsdir/'manifest.json').write_text(json.dumps({'hybrid-foundation.ktx2':{'bytes':len(data),'sha256':hashlib.sha256(data).hexdigest(),'parts':parts}},indent=2))
print('HYBRID GENERATED',json.dumps({k:v for k,v in out.items() if k not in ('objects','terrainMeshes','domeMeshes')}),flush=True)
