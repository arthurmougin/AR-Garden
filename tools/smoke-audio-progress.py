"""Test the actual in-button progress with a throttled production soundtrack."""
from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from functools import partial
from threading import Thread
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
import json,time

root=Path(__file__).resolve().parents[1]
mix=json.loads((root/'src/sound/production-mix.json').read_text(encoding='utf-8'))
theme=mix['settings']['cues']['theme']['asset']
size=mix['assets'][theme]['bytes']
duration=mix['assets'][theme]['duration']
class Throttled(SimpleHTTPRequestHandler):
    def log_message(self,*args):pass
    def copyfile(self,source,outputfile):
        if urlparse(self.path).path.endswith('/'+theme):
            try:
                while data:=source.read(96*1024):
                    outputfile.write(data);outputfile.flush();time.sleep(.065)
            except (BrokenPipeError,ConnectionResetError):
                pass
        else:super().copyfile(source,outputfile)
server=ThreadingHTTPServer(('127.0.0.1',0),partial(Throttled,directory=str(root/'.release-work')))
Thread(target=server.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{server.server_port}/final/'
chrome=Path(r'C:/Program Files/Google/Chrome/Application/chrome.exe')
try:
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=str(chrome) if chrome.exists() else None,headless=True,args=['--disable-background-networking'])
        def newpage():
            # New independent mobile profile, deliberately delay only theme decode.
            page=browser.new_page(viewport={'width':360,'height':800},device_scale_factor=1,has_touch=True,is_mobile=True)
            page.add_init_script(f"""window.__themeStarts=0;
                const start=AudioBufferSourceNode.prototype.start;
                AudioBufferSourceNode.prototype.start=function(...args){{if(Math.abs((this.buffer?.duration||0)-{duration})<.05)window.__themeStarts++;return start.apply(this,args);}};
                const decode=AudioContext.prototype.decodeAudioData;
                AudioContext.prototype.decodeAudioData=function(buffer,...more){{if(buffer.byteLength==={size})return new Promise(resolve=>setTimeout(resolve,1100)).then(()=>decode.call(this,buffer,...more));return decode.call(this,buffer,...more);}};""")
            page.goto(url,wait_until='domcontentloaded')
            return page
        progress="parseFloat(document.querySelector('#audio-enable').style.getPropertyValue('--audio-progress'))"
        page=newpage();errors=[];page.on('pageerror',lambda e: errors.append(str(e)))
        enable=page.locator('#audio-enable')
        enable.click()
        page.wait_for_function(f'{progress}>8 && {progress}<80',timeout=12000)
        first=page.evaluate(progress)
        assert enable.inner_text()=='Loading sound...',enable.inner_text()
        assert enable.is_disabled() and enable.get_attribute('aria-busy')=='true'
        assert page.locator('#audio-silent').is_enabled()
        page.wait_for_function(f'{progress}>{first}+10 && {progress}<90',timeout=12000)
        second=page.evaluate(progress)
        # Actual rendered fill (pseudo element), not just an attribute.
        fill=enable.evaluate("el=>parseFloat(getComputedStyle(el,'::before').width)/el.clientWidth")
        assert 0<fill<1,(first,second,fill)
        page.wait_for_function(f'{progress}===90 && document.querySelector("#audio-enable").textContent.includes("Preparing")',timeout=12000)
        assert enable.inner_text()=='Preparing sound...',enable.inner_text()
        assert page.locator('#audio-choice').is_visible() and page.evaluate('window.__themeStarts')==0
        page.locator('#audio-choice').wait_for(state='hidden',timeout=12000)
        assert page.evaluate('window.__themeStarts')==1
        assert enable.get_attribute('aria-busy') is None and enable.get_attribute('data-loading') is None
        assert not errors,errors
        print(f'PASS: downloaded-byte progress {first:.1f}% -> {second:.1f}%; rendered fill, decode status, real theme, and reset.',flush=True)
        page.close()
        page=newpage();page.locator('#audio-enable').click()
        page.wait_for_function(f'{progress}>5 && {progress}<85',timeout=12000)
        page.locator('#audio-silent').click();page.locator('#audio-choice').wait_for(state='hidden')
        # The silent sequence must not use the authored soundtrack timing.
        starts=page.evaluate("""Object.fromEntries([...document.querySelectorAll('[data-home-reveal]')].map(el=>[el.dataset.homeReveal,parseFloat(getComputedStyle(el).animationDelay)]))""")
        assert starts=={'title':0,'subtitle':.5,'spoiler':1,'actions':1.5,'credits':2},starts
        page.wait_for_timeout(2700)
        assert page.locator('#credits-link').is_visible()
        assert page.evaluate('window.__themeStarts')==0
        assert page.locator('#home-mute').get_attribute('aria-pressed')=='false'
        assert page.locator('#audio-enable').get_attribute('data-loading') is None
        print('PASS: continue silently during download, no late sound.',flush=True)
        page.close()
        page=newpage()
        page.route('**/'+theme,lambda route:route.abort())
        page.locator('#audio-enable').click()
        page.locator('#audio-choice-status').wait_for(state='visible',timeout=12000)
        assert page.locator('#audio-enable').is_enabled()
        assert page.locator('#audio-enable').get_attribute('data-loading') is None
        page.unroute('**/'+theme)
        page.locator('#audio-enable').click()
        page.locator('#audio-choice').wait_for(state='hidden',timeout=12000)
        assert page.evaluate('window.__themeStarts')==1
        print('PASS: failure clears progress, retry succeeds.',flush=True)
        browser.close()
finally:server.shutdown()
