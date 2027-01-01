from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from functools import partial
from threading import Thread
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
out=root/".release-work/minimal-ux";out.mkdir(parents=True,exist_ok=True)
class Quiet(SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
server=ThreadingHTTPServer(("127.0.0.1",0),partial(Quiet,directory=str(root/".release-work/final")))
Thread(target=server.serve_forever,daemon=True).start()
try:
 with sync_playwright() as p:
  chrome=Path(r"C:\Program Files\Google\Chrome\Application\chrome.exe")
  browser=p.chromium.launch(executable_path=str(chrome) if chrome.exists() else None,headless=True,args=["--enable-webgl","--ignore-gpu-blocklist","--use-angle=d3d11"])
  page=browser.new_page(viewport={"width":360,"height":800},device_scale_factor=3,has_touch=True,is_mobile=True,reduced_motion="no-preference")
  errors=[];page.on("pageerror",lambda e:errors.append(str(e)))
  page.add_init_script("""Object.defineProperty(navigator,'xr',{configurable:true,value:{isSessionSupported:async()=>true}});if(window.DeviceOrientationEvent)Object.defineProperty(DeviceOrientationEvent,'requestPermission',{configurable:true,value:async()=> 'granted'});""")
  base=f"http://127.0.0.1:{server.server_port}/?debug=1"
  def icons(ids):
   for id in ids:
    el=page.locator("#"+id);b=el.bounding_box()
    assert b and b["width"]>=44 and b["height"]>=44 and el.get_attribute("aria-label") and el.locator("svg").count()==1 and el.locator(".icon-label").is_visible(),(id,b)
    assert b["x"]>=0 and b["y"]>=0 and b["x"]+b["width"]<=page.viewport_size["width"]+1 and b["y"]+b["height"]<=page.viewport_size["height"]+1,(id,b)
  def mock_ar():
   page.evaluate("""()=>{window.mock={height:0,taps:0,moves:0,auto:0,mrsha:true};const g=gardenFinal;
    const state=(state)=>window.dispatchEvent(new CustomEvent('garden:placement-state',{detail:{mode:'ar',state}}));
    g.enterAR=async()=>{g.suspendScreenPlacement();return {hasOverlay:true}};g.captureShareImage=async()=>null;
    g.activateARPlacement=()=>state('candidate');
    g.tapAR=()=>{mock.taps++;state('placed');return true};
    g.adjustARHeight=d=>{mock.height+=d;return true};
    g.autoARHeight=()=>{mock.auto++};
    const mrshaState=(remaining,enabled)=>window.dispatchEvent(new CustomEvent('garden:mrsha-state',{detail:{mode:'ar',remaining,enabled}}));
    window.mockMrshaState=mrshaState;
    g.setMrshaEnabled=enabled=>{mock.mrsha=enabled;mrshaState(enabled?0:-1,enabled)};
    g.resetARDoor=()=>{mock.moves++;mrshaState(null,mock.mrsha);state('candidate')};
    g.openARDoor=()=>{window.dispatchEvent(new Event('garden:door-opening'));return true};
    g.exitAR=async()=>window.dispatchEvent(new Event('garden:ar-ended'));}""")
  page.goto(base,wait_until="domcontentloaded")
  page.locator("#audio-silent").click();page.locator("#audio-choice").wait_for(state="hidden",timeout=30000)
  page.evaluate("""()=>{window.shared=[];Object.defineProperty(navigator,'share',{configurable:true,value:async(data)=>{shared.push(data)}})}""")
  icons(["home-share"]);page.locator("#home-share").click()
  assert page.evaluate("shared.length===1 && shared[0].url==='https://arthurmougin.github.io/AR-Garden/' && shared[0].text.includes('Discover it in your own space')")
  page.locator("#credits-link").click();page.locator("#credits").wait_for()
  assert "Arthur Mougin" in page.locator("#credits").inner_text() and "ChatGPT (OpenAI)" in page.locator("#credits").inner_text()
  assert page.locator('#credits a[href="https://wanderinginn.com/"]').is_visible()
  sections=page.locator("#credits .credit-list section").all_text_contents()
  assert "pirateaba" in sections[0] and "unofficial" in sections[0]
  assert "Arthur Mougin" in sections[1] and "made by hand" in sections[1]
  assert "Open Brush" in sections[1] and "Gravity Sketch" in sections[1]
  assert page.locator('#credits a[href="https://openbrush.app/"]').is_visible()
  assert page.locator('#credits a[href="https://www.gravitysketch.com/"]').is_visible()
  page.screenshot(path=str(out/"credits.png"))
  page.locator("#credits-back").click();page.locator("#warning").wait_for()
  page.locator("#accept").click()
  for ident in ["sound","setup-motion","sound","setup-motion"]:
   page.locator("#"+ident).click();page.wait_for_timeout(80)
   assert page.locator("#sound").evaluate("(e)=>getComputedStyle(e).opacity")== "1"
   assert page.locator("#setup-motion").evaluate("(e)=>getComputedStyle(e).opacity")== "1"
   assert page.locator("#xr-status").is_visible()
  page.locator("#begin").click();icons(["mute"]);page.locator("#skip").click()
  page.locator("#wake").wait_for(timeout=90000);page.locator("#wake").click()
  page.locator("#ready").wait_for(timeout=15000)
  page.wait_for_function("!document.querySelector('#place-screen').disabled")
  assert page.locator("#place-screen").inner_text()=="Open door"
  assert page.locator("#flat-enter-ar").is_enabled() and not page.locator("#leave-tour").is_visible()
  assert page.locator("#flat-options").count()==0 and page.locator("#restart").count()==0
  for width in [320,360,412]:
   page.set_viewport_size({"width":width,"height":800})
   icons(["ready-mute","flat-home","flat-share","motion","recenter","flat-enter-ar"])
  page.set_viewport_size({"width":360,"height":800})
  sound=page.locator("#ready-mute").bounding_box();motion=page.locator("#motion").bounding_box()
  assert abs(sound["x"]-motion["x"])<1 and motion["y"]>=sound["y"]+sound["height"]
  share=page.locator("#flat-share").bounding_box()
  assert abs(share["x"]-motion["x"])<1 and share["y"]>=motion["y"]+motion["height"]
  page.evaluate("""()=>{window.copied=[];Object.defineProperty(navigator,'share',{configurable:true,value:undefined});Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async(url)=>copied.push(url)}})}""")
  with page.expect_download() as downloaded:
   page.locator("#flat-share").click()
  picture=Path(downloaded.value.path()).read_bytes()
  assert picture.startswith(bytes([255,216])) and len(picture)>1000
  page.wait_for_function("copied[0]==='https://arthurmougin.github.io/AR-Garden/'")
  assert page.locator("#flat-share-status").inner_text()=="Picture saved. Link copied."
  page.evaluate("()=>{Object.defineProperty(navigator,'share',{configurable:true,value:async(data)=>{shared.push(data)}});Object.defineProperty(navigator,'canShare',{configurable:true,value:()=>true});}")
  page.locator("#flat-share").click()
  page.wait_for_function("shared.at(-1)?.files?.[0]?.size>1000")
  assert page.evaluate("shared.at(-1).url==='https://arthurmougin.github.io/AR-Garden/' && shared.at(-1).files[0].type==='image/jpeg' && shared.at(-1).text.includes('Open the door')")
  page.set_viewport_size({"width":800,"height":360})
  page.locator("#flat-share").click()
  page.wait_for_function("shared.length>=3")
  assert page.evaluate("async()=>{const image=await createImageBitmap(shared.at(-1).files[0]);return image.width>image.height}")
  page.set_viewport_size({"width":360,"height":800})
  page.evaluate("Object.defineProperty(navigator,'share',{configurable:true,value:undefined})")
  page.screenshot(path=str(out/"flat-closed.png"))
  assert page.locator("#ready-mute").get_attribute("aria-pressed")=="false"
  page.locator("#ready-mute").click()
  assert page.locator("#ready-mute").get_attribute("aria-pressed")=="true"
  assert page.locator("#xr-mute").get_attribute("aria-pressed")=="true"
  page.locator("#motion").click();assert page.locator("#ready-mute").get_attribute("aria-pressed")=="true"
  assert page.locator("#recenter").is_visible() and page.locator("#flat-enter-ar").is_visible()
  page.wait_for_function("gardenFinal.diagnostics.flatCamera.motionStatus==='waiting' || gardenFinal.diagnostics.flatCamera.motionStatus==='active'")
  page.evaluate("window.dispatchEvent(new DeviceOrientationEvent('deviceorientation',{alpha:0,beta:90,gamma:0}))")
  page.wait_for_function("gardenFinal.diagnostics.flatCamera.motionStatus==='active'")
  page.locator("#place-screen").click();page.wait_for_function("gardenFinal.diagnostics.screen.openness>0")
  assert page.locator("#leave-tour").is_visible()
  page.locator("#leave-tour").click()
  page.wait_for_function("!document.querySelector('#place-screen').disabled")
  # A reset requests a fresh base pose; emulate the real device's next sample.
  page.evaluate("window.dispatchEvent(new DeviceOrientationEvent('deviceorientation',{alpha:0,beta:90,gamma:0}))")
  page.wait_for_function("gardenFinal.diagnostics.flatCamera.motionStatus==='active'")
  assert page.locator("#place-screen").inner_text()=="Open door"
  assert not page.locator("#leave-tour").is_visible()
  page.locator("#place-screen").click()
  page.wait_for_function("gardenFinal.diagnostics.phase==='inside'",timeout=20000)
  icons(["ready-mute","flat-home","flat-share","leave-tour","motion","recenter","flat-enter-ar","flat-mrsha"])
  assert page.locator("#ready .placement-top").evaluate("(el)=>getComputedStyle(el).opacity")=="1"
  page.wait_for_timeout(3000)
  assert page.locator("#ready .placement-top").evaluate("(el)=>getComputedStyle(el).opacity")=="1"
  page.wait_for_function("document.querySelector('#ready').classList.contains('portal-open')",timeout=4500)
  page.screenshot(path=str(out/"flat-open.png"))
  # Home from an open flat portal retains resources and consent settings.
  page.evaluate("()=>{window.homeAsset=gardenFinal}")
  page.locator("#flat-home").click()
  page.locator("#warning").wait_for()
  assert page.evaluate("gardenFinal===homeAsset && gardenFinal.diagnostics.flatCamera.motionStatus==='off'")
  assert page.locator("#credits-link").is_visible()
  page.locator("#credits-link").click();page.locator("#credits").wait_for()
  page.locator("#credits-back").click();page.locator("#warning").wait_for()
  page.locator("#accept").click()
  assert page.locator("#sound").get_attribute("aria-pressed")=="true"
  assert page.locator("#setup-motion").get_attribute("aria-pressed")=="true"
  page.locator("#begin").click();page.locator("#skip").click()
  page.locator("#wake").click();page.locator("#ready").wait_for(timeout=15000)
  page.wait_for_function("!document.querySelector('#place-screen').disabled")
  assert page.evaluate("gardenFinal===homeAsset")
  assert page.locator("#place-screen").inner_text()=="Open door"
  page.locator("#place-screen").click();page.wait_for_function("gardenFinal.diagnostics.phase==='inside'",timeout=20000)
  page.evaluate("()=>{gardenFinal.enterAR=async()=>{throw Error('test refusal')}}")
  page.locator("#flat-enter-ar").click();page.locator("#flat-status").wait_for()
  page.wait_for_function("document.body.dataset.stage==='ready' && !document.querySelector('#flat-enter-ar').disabled")
  assert page.locator("#leave-tour").is_visible()
  mock_ar()
  page.locator("#flat-enter-ar").click();page.wait_for_function("document.body.dataset.stage==='xr'")
  assert not page.locator("#auto-height").is_visible()
  icons(["xr-mute","xr-home","xr-share","reset-ar","exit-ar"])
  page.screenshot(path=str(out/"ar-placement.png"))
  page.mouse.move(180,400);page.mouse.down();page.mouse.move(180,310,steps=6);page.mouse.up()
  assert page.evaluate("mock.height>.12 && mock.taps===0")
  icons(["auto-height"]);page.locator("#auto-height").click()
  assert page.evaluate("mock.auto===1") and not page.locator("#auto-height").is_visible()
  page.mouse.click(180,400);assert page.evaluate("mock.taps===1")
  # Adjust once more, then opening must lock all manual height gestures.
  page.mouse.move(180,400);page.mouse.down();page.mouse.move(180,350,steps=6);page.mouse.up()
  assert page.locator("#auto-height").is_visible()
  h=page.evaluate("mock.height")
  page.locator("#place-ar").click();assert page.locator("#reset-ar").is_visible()
  assert not page.locator("#auto-height").is_visible()
  page.mouse.move(180,400);page.mouse.down();page.mouse.move(180,300,steps=6);page.mouse.up()
  assert page.evaluate("mock.height")==h
  page.evaluate("window.dispatchEvent(new Event('garden:door-opened'));mockMrshaState(5,false)")
  icons(["xr-mrsha"])
  assert page.locator("#xr-mrsha-countdown").inner_text()=="5"
  assert page.locator("#xr-mrsha").get_attribute("aria-pressed")=="false"
  assert page.locator("#xr-share").bounding_box()["y"]>=page.locator("#xr-mrsha").bounding_box()["y"]+page.locator("#xr-mrsha").bounding_box()["height"]
  page.locator("#xr-mrsha").click()
  assert page.evaluate("mock.mrsha===true") and page.locator("#xr-mrsha-countdown").is_hidden()
  assert page.locator("#xr-mrsha").get_attribute("aria-pressed")=="true"
  page.locator("#xr-mrsha").click()
  assert page.evaluate("mock.mrsha===false") and page.locator("#xr-mrsha-countdown").is_hidden()
  page.locator("#xr-mrsha").click()
  assert page.evaluate("mock.mrsha===true") and page.locator("#xr-mrsha-countdown").is_hidden()
  assert not page.locator("#xr-overlay").evaluate("(el)=>el.classList.contains('portal-open')")
  page.wait_for_timeout(3000)
  assert not page.locator("#xr-overlay").evaluate("(el)=>el.classList.contains('portal-open')")
  page.wait_for_function("document.querySelector('#xr-overlay').classList.contains('portal-open')",timeout=4500)
  page.mouse.move(180,400);page.mouse.down();page.mouse.move(180,310,steps=6);page.mouse.up()
  assert page.evaluate("mock.height")==h and not page.locator("#auto-height").is_visible()
  def tracking(state,hint=0):
   page.evaluate("([state,hint])=>dispatchEvent(new CustomEvent('garden:ar-tracking',{detail:{state,hint,placed:true}}))",[state,hint])
  tracking("lost")
  assert page.locator("#xr-tracking-recovery").is_visible()
  assert not page.locator("#xr-overlay").evaluate("el=>el.classList.contains('portal-open')")
  page.wait_for_function("getComputedStyle(document.querySelector('#xr-tracking-recovery')).opacity==='1'")
  assert "step back" in page.locator("#xr-tracking-detail").inner_text() and page.locator("#xr-mrsha").is_disabled()
  tracking("lost",2)
  assert "visual details" in page.locator("#xr-tracking-detail").inner_text()
  assert "Screen" in page.locator("#xr-tracking-detail").inner_text()
  assert page.locator("#reset-ar").is_hidden() and page.locator("#reset-ar").is_disabled()
  assert page.locator("#exit-ar").is_visible() and page.locator("#exit-ar").is_enabled()
  tracking("searching")
  assert "golden rectangle" in page.locator("#xr-tracking-detail").inner_text()
  tracking("searching",2)
  assert "Screen" in page.locator("#xr-tracking-detail").inner_text()
  tracking("relocate")
  assert "Screen" in page.locator("#xr-tracking-detail").inner_text()
  tracking("searching")
  page.screenshot(path=str(out/"xr-recovery.png"))
  tracking("tracking")
  assert page.locator("#xr-tracking-recovery").is_hidden() and page.locator("#xr-mrsha").is_enabled()
  assert page.locator("#xr-overlay").evaluate("el=>el.classList.contains('portal-open')")
  assert page.locator("#reset-ar").is_visible() and page.locator("#reset-ar").is_enabled()
  page.locator("#xr-share").click()
  assert page.evaluate("copied.at(-1)==='https://arthurmougin.github.io/AR-Garden/'")
  icons(["xr-mute","xr-home","xr-share","reset-ar","exit-ar"])
  page.screenshot(path=str(out/"ar-open.png"))
  page.locator("#reset-ar").click();assert page.evaluate("mock.moves===1")
  assert page.locator("#xr-mrsha").is_hidden()
  assert not page.locator("#auto-height").is_visible()
  page.mouse.move(180,400);page.mouse.down();page.mouse.move(180,350,steps=6);page.mouse.up()
  assert page.evaluate("mock.height")>h and page.locator("#auto-height").is_visible()
  page.locator("#xr-mute").click();page.locator("#exit-ar").click()
  page.locator("#ready").wait_for();assert page.locator("#flat-enter-ar").is_enabled()
  assert page.locator("#ready-mute").get_attribute("aria-pressed")=="false"
  # Check direct prologue path, including refusal and then acceptance.
  page.goto(base+"&direct=1",wait_until="domcontentloaded")
  page.locator("#audio-silent").click()
  page.locator("#accept").click();page.locator("#begin").click();page.locator("#skip").click()
  page.locator("#enter-ar").wait_for(timeout=90000)
  mock_ar()
  page.evaluate("()=>{window.acceptAR=gardenFinal.enterAR;gardenFinal.enterAR=async()=>{throw Error('test initial refusal')}}")
  page.locator("#enter-ar").click()
  page.wait_for_function("document.body.dataset.stage==='dream' && !document.querySelector('#enter-ar').disabled")
  assert page.locator("#wake").is_visible()
  page.evaluate("()=>{gardenFinal.enterAR=window.acceptAR}")
  assert page.locator("#xr-dream-echo").is_hidden()
  page.locator("#enter-ar").click()
  page.wait_for_function("()=>{const el=document.querySelector('#xr-dream-echo'),s=getComputedStyle(el);return document.body.dataset.stage==='xr-waking'&&s.visibility==='visible'&&parseFloat(s.opacity)>.12&&parseFloat(s.filter.split('(')[1])>1}",timeout=2500)
  assert page.locator("#xr-dream-echo .line").all_text_contents()==page.locator("#dream .line").all_text_contents()
  assert page.locator("#xr-dream-echo [id]").count()==0
  page.screenshot(path=str(out/"xr-dream-dissolve.png"))
  page.wait_for_function("document.body.dataset.stage==='xr'",timeout=15000)
  assert page.locator("#xr-dream-echo").is_hidden() and page.locator("#xr-dream-echo .line").count()==0
  # A failed session end must leave the AR controls usable.
  page.evaluate("()=>{gardenFinal.exitAR=async()=>{throw Error('test end refusal')}}")
  page.locator("#xr-home").click()
  page.wait_for_function("!document.querySelector('#xr-home').disabled")
  assert page.evaluate("document.body.dataset.stage==='xr'")
  assert page.locator("#exit-ar").is_enabled()
  # Home must wait for the real end notification rather than reveal a title
  # underneath the still-running immersive camera.
  page.evaluate("""()=>{gardenFinal.exitAR=()=>new Promise(resolve=>{
   window.finishEnd=()=>{window.dispatchEvent(new Event('garden:ar-ended'));resolve()}
  })}""")
  page.locator("#xr-home").click()
  assert page.evaluate("document.body.dataset.stage==='xr'")
  assert page.locator("#xr-home").is_disabled() and page.locator("#exit-ar").is_disabled()
  page.evaluate("finishEnd()");page.locator("#warning").wait_for()
  assert page.locator("#xr-overlay").is_hidden()
  page.locator("#credits-link").click();page.locator("#credits").wait_for()
  # Unsupported capabilities must not expose dead navigation/sensor controls.
  unsupported=browser.new_page(viewport={"width":360,"height":800},reduced_motion="reduce")
  unsupported.add_init_script("Object.defineProperty(navigator,'xr',{configurable:true,value:undefined});Object.defineProperty(window,'DeviceOrientationEvent',{configurable:true,value:undefined})")
  unsupported.goto(base,wait_until="domcontentloaded")
  unsupported.locator("#audio-silent").click()
  unsupported.locator("#accept").click();unsupported.locator("#begin").click();unsupported.locator("#skip").click()
  unsupported.locator("#wake").wait_for(timeout=90000);unsupported.locator("#wake").click()
  unsupported.locator("#ready").wait_for(timeout=12000)
  assert unsupported.locator("#flat-enter-ar").is_hidden() and unsupported.locator("#recenter").is_hidden() and unsupported.locator("#motion").is_hidden()
  unsupported.close()
  assert not errors,errors
  print("NAVIGATION PASS: credits, stable setup, automatic flat door, accessible responsive icon bar, shared mute, flat/direct to AR denial/success, vertical swipe no tap, AR reset, flat return, Home from flat and XR, retained assets/consent, safe session-end failure, sharing, motion button location, delayed hints, locked open AR placement, XR dream dissolve and Mrsha toggle",flush=True)
  browser.close()
finally:server.shutdown()
