from pathlib import Path
import numpy as np,struct,json,zipfile
root=Path.cwd();base=root/'assets/open-brush/pico-backups/2026-12-22-five-beats'
# Reuse terrain sampling and verified route geometry from the stage generator without rewriting it.
s=(root/'tools/asset-pipeline/apply-mrsha-five-beats.py').read_text(encoding='utf-8-sig')
exec(s[:s.index('poses=json.loads')])
p=root/'assets/open-brush/workshop-v5/models/01-full-garden-no-grass.glb'
def read(p):
 d=p.read_bytes();n=struct.unpack_from('<I',d,12)[0];g=json.loads(d[20:20+n]);return g,bytearray(d[28+n:])
g,b=read(p);a=g['accessors'][0];v=g['bufferViews'][a['bufferView']]
verts=np.frombuffer(b,dtype='<f4',count=a['count']*3,offset=v['byteOffset']).reshape(-1,3)
og,ob=read(root/'assets/history/garden.glb')
def get(i,dtype,n):
 a=og['accessors'][i];v=og['bufferViews'][a['bufferView']]
 return np.frombuffer(ob,dtype=dtype,count=a['count']*n,offset=v.get('byteOffset',0)+a.get('byteOffset',0)).reshape(-1,n)
offset=0;pathcount=0;flowercount=0
for n in og['nodes']:
 kind=n['name'].split('__')[1]
 pr=og['meshes'][n['mesh']]['primitives'][0];a=og['accessors'][pr['attributes']['POSITION']]
 if kind=='sky' or (kind=='decorations' and a['count']==190):continue
 end=offset+a['count']
 p0=get(pr['attributes']['POSITION'],'<f4',3)
 assert np.allclose(verts[offset:end]+origin,p0,atol=.00002), (offset,n['name'])
 if kind=='ground' and a['count']==3354:
  for i,(x,y,z) in enumerate(p0):
   # Same authored section, shifted and narrowed as in GardenLab.
   xx=float(np.clip(x,float(path[:,:,0].min())+1e-4,float(path[:,:,0].max())-1e-4))
   c,w=section(xx);ss=max(0,min(1,(xx+55)/12));ss=ss*ss*(3-2*ss)
   q=[]
   for a1,b1 in [(0,1),(1,2),(2,0)]:
    A,B=path[:,a1],path[:,b1];valid=((A[:,0]<=xx)&(B[:,0]>=xx)|(A[:,0]>=xx)&(B[:,0]<=xx))&(abs(A[:,0]-B[:,0])>1e-7)
    A,B=A[valid],B[valid];q.extend(A[:,2]+(xx-A[:,0])/(B[:,0]-A[:,0])*(B[:,2]-A[:,2]))
   center=(min(q)+max(q))/2
   newz=c+(z-center)*.5
   newy=height(terrain,x,newz)
   if not math.isfinite(newy): newy=y
   verts[offset+i]=np.array([x,newy+.025,newz])-origin
  pathcount+=1
 elif kind=='decorations' and a['count']==20 and tuple(og['accessors'][pr['attributes']['COLOR_0']]['min'][:3]) in [(255,10,2),(163,152,1),(44,144,255)]:
  anchor=(p0.min(0)+p0.max(0))/2;anchor[1]=p0[:,1].min()
  verts[offset:end]=anchor+(p0-anchor)*.5-origin
  flowercount+=1
 offset=end
assert offset==len(verts) and pathcount==1 and flowercount>0
g['accessors'][0]['min']=verts.min(0).tolist();g['accessors'][0]['max']=verts.max(0).tolist()
name='mrsha-garden-reference-half-flowers-narrow-path.glb';js=json.dumps(g,separators=(',',':')).encode();js+=b' '*(-len(js)%4)
(models/name).write_bytes(struct.pack('<III',0x46546c67,2,28+len(js)+len(b))+struct.pack('<II',len(js),0x4e4f534a)+js+struct.pack('<II',len(b),0x004e4942)+b)
# Update only the workshop's pinned reference path, not the original garden asset.
with zipfile.ZipFile(out) as z: fs={n:z.read(n) for n in z.namelist()}
m=json.loads(fs['metadata.json'])
gref=next(r for r in m['ModelIndex'] if r['FilePath'].endswith('01-full-garden-no-grass.glb'))
gref['FilePath']='AR-Garden-Production/'+name
with out.open('wb') as f:
 f.write(src.read_bytes()[:16])
 with zipfile.ZipFile(f,'w',zipfile.ZIP_DEFLATED) as z:
  for n,b in fs.items():z.writestr(n,json.dumps(m,indent=2).encode() if n=='metadata.json' else b)
with zipfile.ZipFile(out) as z:assert z.testzip() is None and z.read('data.sketch')==fs['data.sketch']
print('Reference updated',pathcount,'path',flowercount,'flowers',len(verts),'vertices')
