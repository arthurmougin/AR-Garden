"""Portrait real-browser smoke check. Optional FINAL_URL for published HTTPS."""
from pathlib import Path
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
from threading import Thread
from playwright.sync_api import sync_playwright
import json, os, time
root=Path(__file__).resolve().parents[1]
out=root/'.release-work/final-smoke';out.mkdir(parents=True,exist_ok=True)
url=os.environ.get('FINAL_URL')
server=None
if not url:
    class QuietHandler(SimpleHTTPRequestHandler):
        def log_message(self,*args): pass
    server=ThreadingHTTPServer(('127.0.0.1',0),partial(QuietHandler,directory=str(root/'.release-work/final')))
    Thread(target=server.serve_forever,daemon=True).start()
    url=f'http://127.0.0.1:{server.server_port}/'
url+= ('&' if '?' in url else '?')+'debug=1&smoke='+str(int(time.time()))
chrome=Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')
errors=[];failed=[];requests=[];samples=[];frames=set()
try:
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=str(chrome) if chrome.exists() else None,headless=True,args=['--enable-webgl','--ignore-gpu-blocklist','--use-angle=d3d11','--disable-background-networking'])
        page=browser.new_page(viewport={'width':360,'height':800},device_scale_factor=3,has_touch=True,is_mobile=True,reduced_motion='no-preference')
        page.on('pageerror',lambda e: errors.append(str(e)))
        page.on('console',lambda m:errors.append(m.text) if m.type=='error' and ('THREE.' in m.text or 'Garden preparation failed' in m.text or 'Shader Error' in m.text) else None)
        page.on('response',lambda r:(requests.append({'url':r.url,'status':r.status}),failed.append((r.url,r.status)) if r.status>=400 and url.split('?')[0] in r.url else None))
        def sample(label):
            d=page.evaluate('window.gardenFinal.diagnostics');samples.append({'label':label,**d});frames.add(d['frame']);print(label,json.dumps(d),flush=True);return d
        page.goto(url,wait_until='domcontentloaded',timeout=45000)
        assert page.evaluate('window.isSecureContext')
        page.locator('#accept').click();page.locator('#begin').click();page.locator('#skip').click()
        page.locator('#wake').wait_for(timeout=120000);print('Assets ready',flush=True)
        page.locator('#wake').click()
        # The prologue remains visible and blurred during the first blink.
        page.wait_for_function("()=>{const s=getComputedStyle(document.querySelector('#entry'));return document.body.dataset.stage==='waking'&&s.visibility==='visible'&&parseFloat(s.opacity)>.12&&parseFloat(s.filter.split('(')[1])>1}",timeout=2000)
        page.screenshot(path=str(out/'dream-dissolve.png'))
        page.locator('#ready').wait_for(timeout=15000)
        assert not page.locator('#flat-mrsha').is_visible()
        page.wait_for_function("!document.querySelector('#place-screen').disabled && !document.querySelector('#place-screen').hidden",timeout=20000)
        page.screenshot(path=str(out/'door.png'));sample('door-closed')
        page.get_by_label('Lighting simulation').select_option('cool');page.wait_for_timeout(1500)
        sample('cool-light');page.screenshot(path=str(out/'door-cool.png'))
        page.evaluate("window.doorOpenedAt=0;window.addEventListener('garden:door-opened',()=>window.doorOpenedAt=performance.now(),{once:true})")
        page.locator('#place-screen').click()
        page.wait_for_function("window.gardenFinal.diagnostics.screen.openness > 0.82",timeout=30000)
        d=sample('door-open');assert not d['screen']['avatarVisible'] and d['ar']['openingDuration']>3.5,d;page.screenshot(path=str(out/'portal.png'))
        page.wait_for_function("window.gardenFinal.diagnostics.phase === 'inside'",timeout=20000)
        page.wait_for_timeout(1100);in_d=sample('inside');page.screenshot(path=str(out/'garden.png'))
        assert in_d['screen']['spillPower']>0 and in_d['screen']['lightingMode']=='demo',in_d
        assert not in_d['screen']['avatarVisible'],in_d
        assert page.locator('#flat-mrsha').is_visible()
        assert page.locator('#flat-mrsha-countdown').is_visible()
        assert 1<=int(page.locator('#flat-mrsha-countdown').inner_text())<=10
        assert page.locator('#flat-mrsha').get_attribute('aria-pressed')=='false'
        assert not in_d['screen']['avatarEnabled']
        badge=page.locator('#flat-mrsha-countdown').bounding_box();icon=page.locator('#flat-mrsha').bounding_box()
        assert icon['x']+icon['width']-badge['width']<badge['x']<icon['x']+icon['width'] and badge['y']<icon['y']<badge['y']+badge['height'],(icon,badge)
        assert page.locator('#flat-share').bounding_box()['y']>=icon['y']+icon['height']
        assert 79.9<=in_d['flatCamera']['verticalFov']<=80.01 and in_d['flatCamera']['horizontalFov']<45,in_d
        print('PORTRAIT FOV + BADGE PASS',flush=True)
        page.wait_for_function("gardenFinal.diagnostics.screen.avatarVisible",timeout=12000)
        delay=page.evaluate("performance.now()-window.doorOpenedAt")
        assert 9950<=delay<=10650,delay
        assert page.locator('#flat-mrsha').get_attribute('aria-pressed')=='true'
        assert page.locator('#flat-mrsha-countdown').is_hidden()
        print('MRSHA DELAY PASS',round(delay,1),'ms',flush=True)
        assert in_d['poseHold']==2 and abs(in_d['writingDuration']-16.808)<.01
        first=page.evaluate('performance.now()');page.wait_for_function('gardenFinal.diagnostics.frame===1',timeout=4000)
        assert 1900<=page.evaluate('performance.now()')-first<=2300
        page.get_by_label('Lighting simulation').select_option('warm');page.wait_for_timeout(1400)
        sample('warm-light')
        stop=time.monotonic()+in_d['writingDuration']+24
        finale=False;looped=False
        while time.monotonic()<stop:
            page.wait_for_timeout(550)
            d=page.evaluate('window.gardenFinal.diagnostics');frames.add(d['frame'])
            if d['frame']==5 and not finale:
                finale=True;sample('finale-start')
                page.wait_for_timeout(int((d['writingDuration']+1.6)*1000))
                d=sample('finale-writing');assert d['batchedWriting'] and d['calls']<=22,d;page.screenshot(path=str(out/'finale.png'))
            if finale and d['frame']==0:
                looped=True;sample('looped');break
        assert finale and looped,(frames,finale,looped)
        # Cancel a running loop, including the actual moving shader light.
        page.locator('#flat-mrsha').click()
        page.wait_for_function("!gardenFinal.diagnostics.screen.avatarVisible && gardenFinal.diagnostics.mrshaLightPower===0")
        assert page.locator('#flat-mrsha').get_attribute('aria-pressed')=='false'
        assert not page.locator('#flat-mrsha-countdown').is_visible()
        # Manual on/off must never schedule a countdown.
        page.locator('#flat-mrsha').click()
        assert page.locator('#flat-mrsha-countdown').is_hidden()
        page.wait_for_function("gardenFinal.diagnostics.screen.avatarVisible && gardenFinal.diagnostics.mrshaLightPower>0",timeout=1000)
        assert page.evaluate("gardenFinal.diagnostics.frame===0")
        assert page.locator('#flat-mrsha').get_attribute('aria-pressed')=='true'
        page.locator('#flat-mrsha').click()
        page.wait_for_timeout(10300)
        assert page.evaluate("!gardenFinal.diagnostics.screen.avatarVisible && gardenFinal.diagnostics.mrshaLightPower===0")
        assert page.locator('#flat-mrsha-countdown').is_hidden()
        # The explicit off preference survives reopening the door.
        page.locator('#leave-tour').click()
        page.wait_for_function("!document.querySelector('#place-screen').disabled")
        page.locator('#place-screen').click()
        page.locator('#flat-mrsha').wait_for(timeout=15000)
        assert page.locator('#flat-mrsha-countdown').is_hidden()
        assert page.locator('#flat-mrsha').get_attribute('aria-pressed')=='false'
        page.locator('#flat-mrsha').click()
        assert page.locator('#flat-mrsha-countdown').is_hidden()
        page.wait_for_function("gardenFinal.diagnostics.screen.avatarVisible && gardenFinal.diagnostics.mrshaLightPower>0",timeout=1000)
        # Reopening with Mrsha allowed starts the one automatic countdown.
        page.locator('#leave-tour').click()
        page.wait_for_function("!document.querySelector('#place-screen').disabled")
        page.locator('#place-screen').click()
        page.locator('#flat-mrsha-countdown').wait_for(timeout=15000)
        assert page.locator('#flat-mrsha').get_attribute('aria-pressed')=='false'
        page.locator('#flat-mrsha').click()
        assert page.locator('#flat-mrsha-countdown').is_hidden()
        page.wait_for_function("gardenFinal.diagnostics.screen.avatarVisible && gardenFinal.diagnostics.mrshaLightPower>0",timeout=1000)
        print('MRSHA TOGGLE + SHADER LIGHT PASS',flush=True)
        page.locator('#leave-tour').click()
        page.wait_for_function("document.querySelector('#place-screen').disabled === false")
        assert not page.locator('#flat-mrsha').is_visible()
        sample('returned')
        assert not any('.spz' in r['url'] or '/assets/models/' in r['url'] for r in requests)
        assert not errors and not failed,(errors,failed)
        report={'url':url,'samples':samples,'frames':sorted(frames),'errors':errors,'bad_responses':failed,'requests':requests,'physicalXR':False}
        (out/'report.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
        print('SMOKE PASS',json.dumps({'frames':sorted(frames),'requests':len(requests),'physicalXR':False}),flush=True)
        browser.close()
finally:
    if server:server.shutdown()
