import {createRequire} from "node:module";
import assert from "node:assert/strict";
const req=createRequire(import.meta.url);let pw;try{pw=req("playwright")}catch{pw=req("../AR-Garden-gaussian/node_modules/playwright")}
const browser=await pw.chromium.launch({headless:true});
try{
 const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[];page.on("pageerror",e=>errors.push(String(e)));
 await page.goto("http://127.0.0.1:5197/sound-lab.html");
 await page.locator(".cue").filter({hasText:"Surprise yip"}).click();
 await page.locator("#timeline-tab").click();await page.locator("#scene").selectOption("Mrsha");
 const row=page.locator('[data-cue-id="mrsha.yip"]'),cue=row.locator(".editable-clip"),label=row.locator(".track-name");
 const geom=()=>page.evaluate(()=>{const t=document.querySelector("#timeline"),r=document.querySelector("#timeline-content .timeline-ruler");return {left:t.scrollLeft,width:t.clientWidth,scrollWidth:t.scrollWidth,top:t.scrollTop,ruler:r.getBoundingClientRect().top,viewport:t.getBoundingClientRect().top,ticks:[...r.querySelectorAll(".tick")].map(x=>x.textContent)};});
 const before=await cue.boundingBox(),labelBefore=await label.boundingBox();
 await page.locator("#timeline-focus").click();
 const after=await cue.boundingBox(),labelAfter=await label.boundingBox(),z=await geom();
 assert.ok(after.width>before.width*8,{before,after,z});assert.ok(z.left>0);assert.ok(z.scrollWidth>z.width*5);
 assert.ok(Math.abs(labelAfter.x-labelBefore.x)<2);
 assert.ok(z.ticks.some(x=>x.includes(".")));
 const viewport=await page.locator("#timeline").boundingBox();assert.ok(after.x>=viewport.x+145&&after.x+after.width<=viewport.x+viewport.width+2);
 // Cue motion uses the expanded timeline scale, not the viewport width.
 const bar=await row.locator(".track-bar").boundingBox(),expected=18/bar.width*24.25;
 await page.mouse.move(after.x+after.width/2,after.y+after.height/2+3);await page.mouse.down();await page.mouse.move(after.x+after.width/2+18,after.y+after.height/2+3,{steps:5});await page.mouse.up();
 const q=await page.evaluate(()=>JSON.parse(localStorage.getItem("ar-garden-sound-lab-v1")).cues["mrsha.yip"]);assert.ok(Math.abs(q.delay-expected)<.025,{q,expected});
 assert.ok((await geom()).left>0);assert.ok(Math.abs((await label.boundingBox()).x-labelBefore.x)<2);
 await page.locator("#timeline").evaluate(el=>el.scrollTop=180);const vertical=await geom();assert.ok(vertical.ruler>=vertical.viewport-2);
 await page.locator("#timeline-focus").click();
 await page.screenshot({path:"sound-lab-zoom-smoke.png"});
 await page.locator("#timeline-fit").click();
 const fit=await geom();assert.equal(fit.left,0);assert.ok(fit.scrollWidth<=fit.width+5);
 await page.locator("#timeline-zoom").fill("3");assert.equal(await page.locator("#timeline-zoom-value").textContent(),"8×");
 const sc=await geom();assert.ok(sc.scrollWidth>sc.width*3);await page.locator("#timeline").evaluate(el=>{el.scrollLeft=0;el.dispatchEvent(new WheelEvent("wheel",{deltaY:180,shiftKey:true,bubbles:true,cancelable:true}));});
 assert.ok((await geom()).left>=170);
 assert.deepEqual(errors,[]);
 console.log("Timeline: focus, 1x-32x zoom, horizontal scrolling, sticky names/ruler, fractional ticks, accurate drag at zoom, Fit verified.");
}finally{await browser.close()}
