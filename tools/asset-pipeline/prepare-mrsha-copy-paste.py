"""Duplicate Arthur's native 15-stroke Mrsha pose; no GLB conversion.
Uses the actual Pico-pulled frame sketch and prior station transforms.
"""
from pathlib import Path
import copy,hashlib,json,struct,zipfile,io
from PIL import Image,ImageDraw,ImageFont
ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/'assets/open-brush/mrsha-copy-paste-2026-12-21'
SRC=OUT/'from-pico-original-frames.tilt'
MANIFEST=ROOT/'assets/open-brush/workshop-v6/production-manifest.json'
with zipfile.ZipFile(SRC) as z:
 meta=json.loads(z.read('metadata.json'));data=z.read('data.sketch')
 files={n:z.read(n) for n in z.namelist()}
source_sha=hashlib.sha256(SRC.read_bytes()).hexdigest()
frames=json.loads(MANIFEST.read_text(encoding='utf-8'))['frames']
def read(d):
 assert struct.unpack_from('<4I',d)==(3312887245,5,0,0)
 o=20;records=[]
 for i in range(struct.unpack_from('<i',d,16)[0]):
  start=o;brush,*col,size,mask,cp=struct.unpack_from('<i4ffII',d,o);o+=32;ext={}
  for k in range(32):
   if mask&(1<<k):assert k<16;ext[k]=o-start;o+=4
  n=struct.unpack_from('<i',d,o)[0];o+=4;stride=4*(7+cp.bit_count())
  co=o-start;pts=[struct.unpack_from('<3f',d,o+j*stride) for j in range(n)];o+=n*stride
  records.append(dict(raw=d[start:o],ext=ext,co=co,stride=stride,n=n,pts=pts))
 assert o==len(d)
 return records
source=read(data);assert len(source)==15
def translated(s,delta):
 raw=bytearray(s['raw'])
 # The active Main Canvas (layer 0) holds every editable stroke.
 assert 4 in s['ext'];struct.pack_into('<I',raw,s['ext'][4],0)
 for j,p in enumerate(s['pts']):
  if any(delta):struct.pack_into('<3f',raw,s['co']+j*s['stride'],*(p[k]+delta[k] for k in range(3)))
 return bytes(raw)
def thumb(title,sub):
 im=Image.new('RGB',(256,256),(24,38,33));dr=ImageDraw.Draw(im)
 f=ImageFont.truetype('arialbd.ttf',24);small=ImageFont.truetype('arial.ttf',16)
 dr.text((18,23),'AR GARDEN',font=small,fill=(245,238,211))
 dr.text((18,88),title,font=f,fill=(178,208,161))
 dr.text((18,178),sub,font=small,fill='white')
 out=io.BytesIO();im.save(out,format='PNG');return out.getvalue()
def write(path,m,recs,t):
 d=data[:16]+struct.pack('<i',len(recs))+b''.join(recs)
 with path.open('wb') as f:
  f.write(SRC.read_bytes()[:16])
  with zipfile.ZipFile(f,'w',zipfile.ZIP_DEFLATED) as z:
   for name,value in files.items():
    if name not in ('metadata.json','data.sketch','thumbnail.png'):z.writestr(name,value)
   z.writestr('metadata.json',json.dumps(m,indent=2));z.writestr('data.sketch',d);z.writestr('thumbnail.png',t)
 with zipfile.ZipFile(path) as z:
  assert z.testzip() is None
  parsed=read(z.read('data.sketch'));assert len(parsed)==len(recs)
  for actual,expected in zip(parsed,recs):assert actual['raw']==expected
 return path
identity=[[0.,0.,0.],[0.,0.,0.,1.],1.]
m=copy.deepcopy(meta);m['Layers']=[{'Name':'Main Canvas','Visible':True,'Transform':identity},{'Name':'Pinned references','Visible':True,'Transform':identity}]
for model in m.get('ModelIndex',[]):
 model['LayerIds']=[1]*len(model['RawTransforms']);model['PinStates']=[True]*len(model['RawTransforms'])
records=[];report=[]
first=frames[0]['center_canvas_units']
for f in frames:
 delta=[f['center_canvas_units'][k]-first[k] for k in range(3)]
 group=[translated(s,delta) for s in source];records+=group
 report.append({'frame':f['frame'],'center_canvas_units':f['center_canvas_units'],'translation_from_pose_01':delta,'stroke_indices':[len(records)-15,len(records)-1],'layer':0})
assert len(records)==90
work=write(OUT/'AR-Garden-Mrsha-6-Editable-Poses.tilt',m,records,thumb('MRSHA x6','90 editable strokes'))
# Saved Stroke Gallery sample has no SceneTransformInRoomSpace; matches its
# schema, with one active canvas and no externally imported objects.
gallery=copy.deepcopy(meta)
for k in ['SceneTransformInRoomSpace','ModelIndex','Mirror','CameraPaths','Videos','TextWidgets']:
 gallery.pop(k,None)
gallery['Layers']=[{'Name':'Main Canvas','Visible':True,'Transform':identity}]
gallery['CameraPaths']=[];gallery['Videos']=[];gallery['TextWidgets']=[]
saved=write(OUT/'Mrsha-Pose-01.tilt',gallery,[translated(s,[0,0,0]) for s in source],thumb('MRSHA','Pose 01 - reusable'))
# verify that color, brush, seed, scale, pressure, rotation and timestamp bytes
# are unchanged: only layer ID and XYZ control-point translation may differ.
for i,rec in enumerate(records):
 s=source[i%15];a=bytearray(rec);b=bytearray(s['raw'])
 for x in [a,b]:
  struct.pack_into('<I',x,s['ext'][4],0)
  for j in range(s['n']):x[s['co']+j*s['stride']:s['co']+j*s['stride']+12]=bytes(12)
 assert a==b
assert hashlib.sha256(SRC.read_bytes()).hexdigest()==source_sha
(OUT/'manifest.json').write_text(json.dumps({'source_sha256':source_sha,'source':SRC.name,'workshop':work.name,'saved_stroke':saved.name,'frames':report,'strokes_per_frame':15,'workshop_strokes':90,'note':'No mesh imports for artwork; references remain pinned on separate layer. Gallery is a native 15-stroke template.'},indent=2))
for p in [work,saved]:print(p.name,p.stat().st_size,hashlib.sha256(p.read_bytes()).hexdigest())
