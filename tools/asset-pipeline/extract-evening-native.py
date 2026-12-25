"""Use the complete 21 December Pico export to replace temporary geometry.
Unchanged existing assets stay byte-identical. No edits to user sketches."""
from pathlib import Path
import json,hashlib,shutil,struct
ROOT=Path(__file__).resolve().parents[2]
BASE=ROOT/'assets/open-brush/pico-backups/2026-12-21-evening'
P=BASE/'Exports/AR-Garden-Decors/glb/AR-Garden-Decors.glb'
assert hashlib.sha256(P.read_bytes()).hexdigest()=='8a4cf4a0ec4be38a4d3852f5346543a1b25e63196083d3e12117d07b97652f74'
s=(ROOT/'tools/asset-pipeline/extract-native-painted-assets.py').read_text(encoding='utf-8')
def rep(old,new):
 global s
 assert old in s,old
 s=s.replace(old,new,1)
rep("ROOT=a.ROOT;SRC=a.BASE/'champignons.tilt'","ROOT=a.ROOT;SRC=ROOT/'assets/open-brush/pico-backups/2026-12-21-evening/AR-Garden-Decors.tilt'")
rep("P=a.BASE/'Exports/champignons/glb/champignons.glb'","P=SRC.parent/'Exports/AR-Garden-Decors/glb/AR-Garden-Decors.glb'")
rep("generated/painted-native';","generated/painted-native-evening';")
rep("print('SOURCE',P.name,'full bytes',expected,'received',len(raw),'complete',complete,flush=True)","assert complete; print('SOURCE',P.name,'full bytes',expected,'received',len(raw),'complete',complete,flush=True)")
start=s.index('groups={');end=s.index('\nlabels=',start)
s=s[:start]+"groups={'tree':range(8),'flower-blue':range(131,142),'forest-1':range(143,164),'forest-2':range(164,171),'forest-3':[171,172],'forest-4':range(173,179),'acacia-detail':[142]}"+s[end:]
rep("palette=[t['color'] for t in s[38:44]]","palette=[t['color'] for t in s[23:29]]")
rep("  else:origin=points[np.argmin(points[:,1])]","  elif name=='acacia-detail':\n   points=np.concatenate([s[i]['points'] for i in range(54,69)]);origin=points[np.argmin(points[:,1])]\n  else:origin=points[np.argmin(points[:,1])]")
# Stage outputs before install; validate in wrapper.
s=s[:s.index('# Keep backup of procedural conversion')]
ns={'__file__':str(ROOT/'tools/asset-pipeline/extract-native-painted-assets.py')}
exec(compile(s,'extract-native-painted-assets.py','exec'),ns)
report=ns['report'];stage=ns['STAGE'];dest=ns['DEST']
expected=set(ns['groups'])
assert set(report)==expected
for name,r in report.items():
 assert r['triangles']>0 and r['vertices']>0
 p=stage/(name+'.glb');b=p.read_bytes()
 assert struct.unpack_from('<III',b)==(0x46546c67,2,len(b))
 assert all(abs(n)<150 for bb in r['bounds'] for n in bb)
# Validate expected normalized dimensions and native tree footprint.
for n in expected-{'tree','acacia-detail'}:
 lo,hi=report[n]['bounds'];assert .5<hi[1]-lo[1]<2.0,(n,lo,hi)
lo,hi=report['tree']['bounds'];assert 38<lo[0]<50 and 49<hi[0]<65,(lo,hi)
backup=dest.parent/'painted-evening-before-native';backup.mkdir(exist_ok=True)
for n in expected:
 p=dest/(n+'.glb')
 if p.exists() and not (backup/p.name).exists():shutil.copy2(p,backup/p.name)
 shutil.copy2(stage/p.name,p)
summary={'method':'Native Pico GLB triangle extraction with original brush textures; grouped by nearest stroke of matching brush.','source':str(P.relative_to(ROOT)),'source_bytes':P.stat().st_size,'source_sha256':hashlib.sha256(P.read_bytes()).hexdigest(),'full_source_transfer':True,'groups':report}
(dest/'evening-source.json').write_text(json.dumps(summary,indent=2))
print('INSTALLED',len(expected),'native assets',flush=True)
