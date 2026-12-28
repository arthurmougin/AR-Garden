from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from functools import partial
from threading import Thread
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
class Quiet(SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
server=ThreadingHTTPServer(("127.0.0.1",0),partial(Quiet,directory=str(root/".release-work/final")))
Thread(target=server.serve_forever,daemon=True).start()
try:
 with sync_playwright() as p:
  browser=p.chromium.launch(executable_path=r"C:\Program Files\Google\Chrome\Application\chrome.exe",headless=True,args=["--enable-webgl","--ignore-gpu-blocklist","--use-angle=d3d11"])
  page=browser.new_page(viewport={"width":360,"height":800},device_scale_factor=3,has_touch=True,is_mobile=True,reduced_motion="no-preference")
  errors=[];page.on("pageerror",lambda e:errors.append(str(e)))
  page.add_init_script("""Object.defineProperty(navigator,'xr',{configurable:true,value:{isSessionSupported:async()=>true}});if(window.DeviceOrientationEvent)Object.defineProperty(DeviceOrientationEvent,'requestPermission',{configurable:true,value:async()=> 'granted'});""")
  page.goto(f"http://127.0.0.1:{server.server_port}/?debug=1",wait_until="domcontentloaded")
  page.locator("#accept").click()
  # Every option stays visible and opaque even while focus moves between controls.
  for ident in ["sound","setup-motion","sound","setup-motion"]:
   page.locator("#"+ident).click();page.wait_for_timeout(80)
   assert page.locator("#sound").evaluate("(e)=>getComputedStyle(e).opacity")== "1"
   assert page.locator("#setup-motion").evaluate("(e)=>getComputedStyle(e).opacity")== "1"
   assert page.locator("#xr-status").is_visible()
  page.locator("#begin").click();page.locator("#skip").click();page.locator("#wake").wait_for(timeout=90000);page.locator("#wake").click()
  page.locator("#ready").wait_for(timeout=15000)
  page.wait_for_function("!document.querySelector('#place-screen').disabled")
  assert page.locator("#flat-enter-ar").is_enabled() and page.locator("#leave-tour").is_visible()
  page.locator("#place-screen").click()
  page.wait_for_function("gardenFinal.diagnostics.screen.openness>0")
  # Reposition during animation, not just after opening.
  page.locator("#leave-tour").click();assert page.locator("#place-screen").inner_text()=="Place door"
  page.locator("#place-screen").click();page.wait_for_function("!document.querySelector('#place-screen').disabled")
  page.locator("#flat-options").click();page.locator("#setup").wait_for()
  page.locator("#sound").click();page.locator("#back").click();page.locator("#ready").wait_for()
  assert page.locator("#place-screen").inner_text()=="Open door"
  # Refused XR request leaves the on-screen experience usable, no prologue replay.
  page.evaluate("()=>{gardenFinal.enterAR=async()=>{throw Error('test refusal')}}")
  page.locator("#flat-enter-ar").click();page.locator("#flat-status").wait_for()
  page.wait_for_function("document.body.dataset.stage==='ready' && !document.querySelector('#flat-enter-ar').disabled")
  assert page.locator("#leave-tour").is_visible()
  page.evaluate("""()=>{window.mock={height:0,taps:0,moves:0,auto:0};const g=gardenFinal;
   const state=(state)=>window.dispatchEvent(new CustomEvent('garden:placement-state',{detail:{mode:'ar',state}}));
   g.enterAR=async()=>{g.suspendScreenPlacement();return {hasOverlay:true}};
   g.activateARPlacement=()=>state('candidate');
   g.tapAR=()=>{mock.taps++;state('placed');return true};
   g.adjustARHeight=d=>{mock.height+=d;return true};
   g.autoARHeight=()=>{mock.auto++};
   g.resetARDoor=()=>{mock.moves++;state('candidate')};
   g.openARDoor=()=>{window.dispatchEvent(new Event('garden:door-opening'));return true};
   g.exitAR=async()=>window.dispatchEvent(new Event('garden:ar-ended'));}""")
  page.locator("#flat-enter-ar").click();page.wait_for_function("document.body.dataset.stage==='xr'")
  assert page.locator("#reset-ar").is_visible() and page.locator("#exit-ar").is_visible()
  page.mouse.move(180,400);page.mouse.down();page.mouse.move(180,310,steps=6);page.mouse.up()
  assert page.evaluate("mock.height>.12 && mock.taps===0")
  page.mouse.click(180,400);assert page.evaluate("mock.taps===1")
  page.locator("#place-ar").click();assert page.locator("#reset-ar").is_visible()
  page.locator("#reset-ar").click();assert page.evaluate("mock.moves===1")
  page.locator("#auto-height").click();assert page.evaluate("mock.auto===1")
  page.locator("#xr-mute").click();page.locator("#exit-ar").click()
  page.locator("#ready").wait_for();assert page.locator("#flat-enter-ar").is_enabled()
  # Check the prologue's own AR path, including refusal and then acceptance.
  page.locator("#restart").click();page.locator("#skip").click()
  page.locator("#enter-ar").wait_for()
  page.evaluate("()=>{window.acceptAR=gardenFinal.enterAR;gardenFinal.enterAR=async()=>{throw Error('test initial refusal')}}")
  page.locator("#enter-ar").click()
  page.wait_for_function("document.body.dataset.stage==='dream' && !document.querySelector('#enter-ar').disabled")
  assert page.locator("#wake").is_visible()
  page.evaluate("()=>{gardenFinal.enterAR=window.acceptAR}")
  page.locator("#enter-ar").click()
  page.wait_for_function("document.body.dataset.stage==='xr'",timeout=15000)
  page.locator("#exit-ar").click()
  page.locator("#ready").wait_for()
  assert page.locator("#flat-enter-ar").is_enabled()
  assert not errors,errors
  print("NAVIGATION PASS: stable options, re-place during opening, options return, flat/direct to AR denial/success, vertical swipe no tap, AR reset and flat return",flush=True)
  browser.close()
finally:server.shutdown()
