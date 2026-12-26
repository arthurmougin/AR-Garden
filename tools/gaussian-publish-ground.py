"""Publish the verified doorway variants as opt-in lab candidates; preserve Auto and existing checkpoints."""
import gzip,json,struct,shutil,subprocess,time
from pathlib import Path
root=Path.cwd();work=root/'.gaussian-work';folder=work/'ground-v3';build=work/'build-ground-v3'
def read(p):return json.loads(p.read_text(encoding='utf-8-sig'))
def run(*a,cwd=root):
 print('>',*a,flush=True);subprocess.run(a,cwd=cwd,check=True)
def val(*a,cwd=root):return subprocess.check_output(a,cwd=cwd,text=True).strip()
fresh=read(folder/'quality-variants.json')
review=read(folder/'native-ground-review.json')
assert not review['errors']
rs={r['id']:r for r in review['report']}
for v in fresh:
 f=folder/v['file'];r=rs[v['id']]
 assert f.stat().st_size==v['bytes'] and r['profile']['activeSplats']==v['count'] and r['resolution']['pixelRatio']==3 and not r['errors'] and not r['generatorError']
 if v.get('proceduralNear'):assert 0<r['profile']['nearPatch']['instances']<25000
 with gzip.open(f,'rb') as b:h=b.read(16)
 assert h[:4]==b'NGSP' and struct.unpack_from('<I',h,8)[0]==v['count']
assert val('git','branch','--show-current')=='experiment/gaussian-garden'
assert val('git','remote','get-url','origin').rstrip('/').removesuffix('.git').lower()=='https://github.com/arthurmougin/ar-garden'
cred=['git','-c','credential.helper=','-c','credential.helper=!gh auth git-credential','-c','http.version=HTTP/1.1']
run(*cred,'fetch','origin','gh-pages')
dest=work/('pages-ground-'+str(int(time.time())))
run('git','worktree','add','--detach',str(dest),'origin/gh-pages')
try:
 target=dest/'gaussian-intense';g=target/'gaussian-generated';catalogue=read(g/'variants.json')
 shutil.copytree(build/'assets',target/'assets',dirs_exist_ok=True);shutil.copy2(build/'gaussian-lab.html',target/'gaussian-lab.html')
 for v in fresh:
  catalogue=[x for x in catalogue if x['id']!=v['id']]+[v]
  shutil.copy2(folder/v['file'],g/v['file'])
 (g/'variants.json').write_text(json.dumps(catalogue,indent=2),encoding='utf-8')
 for v in catalogue:assert (g/v['file']).stat().st_size==v['bytes']
 run('git','add','--','gaussian-intense',cwd=dest)
 run('git','diff','--cached','--stat',cwd=dest)
 run('git','commit','-m','Deploy restored doorway ground and opt-in dynamic grass patches',cwd=dest)
 run(*cred,'push','origin','HEAD:gh-pages',cwd=dest)
 print('PUBLISHED',val('git','rev-parse','HEAD',cwd=dest),flush=True)
except Exception:
 print('RETAINED STAGING WORKTREE',dest,flush=True);raise
else:run('git','worktree','remove','--force',str(dest))
