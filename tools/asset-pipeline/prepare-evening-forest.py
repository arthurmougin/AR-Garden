"""Original 5 forest trunks become authored tree anchors; preserve other biomes."""
from pathlib import Path
import json,struct,shutil,numpy as np
ROOT=Path(__file__).resolve().parents[2]
LAB=ROOT/'experiments/grass-lab'
DEST=LAB/'generated/painted';BACK=LAB/'generated/painted-before-2026-12-21';BACK.mkdir(exist_ok=True)
for n in ('props.glb','placements.json'):
 if not (BACK/n).exists():shutil.copy2(DEST/n,BACK/n)
raw=(ROOT/'assets/history/garden.glb').read_bytes()
g=json.loads(raw[20:20+struct.unpack_from('<I',raw,12)[0]])
def bounds(i):
 p=g['meshes'][g['nodes'][i]['mesh']]['primitives'][0];a=g['accessors'][p['attributes']['POSITION']]
 return np.array(a['min']),np.array(a['max']),a['count']
trunks=[i for i in range(1796,1841) if bounds(i)[2]==124]
assert len(trunks)==5
centers=np.array([((bounds(i)[0]+bounds(i)[1])/2)[[0,2]] for i in trunks])
removed=set(trunks);forest=[]
for i in trunks:
 lo,hi,_=bounds(i);center=(lo+hi)/2
 forest.append({'id':i,'x':float(center[0]),'z':float(center[2]),'bottom':float(lo[1]),'top':float(hi[1]),'width':0.})
for i in range(1796,1841):
 lo,hi,n=bounds(i)
 if n!=384:continue
 mid=(lo+hi)/2;dist=np.linalg.norm(centers-mid[[0,2]],axis=1);k=int(dist.argmin())
 if dist[k]>6.5:continue
 removed.add(i);forest[k]['top']=max(forest[k]['top'],float(hi[1]));forest[k]['width']=max(forest[k]['width'],float(max((hi-lo)[[0,2]])))
s=(ROOT/'tools/asset-pipeline/prepare-painted-props.py').read_text(encoding='utf-8')
s=s.replace(" if kind in ('ground','sky'):continue"," if i in forest_removed:removed['old forest pieces']+=1;continue\n if kind in ('ground','sky'):continue")
s=s.replace("manifest['mushrooms']=anchors","manifest['mushrooms']=anchors\nmanifest['forest']=forest_anchors")
exec(compile(s,'prepare-painted-props.py','exec'),dict(globals(),forest_removed=removed,forest_anchors=forest))
print('forest',forest,'removed',len(removed))
