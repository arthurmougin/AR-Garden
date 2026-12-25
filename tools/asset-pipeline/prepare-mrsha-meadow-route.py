from pathlib import Path
import math,json,zipfile,struct,io,hashlib
import numpy as np
from PIL import Image,ImageDraw,ImageFont
root=Path.cwd();base=root/'assets/open-brush/pico-backups/2026-12-23-meadow-route';src=base/'original.tilt';out=base/'AR-Garden-Mrsha-Garden-Frames.tilt';models=base/'models';models.mkdir(exist_ok=True)
with zipfile.ZipFile(src) as z:fs={n:z.read(n) for n in z.namelist()}
m=json.loads(fs['metadata.json']);d=fs['data.sketch'];o=20;records=[]
for i in range(struct.unpack_from('<i',d,16)[0]):
 st=o;brush,*col,size,mask,cp=struct.unpack_from('<i4ffII',d,o);o+=32; ext={}
 for k in range(32):
  if mask&(1<<k):ext[k]=o-st;o+=4
 n=struct.unpack_from('<i',d,o)[0];o+=4;stride=4*(7+cp.bit_count());co=o-st
 p=np.array([struct.unpack_from('<3f',d,o+j*stride) for j in range(n)]);o+=stride*n
 records.append((bytearray(d[st:o]),ext,co,stride,p))
assert o==len(d) and len(records)==468
gref=next(r for r in m['ModelIndex'] if 'garden-reference' in r['FilePath'])
centers=sorted([np.array(t[0]) for t in gref['RawTransforms']],key=lambda p:(p[2]>15,p[0]))
origin=np.array([.19123077392578125,-7.99747896194458,-.7392158508300781]);flip=np.array([-1,1,1])
def canvas(w,i):return centers[i]+(np.array(w)-origin)*.1*flip
GEN=root/'experiments/grass-lab/generated'
route=json.loads((GEN/'mrsha-poses/routes.json').read_text())
poses=json.loads((GEN/'mrsha-poses/manifest.json').read_text())['poses']
for i,r in enumerate(poses.values()):
 delta=(np.array(route['meadow'][i])-np.array(route['original'][i]))*.1*flip
 for n in r['sourceStrokes']:
  raw,ext,co,stride,p=records[n]
  for j,v in enumerate(p):struct.pack_into('<3f',raw,co+j*stride,*(v+delta))
# Keep the enlarged drawing studies available but hidden, leaving only the native poses on the garden.
m['Layers'].append({'Name':'Anciennes etudes agrandies','Visible':False})
archive=len(m['Layers'])-1
for n in list(range(90))+list(range(402,419)):
 raw,ext,*_=records[n];assert 4 in ext;struct.pack_into('<I',raw,ext[4],archive)
# Replace only the previous pacing guide widgets.
m['ModelIndex']=[r for r in m['ModelIndex'] if 'mrsha-pacing-22-' not in r['FilePath']]
m['Layers'].append({'Name':'Course prairie - reperes 23 dec','Visible':True});layer=len(m['Layers'])-1
# Exact same new terrain as GardenLab, embedded in a copy of the compact reference mesh.
def read(p):
 d=p.read_bytes();n=struct.unpack_from('<I',d,12)[0];g=json.loads(d[20:20+n]);b=d[28+n:];return g,b
def acc(g,b,i):
 a=g['accessors'][i];v=g['bufferViews'][a['bufferView']]
 return np.frombuffer(b,dtype={5126:'<f4',5121:'u1',5125:'<u4'}[a['componentType']],count=a['count']*{'VEC3':3,'VEC4':4,'SCALAR':1}[a['type']],offset=v.get('byteOffset',0)+a.get('byteOffset',0)).reshape(a['count'],-1)
prev=root/'assets/open-brush/pico-backups/2026-12-22-five-beats/models/mrsha-garden-reference-half-flowers-narrow-path.glb'
g,b=read(prev);v=acc(g,b,0);c=acc(g,b,1);ix=acc(g,b,2).reshape(-1,3)
og,ob=read(root/'assets/history/garden.glb');offset=0
for n in og['nodes']:
 kind=n['name'].split('__')[1];pr=og['meshes'][n['mesh']]['primitives'][0];a=og['accessors'][pr['attributes']['POSITION']]
 if kind=='sky' or (kind=='decorations' and a['count']==190):continue
 if kind=='ground' and a['count']==6144:
  terrain_range=(offset,offset+a['count']);break
 offset+=a['count']
