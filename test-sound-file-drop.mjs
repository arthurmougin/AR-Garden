import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {unlink} from "node:fs/promises";
import {join} from "node:path";
const require=createRequire(import.meta.url);
let playwright;try{playwright=require("playwright");}catch{playwright=require("../AR-Garden-gaussian/node_modules/playwright");}
const browser=await playwright.chromium.launch({headless:true});
const created=[];
try {
 const page=await browser.newPage({viewport:{width:1440,height:940}});
 const errors=[];page.on("pageerror",e=>errors.push(String(e)));
 await page.goto("http://127.0.0.1:5197/sound-lab.html");await page.locator(".cue").first().waitFor();
 await page.waitForFunction(()=>document.querySelector("#asset-status").textContent==="Local folder connected");
 const folder=await page.locator("#asset-folder").inputValue(),stamp=Date.now();
 const sr=22050,n=sr/2|0,wav=Buffer.alloc(44+n*2);wav.write("RIFF",0);wav.writeUInt32LE(36+n*2,4);wav.write("WAVEfmt ",8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(sr,24);wav.writeUInt32LE(sr*2,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write("data",36);wav.writeUInt32LE(n*2,40);
 const audio=name=>({name,type:"audio/wav",bytes:[...wav]});
 const cfg=()=>page.evaluate(()=>JSON.parse(localStorage.getItem("ar-garden-sound-lab-v1")));
 async function drop(selector,files,zone=null){
  return page.locator(selector).evaluate((el,{files,zone})=>{
   const dt=new DataTransfer();for(const f of files)dt.items.add(new File([new Uint8Array(f.bytes)],f.name,{type:f.type}));
   el.dispatchEvent(new DragEvent("dragenter",{dataTransfer:dt,bubbles:true,cancelable:true}));
   el.dispatchEvent(new DragEvent("dragover",{dataTransfer:dt,bubbles:true,cancelable:true}));
   const highlight=zone?document.querySelector(zone).classList.contains("drop-active"):null;
   const cancelled=!el.dispatchEvent(new DragEvent("drop",{dataTransfer:dt,bubbles:true,cancelable:true}));
   return {highlight,cancelled};
  },{files,zone});
 }
 const nameA="__drop_test_"+stamp+"_a.wav",nameB="__drop_test_"+stamp+"_b.wav";
 created.push(join(folder,"inbox",nameA),join(folder,"inbox",nameB));
 assert.deepEqual(await drop("#asset-import",[audio(nameA)],"#assets-view"),{highlight:true,cancelled:true});
 await page.getByRole("button",{name:"Assign "+nameA+" to selected cue",exact:true}).waitFor();
 assert.equal(await page.locator("#assets-view").getAttribute("class").then(s=>s.includes("drop-active")),false);
 // The entire assets area, not only the list, accepts files.
 assert.deepEqual(await drop("#asset-folder",[audio(nameB)],"#assets-view"),{highlight:true,cancelled:true});
 await page.getByRole("button",{name:"Assign "+nameB+" to selected cue",exact:true}).waitFor();
 assert.equal(await page.getByRole("button",{name:"Assign "+nameA+" to selected cue",exact:true}).count(),1);
 console.log("Disk imports via import button and folder controls, no duplicate imports, highlight reset");
 // Dropping on a cue's file box assigns directly (not disk import).
 const one="__direct_drop_"+stamp+".wav";
 assert.deepEqual(await drop(".quick-file summary",[audio(one)],".filebox"),{highlight:true,cancelled:true});
 await page.waitForFunction(name=>JSON.parse(localStorage.getItem("ar-garden-sound-lab-v1"))?.cues["ui.click"].name===name,one);
 await page.locator("#undo").click();assert.equal((await cfg()).cues["ui.click"].asset,"");await page.locator("#redo").click();assert.equal((await cfg()).cues["ui.click"].name,one);
 const dream="__cue_drop_"+stamp+".wav";
 await page.locator(".cue").filter({hasText:"Dream ambience"}).evaluate((el,bytes)=>{
  const dt=new DataTransfer();dt.items.add(new File([new Uint8Array(bytes)],"__cue_drop_test.wav",{type:"audio/wav"}));
  el.dispatchEvent(new DragEvent("drop",{dataTransfer:dt,bubbles:true,cancelable:true}));
 },[...wav]);
 await page.waitForFunction(()=>JSON.parse(localStorage.getItem("ar-garden-sound-lab-v1")).cues.dream.name==="__cue_drop_test.wav");
 assert.equal(await page.locator(".cue.active .name").textContent(),"Dream ambience");
 const before=await cfg();
 const invalid=await drop(".filebox",[audio("one.wav"),audio("two.wav")],".filebox");assert.equal(invalid.cancelled,true);assert.match(await page.locator("#toast").textContent(),/one audio file/);assert.deepEqual(await cfg(),before);
 console.log("Inspector and cue-row assignment, undo/redo, and multi-file rejection");
 // Project backup drop uses existing import/undo path.
 const imported=structuredClone(before);imported.master=.33;
 const backup={format:"ar-garden-sound-project-v1",settings:imported,files:{}};
 const file={name:"backup.json",type:"application/json",bytes:[...Buffer.from(JSON.stringify(backup))]};
 assert.deepEqual(await drop("#restore",[file],"#restore"),{highlight:true,cancelled:true});
 await page.waitForFunction(()=>JSON.parse(localStorage.getItem("ar-garden-sound-lab-v1")).master===.33);
 await page.locator("#undo").click();assert.deepEqual(await cfg(),before);
 await page.locator("#redo").click();assert.equal((await cfg()).master,.33);
 const wrong=await drop("#restore",[audio("wrong.wav")],"#restore");assert.equal(wrong.cancelled,true);assert.match(await page.locator("#toast").textContent(),/project backup/);
 const outside=await drop("h1",[audio("outside.wav")]);assert.equal(outside.cancelled,true);assert.match(await page.locator("#toast").textContent(),/Drop audio in Assets/);
 assert.equal(page.url(),"http://127.0.0.1:5197/sound-lab.html");
 assert.deepEqual(errors,[]);console.log("Project drop, import rollback, invalid types, outside-drop navigation prevention verified");
}finally{await browser.close();await Promise.all(created.map(p=>unlink(p).catch(()=>{})));}
