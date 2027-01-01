'''Render the repaired mushroom meadow from the real portrait flat camera.

Optionally substitute the original object buffer to capture the same view
before the repair, without changing or redeploying any other asset.
'''
from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from functools import partial
from threading import Thread
from playwright.sync_api import sync_playwright
import argparse, subprocess, json

root=Path(__file__).resolve().parents[1]
out=root/'.release-work/mushroom-review'
out.mkdir(parents=True,exist_ok=True)
parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--baseline-ref',help='Optional Git revision containing the previous card buffer')
args=parser.parse_args()
baseline=subprocess.check_output(['git','show',args.baseline_ref+':public/assets/portal-25d/hybrid-objects.bin'],cwd=root) if args.baseline_ref else None
class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*a):pass
server=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=str(root/'.release-work/final')))
Thread(target=server.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{server.server_port}/?debug=1'
chrome=Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')
errors=[];results={}
try:
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=str(chrome) if chrome.exists() else None,headless=True,args=['--enable-webgl','--ignore-gpu-blocklist','--use-angle=d3d11'])
        for label,buffer in ([('before',baseline)] if baseline is not None else [])+[('after',None)]:
            page=browser.new_page(viewport={'width':360,'height':800},device_scale_factor=3,has_touch=True,is_mobile=True,reduced_motion='reduce')
            page.on('pageerror',lambda e:errors.append(str(e)))
            if buffer is not None:
                page.route('**/hybrid-objects.bin*',lambda route:route.fulfill(status=200,content_type='application/octet-stream',body=buffer))
            page.goto(url,wait_until='domcontentloaded')
            page.locator('#accept').click();page.locator('#begin').click();page.locator('#skip').click()
            page.locator('#wake').wait_for(timeout=90000);page.locator('#wake').click()
            page.locator('#ready').wait_for(timeout=15000)
            page.wait_for_function("!document.querySelector('#place-screen').disabled")
            page.locator('#place-screen').click()
            page.wait_for_function("gardenFinal.diagnostics.phase==='inside'",timeout=35000)
            page.evaluate("gardenFinal.setMrshaEnabled(false)")
            page.mouse.move(100,435);page.mouse.down();page.mouse.move(260,435,steps=8);page.mouse.up()
            page.wait_for_function("gardenFinal.diagnostics.flatCamera.yaw>.45",timeout=3000)
            page.wait_for_timeout(800)
            d=page.evaluate("gardenFinal.diagnostics")
            assert d['screen']['avatarVisible']==False and d['mrshaLightPower']==0
            assert d['calls']<=20 and d['triangles']<50000,d
            results[label]=d
            page.screenshot(path=str(out/(label+'.png')),clip={'x':0,'y':245,'width':360,'height':315})
            print(label,'yaw',d['flatCamera']['yaw'],'calls',d['calls'],'tris',d['triangles'],flush=True)
            page.close()
        browser.close()
    assert not errors,errors
    if baseline is not None:
        for key in ['calls','triangles']:
            assert results['before'][key]==results['after'][key],key
        assert abs(results['before']['flatCamera']['yaw']-results['after']['flatCamera']['yaw'])<.001
    (out/'report.json').write_text(json.dumps(results,indent=2),encoding='utf-8')
    print('MUSHROOM VIEW PASS',flush=True)
finally:
    server.shutdown()
