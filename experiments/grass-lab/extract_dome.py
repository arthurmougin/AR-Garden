"""Extract the original (non-decimated) inner roof shell; preserve the source."""
from pathlib import Path
import hashlib,json,struct
root=Path(__file__).resolve().parents[2]
src=root/'assets/history/garden.glb'
raw=src.read_bytes();sha=hashlib.sha256(raw).hexdigest()
n=struct.unpack_from('<I',raw,12)[0];g=json.loads(raw[20:20+n]);blob=raw[28+n:]
nodes=[v for v in g['nodes'] if '__sky__' in v.get('name','')]
node=min(nodes,key=lambda v:g['accessors'][g['meshes'][v['mesh']]['primitives'][0]['attributes']['POSITION']]['max'][1])
pr=g['meshes'][node['mesh']]['primitives'][0]
def acc(i):
 a=g['accessors'][i];v=g['bufferViews'][a['bufferView']]
 fmt='<'+{5121:'B',5123:'H',5125:'I',5126:'f'}[a['componentType']]*{'SCALAR':1,'VEC3':3,'VEC4':4}[a['type']]
 s=struct.calcsize(fmt);stride=v.get('byteStride',s);off=v.get('byteOffset',0)+a.get('byteOffset',0)
 return [struct.unpack_from(fmt,blob,off+j*stride) for j in range(a['count'])]
pos=acc(pr['attributes']['POSITION']);ix=[q[0] for q in acc(pr['indices'])] if 'indices' in pr else list(range(len(pos)))
p=struct.pack('<'+'f'*3*len(pos),*(k for v in pos for k in v));i=struct.pack('<'+'I'*len(ix),*ix);data=p+i
lo=[min(v[j] for v in pos) for j in range(3)];hi=[max(v[j] for v in pos) for j in range(3)]
meta={'asset':{'version':'2.0','generator':'Grass Lab original inner enclosure extraction'},'scene':0,'scenes':[{'nodes':[0]}], 'nodes':[{'name':'Original inner roof shell','mesh':0}], 'meshes':[{'primitives':[{'attributes':{'POSITION':0},'indices':1,'material':0}]}], 'materials':[{'name':'Dome','doubleSided':True}], 'buffers':[{'byteLength':len(data)}], 'bufferViews':[{'buffer':0,'byteOffset':0,'byteLength':len(p),'target':34962},{'buffer':0,'byteOffset':len(p),'byteLength':len(i),'target':34963}], 'accessors':[{'bufferView':0,'componentType':5126,'count':len(pos),'type':'VEC3','min':lo,'max':hi},{'bufferView':1,'componentType':5125,'count':len(ix),'type':'SCALAR','min':[min(ix)],'max':[max(ix)]}]}
s=json.dumps(meta,separators=(',',':')).encode();s+=b' '*(-len(s)%4);data+=b'\0'*(-len(data)%4)
out=Path(__file__).resolve().parent/'generated'/'dome.glb';out.parent.mkdir(exist_ok=True)
out.write_bytes(struct.pack('<4sII',b'glTF',2,28+len(s)+len(data))+struct.pack('<II',len(s),0x4e4f534a)+s+struct.pack('<II',len(data),0x004e4942)+data)
assert hashlib.sha256(src.read_bytes()).hexdigest()==sha
print('Original shell:',node['name'],len(pos),'vertices',len(ix)//3,'triangles. Source unchanged:',sha)
