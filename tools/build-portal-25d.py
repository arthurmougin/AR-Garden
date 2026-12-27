"""Reproducible, isolated lab build. No reference meshes, splats, or original PBR door in output."""
from pathlib import Path
import shutil,subprocess
root=Path.cwd();dest=root/'.gaussian-work/build-portal-25d'
subprocess.run(['node',str(root/'node_modules/vite/bin/vite.js'),'build',str(root/'experiments/portal-25d'),'--base','./','--outDir',str(dest),'--emptyOutDir'],check=True,cwd=root)
asset=dest/'assets/portal-25d';asset.mkdir(exist_ok=True,parents=True)
base=root/'public/assets/portal-25d'
files=['door-lite.glb','full-hq.ktx2','ground-hq.ktx2','grassMask.ktx2','metadata.json','near.bin','middle.bin','extras.json','extras-hq.json','view-left-hq.ktx2','view-right-hq.ktx2','ground-near-hq.bin','threshold-hq.bin','ground-occlusion-hq.bin','cards-hq-4.bin','cards-hq-5.bin','ownership-hq-4.ktx2','ownership-hq-5.ktx2','flower-relief.bin','flower-relief.ktx2','flower-relief.json','hybrid.json','hybrid-terrain.bin','hybrid-dome.bin','hybrid-objects.bin','hybrid-grass.bin','hybrid-foundation.ktx2','hybrid-appearance.ktx2','hybrid-final-flower-relief.bin','hybrid-final-flower-relief.ktx2','hybrid-final-flower-relief.json','hybrid-final-grass-mask.ktx2']
# Reassemble compact, full-resolution KTX2 assets, validating their exact bytes.
import hashlib,json
layout=json.loads((base/'mobile-texture-parts/manifest.json').read_text())
hybrid_layout=json.loads((base/'hybrid-texture-parts/manifest.json').read_text())
for name in files:
 if name in hybrid_layout:
  entry=hybrid_layout[name];data=b''.join((base/'hybrid-texture-parts'/part).read_bytes() for part in entry['parts'])
  assert len(data)==entry['bytes'] and hashlib.sha256(data).hexdigest()==entry['sha256'],name
  (asset/name).write_bytes(data)
 elif name in layout:
  entry=layout[name];data=b''.join((base/'mobile-texture-parts'/part).read_bytes() for part in entry['parts'])
  assert len(data)==entry['bytes'] and hashlib.sha256(data).hexdigest()==entry['sha256'],name
  (asset/name).write_bytes(data)
 else:shutil.copy2(base/name,asset/name)
avatar=root/'public/assets/gaussian-experience';shutil.copytree(avatar/'mrsha',asset/'mrsha',dirs_exist_ok=True);shutil.copy2(avatar/'envelope.json',asset/'envelope.json')
shutil.copytree(root/'public/basis',dest/'basis',dirs_exist_ok=True)
assert not list(dest.rglob('*.spz'))
assert (dest/'index.html').is_file()
shutil.copy2(root/'docs/assets/portal-hq-comparison.jpg',dest/'quality-comparison.jpg')
print('PORTAL BUILD',sum(p.stat().st_size for p in dest.rglob('*') if p.is_file()),'bytes')

