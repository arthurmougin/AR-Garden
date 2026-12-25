"""Build the AR door experience in isolation, without deploying Grass Lab or work-in-progress assets."""
from pathlib import Path
import subprocess as sp, shutil
root=Path(__file__).resolve().parents[1]
stage=root/'.git'/'ktx2-experience-build'
source=stage/'source'
out=stage/'experience'
if stage.exists():shutil.rmtree(stage)
source.mkdir(parents=True)
(source/'index.html').write_bytes(sp.check_output(['git','show','HEAD:index.html'],cwd=root))
for rel in sp.check_output(['git','ls-tree','-r','--name-only','HEAD','src'],cwd=root,text=True).splitlines():
    dest=source/rel
    dest.parent.mkdir(parents=True,exist_ok=True)
    dest.write_bytes(sp.check_output(['git','show','HEAD:'+rel],cwd=root))
for rel in (
    'assets/models/garden/garden-no-sky-gpu-instanced.glb',
    'assets/models/garden/garden-sky-only.glb',
    'assets/models/door/door-open-animated.glb',
    'assets/models/door/door-open-animated-ktx2.glb',
    'assets/experience.json',
    'basis/basis_transcoder.js',
    'basis/basis_transcoder.wasm'
):
    dest=source/'public'/rel
    dest.parent.mkdir(parents=True,exist_ok=True)
    shutil.copy2(root/'public'/rel,dest)
sp.run(['node',root/'node_modules/vite/bin/vite.js','build',source,'--base','/AR-Garden/experience/','--outDir',out,'--emptyOutDir'],cwd=root,check=True)
expected=['index.html','assets/experience.json','assets/models/door/door-open-animated.glb','assets/models/door/door-open-animated-ktx2.glb','basis/basis_transcoder.js','basis/basis_transcoder.wasm']
for rel in expected:
    path=out/rel
    if not path.exists():raise RuntimeError('Missing release file: '+rel)
print('BUILT',out,'files',sum(1 for p in out.rglob('*') if p.is_file()),'bytes',sum(p.stat().st_size for p in out.rglob('*') if p.is_file()),flush=True)
