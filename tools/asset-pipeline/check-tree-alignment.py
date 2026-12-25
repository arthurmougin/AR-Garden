from pathlib import Path
import numpy as np,json,struct
from scipy.spatial import cKDTree
from scipy.spatial.transform import Rotation
from importlib import import_module
a=import_module('inspect-pico-new');m,d,s,fs=a.load(a.BASE/'champignons.tilt')
r=next(r for r in m['ModelIndex'] if r['FilePath'].endswith('/02-arbre-central.glb'))
pos,q,scale=r['RawTransforms'][0]
o=np.array([49.3774471282959,8.01105785369873,0.10072755813598633]);pts=np.concatenate([t['points'] for t in s[:8]])
b=(a.ROOT/'assets/history/garden.glb').read_bytes();j=json.loads(b[20:20+struct.unpack_from('<I',b,12)[0]])
c=[]
for n in j['nodes']:
 p=j['meshes'][n['mesh']]['primitives'][0];col=j['accessors'][p['attributes']['COLOR_0']]['min']
 if col[:3]==[255,146,200]:
  a1=j['accessors'][p['attributes']['POSITION']];c.append((np.array(a1['min'])+np.array(a1['max']))*.5)
c=np.array(c);print('original foliage',c.min(0),c.max(0),c.mean(0))
for flip in ([1,1,-1],[-1,1,1],[1,1,1],[-1,1,-1]):
 for yaw in range(0,360,90):
  v=Rotation.from_euler('y',yaw,degrees=True).apply(Rotation.from_quat(q).inv().apply((pts-pos)/scale)*flip)+o
  dist=cKDTree(c).query(v)[0]
  print(flip,yaw,round(dist.mean(),2),np.round(v.min(0),1),np.round(v.max(0),1),np.round(v.mean(0),1))
