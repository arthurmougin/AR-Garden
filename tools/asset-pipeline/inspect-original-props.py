from pathlib import Path
import collections,json,struct
import numpy as np
R=Path(__file__).resolve().parents[2]
def glb(p):
 b=p.read_bytes();n=struct.unpack_from('<I',b,12)[0];return json.loads(b[20:20+n]),b[28+n:]
g,b=glb(R/'assets/history/garden.glb')
def info(n):
 pr=g['meshes'][n['mesh']]['primitives'][0];p=g['accessors'][pr['attributes']['POSITION']];c=g['accessors'][pr['attributes']['COLOR_0']];lo=np.array(p['min']);hi=np.array(p['max']);return n['name'],p['count'],c.get('min'),c.get('max'),lo,hi
cnt=collections.Counter()
for i,n in enumerate(g['nodes']):
 name,count,c,c2,lo,hi=info(n)
 if 'decorations' in name and count not in (190,20):
  key=(count,tuple(c or []),tuple(c2 or []));cnt[key]+=1
print('GROUPS',cnt.most_common(100))
for i,n in enumerate(g['nodes']):
 name,count,c,c2,lo,hi=info(n)
 if 'decorations' in name and count not in (190,20):
  key=(count,tuple(c or []),tuple(c2 or []))
  if cnt[key]<10 or (hi-lo).max()>10:
   print(i,name,count,c,c2,np.round(lo,2),np.round(hi,2))
