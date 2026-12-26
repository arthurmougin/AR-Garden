"""Publish only successfully loaded candidate checkpoints; never replace the validated 180k."""
from pathlib import Path
import argparse,shutil,subprocess,json,time,gzip,struct
p=argparse.ArgumentParser();p.add_argument('candidates',type=Path);a=p.parse_args()
root=Path.cwd();work=root/'.gaussian-work';candidates=a.candidates.resolve()
review=json.loads((candidates/'review.json').read_text())
assert review['status']=='render-verified' and not review['errors']
variants=json.loads((candidates/'quality-variants.json').read_text())
rendered={x['id']:x for x in review['report']}
for v in variants:
 assert rendered[v['id']]['profile']['activeSplats']==v['count']
 assert rendered[v['id']]['resolution']['pixelRatio']==3
 f=candidates/v['file'];assert f.stat().st_size==v['bytes']
 with gzip.open(f,'rb') as raw:h=raw.read(16)
 assert h[:4]==b'NGSP' and struct.unpack_from('<I',h,8)[0]==v['count']
def run(*a,cwd=root):
 print('>',*a,flush=True);subprocess.run(a,cwd=cwd,check=True)
def val(*a,cwd=root):return subprocess.check_output(a,cwd=cwd,text=True).strip()
cred=['git','-c','credential.helper=','-c','credential.helper=!gh auth git-credential','-c','http.version=HTTP/1.1']
run(*cred,'fetch','origin','gh-pages')
dest=work/('pages-quality-candidates-'+str(int(time.time())))
run('git','worktree','add','--detach',str(dest),'origin/gh-pages')
target=dest/'gaussian-intense'/'gaussian-generated'
try:
 catalogue=json.loads((target/'variants.json').read_text())
 for v in variants:
  # Candidates are manual comparison options until the actual art is approved.
  v=dict(v);v.pop('recommended',None);v['label']+=' (new candidate)'
  catalogue=[x for x in catalogue if x['id']!=v['id']]+[v]
  shutil.copy2(candidates/v['file'],target/v['file'])
  (target/'variants.json').write_text(json.dumps(catalogue,indent=2))
  run('git','add','--','gaussian-intense/gaussian-generated',cwd=dest)
  if not val('git','diff','--cached','--name-only',cwd=dest):continue
  run('git','commit','-m','Publish revised Garden training candidate: '+v['id'],cwd=dest)
  for attempt in range(3):
   try:run(*cred,'push','origin','HEAD:gh-pages',cwd=dest);break
   except subprocess.CalledProcessError:
    if attempt==2:raise
    time.sleep(15)
  print('PUBLISHED',v['id'],val('git','rev-parse','HEAD',cwd=dest),flush=True)
 print('ALL CANDIDATES PUBLISHED',val('git','rev-parse','HEAD',cwd=dest),flush=True)
except Exception:
 print('RETAINED STAGING WORKTREE',dest,flush=True);raise
else:run('git','worktree','remove','--force',str(dest))
