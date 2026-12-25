"""V6 production and Mrsha flipbook: preserve original sketch bytes except layer / color edits."""
from pathlib import Path
import copy, json, zipfile, struct, math, hashlib, subprocess, shlex, random
from collections import Counter
ROOT=Path(__file__).resolve().parents[2];BASE=ROOT/'assets/open-brush';V5=BASE/'workshop-v5';OUT=BASE/'workshop-v6'
OUT.mkdir(exist_ok=True);MODELS=OUT/'models';MODELS.mkdir(exist_ok=True)
source=next((V5/'pico-sketch-backup').glob('*production-7668956769d8.tilt'))
tilt_source=source
with zipfile.ZipFile(source) as z:
 meta=json.loads(z.read('metadata.json'));d=z.read('data.sketch');thumbnail=z.read('thumbnail.png');original_files={n:z.read(n) for n in z.namelist()}
assert hashlib.sha256(source.read_bytes()).hexdigest()=='7668956769d835708a8d7d01332518368c53940f72dfc4da69db11c885706ada'
manifest=json.loads((V5/'workshop-manifest.json').read_text(encoding='utf-8'));stations=manifest['stations']
def parse(data):
 assert struct.unpack_from('<4I',data)==(3312887245,5,0,0)
 o=20;result=[]
 for i in range(struct.unpack_from('<i',data,16)[0]):
  start=o;brush,*col,size,mask,cp=struct.unpack_from('<i4ffII',data,o);o+=32;ext={}
  for k in range(32):
   if mask&(1<<k):
    assert k<16;ext[k]=o-start;o+=4
  n=struct.unpack_from('<i',data,o)[0];o+=4;stride=4*(7+cp.bit_count());pts=[struct.unpack_from('<3f',data,o+j*stride) for j in range(n)]
  co=o-start;o+=n*stride
  result.append(dict(index=i,raw=data[start:o],color=col,ext=ext,points=pts,cp_offset=co,stride=stride,n=n))
 assert o==len(data);return result
strokes=parse(d);assert len(strokes)==44
def layer(s,i):
 raw=bytearray(s['raw']);struct.pack_into('<I',raw,s['ext'][4],i);return bytes(raw)
def recolor(raw,c):
 raw=bytearray(raw);struct.pack_into('<4f',raw,4,*c);return bytes(raw)
def move_stroke(s,delta,i):
 raw=bytearray(layer(s,i))
 for j,p in enumerate(s['points']):struct.pack_into('<3f',raw,s['cp_offset']+j*s['stride'],*(p[k]+delta[k] for k in range(3)))
 return bytes(raw)
def sketch(path,m,records,thumb=thumbnail):
 content=d[:16]+struct.pack('<i',len(records))+b''.join(records)
 with path.open('wb') as f:
  f.write(tilt_source.read_bytes()[:16])
  with zipfile.ZipFile(f,'w',zipfile.ZIP_DEFLATED) as z:
   for name,value in original_files.items():
    if name not in ('metadata.json','data.sketch','thumbnail.png'):z.writestr(name,value)
   z.writestr('metadata.json',json.dumps(m,indent=2));z.writestr('data.sketch',content);z.writestr('thumbnail.png',thumb)
 with zipfile.ZipFile(path) as z:
  assert z.testzip() is None;assert len(parse(z.read('data.sketch')))==len(records)
# Preserve original ivy branch transform and vertex coordinates; remove only leaf triangles.
old=V5/'models/09-lierre.glb';rb=old.read_bytes();jn=struct.unpack_from('<I',rb,12)[0];g=json.loads(rb[20:20+jn]);blob=rb[28+jn:]
pr=g['meshes'][0]['primitives'][0]
def acc(i,fmt):
 a=g['accessors'][i];v=g['bufferViews'][a['bufferView']];off=v.get('byteOffset',0)+a.get('byteOffset',0);return list(struct.iter_unpack('<'+fmt,blob[off:off+a['count']*struct.calcsize('<'+fmt)]))
v=acc(pr['attributes']['POSITION'],'fff');c=acc(pr['attributes']['COLOR_0'],'BBBB');idx=[t[0] for t in acc(pr['indices'],'I')]
kept=[]
for k in range(0,len(idx),3):
 tri=idx[k:k+3]
 if all(c[j][0]>c[j][1] for j in tri):kept.extend(tri)
