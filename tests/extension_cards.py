"""Offline card navigation, independent of message delivery."""
import shutil
import tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
from extension_fixture import ROOT, TOP, HTTP, CHAT, intercept, wait_for_extension, open_panel

with tempfile.TemporaryDirectory() as td, sync_playwright() as pw:
    ext = Path(td)/'extension'
    shutil.copytree(ROOT/'submission-extension', ext)
    ctx = pw.chromium.launch_persistent_context(
        str(Path(td)/'profile'), channel='chromium', headless=True,
        args=[f'--disable-extensions-except={ext}', f'--load-extension={ext}'],
        viewport={'width':1440,'height':900})
    try:
        ctx.route(HTTP, intercept)
        page = ctx.pages[0]
        page.set_default_timeout(6000)
        wait_for_extension(ctx)
        page.goto(TOP)
        panel = open_panel(page)
        images = panel.locator('.card img')
        assert images.count() == 7
        images.evaluate_all("items => Promise.all(items.map(image => image.decode()))")

        def check(n):
            assert panel.inner_text('nav output') == f'{n} / 7'
            assert panel.inner_text('[aria-current] h2') == ['게임센터','운세','보드게임','도서관','백화점','축제','캠핑'][n-1]
            assert panel.is_disabled('#prev') == (n==1)
            assert panel.is_disabled('#next') == (n==7)
            if n==7:
                assert panel.locator('[aria-current] .caption span').text_content() == '우리 캠핑 가서 고기나 구워 먹을까?'
            assert panel.is_disabled('#enter') == (n>3)
            if n>3:
                assert panel.inner_text('#enter span') == '준비 중'
                panel.locator('[aria-current] .art').evaluate("""async art => {
                    const top = getComputedStyle(art, '::before').backgroundImage;
                    if (art.offsetTop > 0) {
                        if (top === 'none') throw Error('Missing card background');
                        const image = new Image();
                        image.src = top.slice(5,-2);
                        await image.decode();
                    }
                }""")

        def drag(dx):
            page.wait_for_timeout(550)
            box = panel.locator('[aria-current]').bounding_box()
            x,y = box['x']+box['width']/2,box['y']+box['height']/2
            page.mouse.move(x,y)
            page.mouse.down()
            page.mouse.move(x+dx,y,steps=6)
            page.mouse.up()

        check(1)
        panel.press('#enter','ArrowLeft')
        drag(100)
        check(1)
        drag(-100)
        check(2)
        page.wait_for_timeout(550)
        deck = panel.locator('#deck').bounding_box()
        side = panel.locator('.card').nth(2).bounding_box()
        right = min(deck['x']+deck['width'], side['x']+side['width'])
        assert right > side['x']
        page.mouse.click((side['x']+right)/2, side['y']+side['height']/3)
        check(3)
        panel.click('#next')
        check(4)
        panel.press('#next','ArrowRight')
        check(5)
        panel.click('#next')
        check(6)
        panel.click('#next')
        check(7)
        panel.press('#prev','ArrowRight')
        drag(-100)
        check(7)
        drag(100)
        check(6)
        panel.click('#prev')
        check(5)
        for n in (4,3,2,1):
            panel.click('#prev')
            check(n)
        assert page.frame(url=CHAT).evaluate('count') == 0
        print('PASS seven cards, navigation limits, preview-only cards, no messages')
    finally:
        ctx.close()
