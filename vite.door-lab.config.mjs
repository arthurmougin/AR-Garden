import {defineConfig} from 'vite';
import {execFile} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('.',import.meta.url));
export default defineConfig({server:{host:'127.0.0.1',port:5192,strictPort:true},plugins:[{
 name:'local-door-material-import',
 configureServer(server){
  let pending=null;
  server.middlewares.use('/__door-materials/refresh',(req,res)=>{
   if(req.method!=='POST'||(req.headers.origin && req.headers.origin!=='http://127.0.0.1:5192' && req.headers.origin!=='http://localhost:5192')){res.statusCode=403;res.end();return;}
   if(!pending)pending=new Promise((resolve,reject)=>execFile('python',['tools/door-lab/import-materials.py'],{cwd:root,timeout:180000,maxBuffer:1024*1024},(err,stdout)=>err?reject(err):resolve(stdout))).finally(()=>pending=null);
   pending.then(data=>{res.setHeader('content-type','application/json');res.end(data);},err=>{res.statusCode=500;res.end(String(err.message));});
  });
 }
}]});
