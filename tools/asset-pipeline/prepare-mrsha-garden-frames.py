"""Six full garden reference stages, one separately selectable native Mrsha per frame."""
from pathlib import Path
import math, json, zipfile, struct, hashlib, io
import numpy as np
from PIL import Image,ImageDraw,ImageFont
ROOT=Path(__file__).resolve().parents[2]
BASE=ROOT/'assets/open-brush/pico-backups/2026-12-21-evening'
SRC=BASE/'AR-Garden-Mrsha-6-Poses-Animation-Refs.tilt'
OUT=BASE/'AR-Garden-Mrsha-Garden-Frames.tilt'
with zipfile.ZipFile(SRC) as z:files={n:z.read(n) for n in z.namelist()}
m=json.loads(files['metadata.json']);d=files['data.sketch'];o=20;records=[];points=[]
for i in range(90):
 start=o;brush,*col,size,mask,cp=struct.unpack_from('<i4ffII',d,o);o+=32;ext={}
 for k in range(32):
  if mask&(1<<k):ext[k]=o-start;o+=4
 n=struct.unpack_from('<i',d,o)[0];o+=4;stride=4*(7+cp.bit_count());co=o-start
 pts=[struct.unpack_from('<3f',d,o+j*stride) for j in range(n)];o+=n*stride
 if i<15:records.append((d[start:o],ext,co,stride,pts));points.extend(pts)
assert o==len(d) and len(records)==15
p=np.array(points);lo=p.min(0);hi=p.max(0);anchor=(lo+hi)/2;anchor[1]=lo[1]
# Use real-size relationship: 1 canvas unit = 1 original garden metre.
ratio=1.0/(hi[1]-lo[1])
identity=[[0,0,0],[0,0,0,1],1]
m['Layers']=[{'Name':'Main Canvas','Visible':True,'Transform':identity},{'Name':'Pinned garden frames','Visible':True,'Transform':identity}]
m['SceneTransformInRoomSpace']=[[0,8.5,0],[0,0,0,1],.125]
m['ModelIndex']=[]
manifest=[]
def widget(path,position,scale,yaw=0):
 m['ModelIndex'].append({'FilePath':path,'PinStates':[True],'Subtrees':[None],'RawTransforms':[[list(position),[0,math.sin(yaw/2),0,math.cos(yaw/2)],scale]],'GroupIds':[0],'LayerIds':[1]})
new=[]
for i in range(6):
 x=(i%3)*144; z=85+(i//3)*145
 # Models are stationary; native stroke groups can be selected and moved anywhere.
 widget('AR-Garden-Potier-Calibre/01-full-garden-no-grass.glb',[x,0,z],1)
 widget('AR-Garden-Production/mrsha-frame-%02d.glb'%(i+1),[x,1,z-68],45,math.pi)
 widget('AR-Garden-Production/mrsha-galop.glb',[x-27,3,z-68],48,math.pi)
 widget('AR-Garden-Production/mrsha-culbute.glb',[x+27,3,z-68],48,math.pi)
 # Park poses just outside the front edge at matching scale.
 target=np.array([x+49.,3.,z-66.])
 for raw,ext,co,stride,pts in records:
  raw=bytearray(raw)
  assert 0 in ext and 4 in ext
  assert 2 not in ext
  struct.pack_into('<I',raw,24,struct.unpack_from('<I',raw,24)[0]|4)
  struct.pack_into('<I',raw,ext[4],0)
  sz=struct.unpack_from('<f',raw,20)[0]
  struct.pack_into('<f',raw,20,sz*ratio)
  for j,pt in enumerate(pts):struct.pack_into('<3f',raw,co+j*stride,*((np.array(pt)-anchor)*ratio+target))
  insert=ext[3]
  raw[insert:insert]=struct.pack('<I',i+1)
  new.append(bytes(raw))
 manifest.append({'frame':i+1,'garden_canvas_origin':[x,0,z],'mrsha_parking_canvas':target.tolist(),'group_id':i+1,'model_scale':1,'original_garden_origin_m':[0.19123077392578125,-7.99747896194458,-0.7392158508300781]})
data=d[:16]+struct.pack('<i',len(new))+b''.join(new)
im=Image.new('RGB',(256,256),(24,38,33));dr=ImageDraw.Draw(im);dr.text((18,24),'AR GARDEN',font=ImageFont.truetype('arialbd.ttf',21),fill='white')
for i in range(6):
 x=45+(i%3)*83;y=84+(i//3)*66;dr.ellipse((x-30,y-25,x+30,y+25),fill=(83,132,79));dr.ellipse((x-19,y-7,x-5,y+7),fill=(89,162,183));dr.text((x+4,y-10),str(i+1),fill='white')
dr.text((18,224),'6 GARDEN FRAMES',font=ImageFont.truetype('arialbd.ttf',17),fill='white')
b=io.BytesIO();im.save(b,format='PNG');files['thumbnail.png']=b.getvalue()
with OUT.open('wb') as f:
 f.write(SRC.read_bytes()[:16])
 with zipfile.ZipFile(f,'w',zipfile.ZIP_DEFLATED) as z:
  for n,b in files.items():z.writestr(n,json.dumps(m,indent=2).encode() if n=='metadata.json' else data if n=='data.sketch' else b)
with zipfile.ZipFile(OUT) as z:assert z.testzip() is None and z.read('data.sketch')==data
(BASE/'mrsha-garden-frames-manifest.json').write_text(json.dumps({'frames':manifest,'meter_to_canvas':1,'initial_room_scale':.125,'mrsha_nominal_height_m':1,'pinned':True,'note':'No dome, no procedural grass; original full garden visual reference used for stage layout'},indent=2))
print('verified',OUT,len(new),'strokes',len(m['ModelIndex']),'widgets')
