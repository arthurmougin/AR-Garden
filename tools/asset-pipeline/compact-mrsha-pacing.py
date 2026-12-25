"""Compact existing native frame workshop, replicate pacing strokes from stage 1."""
from pathlib import Path
import math, json, zipfile, struct, hashlib, io
import numpy as np
from PIL import Image,ImageDraw,ImageFont
ROOT=Path(__file__).resolve().parents[2]
BASE=ROOT/'assets/open-brush/pico-backups/2026-12-21-pacing'
SRC=BASE/'AR-Garden-Mrsha-Garden-Frames-original.tilt'
OUT=BASE/'AR-Garden-Mrsha-Garden-Frames.tilt'
src_hash=hashlib.sha256(SRC.read_bytes()).hexdigest()
assert src_hash=='58a949f8b9e6a309c2a86d948e9bcebc7756575c9997efb4293e56731df89a6a'
with zipfile.ZipFile(SRC) as z:files={n:z.read(n) for n in z.namelist()}
m=json.loads(files['metadata.json']);d=files['data.sketch'];o=20;records=[]
for i in range(struct.unpack_from('<i',d,16)[0]):
 start=o;brush,*col,size,mask,cp=struct.unpack_from('<i4ffII',d,o);o+=32;ext={}
 for k in range(32):
  if mask&(1<<k):ext[k]=o-start;o+=4
 n=struct.unpack_from('<i',d,o)[0];o+=4;stride=4*(7+cp.bit_count());co=o-start
 pts=np.array([struct.unpack_from('<3f',d,o+j*stride) for j in range(n)]);o+=n*stride
 records.append((d[start:o],ext,co,stride,pts))
assert o==len(d) and len(records)==135
garden=next(r for r in m['ModelIndex'] if r['FilePath'].endswith('01-full-garden-no-grass.glb'))
centers=sorted([np.array(t[0]) for t in garden['RawTransforms']],key=lambda p:(p[2],p[0]))
assert len(centers)==6 and np.allclose(centers[0],[0,0,85])
# Only copy genuine annotations in first garden; lone below-ground mark remains
# exactly where drawn (and original file retained).
annotations=[]
for i,(raw,ext,co,stride,p) in enumerate(records):
 group=struct.unpack_from('<I',raw,ext[2])[0] if 2 in ext else 0
 if group==0 and np.linalg.norm((p.mean(0)-centers[0])[[0,2]])<61 and p[:,1].min()>-5:annotations.append(i)
assert annotations==list(range(90,134)),annotations
def transform(rec,delta):
 raw,ext,co,stride,p=rec;raw=bytearray(raw)
 assert 1 in ext
 # Effective brush width scales with native per-stroke scale, not a possibly
 # clamped brush-size parameter.
 scale=struct.unpack_from('<f',raw,ext[1])[0]
 struct.pack_into('<f',raw,ext[1],scale*.1)
 for j,pt in enumerate(p):struct.pack_into('<3f',raw,co+j*stride,*((pt+delta)*.1))
 return bytes(raw)
new=[transform(r,np.zeros(3)) for r in records]
for c in centers[1:]:
 for i in annotations:new.append(transform(records[i],c-centers[0]))
assert len(new)==355
for model in m['ModelIndex']:
 for xf in model['RawTransforms']:
  xf[0]=[x*.1 for x in xf[0]];xf[2]*=.1
m['SceneTransformInRoomSpace']=[[-1.8,8.5,5],[0,0,0,1],.125]
m.pop('Mirror',None)
data=d[:16]+struct.pack('<i',len(new))+b''.join(new)
im=Image.new('RGB',(256,256),(24,38,33));dr=ImageDraw.Draw(im);f=ImageFont.truetype('arialbd.ttf',21);dr.text((16,18),'MRSHA - PACING',font=f,fill='white')
for i in range(6):
 x=45+(i%3)*83;y=84+(i//3)*66;dr.ellipse((x-30,y-25,x+30,y+25),fill=(83,132,79));dr.ellipse((x-19,y-7,x-5,y+7),fill=(89,162,183));dr.line((x-16,y+11,x+15,y-8),fill=(75,125,255),width=3);dr.text((x+4,y-15),str(i+1),fill='white')
dr.text((16,224),'6 FRAMES | 1:10',font=ImageFont.truetype('arialbd.ttf',18),fill='white')
b=io.BytesIO();im.save(b,format='PNG');files['thumbnail.png']=b.getvalue()
with OUT.open('wb') as f:
 f.write(SRC.read_bytes()[:16])
 with zipfile.ZipFile(f,'w',zipfile.ZIP_DEFLATED) as z:
  for n,b in files.items():z.writestr(n,json.dumps(m,indent=2).encode() if n=='metadata.json' else data if n=='data.sketch' else b)
with zipfile.ZipFile(OUT) as z:assert z.testzip() is None and z.read('data.sketch')==data
assert hashlib.sha256(SRC.read_bytes()).hexdigest()==src_hash
(BASE/'pacing-manifest.json').write_text(json.dumps({'source_sha256':src_hash,'canvas_scale_factor':.1,'frame_origins':[list(c*.1) for c in centers],'copied_annotations':annotations,'preserved_uncopied_annotation':[134],'total_strokes':len(new),'scene_transform':m['SceneTransformInRoomSpace']},indent=2))
print('verified',OUT,len(new),'strokes',len(annotations),'annotations per frame')
