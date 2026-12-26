import fs from 'node:fs/promises';
import path from 'node:path';
import {gunzipSync} from 'node:zlib';
import {transcodeSpz,SplatFileType} from '@sparkjsdev/spark';
const source=path.resolve(process.argv[2]),dst=path.resolve(process.argv[3]||source);
await fs.mkdir(dst,{recursive:true});
const variants=JSON.parse(await fs.readFile(path.join(source,'quality-ply.json'),'utf8'));
const catalogue=[];
for(const {path:ply,...v} of variants){
 const file=path.join(dst,v.id+'.spz');
 console.log('COMPRESS',v.label);
 const result=await transcodeSpz({inputs:[{fileBytes:new Uint8Array(await fs.readFile(ply)),fileType:SplatFileType.PLY,pathOrUrl:ply}],maxSh:3,fractionalBits:12,version:2});
 await fs.writeFile(file+'.tmp',result.fileBytes);
 const h=gunzipSync(result.fileBytes).subarray(0,16);
 if(h.subarray(0,4).toString('ascii')!=='NGSP'||h.readUInt32LE(8)!==v.count||h.readUInt8(12)!==3)throw Error('Invalid SPZ '+v.id);
 await fs.rename(file+'.tmp',file);
 catalogue.push({...v,bytes:result.fileBytes.length,file:path.basename(file)});
 console.log('VALID',v.id,v.count,result.fileBytes.length);
}
await fs.writeFile(path.join(dst,'quality-variants.json'),JSON.stringify(catalogue,null,2));
