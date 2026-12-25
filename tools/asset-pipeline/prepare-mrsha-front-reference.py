"""Add front-facing motion references to the live compact garden workshop, without altering native strokes."""
from pathlib import Path
import math,json,zipfile,struct,io,hashlib,shutil
from PIL import Image,ImageDraw,ImageFont,ImageSequence
ROOT=Path(__file__).resolve().parents[2]
BASE=ROOT/'assets/open-brush/pico-backups/2026-12-22-front-refs'
SRC=BASE/'AR-Garden-Mrsha-Garden-Frames-original.tilt'
OUT=BASE/'models';OUT.mkdir(exist_ok=True)
font=lambda n,b=False:ImageFont.truetype('arialbd.ttf' if b else 'arial.ttf',n)
bg=(27,40,36);cream=(250,242,219);green=(175,215,173);ink=(39,55,47)
def board(title,sub):
 im=Image.new('RGB',(1400,920),bg);d=ImageDraw.Draw(im)
 d.text((34,20),title,font=font(58,True),fill=cream)
 d.text((38,91),sub,font=font(29),fill=green)
 return im,d
def fit(im,src,rect):
 src=src.convert('RGBA');src.thumbnail((rect[2]-rect[0],rect[3]-rect[1]),Image.Resampling.LANCZOS)
 x=rect[0]+(rect[2]-rect[0]-src.width)//2;y=rect[1]+(rect[3]-rect[1]-src.height)//2
 im.paste(src,(x,y),src)
def footer(d,text):d.text((36,875),text,font=font(22),fill=green)
def glb(name,im,width=.78):
 im.save(BASE/(name+'.jpg'),quality=92)
 b=io.BytesIO();im.save(b,format='JPEG',quality=91);img=b.getvalue()
 h=width*im.height/im.width
 p=struct.pack('<12f',-width/2,0,0,width/2,0,0,width/2,h,0,-width/2,h,0)
 uv=struct.pack('<8f',0,1,1,1,1,0,0,0);ix=struct.pack('<6H',0,1,2,0,2,3)
 blob=p+uv+ix;off=len(blob);blob+=img;blob+=bytes((-len(blob))%4)
 j={'asset':{'version':'2.0'},'scene':0,'scenes':[{'nodes':[0]}],'nodes':[{'mesh':0}],'meshes':[{'primitives':[{'attributes':{'POSITION':0,'TEXCOORD_0':1},'indices':2,'material':0}]}],'materials':[{'doubleSided':True,'pbrMetallicRoughness':{'baseColorTexture':{'index':0},'metallicFactor':0,'roughnessFactor':1},'emissiveTexture':{'index':0},'emissiveFactor':[.45,.45,.45]}],'textures':[{'source':0}],'images':[{'bufferView':3,'mimeType':'image/jpeg'}],'buffers':[{'byteLength':len(blob)}],'bufferViews':[{'buffer':0,'byteOffset':0,'byteLength':len(p),'target':34962},{'buffer':0,'byteOffset':len(p),'byteLength':len(uv),'target':34962},{'buffer':0,'byteOffset':len(p)+len(uv),'byteLength':len(ix),'target':34963},{'buffer':0,'byteOffset':off,'byteLength':len(img)}],'accessors':[{'bufferView':0,'componentType':5126,'count':4,'type':'VEC3','min':[-width/2,0,0],'max':[width/2,h,0]},{'bufferView':1,'componentType':5126,'count':4,'type':'VEC2'},{'bufferView':2,'componentType':5123,'count':6,'type':'SCALAR'}]}
 js=json.dumps(j,separators=(',',':')).encode();js+=b' '*((-len(js))%4)
 (OUT/(name+'.glb')).write_bytes(struct.pack('<III',0x46546c67,2,28+len(js)+len(blob))+struct.pack('<II',len(js),0x4e4f534a)+js+struct.pack('<II',len(blob),0x004e4942)+blob)

# Actual sequential frames from Chylk (EiraTheGuardian), credited on each board.
wolf=[f.convert('RGBA').crop((515,12,1000,845)) for f in ImageSequence.Iterator(Image.open(BASE/'wolf-run.gif'))]
for name,title,sub,frames,labels in [
 ('front-run-1','RUN 1 - CONTACT','Face camera : patte avant proche, tete stable, corps raccourci.',[0,2,3],['APPUI','EXTENSION','REPRISE']),
 ('front-run-2','RUN 2 - SUSPENSION','Le bassin disparait derriere les epaules ; la foulée se replie.',[6,8,9],['POUSSEE','SUSPENSION','RETOUR'])]:
 im,d=board(title,sub)
 for j,(k,label) in enumerate(zip(frames,labels)):
  x=35+j*450;fit(im,wolf[k],(x,155,x+420,790));d.text((x+210,807),label,font=font(30,True),anchor='mt',fill=cream)
 footer(d,'Chylk / EiraTheGuardian - Front Wolf Run Cycle WIP (2013) - DeviantArt')
 glb(name,im)

