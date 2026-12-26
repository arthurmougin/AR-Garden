"""Reproduce the doorway-ground restoration and procedural cutout from SPZ v2 checkpoints."""
from pathlib import Path
import struct,gzip,json,hashlib
import numpy as np
root=Path('.gaussian-work')
source=root/'build-auto-v5'/'gaussian-generated'
out=root/'ground-v3';out.mkdir(exist_ok=True)
class Model:
 def __init__(self,path):
  self.raw=gzip.open(path,'rb').read()
  magic,self.version,self.n,self.degree,self.bits,self.flags,_=struct.unpack_from('<4sIIBBBB',self.raw)
  assert magic==b'NGSP' and self.version==2 and self.flags in (0,1)
  widths=[9,1,3,3,3,3*((self.degree+1)**2-1)]
  assert len(self.raw)==16+self.n*sum(widths)
  offset=16;self.attrs=[]
  for w in widths:
   self.attrs.append(np.frombuffer(self.raw,np.uint8,count=self.n*w,offset=offset).reshape(self.n,w));offset+=self.n*w
  b=self.attrs[0].reshape(self.n,3,3).astype(np.int32);p=b[:,:,0]+256*b[:,:,1]+65536*b[:,:,2]
  self.pos=np.where(p>=2**23,p-2**24,p).astype(np.float32)/(2**self.bits)
def smooth(x):
 x=np.clip(x,0,1);return x*x*(3-2*x)
def weight(m,i,o):
 x,y,z=m.pos.T
 return (1-smooth((np.hypot(x+59.25,z)-i)/(o-i)))*(1-smooth((y+.20)/.65))
def selected(m,w):
 p=m.attrs[1].astype(np.float64).ravel()/255
 a=np.where(w>=1,m.attrs[1].ravel(),np.rint(255*(-np.expm1(np.log1p(-np.minimum(p,1-1.e-6))*w))))
 a=np.clip(a,0,255).astype(np.uint8);k=(w>0)&(a>0)
 return [a[k] if j==1 else x[k] for j,x in enumerate(m.attrs)]
old=Model(source/'opt-350k-to-180k.spz')
rows=[]
for k,budget in [(125,42),(138,50)]:
 b=Model(source/f'quality-v2-{k}k-budget-{budget}.spz')
 assert (b.version,b.degree,b.bits,b.flags)==(old.version,old.degree,old.bits,old.flags)
 for mode,i,o in [('ground',9,13),('procedural',4.5,7)]:
  parts=[selected(b,1-weight(b,i,o))]
  if mode=='ground':parts.insert(0,selected(old,weight(old,i,o)))
  n=sum(len(a[0]) for a in parts);d=bytearray(b.raw[:16]);struct.pack_into('<I',d,8,n)
  for group in zip(*parts):
   for a in group:d.extend(a.tobytes())
  id=f'quality-v3-{mode}-{k}-near'+('12' if mode=='ground' else '6')
  f=out/(id+'.spz')
  with gzip.GzipFile(str(f),'wb',compresslevel=6,mtime=0) as g:g.write(d)
  assert Model(f).n==n
  row={'id':id,'label':f'{n/1000:.0f}k | '+('restored doorway ground' if mode=='ground' else 'live doorway grass')+f' ({k}k base)','count':n,'sourceCount':260000,'steps':10000,'envelope':True,'optimized':True,'qualityRevision':3,'bytes':f.stat().st_size,'file':f.name}
  if mode=='procedural':row['proceduralNear']={'inner':i,'outer':o,'density':.85}
  rows.append(row);print(id,n,f.stat().st_size,hashlib.sha256(d).hexdigest(),flush=True)
(out/'quality-variants.json').write_text(json.dumps(rows,indent=2))
