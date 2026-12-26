import { chromium } from 'playwright';
import fs from 'node:fs/promises';
import path from 'node:path';
import {spawn} from 'node:child_process';
const root=process.cwd(),target=path.join(root,'public','assets','portal-25d'),port=5217;
await fs.mkdir(target,{recursive:true});
const server=spawn(process.execPath,[path.join(root,'node_modules/vite/bin/vite.js'),'--config','tools/gaussian-capture.vite.config.mjs','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:root,stdio:'inherit',windowsHide:true});
let browser;
try{
 for(let i=0;i<60;i++){try{if((await fetch('http://127.0.0.1:'+port+'/gaussian-lab.html')).ok)break;}catch{}await new Promise(r=>setTimeout(r,500));}
 browser=await chromium.launch({headless:true,args:['--enable-webgl','--ignore-gpu-blocklist','--use-angle=d3d11']});
 const p=await browser.newPage({viewport:{width:720,height:900},deviceScaleFactor:1});
 p.on('pageerror',e=>console.log('PAGE',e.message));p.on('console',m=>{if(m.type()==='error'||m.text().includes('PORTAL'))console.log(m.text().slice(0,600));});
 await p.goto('http://127.0.0.1:'+port+'/gaussian-lab.html?capture=1',{waitUntil:'domcontentloaded'});
 await p.waitForFunction(()=>window.gaussianGarden?.ready||window.grassLab?.errors?.length>0,{},{timeout:240000});
 if(!await p.evaluate(()=>window.gaussianGarden?.ready))throw Error('Reference scene failed');
 await p.evaluate(()=>gaussianGarden.beginCapture());
 const result=await p.evaluate(()=>gaussianGarden.bakePortalDepthOwnership());
 const work=path.join(root,'.gaussian-work','portal-depth');await fs.mkdir(work,{recursive:true});
 for(let i=0;i<result.faces.length;i++)await fs.writeFile(path.join(work,'face-'+i+'.bin'),Buffer.from(result.faces[i],'base64'));
 await fs.writeFile(path.join(target,'terrain.bin'),Buffer.from(result.terrain,'base64'));
 await fs.writeFile(path.join(work,'depth.json'),JSON.stringify({anchor:result.anchor,n:result.n,terrainTriangles:result.terrainTriangles}));
 console.log('DEPTH OWNERSHIP BAKED',result.n,result.terrainTriangles);
}finally{await browser?.close();server.kill();}