# Four genuinely frontal images of a forward roll (the published comic is a reference, not an asset).
psy=Image.open(BASE/'psyduck-roll.jpg').convert('RGB')
panels=[psy.crop((30,y,547,y+222)) for y in (85,315,546,776)]
def cub_pose(kind):
 # Original simple shapes, no existing character: an expressive cub study of frontal foreshortening.
 im=Image.new('RGBA',(520,560),(0,0,0,0));d=ImageDraw.Draw(im)
 fur=(184,146,112);light=(229,205,163);dark=(107,79,63)
 def el(x,y,rx,ry,c,outline=ink,w=5):d.ellipse((x-rx,y-ry,x+rx,y+ry),fill=c,outline=outline,width=w)
 def limb(pts,col,width):d.line(pts,fill=ink,width=width+8,joint='curve');d.line(pts,fill=col,width=width,joint='curve')
 d.ellipse((96,478,424,523),fill=(69,86,75,170))
 if kind=='stumble':
  # Rear paws are smaller and higher, face and reaching paws much closer.
  el(260,207,109,101,dark);el(199,131,32,48,dark);el(321,131,32,48,dark)
  limb([(198,294),(150,362),(128,428)],fur,49);limb([(315,289),(374,354),(393,414)],fur,49)
  el(260,288,118,100,fur);el(163,219,38,38,fur);el(355,216,39,39,fur)
  el(260,355,69,42,light);el(260,337,20,13,ink)
  for x in (216,304):el(x,280,14,20,(255,250,231));el(x,284,7,10,ink)
  el(128,434,49,32,light);el(393,422,51,31,light)
  d.line([(203,254),(225,239)],fill=ink,width=6);d.line([(294,238),(318,254)],fill=ink,width=6)
 elif kind=='roll':
  # Inverted compact mass with the paws foreshortened towards the viewer.
  el(260,261,116,124,dark);el(187,188,47,63,fur);el(333,190,47,63,fur)
  el(187,172,26,38,light);el(333,174,26,38,light)
  el(260,355,108,87,fur);el(167,405,34,32,fur);el(354,405,34,32,fur)
  el(260,319,56,35,light);el(260,311,15,12,ink)
  for x in (221,299):d.arc((x-17,355,x+17,377),0,180,fill=ink,width=6)
 elif kind=='stop':
  el(260,352,109,128,dark);el(178,465,52,39,light);el(342,465,52,39,light)
  el(159,157,48,48,fur);el(361,157,48,48,fur);el(260,224,127,105,fur)
  el(260,269,68,46,light);el(260,252,19,12,ink)
  for x in (216,304):el(x,217,14,18,ink)
  d.arc((230,260,290,300),10,170,fill=ink,width=5)
  for i,x in enumerate((169,211,256,301,346)):
   y=154-18*math.sin(i*math.pi/4)
   for a in range(5):
    ang=a*math.tau/5;el(x+15*math.cos(ang),y+15*math.sin(ang),12,12,(212,99,111),None,0)
   el(x,y,9,9,(241,205,100),None,0)
 return im
im,d=board('STUMBLE - DE FACE','Pattes avant qui freinent ; le bassin monte, le museau plonge.')
fit(im,cub_pose('stumble'),(50,150,650,815));fit(im,panels[1],(695,205,1355,665))
d.text((350,823),'CONSTRUCTION FRONTALE',font=font(26,True),anchor='mt',fill=cream);d.text((1025,700),'ANTICIPATION / FLEXION',font=font(28,True),anchor='mt',fill=cream)
footer(d,'Etude originale + USGMEN, Koduck / Psyduck forward roll (2021).')
glb('front-stumble',im)
im,d=board('ROLL 1 - BASCULE','Tete rentree, dos arrondi ; la face disparait sous le corps.')
for j,k in enumerate((1,2,3)):
 x=35+j*450;fit(im,panels[k],(x,230,x+420,680))
 d.text((x+210,705),['FLEXION','BASCULE','ENROULEMENT'][j],font=font(27,True),anchor='mt',fill=cream)
