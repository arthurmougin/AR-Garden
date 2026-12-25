from pathlib import Path
import json,hashlib
import numpy as np
ROOT=Path(__file__).resolve().parents[2]
s=(ROOT/'tools/asset-pipeline/extract-native-painted-assets.py').read_text(encoding='utf-8')
def rep(a,b):
 global s
 assert a in s,a
 s=s.replace(a,b,1)
rep("ROOT=a.ROOT;SRC=a.BASE/'champignons.tilt'","ROOT=a.ROOT;SRC=ROOT/'assets/open-brush/pico-backups/2026-12-23-three-variants/AR-Garden-Mrsha-Garden-Frames.tilt'")
rep("P=a.BASE/'Exports/champignons/glb/champignons.glb'","P=SRC.parent/'glb/AR-Garden-Mrsha-Garden-Frames.glb'")
rep("generated/painted-native';","generated/mrsha-variants-dec23';")
def rng(a,b):return list(range(a,b+1))
variants={
 'line':[rng(339,354)+[511], [i for i in rng(444,459) if i!=452]+[510],rng(513,516)+[531,532],rng(2115,2126),rng(1586,1609),rng(1666,1689)],
 'matched':[[i for i in rng(322,338) if i!=329]+rng(375,391),rng(460,474)+rng(492,508),rng(517,520)+rng(527,530)+[533,534,537,538],rng(2127,2140),rng(1610,1630)+rng(1632,1640),rng(1690,1724)],
 'loose':[rng(355,374)+[512],rng(475,491)+[509],rng(521,526)+[535,536],rng(2141,2154),[1631]+rng(1641,1665),rng(1725,1750)]
}
groups={f'{v}-{i+1:02}':ids for v,rows in variants.items() for i,ids in enumerate(rows)}
start=s.index('groups={');end=s.index('\nlabels=',start);s=s[:start]+'groups='+repr(groups)+s[end:]
rep("palette=[t['color'] for t in s[38:44]]","palette=[]")
a=s.index('def transform(');b=s.index('def write(',a)
s=s[:a]+'''anchors={}
routes=json.loads((ROOT/'experiments/grass-lab/generated/mrsha-poses/routes.json').read_text())
ground=routes['ground']+[routes['ground'][-1]]
garden=next(r for r in m['ModelIndex'] if 'garden-reference' in r['FilePath'])
centers=sorted([np.array(t[0]) for t in garden['RawTransforms']],key=lambda p:(p[2]>15,p[0]))
origin=np.array([.19123077392578125,-7.99747896194458,-.7392158508300781])
def to_world(points,i):
 return (points-centers[i])*[-10,10,10]+origin
def outline_center(name,i):
 pts=np.concatenate([s[j]['points'] for j in groups[name] if s[j]['brush']==0])
 w=to_world(pts,i)
 return (w.min(0)+w.max(0))/2
def transform(name,part,points):
 i=int(name[-2:])-1
 p=to_world(part['pos']*[-10,10,10],i)
 delta=outline_center('line-'+name[-2:],i)-outline_center(name,i)
 anchor=np.array(ground[i])
 part['pos']=p+delta-anchor
 anchors[name]=delta.tolist()
'''+s[b:]
s=s[:s.index('# Keep backup of procedural conversion')]
ns={'__file__':str(ROOT/'tools/asset-pipeline/extract-native-painted-assets.py')}
exec(compile(s,'extract-native-painted-assets.py','exec'),ns)
assert ns['complete']
report=ns['report']
for n,r in report.items():
 assert r['triangles']>0 and .3<r['bounds'][1][1]-r['bounds'][0][1]<4.0,(n,r)
 assert max(abs(x) for b in r['bounds'] for x in b)<5,(n,r)
 r['alignment']=ns['anchors'][n]
 r['sourceStrokes']=groups[n]
manifest={'source':str(ns['P'].relative_to(ROOT)),'sha256':hashlib.sha256(ns['P'].read_bytes()).hexdigest(),'poses':report,'variants':{v:[f'{v}-{i+1:02}' for i in range(6)] for v in variants},'note':'Six authored frames of each drawing variant. The line art preserves exact authored placement; variants translated to align outline bounding-box centers. Flying studies excluded. No generated frames.'}
(ns['STAGE']/'manifest.json').write_text(json.dumps(manifest,indent=2))
routes=ns['routes'];routes['meadow']=ns['ground'];routes['original']=routes['original']+[routes['original'][-1]]
(ns['STAGE']/'routes.json').write_text(json.dumps(routes,indent=2))
print('DONE',len(report),'variants / poses')
