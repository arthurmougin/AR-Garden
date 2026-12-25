"""Interim browser geometry for new native strokes, preserving prior native assets.
Replaced by exact Pico GLB export once available."""
from pathlib import Path
import json,shutil,struct,hashlib
import numpy as np
from scipy.spatial import cKDTree
ROOT=Path(__file__).resolve().parents[2]
SRC=ROOT/'assets/open-brush/pico-backups/2026-12-21-evening/AR-Garden-Decors.tilt'
LAB=ROOT/'experiments/grass-lab'
DEST=LAB/'generated/painted'
BACK=LAB/'generated/painted-before-2026-12-21';BACK.mkdir(exist_ok=True)
OUT=LAB/'generated/painted-evening-preview';OUT.mkdir(exist_ok=True)
source=(ROOT/'tools/asset-pipeline/build-painted-preview.py').read_text(encoding='utf-8')
# Reuse brush implementation, no modification of existing source or assets.
src=source[:source.index('for name,ids in groups.items():compile_group')]
src=src.replace("SRC=a.BASE/'champignons.tilt'","SRC=ROOT/'assets/open-brush/pico-backups/2026-12-21-evening/AR-Garden-Decors.tilt'")
src=src.replace("OUT=ROOT/'experiments/grass-lab/generated/painted'","OUT=ROOT/'experiments/grass-lab/generated/painted-evening-preview'")
src=src.replace("color=[*srgb(color[:3]),color[3]]","color=list(color)")
exec(compile(src,'build-painted-preview.py','exec'))
groups={'flower-blue':list(range(131,142)),'forest-1':list(range(143,164)),'forest-2':list(range(164,171)),'forest-3':[171,172],'forest-4':list(range(173,179))}
for name,ids in groups.items():compile_group(name,ids)
# Updated single acacia stroke at the same origin and height as the prior asset.
pts=np.concatenate([s[i]['points'] for i in range(54,69)])
origin=pts[np.argmin(pts[:,1])];height=pts[:,1].max()-origin[1]
t=s[142];p,uv,ix,b=geometry(t);p=(p-origin)/height;p[:,0]*=-1
glb_write(OUT/'acacia-detail.glb',{b['guid']:[(p,uv,ix.reshape(-1,3)[:,[0,2,1]].reshape(-1),list(t['color']))]})
# Recolour the exact tree mesh without remeshing it. Match vertices to
# authored control points in the existing world reference frame.
prior=DEST/'tree.glb'
if not (BACK/'tree.glb').exists():shutil.copy2(prior,BACK/'tree.glb')
raw=bytearray((BACK/'tree.glb').read_bytes());jn=struct.unpack_from('<I',raw,12)[0];g=json.loads(raw[20:20+jn]);off=28+jn
pr=g['meshes'][0]['primitives'][0]
def arr(attr,dims):
 a=g['accessors'][pr['attributes'][attr]];v=g['bufferViews'][a['bufferView']]
 return np.ndarray((a['count'],dims),dtype='<f4',buffer=raw,offset=off+v.get('byteOffset',0)+a.get('byteOffset',0))
v=arr('POSITION',3);c=arr('COLOR_0',4)
coords=np.concatenate([inverse_ref(t['points'],tree_ref,tree_origin) for t in s[:4]])
labels=np.concatenate([np.full(len(t['points']),i) for i,t in enumerate(s[:4])])
_,ii=cKDTree(coords).query(v);mask=c[:,1]>c[:,0]*1.4
for i in range(4):
 sel=mask&(labels[ii]==i); c[sel,:3]=np.round(np.array(s[i]['color'][:3])*255)/255
print('tree recoloured',int(mask.sum()),'vertices')
(OUT/'tree.glb').write_bytes(raw)
for file in OUT.glob('*.glb'):
 dest=DEST/file.name
 if dest.exists() and not (BACK/file.name).exists():shutil.copy2(dest,BACK/file.name)
 shutil.copy2(file,dest)
report={'source':str(SRC.relative_to(ROOT)),'sha256':hashlib.sha256(SRC.read_bytes()).hexdigest(),'method':'Original native control points reconstructed with local brush textures; tree exact geometry recolour; acacia extra stroke only. Awaiting Pico native export.','groups':groups,'acacia-detail':[142],'tree-colours':[s[i]['color'] for i in range(4)]}
(DEST/'evening-source.json').write_text(json.dumps(report,indent=2))
print('Installed',list(groups),'plus tree recolour and acacia detail')
