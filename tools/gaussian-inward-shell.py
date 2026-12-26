"""Keep one inward-wound copy of each shell triangle, retaining the exact authored shape."""
from pathlib import Path
import struct,json,shutil
import numpy as np
p=Path('public/assets/gaussian-experience/shell.glb');raw=p.read_bytes()
n=struct.unpack_from('<I',raw,12)[0];j=json.loads(raw[20:20+n]);b=raw[28+n:]
pa,ia=j['accessors'];positions=np.frombuffer(b,dtype='<f4',count=pa['count']*3,offset=j['bufferViews'][pa['bufferView']]['byteOffset']).reshape(-1,3)
indices=np.frombuffer(b,dtype='<u4',count=ia['count'],offset=j['bufferViews'][ia['bufferView']]['byteOffset']).reshape(-1,3)
center=(positions.min(0)+positions.max(0))/2;seen=set();out=[];flipped=0;degenerate=0
for tri in indices:
 a,c,d=positions[tri];normal=np.cross(c-a,d-a)
 if np.linalg.norm(normal)<1e-8:degenerate+=1;continue
 key=tuple(sorted(tuple(np.rint(v*100000).astype(int)) for v in (a,c,d)))
 if key in seen:continue
 seen.add(key)
 if np.dot(normal,(a+c+d)/3-center)>0:tri=tri[[0,2,1]];flipped+=1
 out.append(tri)
out=np.asarray(out,dtype='<u4')
assert len(out)>1000 and len(out)<=len(indices)
newbin=positions.tobytes()+out.tobytes()
j['accessors'][1]['count']=out.size;j['accessors'][1]['min']=[int(out.min())];j['accessors'][1]['max']=[int(out.max())]
j['bufferViews'][1]['byteLength']=out.nbytes;j['buffers'][0]['byteLength']=len(newbin)
js=json.dumps(j,separators=(',',':')).encode();js+=b' '*((-len(js))%4);newbin+=b'\0'*((-len(newbin))%4)
res=struct.pack('<4sII',b'glTF',2,12+8+len(js)+8+len(newbin))+struct.pack('<I4s',len(js),b'JSON')+js+struct.pack('<I4s',len(newbin),b'BIN\0')+newbin
backup=Path('.gaussian-work/shell-double-sided.glb')
if not backup.exists():shutil.copy2(p,backup)
p.write_bytes(res)
meta=p.with_name('envelope.json');m=json.loads(meta.read_text());m['interiorSide']='front';m['shellTriangles']=len(out);m['originalShellTriangles']=len(indices);meta.write_text(json.dumps(m,indent=2))
print('Interior shell',len(indices),'->',len(out),'triangles; reversed',flipped,'degenerate',degenerate)
