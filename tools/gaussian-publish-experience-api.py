"""Publish the static Gaussian WebXR preview without replacing the existing Pages tree.
Use authenticated GitHub REST API, reusing existing repository blob IDs. Never force a ref.
"""
import base64,hashlib,json,subprocess,time
from pathlib import Path
root=Path.cwd();work=root/'.gaussian-work';build=work/'build-experience-157';repo='repos/arthurmougin/AR-Garden'
cache=work/'experience-api-blobs.json'
known=json.loads(cache.read_text()) if cache.exists() else {}
def api(method,path,data=None,retries=3,timeout=240):
 args=['gh','api','--method',method,repo+'/'+path]
 if data is not None:
  f=work/'experience-api-request.json';f.write_text(json.dumps(data,separators=(',',':')),encoding='utf-8');args+=['--input',str(f)]
 last=None
 for i in range(retries):
  try:
   p=subprocess.run(args,cwd=root,capture_output=True,text=True,encoding='utf-8',timeout=timeout)
   if p.returncode==0:return json.loads(p.stdout) if p.stdout.strip() else {}
   last=p.stderr.strip()[-600:];print('API retry',method,path,i+1,last,flush=True)
  except subprocess.TimeoutExpired:last='timeout';print('API timeout',method,path,i+1,flush=True)
  if i+1<retries:time.sleep(3*(i+1))
 raise RuntimeError(f'{method} {path}: {last}')
def gitsha(b):return hashlib.sha1(f'blob {len(b)}\0'.encode()+b).hexdigest()
def head():return api('GET','git/ref/heads/gh-pages')['object']['sha']
def tree(sha):return api('GET','git/commits/'+sha)['tree']['sha']
base=head();t=tree(base);items=api('GET','git/trees/'+t+'?recursive=1')['tree'];existing={x['sha'] for x in items if x['type']=='blob'}
assert (build/'index.html').is_file()
entries=[];files=sorted((p for p in build.rglob('*') if p.is_file()),key=lambda p:p.stat().st_size)
for p in files:
 relative='experience-157/'+p.relative_to(build).as_posix()
 b=p.read_bytes();sha=gitsha(b)
 if sha not in existing and known.get(sha)!=len(b):
  print('UPLOAD',relative,len(b),flush=True)
  r=api('POST','git/blobs',{'content':base64.b64encode(b).decode(),'encoding':'base64'})
  assert r['sha']==sha,(r['sha'],sha)
  known[sha]=len(b);cache.write_text(json.dumps(known),encoding='utf-8')
  print('UPLOADED',sha,flush=True)
 else: print('REUSE',relative,len(b),flush=True)
 entries.append({'path':relative,'mode':'100644','type':'blob','sha':sha})
print('ALL BLOBS VERIFIED',len(entries),flush=True)
# Re-read the latest branch before composing; preserve any concurrent unrelated Pages changes.
base=head();t=tree(base)
newtree=api('POST','git/trees',{'base_tree':t,'tree':entries})['sha']
commit=api('POST','git/commits',{'message':'Deploy 157k Gaussian WebXR experience preview','tree':newtree,'parents':[base]})['sha']
print('CREATED',commit,flush=True)
r=api('PATCH','git/refs/heads/gh-pages',{'sha':commit,'force':False},retries=1)
assert r['object']['sha']==commit
print('PUBLISHED',commit,flush=True)
