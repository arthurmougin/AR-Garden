"""Restore original forest geometry; brighten only the forest foliage vertex colours."""
from pathlib import Path
import shutil,json,hashlib
ROOT=Path(__file__).resolve().parents[2]
LAB=ROOT/'experiments/grass-lab'
DEST=LAB/'generated/painted';BACK=LAB/'generated/painted-before-forest-restore';BACK.mkdir(exist_ok=True)
for path in [DEST/'props.glb',DEST/'placements.json',LAB/'painted.js']:
 if not (BACK/path.name).exists():shutil.copy2(path,BACK/path.name)
s=(ROOT/'tools/asset-pipeline/prepare-painted-props.py').read_text(encoding='utf-8')
# Inject into the existing generated prop merger, keyed by source node index,
# leaving memorial, original trunks, terrain and all other colours untouched.
old="src=(LAB/'prepare.py').read_text(encoding='utf-8')"
new=old+"\nsrc=src.replace('            col.extend((232,218,170,255) if c==(255,146,200,255) else c)', '            if 1796<=i<=1840 and c[1]>c[0] and c[1]>c[2]: c=tuple(min(255,round(v*1.65+b)) for v,b in zip(c[:3],(12,30,9)))+(c[3],)\\n            col.extend((232,218,170,255) if c==(255,146,200,255) else c)')"
assert old in s
s=s.replace(old,new,1)
exec(compile(s,'prepare-painted-props.py','exec'),dict(globals()))
# Runtime removes authored replacements from the load list and scatter,
# while preserving their extracted GLBs for future experimentation.
p=LAB/'painted.js'
s=(BACK/'painted.js').read_text(encoding='utf-8')
s=s.replace(",'forest-1','forest-2','forest-3','forest-4'","")
a=s.index(' // Replace the original forest tree clusters')
b=s.index(' // Restore precisely the old 321',a)
s=s[:a]+" // Legacy forest geometry is included in painted props, with corrected foliage colours.\n numbers.forest=5;\n"+s[b:]
p.write_text(s,encoding='utf-8')
assert 'forestBatches' not in s
# preserve a source record for the local art choice
(DEST/'forest-restore.json').write_text(json.dumps({'source':'assets/history/garden.glb','source_nodes':[1796,1840],'foliage_colour_transform':'RGB = 1.65 * original + (12,30,9), green-dominant vertices only','forest_shape':'original','authored_variants_retained':True,'fireflies':'pending user artwork'},indent=2))
print('restored forest; no authored forest mesh loaded')
