from pathlib import Path
import math,json,zipfile,struct,io,hashlib,shutil
import numpy as np
from PIL import Image,ImageDraw,ImageFont
root=Path.cwd()
base=root/'assets/open-brush/pico-backups/2026-12-24-spacing'
src=base/'original.tilt';out=base/'AR-Garden-Mrsha-Garden-Frames.tilt';models=base/'models';models.mkdir(exist_ok=True)
oldsrc=root/'assets/open-brush/pico-backups/2026-12-23-three-variants/AR-Garden-Mrsha-Garden-Frames.tilt'
assert src.read_bytes()==oldsrc.read_bytes(),'Sketch changed since latest extraction; need reclassify'
gen=root/'experiments/grass-lab/generated'
routefile=gen/'mrsha-variants-dec23/routes.json'
backup=base/'previous-routes.json'
if not backup.exists():shutil.copy2(routefile,backup)
route=json.loads(backup.read_text())
old=np.array(route['meadow'])
# Terrain height exactly as in the GardenLab's current terrain mesh.
def mesh(name):
 d=(gen/(name+'.glb')).read_bytes();n=struct.unpack_from('<I',d,12)[0];g=json.loads(d[20:20+n]);b=d[28+n:];v=g['bufferViews'];a=g['accessors']
 p=np.frombuffer(b,dtype='<f4',count=a[0]['count']*3,offset=v[0]['byteOffset']).reshape(-1,3)
 ix=np.frombuffer(b,dtype='<u4',count=a[2]['count'],offset=v[2]['byteOffset']).reshape(-1,3)
 return p[ix]
terrain=mesh('terrain-pond-view')
def height(t,x,z):
 a,b,c=t[:,0],t[:,1],t[:,2];den=(b[:,2]-c[:,2])*(a[:,0]-c[:,0])+(c[:,0]-b[:,0])*(a[:,2]-c[:,2])
 with np.errstate(divide='ignore',invalid='ignore'):
  u=((b[:,2]-c[:,2])*(x-c[:,0])+(c[:,0]-b[:,0])*(z-c[:,2]))/den
  v=((c[:,2]-a[:,2])*(x-c[:,0])+(a[:,0]-c[:,0])*(z-c[:,2]))/den
  good=(u>=-1e-5)&(v>=-1e-5)&(u+v<=1.00001)
  return float(max((u*a[:,1]+v*b[:,1]+(1-u-v)*c[:,1])[good])) if good.any() else -math.inf
new=old.copy();new[2]=old[3];new[3]=(old[3]+old[4])/2;new[3,1]=height(terrain,new[3,0],new[3,2]);new[1]=(new[0]+new[2])/2;new[1,1]=height(terrain,new[1,0],new[1,2])
assert np.isfinite(new).all()
for p in new:assert abs(p[1]-height(terrain,p[0],p[2]))<.01
# Native stroke binary translation, preserve style variants, orientation, brush and all studies.
with zipfile.ZipFile(src) as z:fs={n:z.read(n) for n in z.namelist()}
m=json.loads(fs['metadata.json']);d=fs['data.sketch'];o=20;records=[]
for i in range(struct.unpack_from('<i',d,16)[0]):
 st=o;brush,*col,size,mask,cp=struct.unpack_from('<i4ffII',d,o);o+=32
 for k in range(32):
  if mask&(1<<k):o+=4
 n=struct.unpack_from('<i',d,o)[0];o+=4;stride=4*(7+cp.bit_count());co=o-st
 p=np.array([struct.unpack_from('<3f',d,o+j*stride) for j in range(n)]);o+=stride*n
 records.append((bytearray(d[st:o]),co,stride,p))
assert o==len(d) and len(records)==2155
manifest=json.loads((gen/'mrsha-variants-dec23/manifest.json').read_text())
flip=np.array([-1,1,1]);moved=[]
for style,names in manifest['variants'].items():
 for i in [1,2,3]:
  delta=(new[i]-old[i])*.1*flip
  for n in manifest['poses'][names[i]]['sourceStrokes']:
   raw,co,stride,p=records[n]
   for j,v in enumerate(p):struct.pack_into('<3f',raw,co+j*stride,*(v+delta))
   moved.append(n)
