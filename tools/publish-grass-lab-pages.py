"""Rebuild and publish the Grass Lab to the existing gh-pages branch.
Run: python tools/publish-grass-lab-pages.py
Only the compiled runtime is published. Requires git + authenticated gh CLI.
"""
from pathlib import Path
import shutil,subprocess,sys,tempfile
root=Path(__file__).resolve().parents[1]
def run(*args,cwd=root,check=True):
 return subprocess.run(args,cwd=cwd,check=check)
def value(*args):
 return subprocess.check_output(args,cwd=root,text=True).strip()
run(sys.executable,str(root/'tools'/'build-grass-lab-pages.py'))
out=root/'.git'/'grass-lab-pages-site'/'AR-Garden'
origin=value('git','remote','get-url','origin')
if origin.rstrip('/').removesuffix('.git').lower() not in ['https://github.com/arthurmougin/ar-garden','git@github.com:arthurmougin/ar-garden']:
 raise RuntimeError('Unexpected repository remote; refusing to publish')
with tempfile.TemporaryDirectory(prefix='ar-garden-pages-') as tmp:
 dest=Path(tmp)/'site'
 cred=['git','-c','credential.helper=','-c','credential.helper=!gh auth git-credential']
 run(*cred,'clone','--branch','gh-pages','--single-branch',origin,str(dest))
 run('git','config','user.name',value('git','config','user.name'),cwd=dest)
 run('git','config','user.email',value('git','config','user.email'),cwd=dest)
 # Remove only prior lab outputs, not unrelated additions to the branch.
 for name in ['assets','index.html','grass-lab.html','.nojekyll','THREE-LICENSE.txt','NOTICE.txt']:
  p=dest/name
  if p.is_dir():shutil.rmtree(p)
  elif p.exists():p.unlink()
 for p in out.iterdir():
  if p.is_dir():shutil.copytree(p,dest/p.name)
  else:shutil.copy2(p,dest/p.name)
 run('git','add','--all',cwd=dest)
 if run('git','diff','--cached','--quiet',cwd=dest,check=False).returncode==0:
  print('No changes to publish.')
 else:
  run('git','commit','-m','Update Grass Lab',cwd=dest)
  run(*cred,'push','origin','gh-pages',cwd=dest)
print('GitHub Pages: https://arthurmougin.github.io/AR-Garden/')
