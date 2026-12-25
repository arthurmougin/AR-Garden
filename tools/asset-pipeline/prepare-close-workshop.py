"""V4: close, image-first reference walls. Reuse v3 geometry and images, never modify prior work."""
from pathlib import Path
import math,json,zipfile,struct,io,shutil,copy,hashlib
from PIL import Image,ImageDraw,ImageFont,ImageOps
ROOT=Path(__file__).resolve().parents[2]
BASE=ROOT/'assets/open-brush'
# Load verified GLB/image-card helpers, without executing the old layout.
helper=ROOT/'tools/asset-pipeline/prepare-potier-workshop.py'
exec(compile(helper.read_text(encoding='utf-8').split("outline('work-ring-small'",1)[0],str(helper),'exec'))
OLD=BASE/'workshop-v3';OUT=BASE/'workshop-v4';MODELS=OUT/'models';IMAGES=OUT/'reference-images'
MODELS.mkdir(parents=True,exist_ok=True);IMAGES.mkdir(parents=True,exist_ok=True)
old_manifest=json.loads((OLD/'workshop-manifest.json').read_text(encoding='utf-8'))
source_records=json.loads((OLD/'image-sources.json').read_text(encoding='utf-8'))
(OUT/'image-sources.json').write_text(json.dumps(source_records,indent=2),encoding='utf-8')
for r in source_records:
 if 'file' in r:shutil.copy2(OLD/'reference-images'/r['file'],IMAGES/r['file'])
def source_photo(key):
 return Image.open(IMAGES/(key+'.jpg')).convert('RGB')