assert len(kept)==11*8*2*3,(len(kept),len(idx))
used=sorted(set(kept));mapping={j:i for i,j in enumerate(used)};vv=[v[j] for j in used];cc=[c[j] for j in used];ii=[mapping[j] for j in kept]
p= b''.join(struct.pack('<3f',*x) for x in vv);co=b''.join(bytes(x) for x in cc);ix=b''.join(struct.pack('<I',x) for x in ii);b=p+co+ix
g['bufferViews'][0].update(byteOffset=0,byteLength=len(p));g['bufferViews'][1].update(byteOffset=len(p),byteLength=len(co));g['bufferViews'][2].update(byteOffset=len(p)+len(co),byteLength=len(ix))
g['accessors'][0].update(count=len(vv),min=[min(x[k] for x in vv) for k in range(3)],max=[max(x[k] for x in vv) for k in range(3)])
g['accessors'][1]['count']=len(cc);g['accessors'][2].update(count=len(ii),min=[min(ii)],max=[max(ii)]);g['buffers'][0]['byteLength']=len(b)
js=json.dumps(g,separators=(',',':')).encode();js+=b' '*(-len(js)%4);b+=b'\0'*(-len(b)%4)
branch=MODELS/'09-lierre-branche-seule.glb';branch.write_bytes(struct.pack('<4sII',b'glTF',2,28+len(js)+len(b))+struct.pack('<II',len(js),0x4e4f534a)+js+struct.pack('<II',len(b),0x004e4942)+b)
# Assign exact original strokes to the relevant layers; separate palette from art.
palette=[s['color'] for s in strokes[38:44]]
colors=list(range(6))*3;random.Random(42).shuffle(colors)
records=[];color_map=[]
for i,s in enumerate(strokes):
 lid=1 if i<8 else 4 if i<23 else 8 if i<38 else 9
 raw=layer(s,lid)
 if 23<=i<38:
  pi=colors[i-23];raw=recolor(raw,palette[pi]);color_map.append({'stroke':i,'palette_index':pi})
 records.append(raw)
prod=copy.deepcopy(meta);prod['Layers'][4]['Name']='05 Mrsha - pose 01';prod['Layers'].append({'Name':'10 Palette lierre - references','Visible':True})
# Move obstructive solid models aside, leave them unlocked and at half scale. Keep all other transforms.
moved=[];blocked={'03-champignon.glb','04-jungle.glb','06-fleurs.glb','07-acacia.glb','08-foret.glb'}
for r in prod['ModelIndex']:
 name=Path(r['FilePath']).name
 if name in blocked:
  lid=r['LayerIds'][0];theta=math.radians(stations[lid]['yaw_deg']);xf=r['RawTransforms'][0]
  # Displace in local right direction, slightly towards the artist, outside the drawing circle.
  u=.49;w=-.10;xf[0][0]+=10*(u*math.cos(theta)+w*math.sin(theta));xf[0][2]+=10*(-u*math.sin(theta)+w*math.cos(theta));xf[2]*=.48;r['PinStates']=[False];moved.append(name)
 elif name=='09-lierre.glb':
  r['FilePath']='AR-Garden-Production/'+branch.name
 # Only reference meshes can be unpinned; leave artwork's trunk and ivy branch stable.
prod['SceneTransformInRoomSpace']=copy.deepcopy(meta['SceneTransformInRoomSpace'])
production=OUT/'AR-Garden-Production.tilt';sketch(production,prod,records)
# Standalone animation scene: first original pose, five empty workspaces, same scale and yaw.
# Reuse native calibrated references. Same relative transforms in each frame.
from PIL import Image,ImageDraw,ImageFont
# Use existing model/card helpers to generate numbered markers.
helper=ROOT/'tools/asset-pipeline/prepare-potier-workshop.py'
exec(compile(helper.read_text(encoding='utf-8').split("outline('work-ring-small'",1)[0],str(helper),'exec'))
OUT=BASE/'workshop-v6';MODELS=OUT/'models';IMAGES=OUT/'reference-images';IMAGES.mkdir(exist_ok=True)
def thumb(title,sub):
 im=Image.new('RGB',(256,256),(24,38,33));dr=ImageDraw.Draw(im);f=ImageFont.truetype('arial.ttf',27);sm=ImageFont.truetype('arial.ttf',16)
 dr.text((18,30),'AR GARDEN',font=f,fill='white');dr.text((18,95),title,font=f,fill=(178,208,161));dr.text((18,185),sub,font=sm,fill='white')
 import io
 b=io.BytesIO();im.save(b,format='PNG');return b.getvalue()
# first pose's origin and orientation retained in manifest; translated only, never rotated
st=stations[4];oldcenter=[10*x for x in st['center_m']];theta=math.radians(st['yaw_deg'])
# arrange in 2 rows of 3, facing the same direction as first pose.
def offset(u,v):
 return [10*(u*math.cos(theta)+v*math.sin(theta)),0,10*(-u*math.sin(theta)+v*math.cos(theta))]
