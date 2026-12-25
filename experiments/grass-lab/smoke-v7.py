from pathlib import Path
import json
from playwright.sync_api import sync_playwright
base=Path(__file__).resolve().parent
out=base/'previews/v7';out.mkdir(parents=True,exist_ok=True)
chrome=Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')
errors=[]
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=str(chrome) if chrome.exists() else None,headless=True,args=['--disable-background-networking','--enable-unsafe-swiftshader'])
 page=browser.new_page(viewport={'width':1280,'height':800},device_scale_factor=1)
 page.on('console',lambda m:errors.append(m.text[:3000]) if m.type=='error' else None)
 page.on('pageerror',lambda e:errors.append(str(e)))
 try:
  page.goto('http://127.0.0.1:5188/grass-lab.html',wait_until='domcontentloaded',timeout=20000)
  try:page.wait_for_function('window.grassLab?.ready === true',timeout=90000)
  except Exception:
   print('STATUS',page.locator('#status').inner_text(),page.locator('#loading').inner_text(),errors,flush=True);raise
  page.wait_for_timeout(800)
  first=page.evaluate('window.grassLab.stats');gpu=page.evaluate('window.grassLab.getGPU()')
  print('READY',json.dumps(first),flush=True);print('GPU',json.dumps(gpu),flush=True)
  page.locator('#pause').check()
  results={}
  for view in ['entrance','flower']:
   page.evaluate(f"window.grassLab.setView('{view}')")
   for mode in ['painted','original','off']:
    page.locator('#flowerMode').select_option(mode);page.wait_for_timeout(500)
    assert page.evaluate('window.grassLab.stats.flowerMode')==mode
    page.screenshot(path=str(out/(view+'-'+mode+'.png')))
   page.locator('#flowerMode').select_option('painted')
   page.locator('#benchmarkFlowers').click()
   page.wait_for_function("!document.getElementById('benchmarkFlowers').disabled",timeout=60000)
   results[view]=page.evaluate('window.grassLab.flowerBenchmark')
   assert results[view]['view']==view
   print('BENCH',json.dumps(results[view]),flush=True)
  page.evaluate("window.grassLab.setView('entrance')")
  page.evaluate("window.grassLab.setFlowerMode('original')")
  page.wait_for_timeout(700)
  with_grass=page.evaluate('window.grassLab.measureFrameCost(2200)')
  page.evaluate("window.grassLab.setStyle('off')");page.wait_for_timeout(700)
  no_grass=page.evaluate('window.grassLab.measureFrameCost(2200)')
  print('GRASS',json.dumps({'on':with_grass,'off':no_grass}),flush=True)
  data={'initial':first,'gpu':gpu,'flowers':results,'grass':{'on':with_grass,'off':no_grass},'errors':errors+page.evaluate('window.grassLab.errors')}
  (out/'benchmark.json').write_text(json.dumps(data,indent=2))
  print('ERRORS',json.dumps(data['errors']),flush=True)
 finally:browser.close()
if errors:raise SystemExit(1)
