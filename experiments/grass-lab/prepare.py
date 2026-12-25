"""Non-destructive scene extraction for Grass Lab. Run from repo root.
Reads the actual world-coordinate original, and writes only experiments/grass-lab/generated.
"""
from pathlib import Path
import collections, json, struct, hashlib
ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / 'assets/history/garden.glb'
OUT = Path(__file__).resolve().parent / 'generated'
OUT.mkdir(exist_ok=True)
raw = SRC.read_bytes()
source_hash = hashlib.sha256(raw).hexdigest()
n = struct.unpack_from('<I', raw, 12)[0]
g = json.loads(raw[20:20+n])
blob = raw[28+n:]
def acc(i):
    a = g['accessors'][i]; v = g['bufferViews'][a['bufferView']]
    fmt = {5121:'B',5123:'H',5125:'I',5126:'f'}[a['componentType']]
    dim = {'SCALAR':1,'VEC3':3,'VEC4':4}[a['type']]
    s = struct.calcsize('<'+fmt*dim)
    assert v.get('byteStride',s)==s
    off = v.get('byteOffset',0)+a.get('byteOffset',0)
    return list(struct.iter_unpack('<'+fmt*dim,blob[off:off+s*a['count']]))
groups = collections.defaultdict(list)
excluded = []
for i,node in enumerate(g['nodes']):
    assert not any(k in node for k in ('matrix','translation','rotation','scale','children'))
    pr = g['meshes'][node['mesh']]['primitives'][0]
    a = g['accessors'][pr['attributes']['POSITION']]
    c = g['accessors'][pr['attributes']['COLOR_0']].get('min',[])
    kind = node['name'].split('__')[1]
    if kind=='sky':
        excluded.append((i,'dome')); continue
    if kind=='decorations' and a['count']==190:
        excluded.append((i,'old-grass')); continue
    if kind=='ground':
        label={8:'pond',6144:'terrain',3354:'path'}[a['count']]
    elif kind=='decorations' and a['count']==338 and a['min'][0]<-45 and a['max'][2]>50 and a['min'][2]>10:
        label='dry'
    elif kind=='decorations' and a['count']==20 and tuple(c[:3]) in [(255,10,2),(163,152,1),(44,144,255)]:
        label='flowers'
    else:
        label='props'
    groups[label].append((i,pr))
assert len(groups['dry'])==1 and all(len(groups[k])==1 for k in ['terrain','path','pond'])
assert sum(reason=='old-grass' for _,reason in excluded)==1273
manifest={'source':str(SRC.relative_to(ROOT)), 'sha256':source_hash, 'units':'metres, Y up, original world coordinates', 'removed':dict(collections.Counter(reason for _,reason in excluded)), 'assets':{}}
for label,prims in groups.items():
    pos=[]; col=bytearray(); ix=[]
    for i,pr in prims:
        vs=acc(pr['attributes']['POSITION']); cs=acc(pr['attributes']['COLOR_0'])
        offset=len(pos); pos.extend(vs)
        for c in cs:
            # Previously selected ivory for the temporary central tree.
            col.extend((232,218,170,255) if c==(255,146,200,255) else c)
        ii=[v[0] for v in acc(pr['indices'])] if 'indices' in pr else list(range(len(vs)))
        assert min(ii)>=0 and max(ii)<len(vs) and len(ii)%3==0
        ix.extend(v+offset for v in ii)
    lo=[min(v[j] for v in pos) for j in range(3)]; hi=[max(v[j] for v in pos) for j in range(3)]
    p=struct.pack('<'+'f'*3*len(pos),*(v for t in pos for v in t)); c=bytes(col); idx=struct.pack('<'+'I'*len(ix),*ix)
    data=p+c+idx
    meta={'asset':{'version':'2.0','generator':'AR Garden grass lab'},'scene':0,'scenes':[{'nodes':[0]}], 'nodes':[{'name':label,'mesh':0}],
          'meshes':[{'name':label,'primitives':[{'attributes':{'POSITION':0,'COLOR_0':1},'indices':2,'material':0}]}],
          'materials':[{'name':label,'doubleSided':True,'pbrMetallicRoughness':{'baseColorFactor':[1,1,1,1],'roughnessFactor':1,'metallicFactor':0}}],
          'buffers':[{'byteLength':len(data)}],
          'bufferViews':[{'buffer':0,'byteOffset':0,'byteLength':len(p),'target':34962},{'buffer':0,'byteOffset':len(p),'byteLength':len(c),'target':34962},{'buffer':0,'byteOffset':len(p)+len(c),'byteLength':len(idx),'target':34963}],
          'accessors':[{'bufferView':0,'componentType':5126,'count':len(pos),'type':'VEC3','min':lo,'max':hi},{'bufferView':1,'componentType':5121,'normalized':True,'count':len(pos),'type':'VEC4'},{'bufferView':2,'componentType':5125,'count':len(ix),'type':'SCALAR','min':[min(ix)],'max':[max(ix)]}]}
    s=json.dumps(meta,separators=(',',':')).encode(); s+=b' '*(-len(s)%4)
    data+=b'\0'*(-len(data)%4)
    output=struct.pack('<4sII',b'glTF',2,28+len(s)+len(data))+struct.pack('<II',len(s),0x4e4f534a)+s+struct.pack('<II',len(data),0x004e4942)+data
    (OUT/(label+'.glb')).write_bytes(output)
    manifest['assets'][label]={'nodes':len(prims),'vertices':len(pos),'triangles':len(ix)//3,'bounds':[lo,hi],'file':label+'.glb'}
    print(label,len(prims),'nodes',len(ix)//3,'triangles',len(output),'bytes')
assert hashlib.sha256(SRC.read_bytes()).hexdigest()==source_hash
(OUT/'manifest.json').write_text(json.dumps(manifest,indent=2))
print('Original verified unchanged:',source_hash)
