"""Verify the ordinary production route with a clean, portrait browser and real audio."""
from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from functools import partial
from threading import Thread
from playwright.sync_api import sync_playwright
import json,os
root=Path(__file__).resolve().parents[1]
mix=json.loads((root/'src/sound/production-mix.json').read_text(encoding='utf-8'))
assets=mix['assets']; cfg=mix['settings']['cues']
class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*args):pass
server=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=str(root/'.release-work')))
Thread(target=server.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{server.server_port}/final/'
chrome=Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')
errors=[];failed=[];seen=set()
try:
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=str(chrome) if chrome.exists() else None,headless=True,args=['--enable-webgl','--ignore-gpu-blocklist','--use-angle=d3d11','--disable-background-networking'])
        page=browser.new_page(viewport={'width':360,'height':800},device_scale_factor=1,has_touch=True,is_mobile=True)
        page.add_init_script('''window.__starts=[];const real=AudioBufferSourceNode.prototype.start;AudioBufferSourceNode.prototype.start=function(...args){window.__starts.push({length:this.buffer?.duration,offset:args[1]||0,when:args[0]||0});return real.apply(this,args);};''')
        page.on('pageerror',lambda e: errors.append(str(e)))
        page.on('response',lambda r:(seen.add(r.url.split('/final/')[-1].split('?')[0]),failed.append((r.url,r.status)) if r.status>=400 else None) if '/final/assets/sound/' in r.url else None)
        page.goto(url,wait_until='domcontentloaded',timeout=45000)
        page.locator('#audio-enable').click()
        page.locator('#audio-choice').wait_for(state='hidden',timeout=25000)
        assert page.locator('#home-mute').get_attribute('aria-pressed')=='true'
        assert cfg['theme']['asset'] in seen
        print('PRODUCTION AUDIO OPT-IN PASS: fresh browser, ordinary /final/ route, real theme scheduled',flush=True)
        page.locator('#accept').click();page.locator('#begin').click()
        page.locator('#skip').click()
        page.locator('#wake').wait_for(timeout=90000);page.locator('#wake').click()
        page.locator('#ready').wait_for(timeout=20000)
        page.wait_for_function("!document.querySelector('#place-screen').disabled && !document.querySelector('#place-screen').hidden",timeout=25000)
        page.locator('#place-screen').click()
        page.locator('#flat-mrsha').wait_for(timeout=25000)
        # User-facing sequence runs in the real renderer, not an editor shortcut.
        page.wait_for_function("document.querySelector('#flat-mrsha').getAttribute('aria-pressed')==='true'",timeout=15000)
        print('ORDINARY MOBILE FLOW PASS: garden opened, Mrsha enabled',flush=True)
        # Observe live source starts through the final underline.
        underline=assets[cfg['write.1052']['asset']]['duration']
        page.wait_for_function('d=>window.__starts.some(s=>Math.abs(s.length-d)<.035&&s.offset>=.04)',arg=underline,timeout=50000)
        starts=page.evaluate('window.__starts')
        terrible=assets[cfg['write.1039']['asset']]['duration']
        terr=[s for s in starts if abs(s['length']-terrible)<.03]
        music=assets[cfg['mrsha.music']['asset']]['duration']
        assert any(abs(s['length']-music)<.05 for s in starts),starts
        assert len(terr)>=11,(len(terr),terr)
        expected={cfg[id]['asset'] for id in ('theme','dream','room','garden.wind','garden.pond','garden.leaves','mrsha.music','write.1037','write.1053','write.1038','write.1039','write.1052')}
        assert expected<=seen,(expected-seen)
        assert not errors and not failed,(errors,failed)
        print('LIVE AUDIO PASS:',len(terr),'terrible strokes triggered; music and final underline triggered; all expected assets loaded.',flush=True)
        browser.close()
finally:server.shutdown()

