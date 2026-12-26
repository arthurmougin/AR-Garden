"""Build the dedicated WebXR Gaussian experience, never include the old garden meshes."""
from pathlib import Path
import shutil,subprocess,os
root=Path.cwd();work=root/'.gaussian-work';stage=work/'stage-experience-157';dest=work/'build-experience-157'
stage.mkdir(parents=True,exist_ok=True)
shutil.copytree(root/'src',stage/'src',dirs_exist_ok=True);shutil.copy2(root/'index.html',stage/'index.html')
for rel in ['assets/models/door/door-open-animated.glb','assets/models/door/door-open-animated-ktx2.glb','assets/experience.json','basis/basis_transcoder.js','basis/basis_transcoder.wasm']:
 p=stage/'public'/rel;p.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(root/'public'/rel,p)
shutil.copytree(root/'public/assets/gaussian-experience',stage/'public/assets/gaussian-experience',dirs_exist_ok=True)
env=dict(os.environ,VITE_GAUSSIAN_EXPERIENCE='1')
subprocess.run(['node',str(root/'node_modules/typescript/bin/tsc'),'--noEmit'],cwd=root,check=True)
subprocess.run(['node',str(root/'node_modules/vite/bin/vite.js'),'build',str(stage),'--base','./','--outDir',str(dest),'--emptyOutDir'],cwd=root,env=env,check=True)
assert (dest/'index.html').is_file() and (dest/'assets/gaussian-experience/garden-157k.spz').stat().st_size==3058536
assert not (dest/'assets/models/garden').exists()
print('GAUSSIAN EXPERIENCE BUILT',dest, sum(p.stat().st_size for p in dest.rglob('*') if p.is_file()),flush=True)
