import pathlib,subprocess,time,urllib.request
from playwright.sync_api import sync_playwright
base=pathlib.Path(__file__).resolve().parents[1]
server=subprocess.Popen(["cmd","/c","npm","run","dev","--","--host","127.0.0.1","--port","4179","--strictPort"],cwd=base,stdout=subprocess.DEVNULL,stderr=subprocess.STDOUT,creationflags=subprocess.CREATE_NO_WINDOW)
try:
 for _ in range(60):
  try:
   urllib.request.urlopen("http://127.0.0.1:4179/",timeout=1);break
  except Exception:time.sleep(.25)
 with sync_playwright() as pw:
  browser=pw.chromium.launch(headless=True,executable_path=r'C:\Program Files\Google\Chrome\Application\chrome.exe',args=['--enable-unsafe-swiftshader','--disable-background-networking'])
  page=browser.new_page(viewport={"width":390,"height":844},device_scale_factor=1)
  page.emulate_media(reduced_motion="reduce")
  errors=[]
  page.on("pageerror",lambda e: errors.append(str(e)))
  page.on("console",lambda msg: errors.append("console: "+msg.text) if msg.type=="error" else None)
  page.goto("http://127.0.0.1:4179/",wait_until="domcontentloaded")
  page.locator("#accept").click()
  page.locator("#begin").click()
  page.locator("#skip").click()
  page.locator("#wake").wait_for(state="visible",timeout=60000)
  page.locator("#wake").click()
  page.locator("#ready").wait_for(state="visible",timeout=15000)
  print("READY:",page.locator("#ready-title").inner_text())
  print("BUTTON:",page.locator("#place-screen").inner_text())
  page.screenshot(path=str(base/"docs"/"entry-preview"/"v4-door-closed.png"))
  page.locator("#place-screen").click()
  page.wait_for_timeout(5200)
  print("TOUR:",page.locator("#entry-status").inner_text())
  print("RETURN_VISIBLE:",page.locator("#leave-tour").is_visible())
  page.screenshot(path=str(base/"docs"/"entry-preview"/"v5-inside-garden.png"))
  page.mouse.move(260,400)
  page.mouse.down()
  page.mouse.move(80,320,steps=12)
  page.mouse.up()
  page.screenshot(path=str(base/"docs"/"entry-preview"/"v5-rotated-garden.png"))
  page.locator("#leave-tour").click()
  print("RETURN:",page.locator("#entry-status").inner_text())
  page.screenshot(path=str(base/"docs"/"entry-preview"/"v5-return-door.png"))
  print("ERRORS",errors)
  browser.close()
finally:
 server.terminate()
