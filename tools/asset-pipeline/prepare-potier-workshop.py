"""Compact potter's workshop, generated from the verified v2 references.
All references are pinned. One single TILT, separate physical stations, all visible."""
from pathlib import Path
import math, json, zipfile, struct, io, shutil, copy, hashlib
from PIL import Image,ImageDraw,ImageFont,ImageOps
ROOT=Path(__file__).resolve().parents[2]
BASE=ROOT/'assets/open-brush'
# Import the existing geometry and embedded-texture card helpers without executing v2 layout.
helper=ROOT/'tools/asset-pipeline/prepare-physical-workshop.py'
exec(compile(helper.read_text(encoding='utf-8').split('\npad()\n',1)[0],str(helper),'exec'))
OUT=BASE/'workshop-v3';MODELS=OUT/'models';MODELS.mkdir(parents=True,exist_ok=True)
IMAGES=OUT/'reference-images';old=BASE/'workshop-v2'
previous=BASE/'atelier'
old_manifest=json.loads((old/'workshop-manifest.json').read_text())
source_records=json.loads((OUT/'image-sources.json').read_text())
FONT='C:/Windows/Fonts/arial.ttf';BOLD='C:/Windows/Fonts/arialbd.ttf'
def font(size,bold=False):return ImageFont.truetype(BOLD if bold else FONT,size)
def photo(key):
 return Image.open(IMAGES/(key+'.jpg')).convert('RGB')
def fit(im,w,h):
 # No crop; preserve complete references and the subject silhouette.
 im.thumbnail((w,h),Image.Resampling.LANCZOS)
 return im
