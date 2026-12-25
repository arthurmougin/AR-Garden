"""Build the single layered Open Brush artist project for PICO 2.10.0.
No source files or previous sketches are overwritten. Run with Python 3.12 + Pillow."""
from pathlib import Path
import struct,json,zipfile,io,copy,math,hashlib
from PIL import Image,ImageDraw,ImageFont
ROOT=Path(__file__).resolve().parents[2]
BASE=ROOT/'assets/open-brush'
OUT=BASE/'atelier'
MODELS=OUT/'models'
SKETCHES=OUT/'sketches'
MODELS.mkdir(parents=True,exist_ok=True);SKETCHES.mkdir(parents=True,exist_ok=True)
source=ROOT/'assets/history/garden.glb'
original=BASE/'sketches/2026-12-02-brush-test-original.tilt'
raw=source.read_bytes();n=struct.unpack_from('<I',raw,12)[0];g=json.loads(raw[20:20+n]);b=raw[28+n:]
def acc(i):
 a=g['accessors'][i];v=g['bufferViews'][a['bufferView']]
 fmt={5121:'B',5123:'H',5125:'I',5126:'f'}[a['componentType']]*{'SCALAR':1,'VEC3':3,'VEC4':4}[a['type']]
 stride=struct.calcsize('<'+fmt);off=v.get('byteOffset',0)+a.get('byteOffset',0)
 assert v.get('byteStride',stride)==stride
 return list(struct.iter_unpack('<'+fmt,b[off:off+a['count']*stride]))
def prim(i):return g['meshes'][g['nodes'][i]['mesh']]['primitives'][0]
def attrs(i):
 a=prim(i)['attributes'];p=g['accessors'][a['POSITION']];c=g['accessors'][a['COLOR_0']]['min'][:3]
 return p['count'],tuple(c),[(l+h)/2 for l,h in zip(p['min'],p['max'])]
def write_glb(path,j,blob):
 j['buffers']=[{'byteLength':len(blob)}];js=json.dumps(j,separators=(',',':')).encode();js+=b' '*(-len(js)%4);blob+=b'\0'*(-len(blob)%4)
 path.write_bytes(struct.pack('<4sII',b'glTF',2,28+len(js)+len(blob))+struct.pack('<II',len(js),0x4e4f534a)+js+struct.pack('<II',len(blob),0x004e4942)+blob)
def pack(fmt,seq):return b''.join(struct.pack('<'+fmt,*v) for v in seq)
def bounds(v):
 return [[min(p[k] for p in v) for k in range(3)],[max(p[k] for p in v) for k in range(3)]]
