"""Repeatable V3 browser check. Start Grass Lab first. Optional: --benchmark."""
from pathlib import Path
import json, sys
from playwright.sync_api import sync_playwright
base=Path(__file__).resolve().parent
out=base/'previews'/'v3';out.mkdir(parents=True,exist_ok=True)
chrome=Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')
errors=[]
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=str(chrome) if chrome.exists() else None,
      headless=True,args=['--disable-background-networking','--enable-unsafe-swiftshader'])
    page=browser.new_page(viewport={'width':1280,'height':800},device_scale_factor=1)
    page.on('console',lambda m:errors.append(m.text[:4000]) if m.type=='error' else None)
    page.on('pageerror',lambda e: errors.append(str(e)))
    try:
        page.goto('http://127.0.0.1:5188/grass-lab.html',wait_until='domcontentloaded',timeout=20000)
        page.wait_for_function('window.grassLab?.ready === true',timeout=65000)
        page.wait_for_timeout(2000)
        first=page.evaluate('window.grassLab.stats')
        print('READY',json.dumps(first),flush=True)
        page.screenshot(path=str(out/'hill-entrance-final.png'))
        for view in ['portal','shaft','ceiling','hill','shore','jungle','mushroom','aerial']:
            page.evaluate(f"window.grassLab.setView('{view}')")
            page.wait_for_timeout(600);page.screenshot(path=str(out/(view+'-final.png')))
        page.evaluate("window.grassLab.setLighting('meadow')")
        page.evaluate("window.grassLab.setView('entrance')")
        page.wait_for_timeout(700);page.screenshot(path=str(out/'meadow-entrance-final.png'))
        page.evaluate("window.grassLab.setAim(15,35)")
        page.evaluate("window.grassLab.setSpread(10)")
        page.evaluate("window.grassLab.setAmbient(2.1)")
        page.evaluate("window.grassLab.setView('shaft')")
        page.wait_for_timeout(800);page.screenshot(path=str(out/'custom-light-final.png'))
        page.locator('#azimuth').evaluate("(e)=>{e.value=-20;e.dispatchEvent(new Event('input',{bubbles:true}))}")
        page.wait_for_timeout(4000)
        assert page.evaluate('window.grassLab.stats.azimuth')==-20
        page.reload(wait_until='domcontentloaded')
        page.wait_for_function('window.grassLab?.ready === true',timeout=65000)
        persist=page.evaluate('window.grassLab.stats')
        assert persist['azimuth']==-20 and persist['tilt']==35 and persist['spread']==10 and persist['ambient']==2.1
        assert first['instances']==persist['instances']==244216
        print('PERSISTED',json.dumps(persist),flush=True)
        if '--benchmark' in sys.argv:
            page.evaluate("window.grassLab.setAmbient(1.55)")
            page.evaluate("window.grassLab.setSpread(4)")
            page.evaluate("window.grassLab.setLighting('hill')")
            page.evaluate("window.grassLab.setView('entrance')")
            page.locator('#benchmark').scroll_into_view_if_needed();page.locator('#benchmark').click()
            page.wait_for_function("window.grassLab.benchmark?.length===5 && !document.getElementById('benchmark').disabled",timeout=120000)
            balanced=page.evaluate('window.grassLab.benchmark')
            page.evaluate("window.grassLab.setQuality('mobile')")
            page.evaluate("window.grassLab.setView('portal')")
            page.locator('#benchmark').click()
            page.wait_for_function("window.grassLab.benchmark?.length===5 && !document.getElementById('benchmark').disabled",timeout=120000)
            mobile=page.evaluate('window.grassLab.benchmark')
            print('BALANCED',json.dumps(balanced),flush=True);print('MOBILE',json.dumps(mobile),flush=True)
            (out/'benchmark.json').write_text(json.dumps({'balanced_entrance':balanced,'mobile_portal':mobile,'note':'V3 lighting, PC Chrome. Not actual XR.'},indent=2))
        errors.extend(page.evaluate('window.grassLab.errors'))
        print('ERRORS',json.dumps(errors),flush=True)
        (out/'smoke-final.json').write_text(json.dumps({'default':first,'persisted':persist,'errors':errors},indent=2))
    finally:
        browser.close()
if errors: raise SystemExit('Browser diagnostics reported errors.')
