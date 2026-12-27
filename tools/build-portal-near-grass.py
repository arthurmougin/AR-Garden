"""Retain only true grass depth from the old near RGB-D mesh; never cover the path with it."""
from pathlib import Path
import numpy as np,struct
from scipy.spatial import cKDTree
from PIL import Image
p=Path('public/assets/portal-25d')
a=(p/'near.bin').read_bytes();n,i=struct.unpack_from('<II',a)
v=np.frombuffer(a,'<f4',n*3,8).reshape(-1,3)
t=np.frombuffer(a,'<u4',i,8+n*12).reshape(-1,3)
b=(p/'ground-near-hq.bin').read_bytes()
g=np.frombuffer(b,'<f4',struct.unpack_from('<I',b)[0]*3,8).reshape(-1,3)
d,k=cKDTree(g[:,[0,2]]).query(v[:,[0,2]])
h=v[:,1]-(g[k,1]+.035)
cent=v[t].mean(1);hc=h[t]
u=cent-np.array([-59.25,-.15919204489617567,0]);u/=np.linalg.norm(u,axis=1)[:,None]
uv=np.stack([np.arctan2(u[:,2],u[:,0])/np.pi+.5,.5-np.arcsin(u[:,1])/np.pi],1)
m=np.array(Image.open(p/'grassMask.jpg').convert('L'))
xy=np.clip((uv*m.shape[0]).astype(int),0,m.shape[0]-1);mask=m[xy[:,1],xy[:,0]]
keep=(hc.min(1)>-.06)&(hc.mean(1)>.09)&(hc.max(1)<1.15)&(d[t].max(1)<.45)&(cent[:,0]<-49)&(cent[:,0]>-59.0)&(mask>80)
tri=t[keep];used,index=np.unique(tri,return_inverse=True)
positions=v[used].astype('<f4');indices=index.astype('<u4').reshape(-1)
(p/'hybrid-grass.bin').write_bytes(struct.pack('<II',len(positions),len(indices))+positions.tobytes()+indices.tobytes())
print('Near grass relief',len(tri),'triangles',len(positions),'vertices')