footer(d,'USGMEN - Koduck / Psyduck forward roll (2021), vue de face.')
glb('front-roll-1',im)
im,d=board('ROLL 2 - RETOUR','Pattes visibles vers camera, masse compacte avant le contact.')
fit(im,cub_pose('roll'),(25,150,485,790))
fit(im,panels[3],(490,230,925,700))
fit(im,Image.open(BASE/'bear-roll.jpg'),(935,250,1370,690))
for x,t in [(260,'CONSTRUCTION'),(705,'VUE FRONTALE'),(1150,'VOLUME / 3-4')]:d.text((x,810),t,font=font(27,True),anchor='mt',fill=cream)
footer(d,'USGMEN - Psyduck ; Bernadetta Caluzynska - Rolling Bear (2015).')
glb('front-roll-2',im)
im,d=board('STOP + CROWN + SNEEZE','Pause, regard vers camera ; anticipation puis eternuement.')
fit(im,cub_pose('stop'),(40,150,655,815));fit(im,Image.open(BASE/'pikachu-sneeze.jpg'),(680,205,1360,705))
d.text((340,820),'POSE DE REPOS / COURONNE',font=font(26,True),anchor='mt',fill=cream);d.text((1020,742),'EXPRESSION / 3-4 FACE',font=font(26,True),anchor='mt',fill=cream)
footer(d,'Etude originale + Pokemon anime, compte officiel @anipoke_PR (2024).')
glb('front-stop-crown-sneeze',im)

# Copy the actual authored door (2 m leaf, 2.1 m external frame) without rescaling its mesh.
shutil.copy2(ROOT/'public/assets/models/door/door-from-gravity-sketch.glb',OUT/'mrsha-scale-door.glb')
raw=SRC.read_bytes();sha=hashlib.sha256(raw).hexdigest()
with zipfile.ZipFile(SRC) as z:files={n:z.read(n) for n in z.namelist()}
m=json.loads(files['metadata.json']);orig_models=len(m['ModelIndex'])
garden=next(r for r in m['ModelIndex'] if r['FilePath'].endswith('01-full-garden-no-grass.glb'))
centers=[t[0] for t in garden['RawTransforms']];assert len(centers)==6
# Each cluster of blue handwriting, as read from the recovered sketch, has a local board.
# Offsets in compact canvas units: boards face +X (toward the door), and sit beyond labels, not on the animation path.
placements=[
 ('front-run-1',-3.63,2.77,2.38),('front-run-2',-1.91,1.90,1.86),
 ('front-stumble',-.67,1.48,1.57),('front-roll-1',.16,1.30,-1.59),
 ('front-roll-2',.78,1.12,-.16),('front-stop-crown-sneeze',1.22,1.22,3.18)]
layer=len(m['Layers']);m['Layers'].append({'Name':'Front animation refs + scale door','Visible':True})
def widget(name,transforms):
 n=len(transforms);m['ModelIndex'].append({'FilePath':'AR-Garden-Production/'+name+'.glb','PinStates':[True]*n,'Subtrees':[None]*n,'RawTransforms':transforms,'GroupIds':[0]*n,'LayerIds':[layer]*n})
for name,x,y,z in placements:
 widget(name,[[[cx+x,cy+y,cz+z],[0,math.sin(math.pi/4),0,math.cos(math.pi/4)],1.] for cx,cy,cz in centers])
# Open Brush's imported glTF X is mirrored: garden entrance is at +X.
# World door x=-59.5m, z=0; garden source pivot (0.191,-7.997,-0.739).
# Terrain sampled at doorway y=-1.809m. Match exactly the garden's 1:10 transform.
widget('mrsha-scale-door',[[[cx+5.9691,cy+.61883,cz+.07392],[0,0,0,1],.1] for cx,cy,cz in centers])
dest=BASE/'AR-Garden-Mrsha-Garden-Frames.tilt'
with dest.open('wb') as f:
 f.write(raw[:16])
 with zipfile.ZipFile(f,'w',zipfile.ZIP_DEFLATED) as z:
  for n,b in files.items():z.writestr(n,json.dumps(m,indent=2).encode() if n=='metadata.json' else b)
with zipfile.ZipFile(dest) as z:
 assert z.testzip() is None and z.read('data.sketch')==files['data.sketch']
 assert len(json.loads(z.read('metadata.json'))['ModelIndex'])==orig_models+7
assert hashlib.sha256(SRC.read_bytes()).hexdigest()==sha
(BASE/'sources.txt').write_text('Chylk / EiraTheGuardian, Front Wolf Run Cycle WIP (reference permitted with credit): https://www.deviantart.com/chylk/art/Front-Wolf-Run-Cycle-WIP-351271353\nUSGMEN, Psyduck forward roll: https://twiman.net/user/1176038131432218630/1413128174179811330\nBernadetta Caluzynska, Rolling Bear: https://www.behance.net/gallery/30548981/Rolling-Bear\nOfficial Pokemon animation still: https://x.com/anipoke_PR/status/1744989955829768393\nReference use on personal VR workbench only; original artwork remains the property of its creators. Not game assets.\n',encoding='utf-8')
(BASE/'front-refs-manifest.json').write_text(json.dumps({'source_sha256':sha,'strokes_unchanged':struct.unpack_from('<i',files['data.sketch'],16)[0],'stages':placements,'door_original_height_m':2.1,'door_scale':.1,'added_models':7,'added_instances':42,'frame_centers':centers},indent=2))
print(dest,'verified',len(m['ModelIndex']),'model records, 42 new widgets; preserved all original strokes')
