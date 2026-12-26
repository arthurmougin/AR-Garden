"""Publish the verified budget candidates and Auto v5 build together, without overwriting unrelated Pages assets."""
import gzip, json, statistics, struct, shutil, subprocess, time
from pathlib import Path
root=Path.cwd();work=root/'.gaussian-work';session=work/'quality-v2-20261226-130603'
bud=session/'budget-candidates';base=session/'candidates';build=work/'build-auto-v5'
recommend={'quality-v2-125k-budget-42':'fast','quality-v2-138k-budget-50':'low','quality-v2-154k-budget-60':'detail'}
def read(p):return json.loads(p.read_text(encoding='utf-8-sig'))
def run(*a,cwd=root):
 print('>',*a,flush=True);subprocess.run(a,cwd=cwd,check=True)
def val(*a,cwd=root):return subprocess.check_output(a,cwd=cwd,text=True).strip()
def verified(folder):
 review=read(folder/'review.json');assert review['status']=='render-verified' and not review['errors']
 rs={r['id']:r for r in review['report']}
 for v in read(folder/'quality-variants.json'):
  f=folder/v['file'];r=rs[v['id']]
  assert f.stat().st_size==v['bytes'] and r['profile']['activeSplats']==v['count'] and r['resolution']['pixelRatio']==3
  with gzip.open(f,'rb') as b:h=b.read(16)
  assert h[:4]==b'NGSP' and struct.unpack_from('<I',h,8)[0]==v['count']
  yield v
assert val('git','branch','--show-current')=='experiment/gaussian-garden'
assert val('git','remote','get-url','origin').rstrip('/').removesuffix('.git').lower()=='https://github.com/arthurmougin/ar-garden'
revised=list(verified(base));fresh=list(verified(bud))
bench=read(bud/'benchmark-budget-native.json');assert not bench['errors']
assert all(r['resolution']['pixelRatio']==3 and not r['errors'] for r in bench['rows'])
def med(id):
 return statistics.median(s['gpuMs'] for r in bench['rows'] if r['id']==id for s in r['samples'])
ref=med('opt-350k-to-180k')
assert med('quality-v2-125k-budget-42')<ref and med('quality-v2-138k-budget-50')<=1.15*ref and med('quality-v2-154k-budget-60')<=1.3*ref
smoke=read(work/'auto-v5-smoke.json');assert smoke['portrait']['cached']['cached'] and smoke['desktop']['cached']['cached']
assert smoke['portrait']['first']['report']['tests'][0]['id']=='quality-v2-138k-budget-50'
assert smoke['desktop']['first']['report']['tests'][0]['id']=='baked'
assert (build/'gaussian-lab.html').is_file()
cred=['git','-c','credential.helper=','-c','credential.helper=!gh auth git-credential','-c','http.version=HTTP/1.1']
run(*cred,'fetch','origin','gh-pages')
dest=work/('pages-budget-'+str(int(time.time())))
run('git','worktree','add','--detach',str(dest),'origin/gh-pages')
try:
 target=dest/'gaussian-intense';g=target/'gaussian-generated';catalogue=read(g/'variants.json')
 # Only copy the new hashed assets and HTML. Leave prior version URLs and unrelated labs intact.
 shutil.copytree(build/'assets',target/'assets',dirs_exist_ok=True)
 shutil.copy2(build/'gaussian-lab.html',target/'gaussian-lab.html')
 for folder,variants in [(base,revised),(bud,fresh)]:
  for v in variants:
   v=dict(v);v.pop('recommended',None)
   if v['id'].startswith('quality-v2-') and v['id'] not in recommend:v['label']=v['label'].replace(' (new candidate)','')
   catalogue=[x for x in catalogue if x['id']!=v['id']]+[v]
   shutil.copy2(folder/v['file'],g/v['file'])
 for v in catalogue:
  v.pop('recommended',None)
  if v['id'] in recommend:v['recommended']=recommend[v['id']]
 (g/'variants.json').write_text(json.dumps(catalogue,indent=2),encoding='utf-8')
 for v in catalogue:assert (g/v['file']).stat().st_size==v['bytes']
 run('git','add','--','gaussian-intense',cwd=dest)
 run('git','diff','--cached','--stat',cwd=dest)
 run('git','commit','-m','Deploy visibility-pruned 125k 138k 154k models and native Auto v5',cwd=dest)
 run(*cred,'push','origin','HEAD:gh-pages',cwd=dest)
 print('PUBLISHED',val('git','rev-parse','HEAD',cwd=dest),flush=True)
except Exception:
 print('RETAINED STAGING WORKTREE',dest,flush=True);raise
else:run('git','worktree','remove','--force',str(dest))
