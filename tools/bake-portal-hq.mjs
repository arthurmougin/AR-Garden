import {chromium} from 'playwright';
import fs from 'node:fs/promises';import path from 'node:path';import {spawn} from 'node:child_process';
const root=process.cwd(),work=path.join(root,'.gaussian-work','portal-hq'),port=5220;
await fs.mkdir(work,{recursive:true});
const server=spawn(process.execPath,[path.join(root,'node_modules/vite/bin/vite.js'),'--config','tools/gaussian-capture.vite.config.mjs','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:root,stdio:'inherit',windowsHide:true});
let browser;
try{
 for(let i=0;i<60;i++){try{if((await fetch('http://127.0.0.1:'+port+'/gaussian-lab.html')).ok)break;}catch{}await new Promise(r=>setTimeout(r,500));}
 browser=await chromium.launch({headless:true,args:['--enable-webgl','--ignore-gpu-blocklist','--use-angle=d3d11']});
 const p=await browser.newPage({viewport:{width:720,height:900},deviceScaleFactor:1});
 p.on('pageerror',e=>console.log('PAGE',e.message));p.on('console',m=>{if(m.type()==='error'||m.text().includes('PORTAL'))console.log(m.text().slice(0,700));});
 await p.goto('http://127.0.0.1:'+port+'/gaussian-lab.html?capture=1&hq-bake=1',{waitUntil:'domcontentloaded'});
 await p.waitForFunction(()=>window.gaussianGarden?.ready||window.grassLab?.errors?.length>0,{},{timeout:300000});
 if(!await p.evaluate(()=>window.gaussianGarden?.ready))throw Error('Reference scene failed');
 await p.evaluate(()=>gaussianGarden.beginCapture());
 console.log('SOURCE',JSON.stringify(await p.evaluate(()=>grassLab.stats)));
 if(process.argv.includes('hybrid')){
  const r=await p.evaluate(()=>gaussianGarden.bakePortalHQ({hybridDetail:true}));
  for(const name of ['foundation','mask'])await fs.writeFile(path.join(work,'hybrid-'+name+'.png'),Buffer.from(r[name],'base64'));
  for(const name of ['terrain','dome'])await fs.writeFile(path.join(work,'hybrid-'+name+'.bin'),Buffer.from(r[name].buffer,'base64'));
  await fs.writeFile(path.join(work,'hybrid-source.json'),JSON.stringify({anchor:r.anchor,msaa:r.msaa,objects:r.objects,terrainMeshes:r.terrainMeshes,domeMeshes:r.domeMeshes,terrainTriangles:r.terrain.triangles,domeTriangles:r.dome.triangles,},null,2));
  console.log('HYBRID SOURCE',JSON.stringify({terrain:r.terrain.triangles,dome:r.dome.triangles,objects:r.objects,terrainMeshes:r.terrainMeshes,domeMeshes:r.domeMeshes}));
 }else if(process.argv.includes('flowers')){
  const r=await p.evaluate(()=>gaussianGarden.bakePortalHQ({flowerDetail:true}));
  for(const name of ['clean','mask'])await fs.writeFile(path.join(work,'flowers-'+name+'.png'),Buffer.from(r[name],'base64'));
  await fs.writeFile(path.join(work,'flowers-anchors.json'),JSON.stringify({anchor:r.anchor,flowers:r.flowers,msaa:r.msaa}));
  console.log('FLOWER COLOR AND MASK',r.flowers.length,r.msaa);
  const d=await p.evaluate(()=>gaussianGarden.bakePortalDepthOwnership());
  const dw=path.join(root,'.gaussian-work','portal-depth-hq');await fs.mkdir(dw,{recursive:true});
  for(let i=0;i<d.faces.length;i++)await fs.writeFile(path.join(dw,'face-'+i+'.bin'),Buffer.from(d.faces[i],'base64'));
  await fs.writeFile(path.join(dw,'depth.json'),JSON.stringify({anchor:d.anchor,n:d.n,terrainTriangles:d.terrainTriangles}));
  console.log('FLOWER HQ DEPTH READY',d.n);
 }else{
 const direct=await p.evaluate(()=>gaussianGarden.grab({flat:true,eye:1.65,yaw:0,pitch:0,fov:55},2160,1600));
 await fs.writeFile(path.join(work,'reference-direct.png'),Buffer.from(direct.png.split(',')[1],'base64'));
 const diag=await p.evaluate(()=>gaussianGarden.bakePortalHQ({diagnostic:true}));
 await fs.writeFile(path.join(work,'diagnostic.png'),Buffer.from(diag.png,'base64'));
 console.log('DIAGNOSTIC',diag.msaa);
 for(const pose of (process.argv.slice(2).length?process.argv.slice(2):['center','left','right'])){
  const r=await p.evaluate(pose=>gaussianGarden.bakePortalHQ({pose}),pose);
  await fs.writeFile(path.join(work,pose+'.png'),Buffer.from(r.png,'base64'));
  if(pose==='center'){
   await fs.writeFile(path.join(work,'ground.png'),Buffer.from(r.ground.png,'base64'));
   for(const k of ['near','threshold','occlusion'])await fs.writeFile(path.join(work,k+'.bin'),Buffer.from(r[k].buffer,'base64'));
   await fs.writeFile(path.join(work,'ground.json'),JSON.stringify({bounds:r.ground.bounds,near:r.near.triangles,threshold:r.threshold.triangles,occlusion:r.occlusion.triangles,msaa:r.msaa}));
  }
  console.log('BAKED HQ',pose,r.msaa,r.png.length);
 }
 }
}finally{await browser?.close();server.kill();}
