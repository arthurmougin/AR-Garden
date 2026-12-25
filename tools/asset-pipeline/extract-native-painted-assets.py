"""Extract actual Open Brush glTF mesh primitives by nearest authored stroke.
Supports an interrupted transfer ONLY when every requested accessor is fully available.
Original export is not modified; outputs are staged, verified, then installed.
"""
from pathlib import Path
import copy, json, struct, random, hashlib, shutil
import numpy as np
from scipy.spatial import cKDTree
from scipy.spatial.transform import Rotation
from importlib import import_module
a=import_module('inspect-pico-new')
ROOT=a.ROOT;SRC=a.BASE/'champignons.tilt'
P=a.BASE/'Exports/champignons/glb/champignons.glb'
STAGE=ROOT/'experiments/grass-lab/generated/painted-native';STAGE.mkdir(exist_ok=True)
DEST=ROOT/'experiments/grass-lab/generated/painted'
m,d,s,fs=a.load(SRC)
raw=P.read_bytes();magic,version,expected=struct.unpack_from('<4sII',raw)
assert magic==b'glTF' and version==2
jn=struct.unpack_from('<I',raw,12)[0];g=json.loads(raw[20:20+jn]);blob=raw[28+jn:]
assert len(blob)>0
complete=len(raw)==expected
print('SOURCE',P.name,'full bytes',expected,'received',len(raw),'complete',complete,flush=True)
support=Path.home()/'AppData/Local/Programs/OpenBrush-2.32.0/OpenBrush_Desktop_2.32.0/Support'
brushes=json.loads((support/'exportManifest.json').read_text(encoding='utf-8'))['brushes']
work=json.loads((ROOT/'assets/open-brush/workshop-v5/workshop-manifest.json').read_text(encoding='utf-8'))
groups={'tree':range(8),'ivy':range(23,38),'flower-red':range(44,52),'flower-white':range(53,69),'acacia':range(69,84),'grass-sample':range(84,89),'mushroom-red-stem':[133],'mushroom-red-cap':[134],'mushroom-glow-1':range(135,139),'mushroom-glow-2':range(139,141),'mushroom-glow-3':range(141,146)}
labels={i:k for k,ids in groups.items() for i in ids}
def read(i):
 acc=g['accessors'][i];v=g['bufferViews'][acc['bufferView']]
 dtype=np.dtype({5121:'u1',5123:'<u2',5125:'<u4',5126:'<f4',5120:'i1',5122:'<i2'}[acc['componentType']])
 dim={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}[acc['type']]
 start=v.get('byteOffset',0)+acc.get('byteOffset',0);stride=v.get('byteStride',dim*dtype.itemsize)
 end=start+(acc['count']-1)*stride+dim*dtype.itemsize
 if end>len(blob):raise EOFError(f'accessor {i}: ends at {end}, received {len(blob)}')
 arr=np.ndarray((acc['count'],dim),dtype=dtype,buffer=blob,offset=start,strides=(stride,dtype.itemsize)).copy()
 if acc.get('normalized'):arr=arr.astype(np.float32)/np.iinfo(dtype).max
 return arr
# Classify native mesh triangles against all control points of the same brush, including excluded swatches.
bybrush={}
for t in s:
 name=brushes.get(m['BrushIndex'][t['brush']],{}).get('name')
 if name:bybrush.setdefault(name,[]).append(t)
classifiers={}
for name,ts in bybrush.items():
 pts=np.concatenate([t['points'] for t in ts]);ids=np.concatenate([np.full(len(t['points']),t['i'],dtype=int) for t in ts])
 classifiers[name]=(cKDTree(pts*.1*[-1,1,1]),ids)
