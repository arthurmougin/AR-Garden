"""V3 visual timing and wake-mask verification on a narrow mobile viewport."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import json

root=Path(__file__).resolve().parents[1]
out=root/'docs'/'entry-preview'/'v3'
out.mkdir(parents=True,exist_ok=True)
chrome=Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')
url='http://127.0.0.1:5192/'
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=str(chrome) if chrome.exists() else None,headless=True,args=['--enable-unsafe-swiftshader','--disable-background-networking'])
    page=browser.new_page(viewport={'width':390,'height':844},device_scale_factor=1,has_touch=True,is_mobile=True)
    errors=[]
    page.on('pageerror',lambda e: errors.append(str(e)))
    page.goto(url,wait_until='domcontentloaded')
    assert page.locator('#warning-title').inner_text()=='AR Garden'
    page.wait_for_timeout(350)
    early=page.locator('#warning [data-reveal="2"]').evaluate('(e)=>getComputedStyle(e).opacity')
    page.screenshot(path=str(out/'01-title-first.png'))
    page.wait_for_timeout(2100)
    page.screenshot(path=str(out/'02-warning.png'))
    assert float(early)<.1
    page.locator('#accept').click()
    page.wait_for_timeout(2450)
    assert 'Garden of' in page.locator('#setup-title').inner_text()
    page.screenshot(path=str(out/'03-setup.png'))
    page.locator('#begin').click()
    page.wait_for_timeout(1100)
    assert page.locator('.line.revealed').count()==1
    page.screenshot(path=str(out/'04-dream-line1.png'))
    page.wait_for_timeout(2250)
    assert page.locator('.line.revealed').count()==2
    page.screenshot(path=str(out/'05-dream-line2.png'))
    page.locator('#wake').wait_for(timeout=90000)
    assert page.locator('.line.revealed').count()==3
    assert all(v.startswith('[') and v.endswith(']') for v in page.locator('.dream-lines .line').all_text_contents())
    page.screenshot(path=str(out/'06-dream-done.png'))
    page.locator('#wake').click()
    assert page.evaluate('document.body.dataset.stage')=='waking'
    duration=page.locator('#eyelids .wake-mask').evaluate('(e)=>getComputedStyle(e).animationDuration')
    assert duration=='4.8s',duration
    assert page.evaluate("CSS.supports('mask-composite','exclude')")
    page.wait_for_timeout(1930)
    assert page.evaluate('document.body.dataset.stage')=='waking'
    page.screenshot(path=str(out/'07-first-opening.png'))
    page.wait_for_timeout(1040)
    page.screenshot(path=str(out/'08-second-blink.png'))
    page.wait_for_timeout(900)
    page.screenshot(path=str(out/'09-second-opening.png'))
    page.locator('#ready').wait_for(timeout=10000)
    page.screenshot(path=str(out/'10-ready.png'))
    assert not errors,errors
    result={'title':True,'staggered_entry':True,'line_by_line':True,'wake_duration':duration,'mask_supported':True,'page_errors':errors}
    page.close()
    small=browser.new_page(viewport={'width':320,'height':530},device_scale_factor=1,is_mobile=True,has_touch=True,reduced_motion='reduce')
    small.goto(url,wait_until='domcontentloaded')
    assert small.evaluate('document.documentElement.scrollWidth <= innerWidth')
    small.locator('#accept').click()
    small.locator('#begin').click()
    small.wait_for_timeout(1000)
    assert small.locator('.line.revealed').count()==1
    small.locator('#skip').click()
    small.locator('#wake').wait_for(timeout=90000)
    small.locator('#wake').click()
    small.locator('#ready').wait_for()
    result['small_screen_and_reduced_motion']=True
    small.close()
    browser.close()
    print(json.dumps(result),flush=True)
