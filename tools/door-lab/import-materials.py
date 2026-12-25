"""Import completed texture ZIPs from Downloads into small local PBR preview sets."""
from pathlib import Path
from PIL import Image,ImageOps
import io,json,re,zipfile,hashlib
ROOT=Path(__file__).resolve().parents[2]
DEST=ROOT/'public/assets/door-lab/materials'
DEST.mkdir(parents=True,exist_ok=True)
DOWNLOADS=Path.home()/'Downloads'
MAPS={'color':['color','basecolor','albedo','diffuse'],'normal':['normalgl','normalogl','normal','normaldx'],'roughness':['roughness'],'metalness':['metalness','metallic'],'ao':['ambientocclusion','ao']}
def classify(n):
 stem=Path(n).stem.lower()
 for role,keys in MAPS.items():
  for k in keys:
   if re.search(r'[_\-.]'+k+r'$',stem):return role,k
 return None
def process(z):
 with zipfile.ZipFile(z) as f:
  candidates={}
  for n in f.namelist():
   if n.lower().endswith(('.jpg','.jpeg','.png','.webp','.tif','.tiff')):
    c=classify(n)
    if c:
     role,key=c
     score=2 if key in ['normalgl','normalogl'] else 0 if key=='normaldx' else 1
     if role not in candidates or candidates[role][0]<score:candidates[role]=(score,n,key)
  if 'color' not in candidates:return None
  name=re.sub(r'[_-]\d+[kK][-_].*','',z.stem)
  ident=re.sub(r'[^A-Za-z0-9_-]','-',name)
  folder=DEST/ident;folder.mkdir(exist_ok=True)
  sig=f'{z.stat().st_size}:{z.stat().st_mtime_ns}'
  meta=folder/'material.json'
  if meta.exists():
   d=json.loads(meta.read_text())
   if d.get('signature')==sig and all((folder/Path(v).name).exists() for v in d['maps'].values()):return d
  maps={}
  for role,(_,n,key) in candidates.items():
   with Image.open(io.BytesIO(f.read(n))) as im:
    im.draft('RGB',(2048,2048));im=im.convert('RGB' if role in ['color','normal'] else 'L')
    im.thumbnail((2048,2048),Image.Resampling.LANCZOS)
    if role=='normal' and key=='normaldx':
     r,g,b=im.split();im=Image.merge('RGB',(r,ImageOps.invert(g),b))
    out=folder/(role+'.jpg');im.save(out,quality=91,subsampling=0)
   maps[role]=f'/assets/door-lab/materials/{ident}/{role}.jpg'
  d={'id':ident,'name':name,'kind':'wood' if 'wood' in name.lower() else 'metal' if re.search(r'metal|brass|copper|iron|bronze|steel',name,re.I) else 'other','maps':maps,'signature':sig,'source':z.name}
  meta.write_text(json.dumps(d,indent=2))
  return d
result=[];errors=[]
# Only archives whose filename identifies a texture set, never arbitrary downloads.
for z in sorted(DOWNLOADS.glob('*.zip')):
 if not re.search(r'wood|metal|brass|copper|iron|bronze|steel|material|pbr|texture',z.name,re.I):continue
 try:
  d=process(z)
  if d:result.append(d)
 except Exception as e:errors.append(f'{z.name}: {e}')
# Preserve previously imported sets if their downloads have since been moved.
for f in DEST.glob('*/material.json'):
 d=json.loads(f.read_text())
 if all(x['id']!=d['id'] for x in result):result.append(d)
manifest={'materials':result,'errors':errors}
(DEST/'manifest.json').write_text(json.dumps(manifest,indent=2))
print(json.dumps(manifest))
