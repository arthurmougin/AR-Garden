import fs from 'node:fs/promises';
import path from 'node:path';
import {gunzipSync} from 'node:zlib';
import {transcodeSpz,SplatFileType} from '@sparkjsdev/spark';
const work=path.resolve('.gaussian-work'),dst=path.join(work,'mobile-checkpoints');
const variants=JSON.parse(await fs.readFile(path.join(work,'optimized-checkpoints','optimized.json'),'utf8'));
const catalogue=JSON.parse(await fs.readFile(path.join(dst,'variants.json'),'utf8')).filter(x=>!x.optimized);
for(const {path:source,...v} of variants){
 const file=path.join(dst,v.id+'.spz');
 console.log('COMPRESS',v.label);
 try{await fs.access(file)}catch{
  const result=await transcodeSpz({inputs:[{fileBytes:new Uint8Array(await fs.readFile(source)),fileType:SplatFileType.PLY,pathOrUrl:source}],maxSh:3,fractionalBits:12,version:2});
  await fs.writeFile(file+'.tmp',result.fileBytes);await fs.rename(file+'.tmp',file);
 }
 const compressed=await fs.readFile(file);const h=gunzipSync(compressed).subarray(0,16);
 if(h.subarray(0,4).toString('ascii')!=='NGSP'||h.readUInt32LE(8)!==v.count||h.readUInt8(12)!==3)throw Error('Invalid SPZ '+v.id);
 catalogue.push({...v,bytes:compressed.length,file:path.basename(file)});
 console.log('VALID',v.id,v.count,compressed.length);
}
await fs.writeFile(path.join(dst,'variants.json'),JSON.stringify(catalogue,null,2));