def geometry(name,v,c,ix,center=True):
 lo,hi=bounds(v);origin=[(lo[0]+hi[0])/2,lo[1],(lo[2]+hi[2])/2] if center else [0,0,0]
 v=[tuple(p[k]-origin[k] for k in range(3)) for p in v];lo,hi=bounds(v)
 p=pack('fff',v);co=pack('BBBB',c);ind=pack('I',[(i,) for i in ix]);blob=p+co+ind
 j={'asset':{'version':'2.0','generator':'AR Garden artist stations'},'scene':0,'scenes':[{'nodes':[0]}],'nodes':[{'name':name,'mesh':0}],'meshes':[{'primitives':[{'attributes':{'POSITION':0,'COLOR_0':1},'indices':2,'material':0}]}],'materials':[{'name':'Reference only','doubleSided':True,'pbrMetallicRoughness':{'baseColorFactor':[1,1,1,1],'metallicFactor':0,'roughnessFactor':1}}],'bufferViews':[{'buffer':0,'byteOffset':0,'byteLength':len(p),'target':34962},{'buffer':0,'byteOffset':len(p),'byteLength':len(co),'target':34962},{'buffer':0,'byteOffset':len(p)+len(co),'byteLength':len(ind),'target':34963}],'accessors':[{'bufferView':0,'componentType':5126,'count':len(v),'type':'VEC3','min':lo,'max':hi},{'bufferView':1,'componentType':5121,'normalized':True,'count':len(c),'type':'VEC4'},{'bufferView':2,'componentType':5125,'count':len(ix),'type':'SCALAR','min':[min(ix)],'max':[max(ix)]}]}
 assert len(v)==len(c) and max(ix)<len(v) and len(ix)%3==0
 write_glb(MODELS/(name+'.glb'),j,blob)
 return {'file':name+'.glb','source_origin_m':origin,'bounds_m':[lo,hi],'triangles':len(ix)//3}
def extract(name,ids):
 v=[];c=[];ix=[]
 for i in ids:
  pr=prim(i);a=pr['attributes'];off=len(v);v+=acc(a['POSITION']);c+=acc(a['COLOR_0']);ix += [off+t[0] for t in acc(pr['indices'])]
 r=geometry(name,v,c,ix);r['source_node_ids']=ids;return r
def plant(name,ivy=False):
 # A neutral, schematic botanical guide; intentionally not a finished painted asset.
 v=[];c=[];ix=[]
 def tri(a,d,e,col):
  i=len(v);v.extend([a,d,e]);c.extend([col]*3);ix.extend([i,i+1,i+2])
 def tube(a,d,r,col):
  for j in range(8):
   t=2*math.pi*j/8;u=2*math.pi*(j+1)/8
   q=lambda o,t:(o[0]+r*math.cos(t),o[1],o[2]+r*math.sin(t))
   tri(q(a,t),q(d,t),q(d,u),col);tri(q(a,t),q(d,u),q(a,u),col)
 def leaf(base,angle,length,width,up):
  dx,dz=math.cos(angle),math.sin(angle);sx,sz=-dz,dx
  tip=(base[0]+dx*length,base[1]+up,base[2]+dz*length)
  mid=(base[0]+dx*length*.53,base[1]+up*.7+.035,base[2]+dz*length*.53)
  l=(mid[0]+sx*width,mid[1]-.035,mid[2]+sz*width);r=(mid[0]-sx*width,mid[1]-.035,mid[2]-sz*width)
  for a,d,e,col in [(base,l,mid,(38,92,42,255)),(l,tip,mid,(38,92,42,255)),(base,mid,r,(25,65,29,255)),(mid,tip,r,(25,65,29,255))]:tri(a,d,e,col)
 if ivy:
  for i in range(11):
   y=i*.12;x=.10*math.sin(i*.65);a=(x,y,0);d=(.10*math.sin((i+1)*.65),y+.12,0)
   tube(a,d,.018,(47,37,19,255));leaf(a,0 if i%2 else math.pi,.20,.075,.05)
 else:
  tube((0,0,0),(0,1.05,0),.035,(51,39,20,255))
  for i in range(9):leaf((0,.22+i*.085,0),i*2.399,.48+(i%3)*.10,.15,.23)
 return geometry(name,v,c,ix)
def sheet():
 # Use the existing user-owned turnaround, embedded on a single reference card.
 home=Path.home()/'Downloads'
 candidates=[home/'Mrsha Character Turnaround Reference Sheet.png',home/'Mrsha Snow-White Character Reference Sheet.png']
 p=next(x for x in candidates if x.exists())
 im=Image.open(p).convert('RGB');im.thumbnail((2048,2048));buf=io.BytesIO();im.save(buf,format='JPEG',quality=90);img=buf.getvalue()
 w=1.6;h=w*im.height/im.width
 v=[(-w/2,0,0),(w/2,0,0),(w/2,h,0),(-w/2,h,0)]
 # Both faces; front readable when viewed from +Z in glTF.
 pos=pack('fff',v);uv=pack('ff',[(0,1),(1,1),(1,0),(0,0)]);ix=pack('H',[(i,) for i in [0,1,2,0,2,3]])
 blob=pos+uv+ix;blob+=b'\0'*(-len(blob)%4);off=len(blob);blob+=img
 j={'asset':{'version':'2.0','generator':'AR Garden Mrsha reference'},'scene':0,'scenes':[{'nodes':[0]}],'nodes':[{'mesh':0,'name':'Mrsha reference'}],'meshes':[{'primitives':[{'attributes':{'POSITION':0,'TEXCOORD_0':1},'indices':2,'material':0}]}],'materials':[{'doubleSided':True,'pbrMetallicRoughness':{'baseColorTexture':{'index':0},'metallicFactor':0,'roughnessFactor':1},'emissiveTexture':{'index':0},'emissiveFactor':[.5,.5,.5]}],'textures':[{'source':0}],'images':[{'bufferView':3,'mimeType':'image/jpeg'}],'bufferViews':[{'buffer':0,'byteOffset':0,'byteLength':len(pos),'target':34962},{'buffer':0,'byteOffset':len(pos),'byteLength':len(uv),'target':34962},{'buffer':0,'byteOffset':len(pos)+len(uv),'byteLength':len(ix),'target':34963},{'buffer':0,'byteOffset':off,'byteLength':len(img)}],'accessors':[{'bufferView':0,'componentType':5126,'count':4,'type':'VEC3','min':[-w/2,0,0],'max':[w/2,h,0]},{'bufferView':1,'componentType':5126,'count':4,'type':'VEC2'},{'bufferView':2,'componentType':5123,'count':6,'type':'SCALAR','min':[0],'max':[3]}]}
 write_glb(MODELS/'05-mrsha-reference.glb',j,blob)
 return {'file':'05-mrsha-reference.glb','bounds_m':bounds(v),'source_image':p.name,'source_origin_m':None,'triangles':2}
grass=next(i for i,n in enumerate(g['nodes']) if '__decorations' in n['name'] and attrs(i)[:2]==(190,(21,65,17)))
flower=next(i for i,n in enumerate(g['nodes']) if '__decorations' in n['name'] and attrs(i)[:2]==(20,(255,10,2)))
tree=[i for i,n in enumerate(g['nodes']) if '__tree' in n['name'] and attrs(i)[1]!=(255,146,200)]
assert len(tree)==29
stations=[
 ('01 Herbe',extract('01-herbe',[grass]),.65,.80,'Une touffe, 2 ou 3 variantes ensuite; pas toute la prairie.'),
 ('02 Arbre central',extract('02-arbre-central',tree),2.15,0,'Peindre une floraison ivoire, conserver tronc et branches.'),
 ('03 Champignon',extract('03-champignon',[1841,1842]),1.25,.25,'Un pied et un chapeau; variantes par couleur et taille ensuite.'),
 ('04 Jungle',plant('04-jungle'),1.4,.15,'Une plante tropicale stylisee; guide geometrique, pas un asset final.'),
 ('05 Mrsha',sheet(),1.7,.45,'Une pose debout neutre, puis course a deux et quatre pattes plus tard.'),
 ('06 Fleurs',extract('06-fleurs',[flower]),.65,.75,'Une fleur lisible, variantes de couleur ensuite.'),
 ('07 Acacia',extract('07-acacia',list(range(1767,1786))),1.8,0,'Retoucher un seul acacia de la region aride.'),
 ('08 Foret',extract('08-foret',[1800,1804]),1.8,0,'Une silhouette de feuillu, repetitions plus tard.'),
 ('09 Lierre',plant('09-lierre',True),1.1,.4,'Une tige grimpante, pour les parois du dome.')]
with zipfile.ZipFile(original) as z:
 template=json.loads(z.read('metadata.json')); data=z.read('data.sketch')
prefix=original.read_bytes()[:16]
assert struct.unpack_from('<4I',data)==(3312887245,5,0,0)
empty=data[:16]+struct.pack('<i',0)
def thumb(title,subtitle):
 im=Image.new('RGB',(256,256),(31,47,38));d=ImageDraw.Draw(im)
 d.rounded_rectangle((14,14,242,242),radius=15,outline=(158,177,128),width=2)
 try:f=ImageFont.truetype('arial.ttf',24);small=ImageFont.truetype('arial.ttf',14)
 except OSError:f=small=ImageFont.load_default()
 d.text((25,39),'AR GARDEN',font=f,fill=(245,238,211));d.line((25,77,230,77),fill=(158,177,128),width=2)
 d.text((25,95),title,font=f,fill=(245,238,211));d.text((25,155),subtitle,font=small,fill=(185,205,172))
 bio=io.BytesIO();im.save(bio,format='PNG');return bio.getvalue()
records=[]
for i,(name,r,target,lift,task) in enumerate(stations):
 lo,hi=r['bounds_m'];scale=target/max(h-l for l,h in zip(lo,hi))
 # Open Brush canvas units: 10 units per metre; GLTF importer already converts metres.
 # All stations share one work position. Mrsha sheet is behind the drawing area.
 z=24 if i==4 else 19
 xf=[[0,10*lift,z],[0,0,0,1],scale]
 r.update(layer=i,name=name,task=task,raw_transform=xf,reference_display_max_m=target,reference_only=True)
 records.append(r)
def make(path,items):
 m=copy.deepcopy(template);m['BrushIndex']=[];m['SceneTransformInRoomSpace']=[[0,0,0],[0,0,0,1],1]
 m['ThumbnailCameraTransformInRoomSpace']=[[0,15,-18],[0,0,0,1],1]
 m.pop('Mirror',None);m['Layers']=[{'Name':r['name'],'Visible':i==0} for i,r in enumerate(items)]
 m['ModelIndex']=[{'FilePath':'AR-Garden-Atelier/'+r['file'],'PinStates':[True],'Subtrees':[None],'RawTransforms':[r['raw_transform']],'GroupIds':[0],'LayerIds':[i]} for i,r in enumerate(items)]
 with path.open('wb') as f:
  f.write(prefix)
  with zipfile.ZipFile(f,'w',zipfile.ZIP_DEFLATED) as z:
   z.writestr('metadata.json',json.dumps(m,indent=2));z.writestr('data.sketch',empty);z.writestr('thumbnail.png',thumb('Atelier VR' if len(items)>1 else items[0]['name'],str(len(items))+' calques - references'))
 with zipfile.ZipFile(path) as z:
  assert z.testzip() is None
  d=json.loads(z.read('metadata.json'));assert sum(x['Visible'] for x in d['Layers'])==1 and len(d['ModelIndex'])==len(items);assert struct.unpack_from('<i',z.read('data.sketch'),16)[0]==0
make(OUT/'AR-Garden-Atelier.tilt',records)
# Fallback starters kept on PC only, in case this PICO build does not hide model widgets per layer.
for r in records:make(SKETCHES/(r['file'].replace('.glb','.tilt')),[r])
manifest={'format':'Open Brush 2.10.0 template, zero strokes','source_sha256':hashlib.sha256(raw).hexdigest(),'original_sketch_sha256':hashlib.sha256(original.read_bytes()).hexdigest(),'model_space':'glTF metres Y up; raw widget transform uses Open Brush canvas units (10 per metre); model coordinate conversion needs export validation','stations':records,'preserve':['statues','terrain','path','pond geometry','door','dome geometry'],'defer':['water shader','light and fog','bench if missing','Mrsha animation','assembly']}
(OUT/'atelier-manifest.json').write_text(json.dumps(manifest,indent=2),encoding='utf-8')
for r in records: print(r['name'],r['file'],r['triangles'],'triangles',r['raw_transform'])
print('Master', (OUT/'AR-Garden-Atelier.tilt').stat().st_size,'bytes; models:',sum(f.stat().st_size for f in MODELS.glob('*.glb')))
