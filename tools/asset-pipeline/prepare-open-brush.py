"""Non-destructive Open Brush asset extraction. Run from any directory."""
from pathlib import Path
import json, struct, hashlib, collections, shutil, math
ROOT=Path(__file__).resolve().parents[2]
SRC=ROOT/'assets/history/garden.glb'
OUT=ROOT/'assets/open-brush'
PINK=(255,146,200,255)
def linear_byte(v):
    x=v/255
    return round(255*(x/12.92 if x<=.04045 else ((x+.055)/1.055)**2.4))
IVORY=tuple(linear_byte(x) for x in (244,237,213))+(255,)
def read_glb(path):
    raw=path.read_bytes()
    magic,ver,total=struct.unpack_from('<4sII',raw)
    assert magic==b'glTF' and ver==2 and total==len(raw)
    n,t=struct.unpack_from('<II',raw,12); assert t==0x4e4f534a
    j=json.loads(raw[20:20+n]); k,t=struct.unpack_from('<II',raw,20+n);assert t==0x004e4942
    return j,bytearray(raw[28+n:28+n+k])
def write_glb(path,g,b):
    path.parent.mkdir(parents=True,exist_ok=True)
    j=json.dumps(g,separators=(',',':'),ensure_ascii=True).encode()
    j+=b' '*(-len(j)%4); b=bytes(b)+b'\0'*(-len(b)%4)
    raw=struct.pack('<4sII',b'glTF',2,28+len(j)+len(b))+struct.pack('<II',len(j),0x4e4f534a)+j+struct.pack('<II',len(b),0x004e4942)+b
    tmp=path.with_suffix('.tmp');tmp.write_bytes(raw);tmp.replace(path)
def accessor(g,b,i):
    a=g['accessors'][i];v=g['bufferViews'][a['bufferView']]
    fmt={5121:'B',5123:'H',5125:'I',5126:'f'}[a['componentType']]
    dim={'SCALAR':1,'VEC3':3,'VEC4':4}[a['type']]
    stride=struct.calcsize('<'+fmt*dim)
    assert v.get('byteStride',stride)==stride and not a.get('sparse')
    offset=v.get('byteOffset',0)+a.get('byteOffset',0)
    return list(struct.iter_unpack('<'+fmt*dim,b[offset:offset+a['count']*stride]))
def recolor(src,dest):
    g,b=read_glb(src); ids=set()
    for mesh in g['meshes']:
        for pr in mesh['primitives']:
            i=pr['attributes'].get('COLOR_0')
            if i is None:continue
            a=g['accessors'][i]
            if tuple(a.get('min',[]))==PINK and tuple(a.get('max',[]))==PINK:
                assert a['componentType']==5121 and a['type']=='VEC4'
                ids.add(i)
    for i in ids:
        a=g['accessors'][i];v=g['bufferViews'][a['bufferView']]
        off=v.get('byteOffset',0)+a.get('byteOffset',0)
        assert v.get('byteStride',4)==4
        assert b[off:off+4]==bytes(PINK)
        b[off:off+4*a['count']]=bytes(IVORY)*a['count'];a['min']=a['max']=list(IVORY)
    assert ids
    write_glb(dest,g,b)
    return len(ids)