lo,hi=terrain_range;mask=((ix>=lo)&(ix<hi)).all(axis=1);assert mask.sum()==3072
ng,nb=read(GEN/'terrain-pond-view.glb');nv=acc(ng,nb,0);nc=acc(ng,nb,1);ni=acc(ng,nb,2).reshape(-1,3)
terrain=nv[ni]
v2=np.concatenate([v,nv-origin]).astype('<f4');c2=np.concatenate([c,nc]);i2=np.concatenate([ix[~mask],ni+len(v)]).astype('<u4').reshape(-1)
# Use the same proven GLB writer as the terrain script.
ss=(root/'tools/asset-pipeline/sculpt-pond-view.py').read_text(encoding='utf-8-sig')
exec(ss[ss.index('def height('):ss.index('p,c,ix=load')])
exec(ss[ss.index('def write('):ss.index("write(GEN/'terrain")])
name='mrsha-garden-reference-meadow-pond.glb';write(models/name,v2,c2,i2)
gref['FilePath']='AR-Garden-Production/'+name
# Ring geometry and texture label helper from the previous confirmed workshop.
ss=(root/'tools/asset-pipeline/apply-mrsha-five-beats.py').read_text(encoding='utf-8-sig')
exec(ss[ss.index('def ring('):ss.index('def widget(')])
code=(root/'tools/asset-pipeline/prepare-mrsha-front-reference.py').read_text(encoding='utf-8')
exec(code[code.index('def glb('):code.index('# Actual sequential frames')].replace('BASE/','models/').replace('OUT/','models/'))
def widget(name,pos,scale,rotation=[0,0,0,1]):
 m['ModelIndex'].append({'FilePath':'AR-Garden-Production/'+name+'.glb','PinStates':[True],'Subtrees':[None],'RawTransforms':[[list(pos),rotation,scale]],'GroupIds':[0],'LayerIds':[layer]})
labels=[('01 - DEPART','Fond droit des fleurs'),('02 - GALOP','Diagonale vers la gauche'),('03 - TREBUCHE','Dans le champ de fleurs'),('04 - CULBUTE','Bord proche gauche'),('05 - ARRET','Entre fleurs et mare'),('06 - REACTION','Meme endroit - optionnel')]
for i,(x,y,z) in enumerate(route['ground']+[route['ground'][-1]]):
 name=f'mrsha-meadow-23-{i+1:02d}';ring(name,x,y,z);widget(name,canvas([x,y,z],i),.1)
 im=Image.new('RGB',(960,300),(31,44,37));dr=ImageDraw.Draw(im);dr.text((30,24),labels[i][0],font=ImageFont.truetype('arialbd.ttf',66),fill=(255,216,134));dr.text((34,145),labels[i][1],font=ImageFont.truetype('arial.ttf',40),fill='white')
 glb(name+'-label',im,width=2.8)
 widget(name+'-label',canvas([x,y+.2,z+2.2],i),.1,[0,math.sin(math.pi/4),0,math.cos(math.pi/4)])
m['SceneTransformInRoomSpace']=[[-1.8,8.5,5],[0,0,0,1],.125];m.pop('Mirror',None)
data=d[:16]+struct.pack('<i',len(records))+b''.join(r[0] for r in records)
with out.open('wb') as f:
 f.write(src.read_bytes()[:16])
 with zipfile.ZipFile(f,'w',zipfile.ZIP_DEFLATED) as z:
  for n,b in fs.items():z.writestr(n,json.dumps(m,indent=2).encode() if n=='metadata.json' else data if n=='data.sketch' else b)
with zipfile.ZipFile(out) as z:assert z.testzip() is None and z.read('data.sketch')==data
print('Verified',len(records),'native strokes,',len(list(models.glob('*.glb'))),'models,',len(i2)//3,'reference triangles')
