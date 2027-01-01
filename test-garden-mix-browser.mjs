import {createRequire} from "node:module";
import assert from "node:assert/strict";
const require=createRequire(import.meta.url);
let playwright;try{playwright=require("playwright")}catch{playwright=require("../AR-Garden-gaussian/node_modules/playwright")}
const browser=await playwright.chromium.launch({headless:true});
try{
 const page=await browser.newPage();
 const errors=[];page.on("pageerror",e=>errors.push(String(e)));
 await page.goto("http://127.0.0.1:5197/sound-lab.html");
 await page.locator(".cue").first().waitFor();
 await page.locator("#timeline-tab").click();
 await page.locator("#scene").selectOption("Garden");
 await page.locator("#garden-listening").waitFor();
 assert.equal(await page.locator(".track").count(),3);
 await page.locator("#garden-look").fill("-40");
 assert.equal(await page.locator("#garden-look-value").textContent(),"Pond / left");
 await page.locator("#load-garden-recordings").click();
 await page.waitForFunction(()=>JSON.parse(localStorage.getItem("ar-garden-sound-lab-v1")||"{}").cues?.["garden.pond"]?.name==="pond-674083-spectral-repair-v2-loop.wav",null,{timeout:60000});
 const cfg=await page.evaluate(()=>JSON.parse(localStorage.getItem("ar-garden-sound-lab-v1")));
 assert.ok(cfg.cues["garden.wind"].name.includes("meadow-87289"));
 assert.ok(cfg.cues["garden.leaves"].name.includes("forest-savanna"));
 await page.locator("#play").click();
 await page.waitForTimeout(1000);
 await page.locator("#garden-look").fill("40");
 assert.equal(await page.locator("#garden-look-value").textContent(),"Trees / right");
 await page.locator("#stop").click();
 assert.deepEqual(errors,[]);
 console.log("Garden timeline: 3 tracks, one-click load, look slider, playback and no page errors verified.");
}finally{await browser.close()}
