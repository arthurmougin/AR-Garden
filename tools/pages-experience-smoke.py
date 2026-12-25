"""Check the real GitHub Pages deployment, including all runtime GLBs."""
from pathlib import Path
from urllib.request import urlopen
from urllib.error import HTTPError, URLError
from playwright.sync_api import sync_playwright
import time, json

URL = 'https://arthurmougin.github.io/AR-Garden/experience/'
for attempt in range(36):
    try:
        with urlopen(URL+'?deploy-check='+str(int(time.time())), timeout=15) as response:
            html = response.read()
            if response.status == 200 and b'AR Garden' in html and b'wake-mask' in html and b'Wake up in AR' in html:
                print('Pages HTTP 200: correct entry', flush=True)
                break
    except (HTTPError, URLError):
        pass
    time.sleep(5)
else:
    raise RuntimeError('Pages did not serve the new entry within the verification window')

chrome = Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=str(chrome) if chrome.exists() else None,headless=True,
        args=['--enable-unsafe-swiftshader','--disable-background-networking'])
    page=browser.new_page(viewport={'width':390,'height':844},device_scale_factor=1,has_touch=True,is_mobile=True,reduced_motion='reduce')
    errors, models = [], {}
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('response', lambda r: models.update({r.url:r.status}) if r.url.endswith('.glb') else None)
    page.goto(URL+'?v=3',wait_until='domcontentloaded',timeout=30000)
    assert page.evaluate('window.isSecureContext'), 'Site must be HTTPS'
    assert page.get_by_role('heading', name='AR Garden', exact=True).is_visible()
    assert page.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--wake-duration').trim()") == '4800ms'
    page.locator('#accept').click()
    page.locator('#begin').click()
    page.locator('#wake').wait_for(timeout=90000)
    assert len(models)==3 and all(status==200 for status in models.values()), models
    page.locator('#wake').click()
    page.locator('#ready').wait_for(timeout=10000)
    page.touchscreen.tap(232,380)
    page.locator('#place-screen').click()
    assert page.locator('#ready-title').inner_text()=='Door placed.'
    assert not errors,errors
    result={'https':True,'models':models,'mobile_screen_flow':'passed','page_errors':errors}
    print(json.dumps(result),flush=True)
    browser.close()
