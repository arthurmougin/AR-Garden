from pathlib import Path
import shutil,json,struct,hashlib
import numpy as np
ROOT=Path(__file__).resolve().parents[2]
BASE=ROOT/'assets/open-brush/pico-backups/2026-12-22-mrsha-poses'
s=(ROOT/'tools/asset-pipeline/extract-native-painted-assets.py').read_text(encoding='utf-8')
def rep(a,b):
 global s
 assert a in s,a
 s=s.replace(a,b,1)
rep("ROOT=a.ROOT;SRC=a.BASE/'champignons.tilt'","ROOT=a.ROOT;SRC=ROOT/'assets/open-brush/pico-backups/2026-12-22-mrsha-poses/AR-Garden-Mrsha-Garden-Frames.tilt'")
rep("P=a.BASE/'Exports/champignons/glb/champignons.glb'","P=SRC.parent/'glb/AR-Garden-Mrsha-Garden-Frames.glb'")
rep("generated/painted-native';","generated/mrsha-poses';")
start=s.index('groups={');end=s.index('\nlabels=',start)
s=s[:start]+"groups={'mrsha-01':[i for i in range(303,348) if i!=334],'mrsha-02':range(348,394),'mrsha-03':range(394,440)}"+s[end:]
rep(" name=brushes.get(m['BrushIndex'][t['brush']],{}).get('name')"," name='WigglyGraphite' if t['brush']==3 else brushes.get(m['BrushIndex'][t['brush']],{}).get('name')")
rep("palette=[t['color'] for t in s[38:44]]","palette=[]")
a=s.index('def transform(');b=s.index('def write(',a)
s=s[:a]+'''anchors={}
def transform(name,part,points):
 # Native OpenBrush GLB is in metres with reflected X; compact garden has
 # a 0.1 scale. Undo only the per-frame garden placement, not the pose.
 garden=next(r for r in m['ModelIndex'] if r['FilePath'].endswith('01-full-garden-no-grass.glb'))
 center=min((np.array(t[0]) for t in garden['RawTransforms']),key=lambda t:np.linalg.norm((points.mean(0)-t)[[0,2]]))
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
 assert r['triangles']>0 and .3<r['bounds'][1][1]-r['bounds'][0][1]<3.0,(n,r)
 r['anchor']=ns['anchors'][n]
 r['sourceStrokes']=[min(ns['groups'][n]),max(ns['groups'][n])]
manifest={'source':str(ns['P'].relative_to(ROOT)),'sha256':hashlib.sha256(ns['P'].read_bytes()).hexdigest(),'poses':report,'note':'Exact brush geometry, native texture and colors. Strokes 334 and 440 are an isolated dot below terrain and a vertical line outside the character silhouette and excluded from preview only. Original sketch unchanged.'}
(ns['STAGE']/'manifest.json').write_text(json.dumps(manifest,indent=2))
print('POSES',json.dumps(report))