parts={k:[] for k in groups}
for node in g['nodes']:
 if 'mesh' not in node:continue
 for pr in g['meshes'][node['mesh']]['primitives']:
  mat=g['materials'][pr['material']];guid=mat.get('extensions',{}).get('GOOGLE_tilt_brush_material',{}).get('guid')
  brush=brushes.get(guid,{}).get('name') or mat.get('name','').removeprefix('brush_')
  if brush not in classifiers:continue
  relevant=set(t['i'] for t in bybrush[brush])&labels.keys()
  if not relevant:continue
  at=pr['attributes'];pos=read(at['POSITION']);tri=read(pr['indices']).astype(np.int64).reshape(-1,3)
  assert len(pos)>0 and tri.min()>=0 and tri.max()<len(pos)
  tree,ids=classifiers[brush];centers=pos[tri].mean(1);dist,nearest=tree.query(centers);stroke=ids[nearest]
  selection={label:np.array([labels.get(int(i))==label for i in stroke]) for label in groups if relevant&set(groups[label])}
  color=read(at['COLOR_0']);uv=read(at['TEXCOORD_0']) if 'TEXCOORD_0' in at else np.zeros((len(pos),2),np.float32)
  normals=None
  if 'NORMAL' in at:
   try:normals=read(at['NORMAL'])
   except EOFError:print('Normal accessor unavailable; will compute for',brush)
  for label,mask in selection.items():
   if not mask.any():continue
   tris=tri[mask];stroke_ids=stroke[mask]
   if label=='ivy':
    # Duplicate vertices only across differently colored leaf strokes; preserve each mesh stroke exactly.
    chunks=[(tris[stroke_ids==i],int(i)) for i in sorted(set(stroke_ids))]
   else:chunks=[(tris,None)]
   for triangles,leaf in chunks:
    used,remap=np.unique(triangles.reshape(-1),return_inverse=True)
    part={'pos':pos[used],'normal':normals[used] if normals is not None else None,'uv':uv[used],'color':color[used],'indices':remap.astype(np.uint32),'mat':copy.deepcopy(mat),'brush':brush,'leaf':leaf}
    parts[label].append(part)
   print(label,brush,'triangles',len(tris),'strokes',sorted(set(stroke_ids)),'median deviation',round(float(np.median(dist[mask])),4),flush=True)
# All groups must have actual geometry, never silently fall back.
assert all(parts[k] for k in parts),[(k,len(v)) for k,v in parts.items()]
palette=[t['color'] for t in s[38:44]]
def reference(name):
 r=next(r for r in m['ModelIndex'] if r['FilePath'].endswith('/'+name));return r['RawTransforms'][0]
def transform(name,part,points):
 pos=part['pos'].astype(float);norm=part['normal']
 if name in ('tree','ivy'):
  ref=reference('02-arbre-central.glb' if name=='tree' else '09-lierre-branche-seule.glb')
  origin=work['stations'][1]['reference']['source_origin_m'] if name=='tree' else [0,0,0]
  t,q,scale=ref;rot=Rotation.from_quat(q).inv()
  pos=rot.apply((pos*[-10,10,10]-t)/scale)*[-1,1,1]+origin
  if norm is not None:norm=rot.apply(norm*[-1,1,1])*[-1,1,1]
 else:
  if name.startswith('mushroom-red'):
   points=np.concatenate([s[133]['points'],s[134]['points']]);origin=s[133]['points'][np.argmin(s[133]['points'][:,1])]
  else:origin=points[np.argmin(points[:,1])]
  height=points[:,1].max()-origin[1]
  pos=(pos-origin*[-.1,.1,.1])/(height*.1)
 part['pos']=pos;part['normal']=norm
 if name=='ivy' and part['leaf'] is not None:
  color=random.Random(78+part['leaf']).choice(palette)
  # Open Brush stores vertex RGB directly as normalized sRGB-like brush color; retain palette RGB.
  part['color']=np.tile(color,(len(pos),1))
