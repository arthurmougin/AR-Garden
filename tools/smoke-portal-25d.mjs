import {chromium} from 'playwright';
import fs from 'node:fs/promises';
import path from 'node:path';import {spawn} from 'node:child_process';
const root=process.cwd(),out=path.join(root,'.gaussian-work','portal-hq-review'),build=path.join(root,'.gaussian-work','build-portal-25d'),port=5226;
await fs.mkdir(out,{recursive:true});
const server=spawn('python',['-m','http.server',String(port),'--bind','127.0.0.1'],{cwd:build,stdio:'ignore',windowsHide:true});
let browser;
try{
 for(let i=0;i<30;i++){try{if((await fetch('http://127.0.0.1:'+port+'/')).ok)break;}catch{}await new Promise(r=>setTimeout(r,500));}
 browser=await chromium.launch({headless:true,args:['--enable-webgl','--ignore-gpu-blocklist','--use-angle=d3d11']});
 const p=await browser.newPage({viewport:{width:360,height:800},deviceScaleFactor:3,isMobile:true,hasTouch:true});
 const errors=[],requests=[];p.on('pageerror',e=>{errors.push(e.message);console.error('PAGE',e.message)});p.on('console',m=>{if(m.type()==='error'&&!m.text().includes('favicon')){errors.push(m.text());console.error('CONSOLE',m.text().slice(0,800));}});p.on('request',r=>requests.push(r.url()));
 await p.goto('http://127.0.0.1:'+port+'/?mode=depth&detail=1',{waitUntil:'domcontentloaded'});
 await p.waitForFunction(()=>window.portalLab?.gardenReady,{},{timeout:120000});
 const stats=await p.evaluate(()=>portalLab.doorStats);console.log('DOOR',JSON.stringify(stats));
 const stencil=await p.evaluate(()=>({bottom:portalLab.aperture.position.y-portalLab.aperture.geometry.parameters.height/2,top:portalLab.aperture.position.y+portalLab.aperture.geometry.parameters.height/2,z:portalLab.aperture.position.z,width:portalLab.aperture.geometry.parameters.width}));
 if(Math.abs(stencil.bottom-(stats.aperture.bottom+.06))>1e-6||Math.abs(stencil.top-(stats.aperture.top+.012))>1e-6||Math.abs(stencil.z-stats.aperture.z)>1e-6||Math.abs(stencil.width-(stats.aperture.right-stats.aperture.left+.024))>1e-6)throw Error('Incorrect stencil trim');
 console.log('STENCIL',JSON.stringify(stencil));
 await p.waitForTimeout(1000);await p.screenshot({path:path.join(out,'door-closed.png')});
 await p.locator('#action').click();await p.waitForFunction(()=>portalLab.opened,{},{timeout:30000});await p.waitForTimeout(1000);
 const report=[];
 for(const m of ['hybrid','panorama','depth','shells','cards','multiview','door','empty']){
   await p.locator('#mode').selectOption(m);await p.waitForFunction(mode=>portalLab.mode===mode&&portalLab.gardenReady,m,{timeout:120000});
   await p.waitForTimeout(1500);
   const info=await p.evaluate(()=>({mode:portalLab.mode,fps:portalLab.fps,calls:portalLab.calls,triangles:portalLab.triangles,res:[portalLab.renderer.domElement.width,portalLab.renderer.domElement.height]}));
   report.push(info);console.log('MODE',JSON.stringify(info));
   await p.screenshot({path:path.join(out,m+'.png')});
   if(!['door','empty'].includes(m)){
     await p.locator('#distance').fill('.7');
     await p.waitForTimeout(500);
     await p.screenshot({path:path.join(out,m+'-close.png')});
     await p.locator('#distance').fill('2.15');
     await p.waitForTimeout(200);
   }
 }
 await p.locator('#mode').selectOption('depth');await p.waitForFunction(()=>portalLab.gardenReady);
 await p.locator('#distance').fill('.85');await p.waitForTimeout(1000);await p.screenshot({path:path.join(out,'close.png')});
 await p.mouse.move(180,400);await p.mouse.down();await p.mouse.move(42,400,{steps:10});await p.mouse.up();await p.waitForTimeout(1000);await p.screenshot({path:path.join(out,'side.png')});
 await p.locator('#avatar').check();await p.waitForTimeout(3000);await p.screenshot({path:path.join(out,'avatar.png')});
 const legacy=requests.filter(u=>/splat|garden-no-sky|garden-sky-only|door-open-animated/.test(u));
 await fs.writeFile(path.join(out,'report.json'),JSON.stringify({stats,report,errors,legacy},null,2));
 if(stats.calls>=stats.originalCalls||legacy.length||!report.some(r=>r.mode==='hybrid'&&r.calls>0)||report.some(r=>r.res[0]!==1080||r.res[1]!==2400)||errors.filter(e=>!e.includes('404')).length)throw Error('Smoke verification failed');
 console.log('PORTAL SMOKE PASSED');
}finally{await browser?.close();server.kill();}


