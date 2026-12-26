"""Extract a verified index subset of an SPZ v2 checkpoint. Preserve every retained attribute."""
import argparse,base64,gzip,hashlib,json,struct
from pathlib import Path
import numpy as np
p=argparse.ArgumentParser()
p.add_argument('source',type=Path);p.add_argument('directory',type=Path);a=p.parse_args()
raw=gzip.decompress(a.source.read_bytes())
magic,version,n,degree,bits,flags,reserved=struct.unpack_from('<4sIIBBBB',raw)
assert magic==b'NGSP' and version==2 and flags in (0,1)
widths=[9,1,3,3,3,3*((degree+1)**2-1)]
assert len(raw)==16+n*sum(widths)
attrs=[];off=16
for w in widths:
 attrs.append(np.frombuffer(raw,np.uint8,count=n*w,offset=off).reshape(n,w));off+=n*w
sha=hashlib.sha256(raw).hexdigest();catalogue=[]
for path in sorted(a.directory.glob('quality-v2-*-budget-*.json')):
 q=json.loads(path.read_text(encoding='utf-8-sig'));assert q['source_raw_sha256']==sha,path
 keep=np.unpackbits(np.frombuffer(gzip.decompress(base64.b64decode(q['mask'])),np.uint8),bitorder='little')[:n].astype(bool)
 assert keep.sum()==q['count']
 header=bytearray(raw[:16]);struct.pack_into('<I',header,8,q['count'])
 data=bytes(header)+b''.join(x[keep].tobytes() for x in attrs)
 assert hashlib.sha256(data).hexdigest()==q['raw_sha256'],path
 file=q['id']+'.spz';dst=a.directory/file
 with gzip.GzipFile(str(dst),'wb',compresslevel=6,mtime=0) as f:f.write(data)
 assert gzip.decompress(dst.read_bytes())==data
 budget=int(q['id'].rsplit('-',1)[-1])
 label=f'{q["count"]//1000}k revised — visibility optimized ({budget}% footprint target)'
 catalogue.append(dict(id=q['id'],label=label,count=q['count'],sourceCount=n,steps=10000,envelope=True,optimized=True,qualityRevision=2,bytes=dst.stat().st_size,file=file))
 print('EXACT RAW MATCH',q['id'],q['count'],dst.stat().st_size,flush=True)
(a.directory/'quality-variants.json').write_text(json.dumps(catalogue,indent=2),encoding='utf-8')
