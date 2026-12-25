"""Physical, simultaneously visible Open Brush workshop. Local references only."""
from pathlib import Path
import math, json, zipfile, struct, io, shutil, copy, hashlib
from PIL import Image, ImageDraw, ImageFont, ImageOps
ROOT=Path(__file__).resolve().parents[2]
BASE=ROOT/'assets/open-brush'
OUT=BASE/'workshop-v2'
MODELS=OUT/'models';MODELS.mkdir(parents=True,exist_ok=True)
IMAGES=OUT/'reference-images'
# Reuse tested geometry extraction helpers without running the earlier layered generator.
helper=ROOT/'tools/asset-pipeline/prepare-atelier.py'
src=helper.read_text(encoding='utf-8').split('grass=next(',1)[0]
exec(compile(src,str(helper),'exec'))
OUT=BASE/'workshop-v2';MODELS=OUT/'models';MODELS.mkdir(exist_ok=True)
previous=BASE/'atelier'
old=json.loads((previous/'atelier-manifest.json').read_text())
source_records=json.loads((OUT/'image-sources.json').read_text())
assert len([r for r in source_records if 'file' in r])==14
FONT='C:/Windows/Fonts/arial.ttf';BOLD='C:/Windows/Fonts/arialbd.ttf'
def font(size,bold=False):return ImageFont.truetype(BOLD if bold else FONT,size)
def image_board(region,title,tip):
 im=Image.new('RGB',(1400,850),(24,38,33));d=ImageDraw.Draw(im)
 d.text((40,27),title.upper(),font=font(54,True),fill=(242,235,207));d.text((42,100),tip,font=font(27),fill=(187,211,182))
 for x,kind,heading in [(40,'photo','REAL WORLD'),(715,'game','BREATH OF THE WILD')]:
  r=next(r for r in source_records if r['region']==region and r['kind']==kind)
  pic=Image.open(IMAGES/r['file']).convert('RGB')
  # Preserve full frame, including the ground and its context.
  pic.thumbnail((645,565));im.paste(pic,(x+(645-pic.width)//2,182+(565-pic.height)//2))
  d.text((x,145),heading,font=font(26,True),fill=(225,223,203))
  d.text((x,765),'Photo reference' if kind=='photo' else 'Nintendo / Zelda Dungeon',font=font(21),fill=(175,193,172))
 d.text((40,813),'ART REFERENCE ONLY  -  NOT PART OF THE FINAL GARDEN',font=font(19),fill=(170,188,167))
 return im
def sign(title,tip):
 im=Image.new('RGB',(1200,480),(26,41,34));d=ImageDraw.Draw(im)
 d.rectangle((15,15,1185,465),outline=(125,161,118),width=4)
 d.text((50,48),title,font=font(64,True),fill=(245,238,211))
 words=tip.split();line='';y=155
 for word in words:
  q=(line+' '+word).strip()
  if d.textlength(q,font=font(36))>1090:
   d.text((50,y),line,font=font(36),fill=(191,209,187));y+=51;line=word
  else:line=q
 d.text((50,y),line,font=font(36),fill=(191,209,187));return im
def card(name,im,width):
 # Baked texture into standard GLB (no external URLs or runtime dependency).
 f=io.BytesIO();im.save(f,format='JPEG',quality=90);img=f.getvalue();h=width*im.height/im.width
 v=[(-width/2,0,0),(width/2,0,0),(width/2,h,0),(-width/2,h,0)]
 p=pack('fff',v);uv=pack('ff',[(0,1),(1,1),(1,0),(0,0)]);ix=pack('H',[(i,) for i in [0,1,2,0,2,3]])
 blob=p+uv+ix;blob+=b'\0'*(-len(blob)%4);off=len(blob);blob+=img
 j={'asset':{'version':'2.0','generator':'AR Garden physical studio'},'scene':0,'scenes':[{'nodes':[0]}],'nodes':[{'mesh':0,'name':name}],'meshes':[{'primitives':[{'attributes':{'POSITION':0,'TEXCOORD_0':1},'indices':2,'material':0}]}],'materials':[{'name':'Reference board','doubleSided':True,'pbrMetallicRoughness':{'baseColorTexture':{'index':0},'metallicFactor':0,'roughnessFactor':1},'emissiveTexture':{'index':0},'emissiveFactor':[.4,.4,.4]}],'textures':[{'source':0}],'images':[{'bufferView':3,'mimeType':'image/jpeg'}],'bufferViews':[{'buffer':0,'byteOffset':0,'byteLength':len(p),'target':34962},{'buffer':0,'byteOffset':len(p),'byteLength':len(uv),'target':34962},{'buffer':0,'byteOffset':len(p)+len(uv),'byteLength':len(ix),'target':34963},{'buffer':0,'byteOffset':off,'byteLength':len(img)}],'accessors':[{'bufferView':0,'componentType':5126,'count':4,'type':'VEC3','min':[-width/2,0,0],'max':[width/2,h,0]},{'bufferView':1,'componentType':5126,'count':4,'type':'VEC2'},{'bufferView':2,'componentType':5123,'count':6,'type':'SCALAR','min':[0],'max':[3]}]}
 write_glb(MODELS/(name+'.glb'),j,blob)
 im.save(IMAGES/(name+'.jpg'),quality=92)
 return name+'.glb'
def pad():
 v=[];c=[];ix=[]
 for x,z,w,h in [(-1.85,0,.07,3.7),(1.85,0,.07,3.7),(0,-1.85,3.7,.07),(0,1.85,3.7,.07)]:
  off=len(v);v.extend([(x-w/2,0,z-h/2),(x+w/2,0,z-h/2),(x+w/2,0,z+h/2),(x-w/2,0,z+h/2)]);c.extend([(86,137,93,255)]*4);ix.extend(off+i for i in [0,1,2,0,2,3])
 geometry('station-outline',v,c,ix,False)
pad()
# Full existing garden, omitting only the enclosure and old grass meshes.
ids=[];removed=[]
for i,n in enumerate(g['nodes']):
 kind=n['name'].split('__')[1]
 if kind=='sky':continue
 if kind=='decorations' and attrs(i)[0]==190:removed.append(i);continue
 ids.append(i)
garden=extract('01-full-garden-no-grass',ids)
assert len(removed)>1000
# Context uses the earlier proposed ivory, not the pink blossoms.
f=MODELS/'01-full-garden-no-grass.glb'
data=f.read_bytes();jn=struct.unpack_from('<I',data,12)[0];j=json.loads(data[20:20+jn]);blob=bytearray(data[28+jn:]);a=j['accessors'][1];v=j['bufferViews'][a['bufferView']];off=v['byteOffset'];num=0
for k in range(off,off+v['byteLength'],4):
 if blob[k:k+4]==bytes((255,146,200,255)):
  blob[k:k+4]=bytes((232,218,170,255));num+=1
write_glb(f,j,bytes(blob))
layers=[{'Name':'01 Grass - entire garden','Visible':True}]
models=[];station_data=[]
def widget(file,layer,x,y,z,scale=1,yaw=0):
 q=[0,math.sin(yaw/2),0,math.cos(yaw/2)]
 xf=[[10*x,10*y,10*z],q,scale]
 models.append({'FilePath':'AR-Garden-Workshop/'+file,'PinStates':[True],'Subtrees':[None],'RawTransforms':[xf],'GroupIds':[0],'LayerIds':[layer]})
 return xf
# Start close to the south edge of the full terrain; it is ~9 m across at 0.075.
garden_scale=.075
garden['raw_transform']=widget(garden['file'],0,0,0,9,garden_scale)
garden['removed_grass_nodes']=removed;garden['ivory_vertex_count']=num
station_data.append({'name':'01 Grass - full garden','center_m':[0,0,9],'reference':garden,'task':'Paint in place on the actual terrain. Use scene zoom to reach every region.'})
regions=[('meadow','Meadow','Soft mixed-height grass; leave room for flowers.'),('hill','Memorial hill','Short, quiet grass; keep the path and statues clear.'),('jungle','Jungle','Dense broad leaves, ferns and humid ground cover.'),('dry','Dry region','Sparse golden tufts; leave patches of bare earth.'),('pond','Pond edge','Reeds and damp grasses; leave the water open.'),('forest','Woodland','Moss, small ferns and irregular shaded tufts.'),('mushrooms','Mushroom zone','Low moss and sparse grass around mushroom bases.')]
for i,(region,title,tip) in enumerate(regions):
 angle=math.pi+2*math.pi*i/7
 x=5.9*math.sin(angle);z=9+5.9*math.cos(angle)
 name='grass-board-'+region
 file=card(name,image_board(region,title,tip),2.15)
 # inward-facing boards around the garden, with labels and both images.
 yaw=math.atan2(-x,9-z)
 widget(file,0,x,.72,z,1,yaw)
# The remaining physical stations are separated by at least 5 metres.
defs=[
 (1,'02 Central tree',-10,4,'Paint ivory blossoms onto the existing trunk.'),
 (2,'03 Mushrooms',10,4,'Rework the mushroom shape; develop a small family later.'),
 (3,'04 Jungle',-10,9,'Create tropical foliage and broad-leaf silhouettes.'),
 (4,'05 Mrsha',10,9,'Create the neutral character pose from your reference.'),
 (5,'06 Flowers',-10,14,'Paint a flower; vary colours later.'),
 (6,'07 Acacia',10,14,'Retouch the dry-region tree; airy spreading canopy.'),
 (7,'08 Woodland tree',-10,19,'Rework the broadleaf tree silhouette.'),
 (8,'09 Ivy',10,19,'Paint a climbing plant for the dome wall.')]
for index,title,x,z,tip in defs:
 r=copy.deepcopy(old['stations'][index])
 shutil.copy2(previous/'models'/r['file'],MODELS/r['file'])
 layer=len(layers);layers.append({'Name':title,'Visible':True})
 target=2.2 if index in (1,6,7) else 1.5 if index in (3,4) else 1.05
 lo,hi=r['bounds_m'];scale=target/max(h-l for l,h in zip(lo,hi))
 lift=0 if index in (1,6,7) else .55 if index==4 else .60
 r['raw_transform']=widget(r['file'],layer,x,lift,z,scale)
 # Only the subject model and its own signage, never overlap other stations.
 widget('station-outline.glb',layer,x,-.025,z,1)
 region={2:'mushrooms',3:'jungle',5:'meadow',6:'dry',7:'forest',8:'forest'}.get(index)
 board=image_board(region,title,tip) if region else sign(title,tip)
 filename=card('station-'+str(index+1).zfill(2),board,2.1)
 widget(filename,layer,x,.85,z+1.65,1,math.pi)
 station_data.append({'name':title,'center_m':[x,0,z],'reference':r,'task':tip})
# A clear welcome sign in front of the garden.
file=card('welcome',sign('01  GRASS - FULL GARDEN','Paint the complete garden. Seven region boards surround it. Move to the left or right for the other workspaces.'),2.6)
widget(file,0,0,.9,1.6,1,math.pi)
with zipfile.ZipFile(original) as z:
 m=json.loads(z.read('metadata.json'));d=z.read('data.sketch')
assert struct.unpack_from('<4I',d)==(3312887245,5,0,0)
m['BrushIndex']=[];m['SceneTransformInRoomSpace']=[[0,0,0],[0,0,0,1],1];m['ThumbnailCameraTransformInRoomSpace']=[[0,15,-18],[0,0,0,1],1]
m.pop('Mirror',None);m['Layers']=layers;m['ModelIndex']=models
thumbnail=Image.new('RGB',(256,256),(24,38,33));draw=ImageDraw.Draw(thumbnail);draw.text((20,30),'AR GARDEN',font=font(29,True),fill=(240,232,211));draw.text((20,85),'PHYSICAL',font=font(25,True),fill=(160,198,150));draw.text((20,120),'WORKSHOP',font=font(25,True),fill=(160,198,150));draw.text((20,185),'9 workspaces',font=font(19),fill=(240,232,211));buf=io.BytesIO();thumbnail.save(buf,format='PNG')
path=OUT/'AR-Garden-Workshop.tilt'
with path.open('wb') as f:
 f.write(original.read_bytes()[:16])
 with zipfile.ZipFile(f,'w',zipfile.ZIP_DEFLATED) as z:
  z.writestr('metadata.json',json.dumps(m,indent=2));z.writestr('data.sketch',d[:16]+struct.pack('<i',0));z.writestr('thumbnail.png',buf.getvalue())
with zipfile.ZipFile(path) as z:assert z.testzip() is None
manifest={'layout':'All stations physically separate, all layers visible. Positions in metres of VR room; transforms in canvas units.','source_garden_sha256':hashlib.sha256(raw).hexdigest(),'stations':station_data,'model_widgets':models,'source_images':source_records,'notes':['Jungle and ivy are new schematic guides; no distinct original jungle group identified.','All grass removed by 190-vertex decoration rule; other old vegetation retained for context.','Boards and outlines are reference-only. Do not export them into the final scene.','The exact Open Brush export transform still needs validation.']}
(OUT/'workshop-manifest.json').write_text(json.dumps(manifest,indent=2),encoding='utf-8')
print('Garden nodes',len(ids),'removed grass',len(removed),'triangles',garden['triangles'],'bounds',garden['bounds_m'])
print('Layers',len(layers),'widgets',len(models),'GLB files',len(list(MODELS.glob('*.glb'))),'size MiB',round(sum(f.stat().st_size for f in MODELS.glob('*.glb'))/2**20,2))
print('All 14 image sources downloaded; master',path)
