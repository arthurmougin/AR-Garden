"""Reproducible, isolated lab build. No reference meshes, splats, or original PBR door in output."""
from pathlib import Path
import shutil,subprocess
root=Path.cwd();dest=root/'.gaussian-work/build-portal-25d'
subprocess.run(['node',str(root/'node_modules/vite/bin/vite.js'),'build',str(root/'experiments/portal-25d'),'--base','./','--outDir',str(dest),'--emptyOutDir'],check=True,cwd=root)
asset=dest/'assets/portal-25d';asset.mkdir(exist_ok=True,parents=True)
base=root/'public/assets/portal-25d'
files=['door-lite.glb','full.ktx2','grassMask.ktx2','metadata.json','near.bin','middle.bin','extras.json','view-left.ktx2','view-right.ktx2','terrain.bin','cards-4.bin','cards-5.bin']+[f'ownership-{i}.ktx2' for i in range(6)]
for name in files:shutil.copy2(base/name,asset/name)
avatar=root/'public/assets/gaussian-experience';shutil.copytree(avatar/'mrsha',asset/'mrsha',dirs_exist_ok=True);shutil.copy2(avatar/'envelope.json',asset/'envelope.json')
shutil.copytree(root/'public/basis',dest/'basis',dirs_exist_ok=True)
assert not list(dest.rglob('*.spz'))
assert (dest/'index.html').is_file()
print('PORTAL BUILD',sum(p.stat().st_size for p in dest.rglob('*') if p.is_file()),'bytes')

