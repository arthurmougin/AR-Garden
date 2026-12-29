import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {writeFile,unlink} from "node:fs/promises";
import {join} from "node:path";
const require=createRequire(import.meta.url);
let playwright;try{playwright=require("playwright");}catch{playwright=require("../AR-Garden-gaussian/node_modules/playwright");}
const browser=await playwright.chromium.launch({headless:true});
const files=[];
try{
 const page=await browser.newPage({viewport:{width:1440,height:940}});
 const errors=[];page.on("pageerror",e=>errors.push(String(e)));
 await page.goto("http://127.0.0.1:5197/sound-lab.html");
 await page.waitForFunction(()=>document.querySelector("#asset-status").textContent==="Local folder connected");
 await page.locator("#asset-category").selectOption("menu");await page.locator("#asset-search").fill("452621");
 const names=await page.locator(".asset-row .asset-info strong").allTextContents();
 for(const suffix of ["tap-A-net.wav","tap-B-doux.wav","tap-C-rond.wav"])assert.ok(names.some(n=>n.endsWith(suffix)),names.join("\n"));
 assert.equal(await page.getByRole("button",{name:"Preview 452621__kyles__tap-B-doux.wav",exact:true}).count(),1);
 // An unchanged disk scan must not reconstruct the list while the user is browsing it.
 await page.evaluate(()=>window.__unchangedRow=document.querySelector(".asset-row"));
 await page.waitForTimeout(3800);
 assert.equal(await page.evaluate(()=>window.__unchangedRow===document.querySelector(".asset-row")),true);
 const folder=await page.locator("#asset-folder").inputValue(),stamp=Date.now(),prefix="__asset_refresh_"+stamp;
 const rate=22050,n=rate*15,wav=Buffer.alloc(44+n*2);wav.write("RIFF",0);wav.writeUInt32LE(36+n*2,4);wav.write("WAVEfmt ",8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(rate,24);wav.writeUInt32LE(rate*2,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write("data",36);wav.writeUInt32LE(n*2,40);
 await page.locator("#asset-search").fill(prefix);
 const nameA=prefix+"_a.wav",nameB=prefix+"_b.wav";
 const pathA=join(folder,"menu",nameA),pathB=join(folder,"menu",nameB);
 files.push(pathA,pathB);
 await writeFile(pathA,wav,{flag:"wx"});
 await page.getByRole("button",{name:"Preview "+nameA,exact:true}).waitFor({timeout:8000});
 await page.getByRole("button",{name:"Preview "+nameA,exact:true}).click();
 await page.waitForFunction(()=>!document.querySelector("#asset-player").paused);
 await writeFile(pathB,wav,{flag:"wx"});
 await page.getByRole("button",{name:"Preview "+nameB,exact:true}).waitFor({timeout:8000});
 assert.equal(await page.locator("#asset-search").inputValue(),prefix);
 assert.equal(await page.locator("#asset-category").inputValue(),"menu");
 assert.equal(await page.locator("#asset-player").evaluate(el=>el.paused),false);
 await unlink(pathB);
 await page.getByRole("button",{name:"Preview "+nameB,exact:true}).waitFor({state:"detached",timeout:8000});
 await page.getByRole("button",{name:"Preview "+nameA,exact:true}).click();
 await unlink(pathA);
 await page.getByRole("button",{name:"Preview "+nameA,exact:true}).waitFor({state:"detached",timeout:8000});
 assert.deepEqual(errors,[]);
 console.log("All three tap variants visible; external additions/removals appear automatically, filters and active playback preserved, unchanged list not rebuilt.");
}finally{await browser.close();for(const f of files)await unlink(f).catch(()=>{});}
