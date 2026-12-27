import {chromium} from 'playwright';
import fs from 'node:fs/promises';import path from 'node:path';import {spawn} from 'node:child_process';
const root=process.cwd(),work=path.join(root,'.gaussian-work','portal-final'),dw=path.join(root,'.gaussian-work','portal-depth-final'),port=5230;
await fs.mkdir(work,{recursive:true});await fs.mkdir(dw,{recursive:true});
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
 const stats=await p.evaluate(()=>grassLab.stats);
 console.log('SOURCE',JSON.stringify(stats));for(const [k,v] of Object.entries({quality:'high',density:1.35,variation:1.5,azimuth:0,tilt:3,spread:11,ambient:2.9,beam:.35,flowerScale:.95,mushroomLight:1.7})) if(stats[k]!==v)throw Error('Preset mismatch '+k+': '+stats[k]);
 await fs.writeFile(path.join(work,'source-stats.json'),JSON.stringify(stats,null,2));
 const write=(dir,name,b64)=>fs.writeFile(path.join(dir,name),Buffer.from(b64,'base64'));
 const c=await p.evaluate(()=>gaussianGarden.bakePortalHQ({colorOnly:true}));await write(work,'center.png',c.png);console.log('BEAUTY READY',c.msaa);
 const r=await p.evaluate(()=>gaussianGarden.bakePortalHQ({hybridDetail:true}));
 for(const name of ['foundation','mask'])await write(work,'hybrid-'+name+'.png',r[name]);
 for(const name of ['terrain','dome'])await write(work,'hybrid-'+name+'.bin',r[name].buffer);
 await fs.writeFile(path.join(work,'hybrid-source.json'),JSON.stringify({anchor:r.anchor,msaa:r.msaa,objects:r.objects,terrainMeshes:r.terrainMeshes,domeMeshes:r.domeMeshes,terrainTriangles:r.terrain.triangles,domeTriangles:r.dome.triangles},null,2));console.log('FOUNDATION READY');
 const f=await p.evaluate(()=>gaussianGarden.bakePortalHQ({flowerDetail:true}));
 for(const name of ['clean','mask'])await write(work,'flowers-'+name+'.png',f[name]);
 await fs.writeFile(path.join(work,'flowers-anchors.json'),JSON.stringify({anchor:f.anchor,flowers:f.flowers,msaa:f.msaa}));console.log('FLOWERS READY',f.flowers.length);
 const g=await p.evaluate(()=>gaussianGarden.bakePortalHQ({grassDetail:true}));await write(work,'grass-mask.png',g.mask);console.log('GRASS MASK READY');
 const d=await p.evaluate(()=>gaussianGarden.bakePortalDepthOwnership());for(let i=0;i<d.faces.length;i++)await write(dw,'face-'+i+'.bin',d.faces[i]);await fs.writeFile(path.join(dw,'depth.json'),JSON.stringify({anchor:d.anchor,n:d.n,terrainTriangles:d.terrainTriangles}));console.log('DEPTH READY',d.n);
}finally{await browser?.close();server.kill();}