def single(title,label,key,detail=''):
 im=Image.new('RGB',(1024,768),(24,38,33));d=ImageDraw.Draw(im)
 d.text((25,19),title,font=font(40,True),fill=(239,235,216))
 d.text((26,67),label,font=font(26),fill=(188,212,182))
 pic=fit(photo(key),974,605);im.paste(pic,((1024-pic.width)//2,110+(605-pic.height)//2))
 if detail:d.text((26,731),detail,font=font(19),fill=(175,197,173))
 return im
def double(title,a,b):
 im=Image.new('RGB',(1200,820),(24,38,33));d=ImageDraw.Draw(im)
 d.text((28,20),title,font=font(49,True),fill=(245,238,211))
 for x,key,label in [(24,a,'NATURE'),(612,b,'ZELDA / STYLE')]:
  pic=fit(photo(key),564,675);im.paste(pic,(x+(564-pic.width)//2,100+(675-pic.height)//2))
  d.text((x,780),label,font=font(24,True),fill=(193,215,187))
 return im
def outline(name,diameter):
 # Flat, subtle ring; no solid slab to block drawing from below.
 v=[];c=[];ix=[];r=diameter/2
 for i in range(64):
  a=2*math.pi*i/64;b=2*math.pi*(i+1)/64;off=len(v)
  v.extend([(math.sin(a)*r,0,math.cos(a)*r),(math.sin(b)*r,0,math.cos(b)*r),(math.sin(b)*(r-.007),0,math.cos(b)*(r-.007)),(math.sin(a)*(r-.007),0,math.cos(a)*(r-.007))])
  c.extend([(103,139,112,255)]*4);ix.extend(off+j for j in [0,1,2,0,2,3])
 geometry(name,v,c,ix,False)
outline('work-ring-small',.66);outline('work-ring-garden',.96)
layers=[];models=[];stations=[];boards=[]
R=2.1;cz=.62-R;table=.94
def widget(file,layer,x,y,z,scale=1,yaw=0):
 xf=[[10*x,10*y,10*z],[0,math.sin(yaw/2),0,math.cos(yaw/2)],scale]
 models.append({'FilePath':'AR-Garden-Potier/'+file,'PinStates':[True],'Subtrees':[None],'RawTransforms':[xf],'GroupIds':[0],'LayerIds':[layer]})
 return xf
def board(layer,title,im,width,theta,x,z,offset,radius,bottom,keys):
 # Each board on an arc behind the subject, oriented at the artist's stance.
 ang=theta+math.radians(offset)
 bx=x+radius*math.sin(ang);bz=z+radius*math.cos(ang)
 viewer_x=x-.59*math.sin(theta);viewer_z=z-.59*math.cos(theta)
 yaw=math.atan2(viewer_x-bx,viewer_z-bz)
 name=f'{layer+1:02d}-board-{len(boards)+1:02d}'
 file=card(name,im,width)
 xf=widget(file,layer,bx,bottom,bz,1,yaw)
 height=width*im.height/im.width
 # 3D distance of all four corners from centre of 0.5 m subject (or miniature garden).
 sy=table+(.12 if layer==0 else .25)
 maxdist=max(math.sqrt((bx+sign*width/2*math.cos(yaw)-x)**2+(yy-sy)**2+(bz-sign*width/2*math.sin(yaw)-z)**2) for sign in (-1,1) for yy in (bottom,bottom+height))
 assert maxdist<1, (title,maxdist)
 boards.append({'station':layer,'file':file,'title':title,'keys':keys,'center_m':[bx,bottom+height/2,bz],'width_m':width,'height_m':height,'angle_deg':offset,'distance_from_subject_center_m':radius,'farthest_corner_m':maxdist,'raw_transform':xf})
 return file
# Reuse v2's complete garden with grass already removed; actual source placement recorded.
garden=copy.deepcopy(old_manifest['stations'][0]['reference'])
shutil.copy2(old/'models'/garden['file'],MODELS/garden['file'])
tasks=[
 ('Herbe - jardin entier',None,.86,'Peindre toute la topographie; zoomer sur chaque region.'),
 ('Arbre central','02-arbre-central.glb',.50,'Floraison ivoire et branches. Aubepine comme inspiration, pas une espece canonique.'),
 ('Champignons','03-champignon.glb',.50,'Pied, chapeau, lamelles et groupes.'),
 ('Jungle','04-jungle.glb',.50,'Grandes feuilles, fougeres et masses tropicales.'),
 ('Mrsha',None,.50,'Volume libre, pose neutre. Planches anatomiques originales.'),
 ('Fleurs','06-fleurs.glb',.50,'Petales, coeur, tige et variations.'),
 ('Acacia','07-acacia.glb',.50,'Silhouette en parasol et feuillage leger.'),
 ('Foret','08-foret.glb',.50,'Silhouette du feuillu et masses du houppier.'),
 ('Lierre','09-lierre.glb',.50,'Feuilles et tiges grimpantes.')]
refsets={
 1:[('Silhouette','Couronne fleurie','tree-silhouette'),('Floraison','Grappes ivoire','tree-blossom'),('Style','Masses simplifiees','forest-game')],
 2:[('Chapeau','Forme et couleur','mushroom-cap'),('Lamelles','Dessous et pied','mushroom-gills'),('Groupe','Tailles et implantation','mushrooms-photo')],
 3:[('Grandes feuilles','Monstera','jungle-monstera'),('Fougeres','Structure des frondes','jungle-fern'),('Style','Canopée tropicale','jungle-game-wide')],
 4:[('Corps','Turnaround','mrsha-turnaround'),('Tete','Museau et oreilles','mrsha-head'),('Anatomie','Pattes et proportions','mrsha-anatomy'),('Poses','Course et gestes','mrsha-pose')],
 5:[('Fleur','Corolle et tige','flower-daisy'),('Variation','Coquelicot et marguerites','flower-poppy'),('Style','Densite dans la prairie','meadow-game')],
 6:[('Silhouette','Port en parasol','acacia-silhouette'),('Feuilles','Folioles et rameaux','acacia-leaf'),('Habitat','Savane seche','dry-photo')],
 7:[('Silhouette','Chene feuillu','woodland-oak'),('Branches','Structure du houppier','woodland-canopy'),('Style','Volumes de canopee','forest-game')],
 8:[('Feuilles','Forme et superposition','ivy-leaf'),('Tige','Accroche et croissance','ivy-wall'),('Habitat','Sous-bois ombrage','forest-photo')]}
for i,(title,filename,target,task) in enumerate(tasks):
 theta=2*math.pi*i/9;x=R*math.sin(theta);z=cz+R*math.cos(theta)
 layers.append({'Name':f'{i+1:02d} {title}','Visible':True})
 ring='work-ring-garden.glb' if i==0 else 'work-ring-small.glb'
 widget(ring,i,x,table-.007,z,1,theta)
 r=None
 if i==0:
  r=garden;lo,hi=r['bounds_m'];scale=target/max(h-l for l,h in zip(lo,hi))
  r['raw_transform']=widget(r['file'],i,x,table,z,scale,theta)
 elif filename:
  r=copy.deepcopy(next(s['reference'] for s in old_manifest['stations'] if s.get('reference',{}).get('file')==filename))
  shutil.copy2(old/'models'/filename,MODELS/filename);lo,hi=r['bounds_m'];scale=target/max(h-l for l,h in zip(lo,hi));r['raw_transform']=widget(filename,i,x,table,z,scale,theta)
 stations.append({'name':f'{i+1:02d} {title}','center_m':[x,table,z],'yaw_deg':math.degrees(theta),'stance_m':[x-.59*math.sin(theta),0,z-.59*math.cos(theta)],'target_max_dimension_m':target,'reference':r,'task':task,'layer':i})
 if i==0:
  # Seven biome boards plus a grass detail board, in two compact arc rows.
  # Each row has an angular footprint of about 110 degrees.
  regions=[('Prairie','meadow'),('Colline','hill'),('Jungle','jungle'),('Zone seche','dry'),('Mare','pond'),('Foret','forest'),('Champignons','mushrooms')]
  for k,(label,region) in enumerate(regions):
   row=k//4;offset=[-57,-19,19,57][k%4]
   keys=[region+'-photo',region+'-game']
   im=double(label,*keys)
   board(i,label,im,.38,theta,x,z,offset,.78 if row==0 else .70,1.04+row*.29,keys)
  board(i,'Detail herbe',single('01 HERBE','Structure des brins','grass-detail'),.38,theta,x,z,57,.70,1.33,['grass-detail'])
 else:
  rs=refsets[i]
  offsets=[-43,0,43] if len(rs)==3 else [-63,-21,21,63]
  for k,(label,detail,key) in enumerate(rs):
   # Main title in first card and a short label in the others; images dominate.
   im=single(f'{i+1:02d} {title.upper()}' if k==0 else label.upper(),detail,key)
   # Mrsha boards wider but still inside the arm-length arc.
   width=.38 if i==4 else .39
   bottom=1.37 if len(rs)==3 and k==1 else 1.13
   board(i,label,im,width,theta,x,z,offsets[k],.68,bottom,[key])
# Preserve original native sketch header and zero paint; all layers are active and separate.
with zipfile.ZipFile(original) as z:
 m=json.loads(z.read('metadata.json'));d=z.read('data.sketch')
assert struct.unpack_from('<4I',d)==(3312887245,5,0,0)
m['BrushIndex']=[];m['SceneTransformInRoomSpace']=[[0,0,0],[0,0,0,1],1];m['ThumbnailCameraTransformInRoomSpace']=[[0,15,0],[0,0,0,1],1]
m.pop('Mirror',None);m['Layers']=layers;m['ModelIndex']=models
thumbnail=Image.new('RGB',(256,256),(24,38,33));draw=ImageDraw.Draw(thumbnail);draw.text((18,24),'AR GARDEN',font=font(29,True),fill=(240,232,211));draw.text((18,83),'ATELIER',font=font(36,True),fill=(160,198,150));draw.text((18,125),'POTIER',font=font(36,True),fill=(160,198,150));draw.text((18,198),'9 postes rapproches',font=font(19),fill=(240,232,211));buf=io.BytesIO();thumbnail.save(buf,format='PNG')
path=OUT/'AR-Garden-Potier.tilt'
with path.open('wb') as f:
 f.write(original.read_bytes()[:16])
 with zipfile.ZipFile(f,'w',zipfile.ZIP_DEFLATED) as z:
  z.writestr('metadata.json',json.dumps(m,indent=2));z.writestr('data.sketch',d[:16]+struct.pack('<i',0));z.writestr('thumbnail.png',buf.getvalue())
with zipfile.ZipFile(path) as z:
 assert z.testzip() is None; meta=json.loads(z.read('metadata.json'));assert len(meta['Layers'])==9 and all(l['Visible'] for l in meta['Layers'])
 assert all((MODELS/Path(x['FilePath']).name).is_file() for x in meta['ModelIndex'])
mindist=min(math.hypot(a['center_m'][0]-b['center_m'][0],a['center_m'][2]-b['center_m'][2]) for i,a in enumerate(stations) for b in stations[i+1:])
manifest={'layout':'Compact ring, all stations simultaneously visible; outward-facing physical workstations, references in rear arcs; scene movement, not physical walking, is sufficient.','table_height_m':table,'station_radius_m':R,'min_station_center_distance_m':mindist,'max_board_corner_distance_m':max(b['farthest_corner_m'] for b in boards),'stations':stations,'boards':boards,'model_widgets':models,'source_images':source_records,'source_garden_sha256':old_manifest['source_garden_sha256'],'notes':['Full garden retained as a tabletop miniature, no old grass or dome. Zoom in to work.','All scene widgets are reference-only and pinned; no brush strokes.','Mrsha has a blank work area with four existing character sheets.','Do not include reference boards or rings in the final game.','The exact Open Brush export transform still needs validation.']}
(OUT/'workshop-manifest.json').write_text(json.dumps(manifest,indent=2),encoding='utf-8')
# Diagram for verification, not a fictional screenshot.
im=Image.new('RGB',(1000,1000),(20,32,28));draw=ImageDraw.Draw(im)
def pt(x,z):return (500+x*132,500-(z-cz)*132)
for st in stations:
 x,y,z=st['center_m'];u,v=pt(x,z);rad=(.48 if st['layer']==0 else .33)*132
 draw.ellipse((u-rad,v-rad,u+rad,v+rad),outline=(111,161,119),fill=(44,67,48),width=3)
 draw.text((u-17,v-17),str(st['layer']+1).zfill(2),font=font(26,True),fill='white')
 sx,_,sz=st['stance_m'];su,sv=pt(sx,sz);draw.ellipse((su-5,sv-5,su+5,sv+5),fill=(240,214,144))
for b in boards:
 x,y,z=b['center_m'];u,v=pt(x,z);draw.ellipse((u-4,v-4,u+4,v+4),fill=(197,218,191))
draw.text((25,25),'AR GARDEN - COMPACT ATELIER',font=font(29,True),fill=(235,237,221))
draw.text((25,65),f'9 workstations | {mindist:.2f} m between neighbours',font=font(20),fill=(175,201,170))
im.save(OUT/'layout-plan.png')
print('Station centres min spacing:',round(mindist,3),'m; max board corner distance:',round(manifest['max_board_corner_distance_m'],3),'m')
print('Boards',len(boards),'models',len(list(MODELS.glob('*.glb'))),'widgets',len(models),'size MB',round(sum(p.stat().st_size for p in MODELS.glob('*.glb'))/1e6,2))
print('Sketch',path)
