from pathlib import Path
import struct,json,collections,numpy as np
root=Path(__file__).resolve().parents[1]
for name in ['garden-no-sky-gpu-instanced.glb','garden-sky-only.glb']:
 f=root/'public'/'assets'/'models'/'garden'/name
 with f.open('rb') as h:
  h.read(12);size,typ=struct.unpack('<II',h.read(8));d=json.loads(h.read(size));h.seek(20+size);binaryLength,binaryType=struct.unpack('<II',h.read(8));blob=h.read(binaryLength)
 print('\n',name,'meshCount',len(d.get('meshes',[])),'materials',len(d.get('materials',[])))
 for i,m in enumerate(d.get('meshes',[])[:20]):
  for prim in m['primitives'][:1]:
   attrs=prim['attributes']; col=attrs.get('COLOR_0')
   if col is not None:
    a=d['accessors'][col];v=d['bufferViews'][a['bufferView']];off=v.get('byteOffset',0)+a.get('byteOffset',0)
    dt={5126:'<f4',5121:'u1',5123:'<u2'}[a['componentType']]
    components={'VEC3':3,'VEC4':4}[a['type']]
    x=np.frombuffer(blob,dtype=dt,count=a['count']*components,offset=off).reshape(-1,components).astype(float)
    if a['componentType']!=5126 and a.get('normalized'):x/=255 if a['componentType']==5121 else 65535
    print(i,m.get('name','')[:35],'COLOR_0',np.round(np.mean(x,axis=0),3),np.round(np.min(x,axis=0),3),np.round(np.max(x,axis=0),3))
   else: print(i,'No COLOR_0','attrs',list(attrs))
