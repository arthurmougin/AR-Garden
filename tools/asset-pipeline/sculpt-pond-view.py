from pathlib import Path
import math,json,struct
import numpy as np
ROOT=Path.cwd();GEN=ROOT/'experiments/grass-lab/generated'
def load(name):
 d=(GEN/(name+'.glb')).read_bytes();n=struct.unpack_from('<I',d,12)[0];g=json.loads(d[20:20+n]);b=d[28+n:]
 def acc(i):
  a=g['accessors'][i];v=g['bufferViews'][a['bufferView']];return np.frombuffer(b,dtype={5126:'<f4',5121:'u1',5125:'<u4'}[a['componentType']],offset=v['byteOffset'],count=a['count']*{'VEC3':3,'VEC4':4,'SCALAR':1}[a['type']]).reshape(a['count'],-1)
 return acc(0),acc(1),acc(2).reshape(-1,3)
def height(t,x,z):
 a,b,c=t[:,0],t[:,1],t[:,2];den=(b[:,2]-c[:,2])*(a[:,0]-c[:,0])+(c[:,0]-b[:,0])*(a[:,2]-c[:,2])
 with np.errstate(divide='ignore',invalid='ignore'):
  u=((b[:,2]-c[:,2])*(x-c[:,0])+(c[:,0]-b[:,0])*(z-c[:,2]))/den
  v=((c[:,2]-a[:,2])*(x-c[:,0])+(a[:,0]-c[:,0])*(z-c[:,2]))/den
  good=(u>=-1e-5)&(v>=-1e-5)&(u+v<=1.00001)
  return float(max((u*a[:,1]+v*b[:,1]+(1-u-v)*c[:,1])[good])) if good.any() else -math.inf
p,c,ix=load('terrain');terrain=p[ix];w,_,wi=load('pond');pond=w[wi]
# A broad, feathered depression in the ridge, rather than a trench.
cx,cz,rx,rz,depth=-35,-15.5,12,8.5,1.10
def cut(x,z):
 q=math.hypot((x-cx)/rx,(z-cz)/rz)
 t=max(0,min(1,q));return -depth*(1-t*t*(3-2*t))
def adjusted(v):
 x,y,z=v[:3];dy=cut(x,z)
 water=height(pond,x,z) if dy<0 else -math.inf
 if y>water and math.isfinite(water):dy=max(dy,min(0,water+.07-y))
 return [x,y+dy,z,*v[3:]]
def subdiv(a,b,c,level):
 if level and min(a[0],b[0],c[0])<cx+rx and max(a[0],b[0],c[0])>cx-rx and min(a[2],b[2],c[2])<cz+rz and max(a[2],b[2],c[2])>cz-rz:
  ab=(a+b)*.5;bc=(b+c)*.5;ca=(c+a)*.5
  yield from subdiv(a,ab,ca,level-1);yield from subdiv(ab,b,bc,level-1);yield from subdiv(ca,bc,c,level-1);yield from subdiv(ab,bc,ca,level-1)
 else: yield from map(adjusted,(a,b,c))
v=np.concatenate([p,c.astype(float)],axis=1)
# Use uniform subdivision around affected triangles with no height displacement on boundary.
q=np.array([point for tri in ix for point in subdiv(*v[tri],2)])
pos=q[:,:3].astype('<f4');colors=np.rint(q[:,3:]).astype('u1');ind=np.arange(len(pos),dtype='<u4')
def write(path,pos,colors,ind):
 pb=pos.astype('<f4').tobytes();cb=colors.astype('u1').tobytes();ib=ind.astype('<u4').tobytes();blob=pb+cb+ib
 j={'asset':{'version':'2.0','generator':'AR Garden pond sightline sculpt'},'scene':0,'scenes':[{'nodes':[0]}],'nodes':[{'mesh':0,'name':'terrain'}],'meshes':[{'primitives':[{'attributes':{'POSITION':0,'COLOR_0':1},'indices':2,'material':0}]}],'materials':[{'name':'terrain','doubleSided':True,'pbrMetallicRoughness':{'baseColorFactor':[1,1,1,1],'roughnessFactor':1,'metallicFactor':0}}],'buffers':[{'byteLength':len(blob)}],'bufferViews':[{'buffer':0,'byteOffset':0,'byteLength':len(pb),'target':34962},{'buffer':0,'byteOffset':len(pb),'byteLength':len(cb),'target':34962},{'buffer':0,'byteOffset':len(pb)+len(cb),'byteLength':len(ib),'target':34963}],'accessors':[{'bufferView':0,'componentType':5126,'count':len(pos),'type':'VEC3','min':pos.min(0).tolist(),'max':pos.max(0).tolist()},{'bufferView':1,'componentType':5121,'count':len(pos),'normalized':True,'type':'VEC4'},{'bufferView':2,'componentType':5125,'count':len(ind),'type':'SCALAR'}]}
 s=json.dumps(j,separators=(',',':')).encode();s+=b' '*(-len(s)%4)
 path.write_bytes(struct.pack('<III',0x46546c67,2,28+len(s)+len(blob))+struct.pack('<II',len(s),0x4e4f534a)+s+struct.pack('<II',len(blob),0x004e4942)+blob)
write(GEN/'terrain-pond-view.glb',pos,colors,ind)
new=pos.reshape(-1,3,3)
manifest=json.loads((GEN/'mrsha-poses/manifest.json').read_text())
old=[p['anchor'] for p in manifest['poses'].values()]
xz=[(16,11.5),(9,4.5),(0,-5),(-10,-12.5),(-18,-19)]
points=[]
for i,(x,z) in enumerate(xz):
 ground=height(new,x,z);og=height(terrain,old[i][0],old[i][2]);offset=old[i][1]-og
 if i==4:offset=0.06
 y=ground+offset
 assert ground>height(pond,x,z)
 points.append([x,y,z])
print('ROUTE',points)
route={'original':old,'meadow':points,'ground':[[x,height(new,x,z),z] for x,z in xz],'note':'Five existing poses translated only. Final pose on ground. The sculpt is limited to pond sightline ridge.'}
(GEN/'mrsha-poses/routes.json').write_text(json.dumps(route,indent=2))
# Ray visibility at a lean-right portal view, checking a fixed set of existing water points.
camera=np.array([-61.1,height(terrain,-59.5,0)+1.6,.9])
counts=[0,0];total=0
for x in range(-40,-9,2):
 for z in range(-36,-20,2):
  y=height(pond,x,z)
  if y<height(terrain,x,z)+.08 or not -.84<(z-camera[2])/(x-camera[0])<-.28:continue
  total+=1
  for i,t in enumerate([terrain,new]):
   blocked=False
   for f in np.linspace(.05,.98,44):
    a=camera+f*(np.array([x,y,z])-camera)
    if height(t,a[0],a[2])>a[1]:blocked=True;break
   counts[i]+=not blocked
print('VISIBLE WATER SAMPLE POINTS',counts,'of',total,'triangles',len(ix),len(ind)//3)

