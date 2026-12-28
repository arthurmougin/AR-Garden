"""Simulate slow cellular loading and verify the discreet menu preload."""
from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from functools import partial
from threading import Thread
from playwright.sync_api import sync_playwright
from collections import Counter
import json
root=Path(__file__).resolve().parents[1]
class Quiet(SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
server=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=str(root/'.release-work/final')))
Thread(target=server.serve_forever,daemon=True).start()
try:
 with sync_playwright() as p:
  browser=p.chromium.launch(executable_path=r'C:\Program Files\Google\Chrome\Application\chrome.exe',headless=True,args=['--enable-webgl','--ignore-gpu-blocklist','--use-angle=d3d11','--disable-background-networking'])
  page=browser.new_page(viewport={'width':360,'height':800},device_scale_factor=3,has_touch=True,is_mobile=True,reduced_motion='reduce')
  cdp=page.context.new_cdp_session(page)
  cdp.send('Network.enable')
  cdp.send('Network.emulateNetworkConditions',{'offline':False,'latency':120,'downloadThroughput':450000,'uploadThroughput':180000})
  requests=[];errors=[]
  page.on('request',lambda r:requests.append(r.url))
  page.on('pageerror',lambda e:errors.append(str(e)))
  page.goto(f'http://127.0.0.1:{server.server_port}/?debug=1',wait_until='domcontentloaded')
  # Wait for the first asset request while still on the warning menu.
  for _ in range(60):
   if any('door-lite.glb' in x for x in requests):break
   page.wait_for_timeout(100)
  assert any('door-lite.glb' in x for x in requests) and page.locator('#warning').is_visible()
  page.locator('#accept').click();page.locator('#begin').click()
  assert page.locator('#load-progress').is_visible()
  page.locator('#skip').click()
  assert page.locator('#load-progress').is_visible() and page.locator('#wake').is_hidden()
  page.locator('#wake').wait_for(timeout=90000)
  assert page.locator('#load-progress').is_hidden()
  counts=Counter(x.split('?')[0] for x in requests if '/assets/portal-25d/' in x or '/assets/gaussian-experience/' in x)
  assert max(counts.values())==1 and not errors,(counts,errors)
  print('SLOW PRELOAD PASS: started on warning, visible during menu and prologue, visible after skip,',len(counts),'assets requested once',flush=True)
  browser.close()
finally:server.shutdown()