def full_photo(title,key):
 # Image-first, natural aspect ratio bounded to avoid excessively tall panels.
 # No crop for the user's anatomical plates, nor for botanical silhouettes.
 photo=source_photo(key)
 aspect=max(.78,min(1.95,photo.width/photo.height))
 w=1440;h=round(w/aspect);header=round(h*.065)
 image=Image.new('RGB',(w,h),(20,30,25));d=ImageDraw.Draw(image)
 pic=ImageOps.contain(photo,(w,h-header),Image.Resampling.LANCZOS)
 image.paste(pic,((w-pic.width)//2,header+(h-header-pic.height)//2))
 d.text((14,3),title,font=font(min(62,header-5),True),fill=(242,240,222))
 return image
def paired(title,a,b):
 # Maximize the two images, not the label or the empty area.
 w,h=1600,1000;im=Image.new('RGB',(w,h),(20,30,25));d=ImageDraw.Draw(im)
 d.text((16,3),title,font=font(52,True),fill=(242,240,222))
 for x,key,label in [(0,a,'NATURE'),(802,b,'ZELDA')]:
  pic=ImageOps.contain(source_photo(key),(798,886),Image.Resampling.LANCZOS)
  im.paste(pic,(x+(798-pic.width)//2,64+(886-pic.height)//2))
  d.text((x+10,954),label,font=font(34,True),fill=(225,236,215))
 return im
def transform(x,z,theta,u,v):
 return x+u*math.cos(theta)+v*math.sin(theta),z-u*math.sin(theta)+v*math.cos(theta)
layers=[];models=[];stations=[];boards=[]
R=2.22;cz=.52-R;table=.94;stance=.52
def widget(file,layer,x,y,z,scale=1,yaw=0):
 xf=[[10*x,10*y,10*z],[0,math.sin(yaw/2),0,math.cos(yaw/2)],scale]
 models.append({'FilePath':'AR-Garden-Potier-Proche/'+file,'PinStates':[True],'Subtrees':[None],'RawTransforms':[xf],'GroupIds':[0],'LayerIds':[layer]})
 return xf
def board(layer,title,im,maxwidth,maxheight,theta,x,z,u,v,mid_y,keys):
 width=min(maxwidth,maxheight*im.width/im.height);height=width*im.height/im.width
 bx,bz=transform(x,z,theta,u,v)
 vx,vz=transform(x,z,theta,0,-stance)
 yaw=math.atan2(vx-bx,vz-bz)
 filename=card(f'{layer+1:02d}-ref-{len(boards)+1:02d}',im,width)
 xf=widget(filename,layer,bx,mid_y-height/2,bz,1,yaw)
 ref_center_y=table+(.13 if layer==0 else .25)
 corner_dist=max(math.sqrt((bx+s*width/2*math.cos(yaw)-x)**2+(yy-ref_center_y)**2+(bz-s*width/2*math.sin(yaw)-z)**2) for s in (-1,1) for yy in (mid_y-height/2,mid_y+height/2))
 dist=math.hypot(u,v)
 eye_dist=math.sqrt((u)**2+(v+stance)**2+(mid_y-1.62)**2)
 apparent=math.degrees(2*math.atan(width/(2*eye_dist)))
 boards.append({'station':layer,'file':filename,'title':title,'keys':keys,'center_m':[bx,mid_y,bz],'width_m':width,'height_m':height,'local_offset_m':[u,v],'horizontal_distance_m':dist,'farthest_corner_m':corner_dist,'eye_distance_m':eye_dist,'angular_width_deg':apparent,'raw_transform':xf,'yaw_rad':yaw})
 return boards[-1]
for f in (OLD/'models').glob('work-ring-*.glb'):shutil.copy2(f,MODELS/f.name)
refsets={
 1:[('Couronne fleurie','tree-silhouette'),('Floraison ivoire','tree-blossom'),('Masses de feuillage','forest-game')],
 2:[('Chapeau','mushroom-cap'),('Lamelles et pied','mushroom-gills'),('Groupes','mushrooms-photo')],
 3:[('Grandes feuilles','jungle-monstera'),('Fougeres','jungle-fern'),('Canopée','jungle-game-wide')],
 4:[('Turnaround','mrsha-turnaround'),('Tete et museau','mrsha-head'),('Anatomie','mrsha-anatomy'),('Poses','mrsha-pose')],
 5:[('Fleur et tige','flower-daisy'),('Variations','flower-poppy'),('Prairie','meadow-game')],
 6:[('Silhouette','acacia-silhouette'),('Feuilles','acacia-leaf'),('Habitat','dry-photo')],
 7:[('Silhouette','woodland-oak'),('Branches','woodland-canopy'),('Canopée','forest-game')],
 8:[('Feuilles','ivy-leaf'),('Tiges','ivy-wall'),('Sous-bois','forest-photo')]}
for i,old_st in enumerate(old_manifest['stations']):
 theta=2*math.pi*i/9;x=R*math.sin(theta);z=cz+R*math.cos(theta)
 title=old_st['name'];layers.append({'Name':title,'Visible':True})
 widget('work-ring-garden.glb' if i==0 else 'work-ring-small.glb',i,x,table-.007,z,1,theta)
 r=copy.deepcopy(old_st['reference']);target=.86 if i==0 else .50
 if r:
  f=r['file'];shutil.copy2(OLD/'models'/f,MODELS/f);lo,hi=r['bounds_m'];scale=target/max(h-l for l,h in zip(lo,hi));r['raw_transform']=widget(f,i,x,table,z,scale,theta)
 stations.append({'name':title,'center_m':[x,table,z],'yaw_deg':math.degrees(theta),'stance_m':[x-stance*math.sin(theta),0,z-stance*math.cos(theta)],'target_max_dimension_m':target,'reference':r,'task':old_st['task'],'layer':i})
 if i==0:
  regions=[('Prairie','meadow'),('Colline','hill'),('Jungle','jungle'),('Zone seche','dry'),('Mare','pond'),('Foret','forest'),('Champignons','mushrooms')]
  # Two close banks of four, wrapped nearly 180 degrees around the miniature.
  # Lower row behind/beside tabletop, upper row just above subject.
  offsets=[-87,-29,29,87]
  for k,(label,region) in enumerate(regions):
   row=k//4;ang=math.radians(offsets[k%4]);rad=.60 if abs(math.sin(ang))>.9 else .67
   keys=[region+'-photo',region+'-game']
   board(i,label,paired(label,*keys),.66,.44,theta,x,z,rad*math.sin(ang),rad*math.cos(ang),1.00+row*.45,keys)
  ang=math.radians(87);rad=.60 if abs(math.sin(ang))>.9 else .67
  board(i,'Detail herbe',full_photo('Herbe - detail','grass-detail'),.66,.44,theta,x,z,rad*math.sin(ang),rad*math.cos(ang),1.45,['grass-detail'])
 elif i==4:
  # Two columns of landscape sheets, very close to the blank drawing area.
  for k,(label,key) in enumerate(refsets[i]):
   u=-.40 if k%2==0 else .40;v=.49
   board(i,label,full_photo('MRSHA - '+label,key),.73,.46,theta,x,z,u,v,1.06+(k//2)*.49,[key])
 else:
  # A close triptych. Central image raised above the object to avoid occlusion;
  # side images wrap toward the artist at the same height as the subject.
  labels=refsets[i]
  for k,(label,key) in enumerate(labels):
   if k==1:u,v,ym,mw,mh=0,.46,1.46,.78,.62
   else:u,v,ym,mw,mh=(-.53 if k==0 else .53),.24,1.31,.68,.62
   board(i,label,full_photo((title+' - '+label) if k==0 else label,key),mw,mh,theta,x,z,u,v,ym,[key])
# Verify the actual geometry and compare with v3.
def seg(b):
 x,_,z=b['center_m'];w=b['width_m']/2;a=b['yaw_rad']
 dx=w*math.cos(a);dz=-w*math.sin(a)
 return ((x-dx,z-dz),(x+dx,z+dz))
def cross(a,b,c):return (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
def intersects(a,b):
 p,q=seg(a);r,s=seg(b)
 return cross(p,q,r)*cross(p,q,s)<-1e-8 and cross(r,s,p)*cross(r,s,q)<-1e-8
overlaps=[]
for k,a in enumerate(boards):
 for b in boards[k+1:]:
  if abs(a['center_m'][1]-b['center_m'][1])<(a['height_m']+b['height_m'])/2-.005 and intersects(a,b):overlaps.append((a['title'],b['title'],a['station'],b['station']))
print('Board intersections',overlaps,flush=True)
if overlaps:raise RuntimeError('Resolve panel intersections before transfer')
with zipfile.ZipFile(original) as z:
 m=json.loads(z.read('metadata.json'));d=z.read('data.sketch')
assert struct.unpack_from('<4I',d)==(3312887245,5,0,0)
m['BrushIndex']=[];m['SceneTransformInRoomSpace']=[[0,0,0],[0,0,0,1],1];m['ThumbnailCameraTransformInRoomSpace']=[[0,15,0],[0,0,0,1],1];m.pop('Mirror',None);m['Layers']=layers;m['ModelIndex']=models
thumbnail=Image.new('RGB',(256,256),(24,38,33));dr=ImageDraw.Draw(thumbnail);dr.text((18,24),'AR GARDEN',font=font(29,True),fill=(240,232,211));dr.text((18,80),'ATELIER',font=font(35,True),fill=(160,198,150));dr.text((18,124),'PROCHE',font=font(35,True),fill=(160,198,150));dr.text((18,198),'V4 - Grandes images',font=font(19),fill=(240,232,211));buf=io.BytesIO();thumbnail.save(buf,format='PNG')
path=OUT/'AR-Garden-Potier-Proche.tilt'
with path.open('wb') as f:
 f.write(original.read_bytes()[:16])
 with zipfile.ZipFile(f,'w',zipfile.ZIP_DEFLATED) as z:
  z.writestr('metadata.json',json.dumps(m,indent=2));z.writestr('data.sketch',d[:16]+struct.pack('<i',0));z.writestr('thumbnail.png',buf.getvalue())
with zipfile.ZipFile(path) as z:
 assert z.testzip() is None;meta=json.loads(z.read('metadata.json'));assert all(l['Visible'] for l in meta['Layers']) and len(meta['Layers'])==9
 assert all((MODELS/Path(w['FilePath']).name).is_file() for w in meta['ModelIndex'])
from statistics import median
old_width=median(b['width_m'] for b in old_manifest['boards']);new_width=median(b['width_m'] for b in boards)
old_radius=median(b['distance_from_subject_center_m'] for b in old_manifest['boards']);new_radius=median(b['horizontal_distance_m'] for b in boards)
summary={'median_board_width_old_m':old_width,'median_board_width_new_m':new_width,'median_board_radius_old_m':old_radius,'median_board_radius_new_m':new_radius,'median_angular_width_deg':median(b['angular_width_deg'] for b in boards),'max_board_corner_m':max(b['farthest_corner_m'] for b in boards),'panel_intersections':overlaps}
manifest={'layout':'Close, image-first triptychs; garden eight boards on two tiers, Mrsha four large sheets; same compact station circle','table_height_m':table,'station_radius_m':R,'min_station_center_distance_m':2*R*math.sin(math.pi/9),'stations':stations,'boards':boards,'model_widgets':models,'source_images':source_records,'source_garden_sha256':old_manifest['source_garden_sha256'],'comparison':summary}
(OUT/'workshop-manifest.json').write_text(json.dumps(manifest,indent=2),encoding='utf-8')
print(json.dumps(summary,indent=2));print('Boards',len(boards),'GLBs',len(list(MODELS.glob('*.glb'))),'widgets',len(models),'MB',round(sum(p.stat().st_size for p in MODELS.glob('*.glb'))/1e6,2))
print('Sketch',path)
