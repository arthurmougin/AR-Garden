import fs from 'node:fs/promises';
import {spawn} from 'node:child_process';
import path from 'node:path';
import {chromium} from 'playwright';
const root=process.cwd(),build=path.join(root,'.gaussian-work','build-export-xr'),target=path.join(root,'public','assets','gaussian-experience');
await fs.mkdir(target,{recursive:true});
const port=5199,server=spawn('python',['-m','http.server',String(port),'--bind','127.0.0.1'],{cwd:build,stdio:'ignore',windowsHide:true});
let browser;
try{
 for(let i=0;i<30;i++){try{if((await fetch('http://127.0.0.1:'+port+'/gaussian-lab.html')).ok)break;}catch{}await new Promise(r=>setTimeout(r,500));}
 browser=await chromium.launch({headless:true,args:['--enable-webgl','--ignore-gpu-blocklist','--use-angle=d3d11']});
 const p=await browser.newPage({viewport:{width:360,height:800},deviceScaleFactor:3,isMobile:true,hasTouch:true});
 p.on('pageerror',e=>console.error(e));p.on('console',m=>{if(m.type()==='error')console.error(m.text().slice(0,400));});
 await p.goto('http://127.0.0.1:'+port+'/gaussian-lab.html?analytic-aa=1&variant=quality-v3-ground-125-near12',{waitUntil:'domcontentloaded'});
 await p.waitForFunction(()=>window.gaussianGarden?.loadedVariant==='quality-v3-ground-125-near12'&&gaussianGarden.selected==='envelope-hybrid'&&gaussianGarden.profile.activeSplats===156789,{},{timeout:200000});
 const data=await p.evaluate(()=>gaussianGarden.exportExperienceEnvelope());
 await fs.writeFile(path.join(target,'envelope.jpg'),Buffer.from(data.jpeg,'base64'));
 await fs.writeFile(path.join(target,'shell.glb'),Buffer.from(data.shell,'base64'));
 await fs.writeFile(path.join(target,'envelope.json'),JSON.stringify(data.meta,null,2));
 await fs.copyFile(path.join(root,'.gaussian-work','ground-v3','quality-v3-ground-125-near12.spz'),path.join(target,'garden-157k.spz'));
 const mdir=path.join(root,'experiments','grass-lab','generated','mrsha-variants-dec23');
 const manifest=JSON.parse(await fs.readFile(path.join(mdir,'manifest.json'),'utf8'));
 const mrshaDir=path.join(target,'mrsha');await fs.mkdir(mrshaDir,{recursive:true});
 const names=[...new Set(manifest.variants.finale)];
 const compact={variants:{finale:manifest.variants.finale},poses:Object.fromEntries(names.map(n=>[n,manifest.poses[n]])),finaleExport:manifest.finaleExport};
 await fs.writeFile(path.join(mrshaDir,'manifest.json'),JSON.stringify(compact));
 await fs.copyFile(path.join(mdir,'routes.json'),path.join(mrshaDir,'routes.json'));
 for(const n of names)await fs.copyFile(path.join(mdir,n+'.glb'),path.join(mrshaDir,n+'.glb'));
 console.log('EXPORTED',JSON.stringify(data.meta));
}finally{await browser?.close();server.kill();}