g,b=read_glb(SRC)
groups=collections.defaultdict(list)
records={}
for i,node in enumerate(g['nodes']):
    assert not any(k in node for k in ('matrix','translation','rotation','scale','children'))
    pr=g['meshes'][node['mesh']]['primitives'][0];assert pr.get('mode',4)==4
    a=g['accessors'][pr['attributes']['POSITION']]
    c=tuple(g['accessors'][pr['attributes']['COLOR_0']]['min'])
    x,y,z=[(l+h)/2 for l,h in zip(a['min'],a['max'])]
    n=a['count'];kind=node['name'].split('__')[1]
    if c==PINK: label='tree-blossoms'
    elif kind=='tree': label='tree-trunk'
    elif kind=='sky':label='dome-original-shells'
    elif kind=='ground':label={8:'pond-plane',6144:'terrain',3354:'path'}[n]
    elif n==190 and c[:3]==(21,65,17):label='meadow-grass'
    elif n==20 and c[:3] in [(255,10,2),(163,152,1),(44,144,255)]:label='meadow-flowers'
    elif (n==190 and z>18 and x<0) or (x<0 and z>18 and n!=20):label='dry-biome-candidate'
    elif x>0 and z<-30:label='mushroom-biome-candidate'
    elif x>30 and -1<z<20 and c[:3] in [(31,45,29),(62,74,53),(12,9,8),(65,49,27)]:label='memorial-candidate'
    elif x>0 and z>20:label='forest-biome-candidate'
    elif n==190 and z<-18 and x<0:label='shore-grass-candidate'
    else:label='unclassified-decorations'
    groups[label].append(i);records[i]=(pr,a)
