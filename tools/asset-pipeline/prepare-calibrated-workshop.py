"""V5: correct Open Brush 2.10.0 GLTFast import units and calibrate the potter layout.
The original GLBs remain in metres. Only the Open Brush widget scale is compensated.
Source: 2.10.0 Assets/Scripts/ImportGltfast.cs and Model.cs.
"""
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2]
base=ROOT/'tools/asset-pipeline/prepare-close-workshop.py'
src=base.read_text(encoding='utf-8')
def replace(a,b):
 global src
 assert a in src,a
 src=src.replace(a,b,1)
replace("OUT=BASE/'workshop-v4'","OUT=BASE/'workshop-v5'")
src=src.replace('AR-Garden-Potier-Proche','AR-Garden-Potier-Calibre')
# Open Brush 2.10.0's default GLTFast importer does not multiply the mesh by METERS_TO_UNITS.
# Positions are already in canvas units; the imported mesh needs the same conversion.
replace("xf=[[10*x,10*y,10*z],[0,math.sin(yaw/2),0,math.cos(yaw/2)],scale]","xf=[[10*x,10*y,10*z],[0,math.sin(yaw/2),0,math.cos(yaw/2)],scale*10]")
replace("labels=refsets[i]","labels=[refsets[i][1],refsets[i][0],refsets[i][2]]  # main silhouette/shape at centre")
replace("if k==1:u,v,ym,mw,mh=0,.46,1.46,.78,.62","if k==1:u,v,ym,mw,mh=0,.50,1.46,.78,.62")
# A 50cm marked ruler at each work ring. 5 equal 10cm segments.
replace("for f in (OLD/'models').glob('work-ring-*.glb'):shutil.copy2(f,MODELS/f.name)",'''for f in (OLD/'models').glob('work-ring-*.glb'):shutil.copy2(f,MODELS/f.name)
ruler=Image.new('RGB',(1000,150),(32,47,37));rd=ImageDraw.Draw(ruler)
for k in range(5):
 rd.rectangle((k*200,0,(k+1)*200-1,65),fill=(234,222,184) if k%2==0 else (83,133,98))
for k in range(6):
 x=min(999,k*200);rd.line((x,0,x,75),fill=(19,32,25),width=3)
 txt=str(k*10) if k<5 else '50 cm'
 rd.text((min(max(x-12,5),890),78),txt,font=font(43,True),fill=(247,244,227))
ruler_file=card('scale-50cm',ruler,.50)
# The card is in XY. Rotate it to lie on the XZ working plane, facing upwards.
rpath=MODELS/ruler_file;rb=rpath.read_bytes();jn=struct.unpack_from('<I',rb,12)[0]
rj=json.loads(rb[20:20+jn]);blob=rb[28+jn:]
rj['nodes'][0]['rotation']=[-math.sqrt(.5),0,0,math.sqrt(.5)]
write_glb(rpath,rj,blob)''')
replace("widget('work-ring-garden.glb' if i==0 else 'work-ring-small.glb',i,x,table-.007,z,1,theta)","""widget('work-ring-garden.glb' if i==0 else 'work-ring-small.glb',i,x,table-.007,z,1,theta)
 rx,rz=transform(x,z,theta,0,-(.48 if i==0 else .37))
 widget(ruler_file,i,rx,table+.008,rz,1,theta)""")
replace("'V4 - Grandes images'","'V5 - Echelle calibree'")
replace("'PROCHE'","'CALIBRE'")
replace("'comparison':summary}","'comparison':summary,'unit_calibration':{'canvas_units_per_metre':10,'gltf_import_assumed_units_per_metre':1,'widget_scale_multiplier':10,'ruler_length_m':.50,'ruler_divisions':5,'source':'Open Brush 2.10.0 Assets/Scripts/ImportGltfast.cs; GLTFast default path, no scale factor; ModelWidget applies raw scale. Legacy fallback differs.'}}")
exec(compile(src,str(base),'exec'))
# Strong consistency checks: each ring and panel is converted to the same units as its placement.
for w in models:
 f=Path(w['FilePath']).name
 if f.startswith('work-ring') or f.startswith('scale-') or '-ref-' in f:assert abs(w['RawTransforms'][0][2]-10)<1e-8
assert len([w for w in models if Path(w['FilePath']).name=='scale-50cm.glb'])==9
assert len(boards)==33
print('V5 verified: 9 rulers, 33 boards, all reference and subject widget scales x10. Previous project untouched.')
