"""Add removable reference boards to a copy of the active Mrsha workshop."""
from pathlib import Path
import math,json,zipfile,struct,io,hashlib
from PIL import Image,ImageDraw,ImageFont
ROOT=Path(__file__).resolve().parents[2]
BASE=ROOT/'assets/open-brush/mrsha-copy-paste-2026-12-21'
OUT=BASE/'animation-refs';OUT.mkdir(exist_ok=True)
SRC=BASE/'AR-Garden-Mrsha-6-Editable-Poses.tilt'
source_hash=hashlib.sha256(SRC.read_bytes()).hexdigest()
font=lambda n,b=False:ImageFont.truetype('arialbd.ttf' if b else 'arial.ttf',n)
bg=(24,38,33); cream=(247,241,218);green=(164,213,167)
# Original pose diagrams: joint lines and head/ear silhouette, not a tracing.
def pose(d,c,ang,legs,tail,headangle=0):
 x,y=c
 def tr(p):
  a,b=p; t=math.radians(ang);return (x+a*math.cos(t)-b*math.sin(t),y+a*math.sin(t)+b*math.cos(t))
 def line(ps,col,w):d.line([tr(p) for p in ps],fill=col,width=w,joint='curve')
 def dot(p,r,col):
  a,b=tr(p);d.ellipse((a-r,b-r,a+r,b+r),fill=col)
 # rump, shoulders, neck, muzzle
 line([(-55,0),(-15,-12),(45,-16),(65,-41)],cream,23)
 line([(-55,0),(-76,-16),tail],green,8)
 for i,(start,knee,paw) in enumerate(legs):
  col=(137,164,152) if i in (0,2) else cream
  line([start,knee,paw],col,10);dot(paw,6,col)
 dot((73,-47),22,cream)
 dot((59,-66),10,cream);dot((79,-73),11,cream)
 line([(81,-43),(104,-36)],cream,15);dot((104,-36),5,(39,55,47))
 dot((84,-51),3,(39,55,47))
def board(title,sub):
 im=Image.new('RGB',(1400,920),bg);d=ImageDraw.Draw(im)
 d.text((35,20),title,font=font(54,True),fill=cream)
 d.text((38,91),sub,font=font(29),fill=green)
 return im,d
im,d=board('GALOP - 2 POSES','Alternance franche : normale, puis extension / compression.')
# Top silhouettes: extended / tucked. Real photographic sequence below.
extended=[((-55,0),(-79,25),(-105,52)),((-45,0),(-68,39),(-90,64)),((45,-16),(76,17),(106,24)),((39,-12),(61,28),(91,48))]
tucked=[((-55,0),(-35,38),(10,22)),((-46,0),(-25,44),(22,28)),((45,-16),(28,29),(-10,36)),((39,-12),(16,28),(-20,25))]
for cx,legs,txt in [(360,extended,'A - EXTENSION'),(1030,tucked,'B - COMPRESSION')]:
 pose(d,(cx,240),0,legs,(-110,-10));d.text((cx,330),txt,anchor='mt',font=font(35,True),fill=cream)