assert sum(map(len,groups.values()))==len(g['nodes'])
assert len(groups['tree-blossoms'])>=1502
def merged(path, ids, origin, ivory=False):
    pos=[];colors=bytearray();idx=[]
    for i in ids:
        pr,a=records[i];vs=accessor(g,b,pr['attributes']['POSITION'])
        cs=accessor(g,b,pr['attributes']['COLOR_0'])
        assert len(vs)==len(cs)
        off=len(pos)
        pos.extend(tuple(v[j]-origin[j] for j in range(3)) for v in vs)
        for c in cs:colors.extend(IVORY if ivory and c==PINK else c)
        ii=[v[0] for v in accessor(g,b,pr['indices'])] if 'indices' in pr else list(range(len(vs)))
        assert len(ii)%3==0 and min(ii)>=0 and max(ii)<len(vs)
        idx.extend(v+off for v in ii)
    lo=[min(v[j] for v in pos) for j in range(3)];hi=[max(v[j] for v in pos) for j in range(3)]
    p=struct.pack('<'+'f'*3*len(pos),*(t for v in pos for t in v));c=bytes(colors);ii=struct.pack('<'+'I'*len(idx),*idx)
    blob=p+c+ii
    meta={'asset':{'version':'2.0','generator':'AR-Garden Open Brush extraction'},'scene':0,'scenes':[{'nodes':[0]}],'nodes':[{'name':path.stem,'mesh':0}],'meshes':[{'name':path.stem,'primitives':[{'attributes':{'POSITION':0,'COLOR_0':1},'indices':2,'material':0,'mode':4}]}],'materials':[{'name':'Vertex colours','doubleSided':True,'pbrMetallicRoughness':{'baseColorFactor':[1,1,1,1],'metallicFactor':0,'roughnessFactor':1}}],'buffers':[{'byteLength':len(blob)}],'bufferViews':[{'buffer':0,'byteOffset':0,'byteLength':len(p),'target':34962},{'buffer':0,'byteOffset':len(p),'byteLength':len(c),'target':34962},{'buffer':0,'byteOffset':len(p)+len(c),'byteLength':len(ii),'target':34963}],'accessors':[{'bufferView':0,'componentType':5126,'count':len(pos),'type':'VEC3','min':lo,'max':hi},{'bufferView':1,'componentType':5121,'normalized':True,'count':len(pos),'type':'VEC4'},{'bufferView':2,'componentType':5125,'count':len(idx),'type':'SCALAR','min':[min(idx)],'max':[max(idx)]}]}
    write_glb(path,meta,blob)
    j,bb=read_glb(path); assert j['accessors'][2]['max'][0]<j['accessors'][0]['count'];assert j['buffers'][0]['byteLength']<=len(bb)
    return {'source_nodes':len(ids),'vertices':len(pos),'triangles':len(idx)//3,'origin_world_m':origin,'bounds_local_m':[lo,hi],'file':str(path.relative_to(OUT)).replace('\\','/')}
def pivot(ids):
    lo=[min(records[i][1]['min'][j] for i in ids) for j in range(3)]
    hi=[max(records[i][1]['max'][j] for i in ids) for j in range(3)]
    return [(lo[0]+hi[0])/2,lo[1],(lo[2]+hi[2])/2]
sources=[SRC,ROOT/'assets/editing/garden-no-sky-editor.glb',ROOT/'public/assets/models/garden/garden-no-sky-gpu-instanced.glb',ROOT/'public/assets/models/garden/garden-sky-only.glb',ROOT/'assets/source/Garden+scene.usdz']
hashes={str(p.relative_to(ROOT)):hashlib.sha256(p.read_bytes()).hexdigest() for p in sources}
backup=OUT/'originals/garden-original-pink.glb'
backup.parent.mkdir(parents=True,exist_ok=True)
if backup.exists():assert hashlib.sha256(backup.read_bytes()).hexdigest()==hashes[str(SRC.relative_to(ROOT))]
else:shutil.copy2(SRC,backup)
assert hashlib.sha256(backup.read_bytes()).hexdigest()==hashes[str(SRC.relative_to(ROOT))]
manifest={'source':str(SRC.relative_to(ROOT)),'source_sha256':hashes,'units':'meters, Y up','reassembly':'world_position = local_position + origin_world_m; no scale or rotation applied','ivory_srgb':'#F4EDD5','ivory_linear_rgba8':IVORY,'assets':{},'variants':{}}
tree_ids=groups['tree-trunk']+groups['tree-blossoms']
tree_pivot=pivot(tree_ids)
for label,ids in sorted(groups.items()):
    origin=tree_pivot if label.startswith('tree-') else pivot(ids)
    if label in ('terrain','path','pond-plane','dome-original-shells'): origin=[0,0,0]
    world=merged(OUT/'world'/f'{label}.glb',ids,[0,0,0])
    local=merged(OUT/'local'/f'{label}.glb',ids,origin)
    manifest['assets'][label]={'world':world,'local':local,'classification':'provisional; visually review' if 'candidate' in label or 'unclassified' in label else 'identified by original group, colour and/or geometry'}
for label,ids in [('tree-complete',tree_ids),('tree-blossoms',groups['tree-blossoms'])]:
    for mode,origin in [('world',[0,0,0]),('local',tree_pivot)]:
        manifest['assets'][label+'-ivory-'+mode]=merged(OUT/mode/f'{label}-ivory.glb',ids,origin,True)
for mode,origin in [('world',[0,0,0]),('local',tree_pivot)]:
    manifest['assets']['tree-complete-pink-'+mode]=merged(OUT/mode/'tree-complete-pink.glb',tree_ids,origin)
layout_ids=[i for label,ids in groups.items() if label!='dome-original-shells' for i in ids]
manifest['assets']['garden-layout-no-dome']=merged(OUT/'references/garden-layout-no-dome-ivory.glb',layout_ids,[0,0,0],True)
manifest['assets']['garden-layout-no-dome-no-blossoms']=merged(OUT/'references/garden-layout-no-dome-no-blossoms.glb',[i for i in layout_ids if i not in set(groups['tree-blossoms'])],[0,0,0])
for src,name in [(SRC,'garden-full-ivory.glb'),(sources[1],'garden-editor-ivory.glb'),(sources[2],'garden-runtime-ivory.glb')]:
    target=OUT/'variants'/name
    n=recolor(src,target);manifest['variants'][name]={'file':str(target.relative_to(OUT)),'recolored_accessors':n,'source':str(src.relative_to(ROOT))}
shutil.copy2(sources[3],OUT/'references/dome-simplified.glb')
assert all(hashlib.sha256((ROOT/p).read_bytes()).hexdigest()==h for p,h in hashes.items())
(OUT/'transforms.json').write_text(json.dumps(manifest,indent=2),encoding='utf-8')
print('Originals verified:',len(hashes),'backup:',backup.stat().st_size)
for label,ids in sorted(groups.items()):print(label,len(ids),manifest['assets'][label]['local']['triangles'])
print('variants:',manifest['variants'])
print('files:',len(list(OUT.rglob('*.glb'))))