def write(path,ps):
 buffer=bytearray();views=[];access=[];mats=[];prims=[];images=[];textures=[];samplers=[];tex_cache={}
 def view(raw,target=None):
  buffer.extend(b'\0'*(-len(buffer)%4));o=len(buffer);buffer.extend(raw);k=len(views);v={'buffer':0,'byteOffset':o,'byteLength':len(raw)}
  if target:v['target']=target
  views.append(v);return k
 def acc(arr,typ,comp,target,limits=False):
  ar=np.ascontiguousarray(arr,dtype=np.float32 if comp==5126 else np.uint32);v={'bufferView':view(ar.tobytes(),target),'componentType':comp,'count':len(ar),'type':typ}
  if limits:v.update(min=ar.min(0).reshape(-1).tolist(),max=ar.max(0).reshape(-1).tolist())
  i=len(access);access.append(v);return i
 def texture(i):
  if i in tex_cache:return tex_cache[i]
  tex=g['textures'][i];source=g['images'][tex['source']];uri=source['uri']
  candidate=P.parent/uri
  if not candidate.exists():
   name=uri.removeprefix('Brush_')
   paths=list((support/'shaders/brushes').glob('*/'+name))
   if not paths:raise FileNotFoundError(uri)
   candidate=paths[0]
  j=len(images);images.append({'bufferView':view(candidate.read_bytes()),'mimeType':'image/png'})
  new={'source':j}
  if 'sampler' in tex:new['sampler']=len(samplers);samplers.append(g['samplers'][tex['sampler']])
  j=len(textures);textures.append(new);tex_cache[i]=j;return j
 for part in ps:
  mat=part['mat'];mat.pop('extensions',None);mat.pop('extras',None);mat['doubleSided']=True
  mat.setdefault('pbrMetallicRoughness',{}).setdefault('metallicFactor',0)
  for container,key in [(mat['pbrMetallicRoughness'],'baseColorTexture'),(mat['pbrMetallicRoughness'],'metallicRoughnessTexture'),(mat,'normalTexture'),(mat,'emissiveTexture'),(mat,'occlusionTexture')]:
   if key in container:container[key]['index']=texture(container[key]['index'])
  ix=len(mats);mats.append(mat)
  attr={'POSITION':acc(part['pos'],'VEC3',5126,34962,True),'TEXCOORD_0':acc(part['uv'],'VEC2',5126,34962),'COLOR_0':acc(part['color'],'VEC4',5126,34962)}
  if part['normal'] is not None:attr['NORMAL']=acc(part['normal'],'VEC3',5126,34962)
  prims.append({'attributes':attr,'indices':acc(part['indices'],'SCALAR',5125,34963,True),'material':ix})
 j={'asset':{'version':'2.0','generator':'AR Garden / Open Brush Pico native mesh extraction'},'scene':0,'scenes':[{'nodes':[0]}],'nodes':[{'mesh':0}],'meshes':[{'primitives':prims}],'materials':mats,'accessors':access,'bufferViews':views,'buffers':[{'byteLength':len(buffer)}]}
 if images:j.update(images=images,textures=textures)
 if samplers:j['samplers']=samplers
 js=json.dumps(j,separators=(',',':')).encode();js+=b' '*(-len(js)%4);buffer.extend(b'\0'*(-len(buffer)%4))
 path.write_bytes(struct.pack('<4sII',b'glTF',2,28+len(js)+len(buffer))+struct.pack('<II',len(js),0x4e4f534a)+js+struct.pack('<II',len(buffer),0x004e4942)+buffer)
report={}
for name,ps in parts.items():
 points=np.concatenate([s[i]['points'] for i in groups[name]])
 for part in ps:transform(name,part,points)
 # Consolidate primitives with the same material after assigning ivy leaf colors.
 merged={}
 for part in ps:
  key=part['brush'];slot=merged.get(key)
  if slot is None:merged[key]=part;continue
  offset=len(slot['pos']);slot['indices']=np.r_[slot['indices'],part['indices']+offset]
  for k in ('pos','uv','color'):slot[k]=np.concatenate([slot[k],part[k]])
  slot['normal']=np.concatenate([slot['normal'],part['normal']]) if slot['normal'] is not None and part['normal'] is not None else None
 ps=list(merged.values());write(STAGE/(name+'.glb'),ps)
 report[name]={'triangles':sum(len(p['indices'])//3 for p in ps),'vertices':sum(len(p['pos']) for p in ps),'brushes':[p['brush'] for p in ps],'bounds':[np.concatenate([p['pos'] for p in ps]).min(0).tolist(),np.concatenate([p['pos'] for p in ps]).max(0).tolist()]}
 print('BUILT',name,report[name]['triangles'],report[name]['bounds'],flush=True)
# Keep backup of procedural conversion and install only validated extracted artwork.
backup=DEST.parent/'painted-approximation';backup.mkdir(exist_ok=True)
for name in groups:
 path=DEST/(name+'.glb')
 if path.exists() and not (backup/path.name).exists():shutil.copy2(path,backup/path.name)
 shutil.copy2(STAGE/path.name,path)
report={'method':'Pico GLB native triangle extraction; textures from matching export or installed Open Brush brush GUID','source':str(P.relative_to(ROOT)),'source_bytes':len(raw),'source_declared_bytes':expected,'full_source_transfer':complete,'source_sha256':hashlib.sha256(raw).hexdigest(),'groups':report,'leaf_palette':palette}
(DEST/'native-source.json').write_text(json.dumps(report,indent=2))
print('INSTALLED',len(groups),'native assets',flush=True)