anim=copy.deepcopy(meta);anim['Layers']=[{'Name':'Main Canvas','Visible':True}]+[{'Name':f'Mrsha - frame {i:02d}','Visible':True} for i in range(1,7)]
anim['ModelIndex']=[];frames=[];anim_records=[]
refs=[]
for r in meta['ModelIndex']:
 for k,l in enumerate(r.get('LayerIds',[])):
  if l==4:
   rr=copy.deepcopy(r)
   for field in ('RawTransforms','PinStates','Subtrees','GroupIds','LayerIds'):
    if field in rr:rr[field]=[rr[field][k]]
   refs.append(rr)
assert len(refs)==6,len(refs)
# Layout near origin, with first station 0.6m in front of artist.
first=[0,oldcenter[1],6]
for i in range(6):
 off=offset((i%3)*1.58,(i//3)*2.12);center=[first[k]+off[k] for k in range(3)];delta=[center[k]-oldcenter[k] for k in range(3)]
 for rr in refs:
  r=copy.deepcopy(rr);r['LayerIds']=[i+1];xf=r['RawTransforms'][0];xf[0]=[xf[0][k]+delta[k] for k in range(3)];anim['ModelIndex'].append(r)
 # Numbered small panel in front of work ring.
 im=Image.new('RGB',(1000,240),(26,41,34));dd=ImageDraw.Draw(im);dd.text((25,25),f'FRAME {i+1:02d} / 06',font=ImageFont.truetype('arialbd.ttf',96),fill=(245,238,211));dd.text((28,155),'POSE EXISTANTE' if i==0 else 'DESSINER LA POSE SUIVANTE',font=ImageFont.truetype('arial.ttf',40),fill=(186,211,182))
 f=card(f'mrsha-frame-{i+1:02d}',im,.48)
 o=offset(0,-.43);pos=[center[k]+o[k] for k in range(3)];pos[1]=7.8
 yaw=theta+math.pi;anim['ModelIndex'].append({'FilePath':'AR-Garden-Production/'+f,'PinStates':[True],'Subtrees':[None],'RawTransforms':[[pos,[0,math.sin(yaw/2),0,math.cos(yaw/2)],10]],'GroupIds':[0],'LayerIds':[i+1]})
 if i==0:anim_records=[move_stroke(s,delta,1) for s in strokes[8:23]]
 frames.append({'frame':i+1,'layer':i+1,'center_canvas_units':center,'delta_from_original_canvas_units':delta,'yaw_deg':st['yaw_deg'],'pose':'existing' if i==0 else 'empty'})
# Align initial view with station orientation. Unity scene yaw = -theta to face +Z.
anim['SceneTransformInRoomSpace']=[[0,0,0],[0,math.sin(-theta/2),0,math.cos(-theta/2)],1]
# Preserve exact geometry positions; translation chosen so frame1 appears 0.6m forward after rotation.
# Set translation to account for rotated centre (x,z), leave height unchanged.
c0=frames[0]['center_canvas_units'];xx=math.cos(-theta)*c0[0]+math.sin(-theta)*c0[2];zz=-math.sin(-theta)*c0[0]+math.cos(-theta)*c0[2]
anim['SceneTransformInRoomSpace'][0]=[-xx,0,6-zz]
anim.pop('Mirror',None)
animation=OUT/'AR-Garden-Mrsha-Frames.tilt';sketch(animation,anim,anim_records,thumb('MRSHA','6 frames - pose 01 preserved'))
# Validate original strokes not moved; all control-point bytes preserved in production.
a=parse(d);bb=parse(zipfile.ZipFile(production).read('data.sketch'))
assert len(bb)==44
for x,y in zip(a,bb):assert x['points']==y['points'] and x['raw'][x['cp_offset']:]==y['raw'][y['cp_offset']:]
assert len(anim_records)==15
report={'source':str(tilt_source.relative_to(ROOT)),'production':production.name,'animation':animation.name,'stroke_counts':{'tree':8,'mrsha':15,'ivy':15,'palette':6},'leaf_palette_rgba':palette,'leaf_palette_assignments':color_map,'ivy_triangles_before':len(idx)//3,'ivy_triangles_after':len(ii)//3,'moved_unpinned_models':moved,'frames':frames,'grass':'procedural in Three.js; existing garden and boards kept for reference','export':'All stroke geometry retained; not yet exported to GLB. Frame translations stored for later normalization.'}
(OUT/'production-manifest.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
print(json.dumps(report,indent=2));print('Verified production and animation TILT',production.stat().st_size,animation.stat().st_size)
