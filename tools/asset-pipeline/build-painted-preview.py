"""Build browser preview from native Open Brush points and installed brush textures.
Approximate stroke meshing, not the native exporter. Original TILT is unchanged.
"""
from pathlib import Path
import math, json, struct, random, shutil, hashlib
import numpy as np
from scipy.spatial import ConvexHull
from scipy.spatial.transform import Rotation
from importlib import import_module
a=import_module('inspect-pico-new')
ROOT=a.ROOT; SRC=a.BASE/'champignons.tilt'
OUT=ROOT/'experiments/grass-lab/generated/painted';OUT.mkdir(parents=True,exist_ok=True)
m,d,s,fs=a.load(SRC)
support=Path.home()/'AppData/Local/Programs/OpenBrush-2.32.0/OpenBrush_Desktop_2.32.0/Support'
brushes=json.loads((support/'exportManifest.json').read_text(encoding='utf-8'))['brushes']
work=json.loads((ROOT/'assets/open-brush/workshop-v5/workshop-manifest.json').read_text(encoding='utf-8'))
# Native record positions, pressure, pointer orientation. Width scales in canvas units.
def record(t):
 raw=t['raw'];n=len(t['points']);off=32+4*len(t['ext'])+4
 cp=struct.unpack_from('<I',raw,28)[0];stride=4*(7+cp.bit_count())
 vals=np.array([struct.unpack_from('<8f',raw,off+j*stride) for j in range(n)])
 width=t['size']*struct.unpack('<f',struct.pack('<I',t['ext'].get(1,1065353216)))[0]
 return vals[:,:3],vals[:,3:7],np.clip(vals[:,7],.03,1),width
def norm(v):
 n=np.linalg.norm(v);return v/max(n,1e-8)
def srgb(c):
 c=np.array(c);return np.where(c<=.04045,c/12.92,((c+.055)/1.055)**2.4)
def tangent(p,i):
 return norm(p[min(i+1,len(p)-1)]-p[max(i-1,0)])
def frame(p,q,i):
 t=tangent(p,i)
 side=Rotation.from_quat(q[i]).apply([1,0,0]);side=norm(side-t*np.dot(t,side))
 if np.linalg.norm(side)<.1:side=norm(np.cross(t,[0,0,1]))
 if np.linalg.norm(side)<.1:side=norm(np.cross(t,[1,0,0]))
 return t,side,norm(np.cross(t,side))
