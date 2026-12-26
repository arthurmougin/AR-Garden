import fs from 'node:fs/promises';
import path from 'node:path';
import {gunzipSync} from 'node:zlib';
import {transcodeSpz,SplatFileType} from '@sparkjsdev/spark';
const work=path.resolve('.gaussian-work');
const state=JSON.parse((await fs.readFile(path.join(work,'intensive-status.json'),'utf8')).replace(/^\uFEFF/,''));
const dst=path.join(work,'mobile-checkpoints');await fs.mkdir(dst,{recursive:true});
const variants=[{id:'full-70k',label:'70k original full scene',count:70160,source:path.resolve('public/gaussian-generated/latest.ply'),envelope:false,steps:4000},...state.results.filter(r=>r.checkpoint).map(r=>({id:r.name,label:r.checkpoint.count.toLocaleString('en-US')+' garden only',count:r.checkpoint.count,source:r.checkpoint.path,envelope:!r.envelopeIncluded,steps:Number(path.basename(r.checkpoint.path).match(/\d+/)[0])}))];
const results=[];
for(const v of variants){
 const file=path.join(dst,v.id+'.spz');
 try{await fs.access(file)}catch{
  console.log('COMPRESS',v.id,v.count,'source bytes',(await fs.stat(v.source)).size);
  const bytes=new Uint8Array(await fs.readFile(v.source));
  const result=await transcodeSpz({inputs:[{fileBytes:bytes,fileType:SplatFileType.PLY,pathOrUrl:v.source}],maxSh:3,fractionalBits:12,version:2});
  await fs.writeFile(file+'.tmp',result.fileBytes);await fs.rename(file+'.tmp',file);
 }
 const compressed=await fs.readFile(file);const h=gunzipSync(compressed).subarray(0,16);
 const count=h.readUInt32LE(8),version=h.readUInt32LE(4);
 if(h.subarray(0,4).toString('ascii')!=='NGSP'||count!==v.count||version!==2)throw new Error('Invalid SPZ '+v.id+' '+h.toString('hex')+' count='+count+' expected='+v.count);
 results.push({id:v.id,label:v.label,count,steps:v.steps,bytes:compressed.length,envelope:v.envelope,file:v.id+'.spz'});
 console.log('VALID',v.id,count,'SPZ',compressed.length,'bytes, SH',h.readUInt8(12));
 await fs.writeFile(path.join(dst,'variants.json'),JSON.stringify(results,null,2));
}
