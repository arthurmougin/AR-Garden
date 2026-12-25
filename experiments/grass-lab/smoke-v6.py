from pathlib import Path
import json
from playwright.sync_api import sync_playwright
base=Path(__file__).resolve().parent
out=base/'previews/v6';out.mkdir(parents=True,exist_ok=True)
chrome=Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')
errors=[]
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=str(chrome) if chrome.exists() else None,headless=True,args=['--disable-background-networking','--enable-unsafe-swiftshader'])
 page=browser.new_page(viewport={'width':1280,'height':800},device_scale_factor=1)
 page.on('console',lambda m:errors.append(m.text[:3000]) if m.type=='error' else None)
 page.on('pageerror',lambda e:errors.append(str(e)))
 try:
  page.goto('http://127.0.0.1:5188/grass-lab.html',wait_until='domcontentloaded',timeout=20000)
  try:page.wait_for_function('window.grassLab?.ready === true',timeout=65000)
  except Exception:
   print('STATUS',page.locator('#status').inner_text(),page.locator('#loading').inner_text(),errors,flush=True);raise
  page.wait_for_timeout(1200)
  first=page.evaluate('window.grassLab.stats');print('READY',json.dumps(first),flush=True)
  page.screenshot(path=str(out/'entrance.png'))
  for v in ['portal','flower','hill','acacia','mushroom']:
   page.evaluate(f"window.grassLab.setView('{v}')");page.wait_for_timeout(400);page.screenshot(path=str(out/(v+'.png')))
  page.evaluate("window.grassLab.setView('mushroom')");page.locator('#pause').check();page.wait_for_timeout(500)
  page.evaluate("window.grassLab.setMushroomLight(0)");page.wait_for_timeout(400);page.screenshot(path=str(out/'mushroom-light-off.png'))
  page.evaluate("window.grassLab.setMushroomLight(1)");page.wait_for_timeout(400);page.screenshot(path=str(out/'mushroom-light-on.png'))
  page.evaluate("window.grassLab.setMushroomLight(2)");page.wait_for_timeout(400);page.screenshot(path=str(out/'mushroom-light-high.png'))
  page.evaluate("window.grassLab.setMushroomLight(1)")
  page.locator('#fungus').uncheck();assert page.evaluate('window.grassLab.stats.mushroomLight')==0
  page.locator('#fungus').check();assert page.evaluate('window.grassLab.stats.mushroomLight')==1
  page.evaluate("window.grassLab.setView('entrance')");page.wait_for_timeout(500);page.screenshot(path=str(out/'final-entrance.png'))
  page.evaluate("window.grassLab.setAmbient(.6)");page.wait_for_timeout(500);page.screenshot(path=str(out/'entrance-low-ambient.png'))
  page.evaluate("window.grassLab.setAmbient(2.9)");page.wait_for_timeout(500)
  print('FINAL',json.dumps(page.evaluate('window.grassLab.stats')),flush=True)
  print('ERRORS',json.dumps(errors+page.evaluate('window.grassLab.errors')),flush=True)
 finally:browser.close()
if errors:raise SystemExit(1)

