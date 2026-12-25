from pathlib import Path
import zipfile, struct, json, hashlib, collections
import numpy as np
ROOT=Path(__file__).resolve().parents[2]
BASE=ROOT/'assets/open-brush/pico-backups/2026-12-20'
def load(path):
 with zipfile.ZipFile(path) as z:
  m=json.loads(z.read('metadata.json')); d=z.read('data.sketch')
  files={n:z.read(n) for n in z.namelist()}
 o=20; strokes=[]
 for i in range(struct.unpack_from('<i',d,16)[0]):
  start=o; brush,*col,size,mask,cp=struct.unpack_from('<i4ffII',d,o);o+=32; ext={}
  for k in range(32):
   if mask&(1<<k):ext[k]=struct.unpack_from('<I',d,o)[0];o+=4
  n=struct.unpack_from('<i',d,o)[0];o+=4;stride=4*(7+cp.bit_count())
  pts=np.array([struct.unpack_from('<3f',d,o+j*stride) for j in range(n)]);o+=n*stride
  strokes.append(dict(i=i,brush=brush,color=col,size=size,layer=ext.get(4,0),group=ext.get(3,0),points=pts,raw=d[start:o],ext=ext))
 assert o==len(d),(o,len(d))
 return m,d,strokes,files
def v(a):return ','.join(f'{x:.2f}' for x in a)
if __name__=='__main__':
 for p in sorted(BASE.glob('*.tilt')):
  m,d,s,fs=load(p)
  print('\n',p.name,len(s),'sha',hashlib.sha256(p.read_bytes()).hexdigest())
  print('meta keys',list(m),'scene',m.get('SceneTransformInRoomSpace'))
  print('brushes',m.get('BrushIndex'))
  print('layers',m.get('Layers'))
  for r in m.get('ModelIndex',[]):
   if 'ring' not in r['FilePath'] and 'card' not in r['FilePath'] and 'panel' not in r['FilePath']:print('model',r['FilePath'],r.get('LayerIds'),r.get('RawTransforms'))
  for i,t in enumerate(s):
   if len(t['points'])==0:continue
   a=t['points']
   print(f"{i:3} L{t['layer']} B{t['brush']} G{t['group']} n{len(a):4} size{t['size']:.2f} color {v(t['color'][:3])} center {v(a.mean(0))} min {v(a.min(0))} max {v(a.max(0))}")