photo=Image.open(BASE/'muybridge-gallop.jpg').convert('RGB');photo.thumbnail((1320,490))
im.paste(photo,((1400-photo.width)//2,395+(490-photo.height)//2))
d.text((35,889),'E. Muybridge - Animal Locomotion, planche 707 (1887) | Wikimedia Commons',font=font(21),fill=green)
gallop=im
im,d=board('CULBUTE - 5 POSES','Quelques silhouettes fortes, pas de poses intermediaires obligatoires.')
poses=[
 ('01 - TREBUCHE',22,[((-55,0),(-73,35),(-85,54)),((-48,0),(-45,40),(-37,52)),((45,-16),(62,20),(70,55)),((39,-12),(59,23),(82,48))],(-102,-20)),
 ('02 - BASCULE',70,[((-55,0),(-78,-10),(-95,-48)),((-48,0),(-52,22),(-75,30)),((45,-16),(55,12),(69,29)),((39,-12),(44,22),(55,38))],(-90,-35)),
 ('03 - ENROULE',145,[((-55,0),(-28,23),(4,7)),((-48,0),(-22,30),(10,14)),((45,-16),(19,13),(0,-5)),((39,-12),(16,19),(-6,3))],(-83,-23)),
 ('04 - ROULE',235,[((-55,0),(-25,25),(-7,6)),((-48,0),(-21,32),(4,18)),((45,-16),(34,22),(3,15)),((39,-12),(25,23),(-3,19))],(-93,5)),
 ('05 - ATTERRIT',315,[((-55,0),(-52,44),(-20,65)),((-48,0),(-42,38),(-8,53)),((45,-16),(88,0),(114,6)),((39,-12),(80,9),(107,24))],(-92,32)),
]
for i,(label,ang,legs,tail) in enumerate(poses):
 col=i%3;row=i//3;cx=240+col*460;cy=295+row*365
 d.rounded_rectangle((col*460+20,row*365+145,col*460+445,row*365+491),radius=15,outline=(68,99,80),width=3)
 pose(d,(cx,cy),ang,legs,tail);d.text((cx,row*365+447),label,anchor='mt',font=font(29,True),fill=cream)
d.text((1160,650),'Pause !',anchor='mm',font=font(48,True),fill=green)
d.text((1160,707),'Puis couronne',anchor='mm',font=font(28),fill=cream)
tumble=im
def glb(name,im,width):
 im.save(OUT/(name+'.jpg'),quality=94)
 b=io.BytesIO();im.save(b,format='JPEG',quality=93);img=b.getvalue()
 h=width*im.height/im.width
 p=struct.pack('<12f',-width/2,0,0,width/2,0,0,width/2,h,0,-width/2,h,0)
 uv=struct.pack('<8f',0,1,1,1,1,0,0,0);ix=struct.pack('<6H',0,1,2,0,2,3)
 blob=p+uv+ix;off=len(blob);blob+=img;blob+=bytes((-len(blob))%4)
 j={'asset':{'version':'2.0'},'scene':0,'scenes':[{'nodes':[0]}],'nodes':[{'mesh':0}],'meshes':[{'primitives':[{'attributes':{'POSITION':0,'TEXCOORD_0':1},'indices':2,'material':0}]}],'materials':[{'doubleSided':True,'pbrMetallicRoughness':{'baseColorTexture':{'index':0},'metallicFactor':0,'roughnessFactor':1},'emissiveTexture':{'index':0},'emissiveFactor':[.4,.4,.4]}],'textures':[{'source':0}],'images':[{'bufferView':3,'mimeType':'image/jpeg'}],'buffers':[{'byteLength':len(blob)}],'bufferViews':[{'buffer':0,'byteOffset':0,'byteLength':len(p),'target':34962},{'buffer':0,'byteOffset':len(p),'byteLength':len(uv),'target':34962},{'buffer':0,'byteOffset':len(p)+len(uv),'byteLength':len(ix),'target':34963},{'buffer':0,'byteOffset':off,'byteLength':len(img)}],'accessors':[{'bufferView':0,'componentType':5126,'count':4,'type':'VEC3','min':[-width/2,0,0],'max':[width/2,h,0]},{'bufferView':1,'componentType':5126,'count':4,'type':'VEC2'},{'bufferView':2,'componentType':5123,'count':6,'type':'SCALAR'}]}
 js=json.dumps(j,separators=(',',':')).encode();js+=b' '*((-len(js))%4)
 (OUT/(name+'.glb')).write_bytes(struct.pack('<III',0x46546c67,2,28+len(js)+len(blob))+struct.pack('<II',len(js),0x4e4f534a)+js+struct.pack('<II',len(blob),0x004e4942)+blob)
for name,im in [('mrsha-galop',gallop),('mrsha-culbute',tumble)]:glb(name,im,.58)
# Preserve source strokes byte-for-byte; only arrange ref widgets on separate layer.
with zipfile.ZipFile(SRC) as z:files={n:z.read(n) for n in z.namelist()}
m=json.loads(files['metadata.json']);frames=json.loads((BASE/'manifest.json').read_text())['frames']
theta=math.radians(160)
def transform(c,angle,bottom,scale):
 a=theta+math.radians(angle);r=.70
 x,z=c[0]+10*r*math.sin(a),c[2]+10*r*math.cos(a)
 vx,vz=c[0]-5.9*math.sin(theta),c[2]-5.9*math.cos(theta)
 yaw=math.atan2(vx-x,vz-z)
 return [[x,bottom,z],[0,math.sin(yaw/2),0,math.cos(yaw/2)],scale]
for i,f in enumerate(frames):
 c=f['center_canvas_units']
 for j,(angle,bottom) in enumerate([(-59,8.3),(59,8.3),(-59,12.0),(59,12.0)]):
  m['ModelIndex'][7*i+j]['RawTransforms']=[transform(c,angle,bottom,7.0)]
 for name,bottom in [('mrsha-galop',8.3),('mrsha-culbute',12.3)]:
  m['ModelIndex'].append({'FilePath':'AR-Garden-Production/'+name+'.glb','PinStates':[True],'Subtrees':[None],'RawTransforms':[transform(c,0,bottom,10)],'GroupIds':[0],'LayerIds':[1]})
dest=OUT/'AR-Garden-Mrsha-6-Poses-Animation-Refs.tilt'
with dest.open('wb') as f:
 f.write(SRC.read_bytes()[:16])
 with zipfile.ZipFile(f,'w',zipfile.ZIP_DEFLATED) as z:
  for n,b in files.items():z.writestr(n,json.dumps(m,indent=2) if n=='metadata.json' else b)
with zipfile.ZipFile(dest) as z:
 assert z.testzip() is None and z.read('data.sketch')==files['data.sketch']
 assert len(json.loads(z.read('metadata.json'))['ModelIndex'])==54
assert hashlib.sha256(SRC.read_bytes()).hexdigest()==source_hash
(OUT/'sources.txt').write_text('Gallop: Eadweard Muybridge, Animal Locomotion, plate 707 (1887), public domain. https://commons.wikimedia.org/wiki/File:Dog_Dread_galloping_(rbm-QP301M8-1887-707).jpg\nTumble: original schematic for AR Garden, proposed key poses, not canonical anatomy.\n',encoding='utf-8')
print(dest,'verified',len(m['ModelIndex']),'widgets and unchanged native strokes')