def geometry(t):
 p,q,pr,w=record(t);brush=brushes[m['BrushIndex'][t['brush']]];name=brush['name']
 v=[];uv=[];ix=[];rng=random.Random(t['i']+27)
 if name=='Splatter':
  # Oriented splat cards along the actual stroke; sample by distance, not time.
  dist=100
  for i,pt in enumerate(p):
   if i:dist+=np.linalg.norm(pt-p[i-1])
   if dist<w*.23 and i!=len(p)-1:continue
   dist=0;rot=Rotation.from_quat(q[i]);s1=rot.apply([1,0,0]);up=rot.apply([0,1,0]);ang=rng.random()*math.tau
   u=s1*math.cos(ang)+up*math.sin(ang);v2=-s1*math.sin(ang)+up*math.cos(ang);r=w*(.6+.6*pr[i])*.66
   for u2,v3 in [(u,v2),(norm(np.cross(u,v2)),v2)]:
    k=len(v);v.extend([pt-r*u2-r*v3,pt+r*u2-r*v3,pt+r*u2+r*v3,pt-r*u2+r*v3]);tile=rng.randrange(4);tx=(tile%2)*.5;ty=(tile//2)*.5;uv.extend([(tx+.008,ty+.492),(tx+.492,ty+.492),(tx+.492,ty+.008),(tx+.008,ty+.008)]);ix.extend([k,k+1,k+2,k,k+2,k+3])
 elif 'Hull' in name and len(p)>5:
  try:
   hull=ConvexHull(p,qhull_options='QJ');v=p.tolist();uv=[(0,0)]*len(v);ix=[]
   for tri,eq in zip(hull.simplices,hull.equations):
    i,j,k=tri
    if np.dot(np.cross(p[j]-p[i],p[k]-p[i]),eq[:3])<0:j,k=k,j
    ix.extend([int(i),int(j),int(k)])
  except Exception:pass
 elif name=='CoarseBristles':
  # The brush is a 2x2 atlas. Short contiguous stroke spans use individual tiles.
  start=0
  while start<len(p)-1:
   end=start+1;length=np.linalg.norm(p[end]-p[start])
   while end<len(p)-1 and length<w*2.1:
    end+=1;length+=np.linalg.norm(p[end]-p[end-1])
   tile=rng.randrange(4);tx=(tile%2)*.5;ty=(tile//2)*.5
   for cross in ([False,True] if len(p)>60 else [False]):
    k=len(v)
    for i in range(start,end+1):
     _,u,b=frame(p,q,i);r=w*.62*(.32+.68*pr[i]);side=b if cross else u
     v.extend([p[i]-side*r,p[i]+side*r]);h=(i-start)/(end-start);uv.extend([(tx+.009+h*.482,ty+.009),(tx+.009+h*.482,ty+.491)])
     if i>start:
      j=k+(i-start)*2;ix.extend([j-2,j-1,j,j-1,j+1,j])
   start=end
 elif name in ('Icing','Petal'):
  sides=8
  for i,pt in enumerate(p):
   _,u,b=frame(p,q,i);h=i/max(1,len(p)-1)
   r=w*.5*(.24+.76*pr[i]);r*=max(.11,math.sin(math.pi*h)**.35) if name=='Petal' else .82
   for j in range(sides):
    ang=math.tau*j/sides;v.append(pt+r*(math.cos(ang)*u+math.sin(ang)*b*(.24 if name=='Petal' else 1)));uv.append((j/sides,h))
   if i:
    for j in range(sides):
     k=(i-1)*sides+j;l=(i-1)*sides+(j+1)%sides;ix.extend([k,l,l+sides,k,l+sides,k+sides])
  ix.extend([0,j,j+1] for j in []) # no-op
 else:
  # Pressure-shaped strips using the installed brush's alpha map.
  lengths=np.r_[0,np.cumsum(np.linalg.norm(np.diff(p,axis=0),axis=1))]
  for i,pt in enumerate(p):
   _,u,b=frame(p,q,i);r=w*.5*(.20+.80*pr[i])
   if name=='SoftHighlighter':r*=1.3
   v.extend([pt-u*r,pt+u*r]);h=lengths[i]/max(lengths[-1],1e-8);uv.extend([(0,1-h),(1,1-h)])
   if i:k=2*i;ix.extend([k-2,k-1,k,k-1,k+1,k])
 if not len(ix):return None
 return np.array(v),np.array(uv),np.array(ix),brush
# Common frame: canvas -> garden for tree, invert Unity's Z to glTF.
def inverse_ref(points,ref,origin):
 pos,q,scale=ref
 v=Rotation.from_quat(q).inv().apply((points-np.array(pos))/scale);v[:,0]*=-1
 return v+np.array(origin)
def reference(name):
 r=next(r for r in m['ModelIndex'] if r['FilePath'].endswith('/'+name))
 return r['RawTransforms'][0]
tree_ref=reference('02-arbre-central.glb')
tree_origin=work['stations'][1]['reference']['source_origin_m']
ivy_ref=reference('09-lierre-branche-seule.glb')
palette=[t['color'] for t in s[38:44]]
groups={'tree':range(8),'ivy':range(23,38),'flower-red':range(44,52),'flower-white':range(53,69),'acacia':range(69,84),'grass-sample':range(84,89),'mushroom-red-stem':[133],'mushroom-red-cap':[134],'mushroom-glow-1':range(135,139),'mushroom-glow-2':range(139,141),'mushroom-glow-3':range(141,146)}
def glb_write(path,parts):
 blob=bytearray();views=[];access=[];mats=[];prims=[];images=[];textures=[]
 def view(raw,target=None):
  blob.extend(b'\0'*(-len(blob)%4));o=len(blob);blob.extend(raw);k=len(views);v={'buffer':0,'byteOffset':o,'byteLength':len(raw)}
  if target:v['target']=target
  views.append(v);return k
 def acc(arr,typ,comp,target,limits=False):
  ar=np.ascontiguousarray(arr,dtype=np.float32 if comp==5126 else np.uint32);v={'bufferView':view(ar.tobytes(),target),'componentType':comp,'count':len(ar),'type':typ}
  if limits:v.update(min=ar.min(0).reshape(-1).tolist(),max=ar.max(0).reshape(-1).tolist())
  i=len(access);access.append(v);return i
 for brush,ps in parts.items():
  b=brushes[brush];v=[];uv=[];c=[];ind=[];offset=0
  for p,t,ix,color in ps:v.extend(p);uv.extend(t);c.extend([color]*len(p));ind.extend(ix+offset);offset+=len(p)
  mat={'name':b['name'],'doubleSided':True,'pbrMetallicRoughness':{'baseColorFactor':[1,1,1,1],'metallicFactor':0,'roughnessFactor':.75}}
  if 'MainTex' in b['textures']:
   tex=support/'shaders/brushes'/b['folderName']/b['textures']['MainTex']
   if tex.exists():
    j=len(images);images.append({'bufferView':view(tex.read_bytes()),'mimeType':'image/png'});textures.append({'source':j});mat['pbrMetallicRoughness']['baseColorTexture']={'index':j}
   if b['name']=='SoftHighlighter':mat.update(alphaMode='BLEND',emissiveFactor=[.45,.45,.45])
   else:mat.update(alphaMode='MASK',alphaCutoff=b.get('floatParams',{}).get('Cutoff',.35))
  i=len(mats);mats.append(mat)
  prims.append({'attributes':{'POSITION':acc(v,'VEC3',5126,34962,True),'TEXCOORD_0':acc(uv,'VEC2',5126,34962),'COLOR_0':acc(c,'VEC4',5126,34962)},'indices':acc(ind,'SCALAR',5125,34963,True),'material':i})
 j={'asset':{'version':'2.0','generator':'AR Garden native-stroke approximation'},'scene':0,'scenes':[{'nodes':[0]}],'nodes':[{'mesh':0}],'meshes':[{'primitives':prims}],'materials':mats,'accessors':access,'bufferViews':views,'buffers':[{'byteLength':len(blob)}]}
 if images:j.update(images=images,textures=textures)
 js=json.dumps(j,separators=(',',':')).encode();js+=b' '*(-len(js)%4);blob.extend(b'\0'*(-len(blob)%4))
 path.write_bytes(struct.pack('<4sII',b'glTF',2,28+len(js)+len(blob))+struct.pack('<II',len(js),0x4e4f534a)+js+struct.pack('<II',len(blob),0x004e4942)+blob)
def compile_group(name,ids):
 parts={}
 pts=np.concatenate([s[i]['points'] for i in ids])
 if name.startswith('mushroom-red'):
  common=np.concatenate([s[133]['points'],s[134]['points']]);origin=s[133]['points'][np.argmin(s[133]['points'][:,1])];height=common[:,1].max()-origin[1]
 else:
  origin=pts[np.argmin(pts[:,1])].copy();height=pts[:,1].max()-origin[1]
 rng=random.Random(42)
 for i in ids:
  t=s[i];geo=geometry(t)
  if not geo:continue
  p,uv,ix,b=geo
  if name=='tree':p=inverse_ref(p,tree_ref,tree_origin)
  elif name=='ivy':p=inverse_ref(p,ivy_ref,[0,0,0])
  else:p=(p-origin)/height;p[:,0]*=-1
  ix=ix.reshape(-1,3)[:,[0,2,1]].reshape(-1)
  color=rng.choice(palette) if name=='ivy' else t['color']
  color=[*srgb(color[:3]),color[3]]
  parts.setdefault(b['guid'],[]).append((p,uv,ix,color))
 glb_write(OUT/(name+'.glb'),parts)
 print(name,sum(len(x[2])//3 for ps in parts.values() for x in ps), 'triangles')
for name,ids in groups.items():compile_group(name,list(ids))
shutil.copy2(ROOT/'assets/open-brush/workshop-v6/models/09-lierre-branche-seule.glb',OUT/'ivy-branch.glb')
# Keep original artwork & source manifest for a subsequent exact GLB substitution.
br=brushes[m['BrushIndex'][9]]
shutil.copy2(support/'shaders/brushes'/br['folderName']/br['textures']['MainTex'],OUT/'coarse-bristles.png')
(OUT/'asset-source.json').write_text(json.dumps({'source':str(SRC.relative_to(ROOT)),'sha256':hashlib.sha256(SRC.read_bytes()).hexdigest(),'method':'native control point approximation, installed Open Brush textures','groups':{k:list(v) for k,v in groups.items()},'palette':palette},indent=2))
