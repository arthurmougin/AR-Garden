from pathlib import Path
import json,zipfile,struct,hashlib
from PIL import Image,ImageDraw,ImageFont
import io
ROOT=Path(__file__).resolve().parents[2]
BASE=ROOT/'assets/open-brush/pico-backups/2026-12-21-before-cleanup'
SRC=BASE/'champignons.tilt'
OUT=ROOT/'assets/open-brush/mrsha-copy-paste-2026-12-21/animation-refs/AR-Garden-Decors.tilt'
with zipfile.ZipFile(SRC) as z:files={n:z.read(n) for n in z.namelist()}
m=json.loads(files['metadata.json']);d=files['data.sketch'];o=20;keep=[];removed=[]
for i in range(struct.unpack_from('<i',d,16)[0]):
 start=o;brush,*col,size,mask,cp=struct.unpack_from('<i4ffII',d,o);o+=32;layer=0
 for k in range(32):
  if mask&(1<<k):
   if k==4:layer=struct.unpack_from('<I',d,o)[0]
   o+=4
 n=struct.unpack_from('<i',d,o)[0];o+=4+n*4*(7+cp.bit_count())
 if layer==4:removed.append(i)
 else:keep.append(d[start:o])
assert o==len(d) and removed==list(range(8,23)) and len(keep)==131
m['Layers'][4]['Name']='05 Libre - nouveau decor'
# Retain model widgets except original Mrsha references, to leave free space.
models=[]
for r in m['ModelIndex']:
 ids=r.get('LayerIds',[])
 if ids and all(x==4 for x in ids):continue
 # shared ring and scale remain to mark free workspace
 models.append(r)
m['ModelIndex']=models
out=d[:16]+struct.pack('<i',len(keep))+b''.join(keep)
with OUT.open('wb') as f:
 f.write(SRC.read_bytes()[:16])
 with zipfile.ZipFile(f,'w',zipfile.ZIP_DEFLATED) as z:
  for name,b in files.items():
   if name=='metadata.json':b=json.dumps(m,indent=2).encode()
   if name=='data.sketch':b=out
   z.writestr(name,b)
with zipfile.ZipFile(OUT) as z:assert z.testzip() is None and z.read('data.sketch')==out
print(OUT,'strokes',len(keep),'widgets',len(models),'removed original Mrsha strokes',removed)
