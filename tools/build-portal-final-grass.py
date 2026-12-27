"""Rebuild near grass geometry from the final preset's exact depth and grass ownership."""
from pathlib import Path
import os,json,struct,subprocess
import numpy as np
from scipy.spatial import cKDTree
from PIL import Image
root=Path(os.environ.get('PORTAL_ASSETS','public/assets/portal-25d'))
work=Path(os.environ.get('PORTAL_WORK','.gaussian-work/portal-final'))
dw=Path(os.environ.get('PORTAL_DEPTH','.gaussian-work/portal-depth-final'))
meta=json.loads((dw/'depth.json').read_text());n=meta['n'];anchor=np.array(meta['anchor'])
g=(Path('public/assets/portal-25d')/'ground-near-hq.bin').read_bytes()
ground=np.frombuffer(g,'<f4',struct.unpack_from('<I',g)[0]*3,8).reshape(-1,3)
tree=cKDTree(ground[:,[0,2]])
im=Image.open(work/'grass-mask.png').convert('L');m=np.array(im);print('Grass mask',m.shape,m.min(),m.max(),float((m>80).mean()),flush=True)
assert m.max()>80
bases=[([1,0,0],[0,0,1],[0,1,0]),([0,0,1],[-1,0,0],[0,1,0]),([0,0,-1],[1,0,0],[0,1,0]),([0,1,0],[0,0,-1],[1,0,0]),([0,-1,0],[0,0,-1],[-1,0,0])]
res=64
k=(np.arange(res)+.5)*n/res;k=k.astype(int)
x,y=np.meshgrid(k,k)
s=(2*(x+.5)/n-1)[...,None];t=(2*(y+.5)/n-1)[...,None]
gidx=np.arange(res*res).reshape(res,res)
a=gidx[:-1,:-1].ravel();b=gidx[:-1,1:].ravel();c=gidx[1:,:-1].ravel();d=gidx[1:,1:].ravel()
verts=[];tris=[]
for i,(f,r,u) in enumerate(bases):
 z=np.fromfile(dw/f'face-{i}.bin',dtype='<u2').reshape(n,n)[y,x].astype(float)/65535*160
 v=(anchor+z[...,None]*(np.array(f)+s*np.array(r)+t*np.array(u))).reshape(-1,3)
 z=z.ravel()
 # Select the depth-conserving diagonal, then reject discontinuities.
 diag=np.abs(z[a]-z[d])<np.abs(z[b]-z[c])
 tri=np.concatenate([np.stack([a[diag],b[diag],d[diag]],1),np.stack([a[diag],d[diag],c[diag]],1),np.stack([a[~diag],b[~diag],c[~diag]],1),np.stack([b[~diag],d[~diag],c[~diag]],1)])
 de,near=tree.query(v[:,[0,2]])
 h=v[:,1]-(ground[near,1]+.035)
 cent=v[tri].mean(1);hc=h[tri];dc=z[tri]
 ray=cent-anchor;ray/=np.maximum(1e-10,np.linalg.norm(ray,axis=1)[:,None])
 uv=np.stack([np.arctan2(ray[:,2],ray[:,0])/np.pi+.5,.5-np.arcsin(np.clip(ray[:,1],-1,1))/np.pi],1)
 px=np.clip((uv[:,0]*m.shape[1]).astype(int),0,m.shape[1]-1);py=np.clip((uv[:,1]*m.shape[0]).astype(int),0,m.shape[0]-1)
 edge=np.max(np.linalg.norm(v[tri]-v[tri[:,[1,2,0]]],axis=2),axis=1)
 keep=(hc.min(1)>-.06)&(hc.mean(1)>.09)&(hc.max(1)<1.15)&(de[tri].max(1)<.45)&(cent[:,0]<-49)&(cent[:,0]>-59.0)&(m[py,px]>80)&(np.ptp(dc,axis=1)<np.maximum(.16,np.mean(dc,axis=1)*.17))&(edge<.8)
 tri=tri[keep]
 used,inverse=np.unique(tri,return_inverse=True)
 print('Grass face',i,len(tri),flush=True)
 if len(used):
  tris.append(inverse.reshape(-1)+sum(len(v) for v in verts));verts.append(v[used])
positions=np.concatenate(verts).astype('<f4');indices=np.concatenate(tris).astype('<u4')
assert 100<len(indices)//3<15000, len(indices)//3
(root/'hybrid-grass.bin').write_bytes(struct.pack('<II',len(positions),len(indices))+positions.tobytes()+indices.tobytes())
mask=work/'grass-mask-rgb.png';im.convert('RGB').save(mask)
subprocess.run([r'C:\Program Files\KTX-Software\bin\toktx.exe','--t2','--genmipmap','--filter','lanczos3','--target_type','RGB','--assign_oetf','srgb','--assign_primaries','bt709','--encode','etc1s','--clevel','4','--qlevel','255','--threads','6',str(root/'hybrid-final-grass-mask.ktx2'),str(mask)],check=True)
print('FINAL NEAR GRASS',len(indices)//3,'triangles',len(positions),'vertices',flush=True)


