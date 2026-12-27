"""Generate depth ownership masks and adaptive, plane-fitted cutouts from exact GPU depth."""
from pathlib import Path
import numpy as np
from PIL import Image,ImageFilter
import json,struct,math,sys
hq="--hq" in sys.argv
root=Path('public/assets/portal-25d');work=Path('.gaussian-work/portal-depth')
meta=json.loads((work/'depth.json').read_text());n=meta['n'];anchor=np.array(meta['anchor'],np.float32)
N=2048
lon=(np.arange(N,dtype=np.float32)+.5)/N*np.pi-np.pi/2
lat=np.pi/2-(np.arange(N,dtype=np.float32)+.5)/N*np.pi
cx=np.cos(lat)[:,None];dx=cx*np.cos(lon)[None,:];dy=np.broadcast_to(np.sin(lat)[:,None],dx.shape);dz=cx*np.sin(lon)[None,:]
maxdir=np.maximum(np.maximum(dx,np.abs(dy)),np.abs(dz));depth=np.zeros_like(dx)
# Each face is sampled with the same basis as the bake camera; data rows start at GL bottom.
faces=[(dx, dz,dy),(dz,-dx,dy),(-dz,dx,dy),(dy,-dz,dx),(-dy,-dz,-dx)]
for i,(forward,right,up) in enumerate(faces):
 sel=(forward>=maxdir-1e-6)&(forward>0)
 f=np.fromfile(work/f'face-{i}.bin',dtype='<u2').reshape(n,n)
 u=np.clip((((right[sel]/forward[sel])*.5+.5)*n).astype(np.int32),0,n-1)
 v=np.clip((((up[sel]/forward[sel])*.5+.5)*n).astype(np.int32),0,n-1)
 depth[sel]=f[v,u].astype(np.float32)/65535*160/forward[sel]
depth=np.clip(depth,.04,140)
std=[0,2,4,8,12,32,141];layers=[]
directions=np.stack([dx,dy,dz],axis=-1)
# The real terrain provides a continuous projection of the path, grass and low
# flowers. Keep these out of the approximate depth shell / cardboard masks.
if hq:
 raw=Path('.gaussian-work/portal-hq/occlusion.bin').read_bytes()
 nv,ni=struct.unpack_from('<II',raw)
 ground=np.frombuffer(raw,dtype='<f4',count=nv*3,offset=8).reshape(-1,3)
 step=118.4/math.ceil(118.4/1.2);size=math.ceil(118.4/1.2)+1
 h=np.full((size,size),np.nan,dtype=np.float32)
 ix=np.rint((ground[:,0]+59.2)/step).astype(int);iz=np.rint((ground[:,2]+59.2)/step).astype(int)
 h[ix,iz]=ground[:,1]
 px=anchor[0]+depth*dx;pz=anchor[2]+depth*dz;py=anchor[1]+depth*dy
 ix=np.clip(np.rint((px+59.2)/step).astype(np.int32),0,size-1);iz=np.clip(np.rint((pz+59.2)/step).astype(np.int32),0,size-1)
 gy=h[ix,iz]
 terrain=(np.isfinite(gy)&(np.abs(px)<=59.2)&(np.abs(pz)<=59.2)&(py<=gy+.75))
 print('ground pixels excluded from distant card/shell ownership',round(float(terrain.mean())*100,1),flush=True)
else:terrain=np.zeros_like(dx,dtype=bool)
def rays(x,y):
 lon=(x/N-.5)*math.pi;lat=(.5-y/N)*math.pi;return np.array([math.cos(lat)*math.cos(lon),math.sin(lat),math.cos(lat)*math.sin(lon)],np.float32)
def write_geometry(name,positions,indices):
 pos=np.asarray(positions,dtype='<f4').reshape(-1,3);idx=np.asarray(indices,dtype='<u4')
 (root/name).write_bytes(struct.pack('<II',len(pos),len(idx))+pos.tobytes()+idx.tobytes());return len(idx)//3
for i,(lo,hi) in enumerate(zip(std,std[1:])):
 if hq and lo<12:continue
 owner=(depth>=lo)&(depth<hi)&~terrain
 radial=depth[owner];radius=float(np.median(radial)) if radial.size else (lo+hi)/2
 # One-pixel overlap reduces cracks at the angular borders of the masks.
 mask=Image.fromarray(np.uint8(owner)*255).filter(ImageFilter.MaxFilter(3))
 mask.save(root/f'ownership-{"hq-" if hq else ""}{i}.png')
 layer={'near':lo,'far':hi,'radius':radius,'file':f'shell-{i}.ktx2','maskFile':f'ownership-{"hq-" if hq else ""}{i}.ktx2','coverage':float(owner.mean())}
 if hi>12:
  pos=[];idx=[];stats=[0,0]
  def tile(x0,y0,x1,y1):
   sub=owner[y0:y1,x0:x1];ys,xs=np.where(sub)
   if len(xs)<4:return
   d=depth[y0:y1,x0:x1][sub];med=float(np.median(d))
   q10,q90=np.percentile(d,[10,90])
   if x1-x0>64 and y1-y0>64 and q90-q10>max(.7,med*.18):
    mx=(x0+x1)//2;my=(y0+y1)//2
    for a,b,c,e in [(x0,y0,mx,my),(mx,y0,x1,my),(x0,my,mx,y1),(mx,my,x1,y1)]:tile(a,b,c,e)
    return
   # Robust plane-fit to the actual visible points in this patch.
   step=max(1,len(xs)//512);xs=xs[::step]+x0;ys=ys[::step]+y0
   points=directions[ys,xs]*depth[ys,xs,None]
   medpoint=np.median(points,axis=0);center=rays((x0+x1)/2,(y0+y1)/2)
   try:
    _,_,vh=np.linalg.svd(points-medpoint,full_matrices=False);normal=vh[-1]
    if np.dot(normal,center)<0:normal=-normal
    h=float(np.dot(normal,medpoint))
    rr=[rays(x0,y0),rays(x1,y0),rays(x1,y1),rays(x0,y1)]
    ds=[h/max(1e-6,float(np.dot(normal,r))) for r in rr]
    if np.dot(normal,center)<.25 or min(ds)<med*.45 or max(ds)>med*2.2:
      raise ValueError()
    stats[0]+=1
   except Exception:
    normal=center;h=med;rr=[rays(x0,y0),rays(x1,y0),rays(x1,y1),rays(x0,y1)]
    ds=[h/max(.1,float(np.dot(normal,r))) for r in rr];stats[1]+=1
   k=len(pos)
   for r,t in zip(rr,ds):pos.append(anchor+r*t)
   idx.extend([k,k+1,k+2,k,k+2,k+3])
  for x in range(0,N,256):
   for y in range(0,N,256):tile(x,y,x+256,y+256)
  name=f'cards-{"hq-" if hq else ""}{i}.bin';layer['cardFile']=name;layer['cardTriangles']=write_geometry(name,pos,idx);layer['fitCards']=stats[0];layer['fallbackCards']=stats[1]
 layers.append(layer)
 print('OWNERSHIP',i,'radius',round(radius,2),'coverage',round(owner.mean()*100,1),'cards',layer.get('cardTriangles',0),flush=True)
d=json.loads((root/'extras.json').read_text());d['layers']=layers;d['ownershipResolution']=N;d['terrainTriangles']=meta['terrainTriangles'];(root/('extras-hq.json' if hq else 'extras.json')).write_text(json.dumps(d,indent=2))
print('CARD CLOUDS READY',flush=True)