assert len(moved)==len(set(moved))
g=next(r for r in m['ModelIndex'] if 'garden-reference' in r['FilePath'])
centers=sorted([np.array(t[0]) for t in g['RawTransforms']],key=lambda p:(p[2]>15,p[0]))
assert len(centers)==6
origin=np.array([.19123077392578125,-7.99747896194458,-.7392158508300781])
def canvas(w,i):return centers[i]+(np.array(w)-origin)*.1*flip
# Remove only superseded meadow guide widgets, keep all reference boards and drawing layers.
m['ModelIndex']=[r for r in m['ModelIndex'] if 'mrsha-meadow-23-' not in r['FilePath']]
m['Layers'][7]['Visible']=False
m['Layers'].append({'Name':'Pacing 24 dec - tous les reperes','Visible':True});layer=len(m['Layers'])-1
ss=(root/'tools/asset-pipeline/apply-mrsha-five-beats.py').read_text(encoding='utf-8-sig')
ringcode=ss[ss.index('def ring('):ss.index('def widget(')]
exec(ringcode.replace('def ring(name,x,y,z):','def ring(name,x,y,z,active):').replace("'baseColorFactor':[1,.65,.08,1]","'baseColorFactor':([1,.65,.08,1] if active else [.12,.65,.65,1])").replace("'emissiveFactor':[.8,.35,.03]","'emissiveFactor':([.8,.35,.03] if active else [.04,.27,.27])"))
code=(root/'tools/asset-pipeline/prepare-mrsha-front-reference.py').read_text(encoding='utf-8')
exec(code[code.index('def glb('):code.index('# Actual sequential frames')].replace('BASE/','models/').replace('OUT/','models/'))
def widget(name,transforms):
 m['ModelIndex'].append({'FilePath':'AR-Garden-Production/'+name+'.glb','PinStates':[True]*len(transforms),'Subtrees':[None]*len(transforms),'RawTransforms':transforms,'GroupIds':[0]*len(transforms),'LayerIds':[layer]*len(transforms)})
labels=['01  DEPART','02  GALOP','03  TREBUCHE','04  CULBUTE','05 / 06  ARRET']
for k,(x,y,z) in enumerate(new[:5]):
 active_idx=[k] if k<4 else [4,5]
 for active in (True,False):
  stations=[i for i in range(6) if (i in active_idx)==active]
  name=f'mrsha-pacing-24-{k+1:02d}-'+('midpoint-' if k==1 else '')+('active' if active else 'guide')
  ring(name,x,y,z,active)
  widget(name,[[canvas([x,y,z],i).tolist(),[0,0,0,1],.1] for i in stations])
  im=Image.new('RGB',(800,220),(36,41,31) if active else (21,40,39))
  dr=ImageDraw.Draw(im);dr.text((400,110),labels[k],anchor='mm',font=ImageFont.truetype('arialbd.ttf',94),fill=(255,216,134) if active else (155,235,230))
  glb(name+'-label',im,width=2.2)
  p=[x,height(terrain,x,z+1.55)+.09,z+1.55]
  widget(name+'-label',[[canvas(p,i).tolist(),[0,math.sin(math.pi/4),0,math.cos(math.pi/4)],.1] for i in stations])
data=d[:16]+struct.pack('<i',len(records))+b''.join(r[0] for r in records)
with out.open('wb') as f:
 f.write(src.read_bytes()[:16])
 with zipfile.ZipFile(f,'w',zipfile.ZIP_DEFLATED) as z:
  for n,b in fs.items():z.writestr(n,json.dumps(m,indent=2).encode() if n=='metadata.json' else data if n=='data.sketch' else b)
with zipfile.ZipFile(out) as z:assert z.testzip() is None and z.read('data.sketch')==data
route['meadow']=new.tolist();route['ground']=new[:5].tolist();route['note']='Six authored poses: 2 at midpoint between 1 and 3, 3 at former 4, 4 at midpoint to 5; 5 and 6 share stop. All styles retain geometry and timing.'
routefile.write_text(json.dumps(route,indent=2))
(base/'spacing-manifest.json').write_text(json.dumps({'old':old.tolist(),'new':new.tolist(),'moved_strokes':sorted(moved),'marker_positions_per_garden':5,'frames_per_garden':6,'source_sha256':hashlib.sha256(src.read_bytes()).hexdigest()},indent=2))
print('Old',old.tolist(),'new',new.tolist(),'moved strokes',len(moved),'marker widgets',sum(len(r['RawTransforms']) for r in m['ModelIndex'] if 'mrsha-pacing-24-' in r['FilePath']))
# Default to the user's selected style, keep both alternatives.
for f,a,b in [('experiments/grass-lab/mrsha.js','let variant="line";','let variant="matched";'),('grass-lab.html','<option value="line" selected>Line art</option><option value="matched">Aligned color</option>','<option value="line">Line art</option><option value="matched" selected>Aligned color</option>')]:
 p=Path(f);dest=base/('previous-'+p.name)
 if not dest.exists():shutil.copy2(p,dest)
 s=p.read_text(encoding='utf-8')
 if a in s:p.write_text(s.replace(a,b,1),encoding='utf-8')
 else:assert b in s
