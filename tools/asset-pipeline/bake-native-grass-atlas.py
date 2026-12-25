"""Bake four views of the actual five-stroke Coarse Bristles GLB into a compact grass atlas."""
from pathlib import Path
import struct,json,io,math,hashlib
import numpy as np
from PIL import Image
ROOT=Path(__file__).resolve().parents[2];DIR=ROOT/'experiments/grass-lab/generated/painted';P=DIR/'grass-sample.glb'
b=P.read_bytes();n=struct.unpack_from('<I',b,12)[0];g=json.loads(b[20:20+n]);blob=b[28+n:]
def acc(i):
 a=g['accessors'][i];v=g['bufferViews'][a['bufferView']];dim={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}[a['type']]
 dtype={5126:'<f4',5125:'<u4'}[a['componentType']];return np.frombuffer(blob,dtype=dtype,offset=v.get('byteOffset',0)+a.get('byteOffset',0),count=a['count']*dim).reshape(-1,dim)
pr=g['meshes'][0]['primitives'][0];p=acc(pr['attributes']['POSITION']);uv=acc(pr['attributes']['TEXCOORD_0']);tri=acc(pr['indices']).reshape(-1,3)
m=g['materials'][pr['material']];tex=g['textures'][m['pbrMetallicRoughness']['baseColorTexture']['index']];view=g['bufferViews'][g['images'][tex['source']]['bufferView']];o=view.get('byteOffset',0)
src=Image.open(io.BytesIO(blob[o:o+view['byteLength']])).convert('RGBA');alpha=np.array(src)[:,:,3].astype(float)/255
N=256;atlas=Image.new('RGBA',(N*2,N*2),(255,255,255,0))
for k,angle in enumerate([0,math.pi*.25,math.pi*.5,math.pi*.75]):
 x=p[:,0]*math.cos(angle)+p[:,2]*math.sin(angle);y=p[:,1]
 h=max(y.max()-y.min(),1e-6);w=max(x.max()-x.min(),1e-6)
 scale=(N-13)/max(h,w)
 X=(x-(x.max()+x.min())*.5)*scale+N/2;Y=N-5-(y-y.min())*scale
 result=np.zeros((N,N),np.float32)
 for ix in tri:
  a,c,d=np.column_stack([X,Y])[ix]
  lo=np.maximum(0,np.floor(np.min([a,c,d],axis=0)).astype(int));hi=np.minimum(N-1,np.ceil(np.max([a,c,d],axis=0)).astype(int))
  if (hi<lo).any():continue
  xx,yy=np.meshgrid(np.arange(lo[0],hi[0]+1)+.5,np.arange(lo[1],hi[1]+1)+.5)
  den=(c[1]-d[1])*(a[0]-d[0])+(d[0]-c[0])*(a[1]-d[1])
  if abs(den)<1e-8:continue
  w1=((c[1]-d[1])*(xx-d[0])+(d[0]-c[0])*(yy-d[1]))/den
  w2=((d[1]-a[1])*(xx-d[0])+(a[0]-d[0])*(yy-d[1]))/den;w3=1-w1-w2
  mask=(w1>=0)&(w2>=0)&(w3>=0)
  V=w1[...,None]*uv[ix[0]]+w2[...,None]*uv[ix[1]]+w3[...,None]*uv[ix[2]]
  u=np.clip(V[:,:,0],0,1);v=np.clip(V[:,:,1],0,1)
  tx=np.minimum(alpha.shape[1]-1,(u*(alpha.shape[1]-1)).astype(int));ty=np.minimum(alpha.shape[0]-1,(v*(alpha.shape[0]-1)).astype(int))
  A=alpha[ty,tx]*mask
  # The exact brush alpha is the silhouette; boost thin surviving bristles a little for distant mips.
  region=result[lo[1]:hi[1]+1,lo[0]:hi[0]+1];np.maximum(region,A,out=region)
 im=Image.new('RGBA',(N,N),(255,255,255,255));im.putalpha(Image.fromarray(np.uint8(np.clip(result*1.35,0,1)*255)))
 atlas.paste(im,(k%2*N,k//2*N));print('view',k,'nontransparent',round(float((result>.24).mean()),4))
atlas.resize((256,256),Image.Resampling.LANCZOS).save(DIR/'grass-atlas.png')
print('Baked atlas from native',len(tri),'triangles',hashlib.sha256(P.read_bytes()).hexdigest())
