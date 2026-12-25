from pathlib import Path
import copy, zipfile, struct, json, random
import numpy as np
from importlib import import_module
a=import_module('inspect-pico-new')
ROOT=a.ROOT
BASE=a.BASE
OUT=ROOT/'assets/open-brush/painted-2026-12-20';OUT.mkdir(exist_ok=True)
SRC=BASE/'champignons.tilt'
m,d,s,fs=a.load(SRC)
# Remove workshop reference meshes and brush-test swatches; keep original strokes.
groups={'tree':list(range(8)), 'ivy':list(range(23,38)), 'flower-red':list(range(44,52)), 'flower-white':list(range(53,69)), 'acacia':list(range(69,84)), 'grass-sample':list(range(84,89)), 'mushroom-red-stem':[133], 'mushroom-red-cap':[134], 'mushroom-glow-1':list(range(135,139)), 'mushroom-glow-2':list(range(139,141)), 'mushroom-glow-3':list(range(141,146))}
meta=copy.deepcopy(m);meta['ModelIndex']=[];meta['Videos']=[];meta['SceneTransformInRoomSpace']=[[0,0,0],[0,0,0,1],1];meta.pop('Mirror',None);meta['CameraPaths']=[]
palette=[t['color'] for t in s[38:44]]
manifest={'source':SRC.name,'groups':{},'palette':palette,'original_units':'Open Brush canvas units'}
for name,ids in groups.items():
 strokes=[s[i] for i in ids];points=np.concatenate([t['points'] for t in strokes])
 records=[t['raw'] for t in strokes]
 if name=='ivy':
  rng=random.Random(42);records=[]
  for t in strokes:
   raw=bytearray(t['raw']);struct.pack_into('<4f',raw,4,*rng.choice(palette));records.append(bytes(raw))
 path=OUT/(name+'.tilt')
 with path.open('wb') as f:
  f.write(SRC.read_bytes()[:16])
  with zipfile.ZipFile(f,'w',zipfile.ZIP_DEFLATED) as z:
   for n,b in fs.items():
    if n not in ('metadata.json','data.sketch'):z.writestr(n,b)
   z.writestr('metadata.json',json.dumps(meta));z.writestr('data.sketch',d[:16]+struct.pack('<i',len(ids))+b''.join(records))
 manifest['groups'][name]={'strokes':ids,'bounds':[points.min(0).tolist(),points.max(0).tolist()],'brushes':[m['BrushIndex'][i] for i in sorted(set(t['brush'] for t in strokes))]}
 print(name,len(ids),points.min(0),points.max(0))
(OUT/'manifest.json').write_text(json.dumps(manifest,indent=2))
