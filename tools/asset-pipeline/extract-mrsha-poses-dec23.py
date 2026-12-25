from pathlib import Path
import shutil,json,struct,hashlib
import numpy as np
ROOT=Path(__file__).resolve().parents[2]
BASE=ROOT/'assets/open-brush/pico-backups/2026-12-23-five-poses'
s=(ROOT/'tools/asset-pipeline/extract-native-painted-assets.py').read_text(encoding='utf-8')
def rep(a,b):
 global s
 assert a in s,a
 s=s.replace(a,b,1)
rep("ROOT=a.ROOT;SRC=a.BASE/'champignons.tilt'","ROOT=a.ROOT;SRC=ROOT/'assets/open-brush/pico-backups/2026-12-23-five-poses/AR-Garden-Mrsha-Garden-Frames.tilt'")
rep("P=a.BASE/'Exports/champignons/glb/champignons.glb'","P=SRC.parent/'glb/AR-Garden-Mrsha-Garden-Frames.glb'")
rep("generated/painted-native';","generated/mrsha-poses-dec23';")
start=s.index('groups={');end=s.index('\nlabels=',start)
s=s[:start]+"groups={'mrsha-01':list(range(305,318)),'mrsha-02':list(range(318,333))+[381,382],'mrsha-03':list(range(333,381)),'mrsha-04':list(range(383,402)),'mrsha-05':list(range(419,468))}"+s[end:]
rep("palette=[t['color'] for t in s[38:44]]","palette=[]")
a=s.index('def transform(');b=s.index('def write(',a)
s=s[:a]+'''anchors={}
def transform(name,part,points):
 garden=next(r for r in m['ModelIndex'] if 'garden-reference' in r['FilePath'])
 centers=sorted([np.array(t[0]) for t in garden['RawTransforms']],key=lambda p:(p[2]>15,p[0]))
 center=centers[int(name[-2:])-1]
 origin=np.array([.19123077392578125,-7.99747896194458,-.7392158508300781])
 p=(part['pos']*[-10,10,10]-center)/.1*[-1,1,1]+origin
 anchor=(points.mean(0)-center)/.1*[-1,1,1]+origin
 anchor[1]=(points[:,1].min()-center[1])/.1+origin[1]
 anchors[name]=anchor.tolist()
 part['pos']=p-anchor
'''+s[b:]
s=s[:s.index('# Keep backup of procedural conversion')]
ns={'__file__':str(ROOT/'tools/asset-pipeline/extract-native-painted-assets.py')}
exec(compile(s,'extract-native-painted-assets.py','exec'),ns)
assert ns['complete']
report=ns['report']
for n,r in report.items():
 assert r['triangles']>0 and .3<r['bounds'][1][1]-r['bounds'][0][1]<6.0,(n,r)
 r['anchor']=ns['anchors'][n]
 r['sourceStrokes']=ns['groups'][n]
manifest={'source':str(ns['P'].relative_to(ROOT)),'sha256':hashlib.sha256(ns['P'].read_bytes()).hexdigest(),'poses':report,'note':'Five authored poses only. All native marker materials, colors and geometry retained. Independent oversized studies, reference boards, old pacing, and parked copies excluded. Terrain and authored positions unchanged.'}
(ns['STAGE']/'manifest.json').write_text(json.dumps(manifest,indent=2))
print('POSES',json.dumps(report))
