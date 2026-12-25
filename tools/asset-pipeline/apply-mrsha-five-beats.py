from pathlib import Path
import math,json,zipfile,struct,io,hashlib
import numpy as np
from PIL import Image,ImageDraw,ImageFont
root=Path.cwd()
base=root/'assets/open-brush/pico-backups/2026-12-22-five-beats'
src=base/'original.tilt'
out=base/'AR-Garden-Mrsha-Garden-Frames.tilt'
models=base/'models';models.mkdir(exist_ok=True)
with zipfile.ZipFile(src) as z: fs={n:z.read(n) for n in z.namelist()}
m=json.loads(fs['metadata.json']);d=fs['data.sketch'];o=20;records=[]
for i in range(struct.unpack_from('<i',d,16)[0]):
 st=o;brush,*col,size,mask,cp=struct.unpack_from('<i4ffII',d,o);o+=32; ext={}
 for k in range(32):
  if mask&(1<<k):ext[k]=o-st;o+=4
 n=struct.unpack_from('<i',d,o)[0];o+=4;stride=4*(7+cp.bit_count());co=o-st
 p=np.array([struct.unpack_from('<3f',d,o+j*stride) for j in range(n)]);o+=stride*n
 records.append((bytearray(d[st:o]),ext,co,stride,p))
assert o==len(d) and len(records)==441
g=next(r for r in m['ModelIndex'] if r['FilePath'].endswith('01-full-garden-no-grass.glb'))
centers=sorted([np.array(t[0]) for t in g['RawTransforms']],key=lambda p:(round(p[2]),p[0]))
origin=np.array([.19123077392578125,-7.99747896194458,-.7392158508300781])
flip=np.array([-1,1,1])
def canvas(w,i):return centers[i]+(np.array(w)-origin)*.1*flip
def mesh(name):
 d=(root/'experiments/grass-lab/generated'/(name+'.glb')).read_bytes();n=struct.unpack_from('<I',d,12)[0];g=json.loads(d[20:20+n]);b=d[28+n:];v=g['bufferViews'];a=g['accessors']
 p=np.frombuffer(b,dtype='<f4',count=a[0]['count']*3,offset=v[0]['byteOffset']).reshape(-1,3)
 ix=np.frombuffer(b,dtype='<u4',count=a[2]['count'],offset=v[2]['byteOffset']).reshape(-1,3)
 return p[ix]
terrain=mesh('terrain');path=mesh('path');pond=mesh('pond')
def height(t,x,z):
 a,b,c=t[:,0],t[:,1],t[:,2];den=(b[:,2]-c[:,2])*(a[:,0]-c[:,0])+(c[:,0]-b[:,0])*(a[:,2]-c[:,2])
 with np.errstate(divide='ignore',invalid='ignore'):
  u=((b[:,2]-c[:,2])*(x-c[:,0])+(c[:,0]-b[:,0])*(z-c[:,2]))/den
  v=((c[:,2]-a[:,2])*(x-c[:,0])+(a[:,0]-c[:,0])*(z-c[:,2]))/den
  good=(u>=-1e-5)&(v>=-1e-5)&(u+v<=1.00001)
  return float(max((u*a[:,1]+v*b[:,1]+(1-u-v)*c[:,1])[good])) if good.any() else -math.inf
def section(x):
 q=[]
 for i,j in [(0,1),(1,2),(2,0)]:
  a,c=path[:,i],path[:,j];good=((a[:,0]<=x)&(c[:,0]>=x)|(a[:,0]>=x)&(c[:,0]<=x))&(abs(a[:,0]-c[:,0])>1e-7)
  a,c=a[good],c[good];q.extend(a[:,2]+(x-a[:,0])/(c[:,0]-a[:,0])*(c[:,2]-a[:,2]))
 l,r=min(q),max(q);s=max(0,min(1,(x+55)/12));s=s*s*(3-2*s)
 return float((l+r)/2*s),float((r-l)/4)
poses=json.loads((root/'experiments/grass-lab/generated/mrsha-poses/manifest.json').read_text())['poses']
old=[np.array(p['anchor']) for p in poses.values()]
x3=(old[1][0]-59.5)/2;x4=(x3-59.5)/2
xz=[(old[0][0],old[0][2]),(old[1][0],old[1][2]),(x3,-4),(x4,-2.5),(-55.5,0),(-55.5,0)]
points=[]
for i,(x,z) in enumerate(xz):
 y=height(terrain,x,z);c,w=section(x)
 assert math.isfinite(y) and height(pond,x,z)<y
 assert (abs(z-c)<=w)==(i>=4),(i,x,z,c,w)
 points.append([float(x),y,float(z)])
 print(i+1,points[-1],'path?',abs(z-c)<=w)
# Preserve all strokes and earlier annotations, but hide the superseded pacing layer.
m['Layers'].append({'Name':'Ancien pacing (archive)','Visible':False})
for n in range(90,303):
 raw,ext,*_=records[n];assert 4 in ext;struct.pack_into('<I',raw,ext[4],3)
# Translate only the third authored pose. The two original poses stay identical.
offset=old[2][1]-height(terrain,old[2][0],old[2][2])
dest=np.array(points[2]);dest[1]+=offset
delta=(dest-old[2])*.1*flip
for n in range(394,440):
 raw,ext,co,stride,p=records[n]
 for j,v in enumerate(p):struct.pack_into('<3f',raw,co+j*stride,*(v+delta))
