import fs from 'node:fs/promises';
import {spawn} from 'node:child_process';
import path from 'node:path';
import {chromium} from 'playwright';
const root=process.cwd(),build=path.join(root,'.gaussian-work','build-experience-157'),out=path.join(root,'.gaussian-work','experience-157-review');await fs.mkdir(out,{recursive:true});
const port=5201,server=spawn('python',['-m','http.server',String(port),'--bind','127.0.0.1'],{cwd:build,stdio:'ignore',windowsHide:true});
let browser;
try{
 for(let i=0;i<30;i++){try{if((await fetch('http://127.0.0.1:'+port+'/')).ok)break;}catch{}await new Promise(r=>setTimeout(r,500));}
 browser=await chromium.launch({headless:true,args:['--enable-webgl','--ignore-gpu-blocklist','--use-angle=d3d11']});
 const p=await browser.newPage({viewport:{width:360,height:800},deviceScaleFactor:3,isMobile:true,hasTouch:true,reducedMotion:'reduce'});
 const errors=[],requests=[];
 p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,800));});p.on('request',r=>requests.push(r.url()));
 await p.addInitScript(()=>{window.__gardenEvents=[];for(const e of ['garden:assets-ready','garden:preview-ready','garden:door-appeared','garden:door-opening','garden:door-opened','garden:screen-exploring'])window.addEventListener(e,event=>{window.__gardenEvents.push(e);if(e==='garden:assets-ready')window.__garden=event.detail;});});
 await p.goto('http://127.0.0.1:'+port+'/?garden=splat&perf=1',{waitUntil:'domcontentloaded'});
 await p.locator('#accept').click();await p.locator('#begin').click();await p.locator('#skip').click();
 await p.waitForFunction(()=>window.__garden&&window.gaussianExperience&&document.getElementById('wake')&&!document.getElementById('wake').disabled,{},{timeout:200000});
 console.log('ASSETS READY',await p.evaluate(()=>({profile:gaussianExperience.profile,gpu:__garden.renderer.getContext().getParameter(__garden.renderer.getContext().RENDERER)})));
 await p.locator('#wake').click();
 await p.waitForFunction(()=>document.body.dataset.stage==='ready'&&window.__gardenEvents.includes('garden:door-appeared')&&!document.getElementById('place-screen').disabled,{},{timeout:60000});
 await p.locator('#place-screen').click();
 await p.waitForFunction(()=>window.__gardenEvents.includes('garden:door-opening'),{},{timeout:30000});
 await p.waitForFunction(()=>window.__gardenEvents.includes('garden:door-opened'),{},{timeout:30000});
 await p.locator('#ar-garden-canvas').screenshot({path:path.join(out,'portal-opening.png'),scale:'device',timeout:45000});
 await p.waitForFunction(()=>window.__gardenEvents.includes('garden:screen-exploring')&&gaussianExperience.profile.activeSplats===156789,{},{timeout:90000});
 await p.waitForTimeout(1000);
 await p.locator('#ar-garden-canvas').screenshot({path:path.join(out,'inside.png'),scale:'device',timeout:45000});
 const first=await p.evaluate(()=>({profile:gaussianExperience.profile,resolution:[__garden.renderer.domElement.width,__garden.renderer.domElement.height],events:__gardenEvents,camera:__garden.camera.position.toArray()}));
 await p.waitForFunction(f=>gaussianExperience.profile.frame!==f,first.profile.frame,{timeout:35000});
 const second=await p.evaluate(()=>gaussianExperience.profile);
 const legacy=requests.filter(u=>u.includes('garden-no-sky')||u.includes('garden-sky-only'));
 const relevant=errors.filter(e=>!e.includes('404')||errors.length>1);
 console.log('INSIDE',JSON.stringify({first,second,legacy,errors}));
 await fs.writeFile(path.join(out,'review.json'),JSON.stringify({first,second,legacy,errors,requests},null,2));
 if(first.profile.activeSplats!==156789||first.profile.pixelRatio!==3||!first.profile.depthWrite||legacy.length||relevant.length||first.profile.frame===second.frame)throw Error('Experience validation failed');
 console.log('VERIFIED actual experience portal, native portrait, 157k, animated Mrsha, no mesh downloads');
}finally{await browser?.close();server.kill();}