# Keep stray annotation line/dot in archive rather than deleting them.
for n in (334,440):
 raw,ext,*_=records[n];struct.pack_into('<I',raw,ext[4],3)
m['Layers'].append({'Name':'Nouveau pacing - reperes au sol','Visible':True})
# Pinned, lightweight ring guides, terrain-following. No extra Mrsha strokes.
def ring(name,x,y,z):
 p=[];ix=[];seg=48
 for k in range(seg):
  ang=2*math.pi*k/seg
  for r in (.64,.76):
   dx,dz=r*math.cos(ang),r*math.sin(ang)
   p.append([dx,height(terrain,x+dx,z+dz)-y+.06,dz])
 for k in range(seg):
  a=k*2;b=((k+1)%seg)*2;ix.extend([a,b,a+1,a+1,b,b+1])
 p=np.array(p,dtype='<f4');ind=np.array(ix,dtype='<u2');pb=p.tobytes();ib=ind.tobytes();blob=pb+ib
 j={'asset':{'version':'2.0'},'scene':0,'scenes':[{'nodes':[0]}],'nodes':[{'mesh':0}],'meshes':[{'primitives':[{'attributes':{'POSITION':0},'indices':1,'material':0}]}],'materials':[{'doubleSided':True,'pbrMetallicRoughness':{'baseColorFactor':[1,.65,.08,1],'metallicFactor':0,'roughnessFactor':1},'emissiveFactor':[.8,.35,.03]}],'buffers':[{'byteLength':len(blob)}],'bufferViews':[{'buffer':0,'byteOffset':0,'byteLength':len(pb),'target':34962},{'buffer':0,'byteOffset':len(pb),'byteLength':len(ib),'target':34963}],'accessors':[{'bufferView':0,'componentType':5126,'count':len(p),'type':'VEC3','min':p.min(0).tolist(),'max':p.max(0).tolist()},{'bufferView':1,'componentType':5123,'count':len(ind),'type':'SCALAR'}]}
 s=json.dumps(j,separators=(',',':')).encode();s+=b' '*(-len(s)%4)
 (models/(name+'.glb')).write_bytes(struct.pack('<III',0x46546c67,2,28+len(s)+len(blob))+struct.pack('<II',len(s),0x4e4f534a)+s+struct.pack('<II',len(blob),0x004e4942)+blob)
def widget(name,pos,scale,rotation=[0,0,0,1]):
 m['ModelIndex'].append({'FilePath':'AR-Garden-Production/'+name+'.glb','PinStates':[True],'Subtrees':[None],'RawTransforms':[[list(pos),rotation,scale]],'GroupIds':[0],'LayerIds':[4]})
# Reuse proven board writer, not the old reference-generation script execution.
code=(root/'tools/asset-pipeline/prepare-mrsha-front-reference.py').read_text(encoding='utf-8')
exec(code[code.index('def glb('):code.index('# Actual sequential frames')].replace('BASE/','models/').replace('OUT/','models/'))
labels=[('01 - COLLINE','Galop / depart'),('02 - FLEURS','Galop dans le champ'),('03 - TREBUCHE','A mi-distance de la porte'),('04 - CULBUTE','Encore hors du chemin'),('05 - ARRIVEE','Sur le chemin devant la porte'),('06 - REACTION','Meme endroit - couronne / pause')]
for i,(x,y,z) in enumerate(points):
 name=f'mrsha-pacing-22-{i+1:02d}'
 ring(name,x,y,z);widget(name,canvas([x,y,z],i),.1)
 im=Image.new('RGB',(960,300),(31,44,37));dr=ImageDraw.Draw(im);dr.text((30,24),labels[i][0],font=ImageFont.truetype('arialbd.ttf',66),fill=(255,216,134));dr.text((34,145),labels[i][1],font=ImageFont.truetype('arial.ttf',40),fill='white')
 # At the marker side, face toward the door. Width 2.8 original garden metres.
 glb(name+'-label',im,width=2.8)
 widget(name+'-label',canvas([x,y+.2,z+2.2],i),.1,[0,math.sin(math.pi/4),0,math.cos(math.pi/4)])
m['SceneTransformInRoomSpace']=[[-1.8,8.5,5],[0,0,0,1],.125]
m.pop('Mirror',None)
data=d[:16]+struct.pack('<i',len(records))+b''.join(r[0] for r in records)
with out.open('wb') as f:
 f.write(src.read_bytes()[:16])
 with zipfile.ZipFile(f,'w',zipfile.ZIP_DEFLATED) as z:
  for n,b in fs.items():z.writestr(n,json.dumps(m,indent=2).encode() if n=='metadata.json' else data if n=='data.sketch' else b)
with zipfile.ZipFile(out) as z:assert z.testzip() is None and z.read('data.sketch')==data
assert len(list(models.glob('*.glb')))==12
(base/'pacing-manifest.json').write_text(json.dumps({'points_world':points,'third_pose_translation_world':(dest-old[2]).tolist(),'source_sha256':hashlib.sha256(src.read_bytes()).hexdigest(),'strokes_preserved':len(records),'notes':'Six separate full garden workspaces; five spatial anchors; final reaction shares arrival. Old pacing is hidden, not deleted. First two authored poses unchanged.'},indent=2))
print('Verified',out,len(records),'strokes',len(m['ModelIndex']),'model records')
