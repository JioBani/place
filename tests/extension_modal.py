"""Headless, offline popup regression with the real tarot module."""
import tempfile
import sys
import shutil
from pathlib import Path
from playwright.sync_api import sync_playwright
from extension_fixture import ROOT, TOP, CHAT, HTTP, intercept, wait_for_extension, open_panel

with tempfile.TemporaryDirectory() as td, sync_playwright() as pw:
    ext=Path(td)/'extension'
    shutil.copytree(ROOT/'submission-extension',ext)
    ctx=pw.chromium.launch_persistent_context(str(Path(td)/'profile'),channel='chromium',headless=True,
        args=[f'--disable-extensions-except={ext}',f'--load-extension={ext}'],viewport={'width':1440,'height':900})
    try:
        ctx.route(HTTP,intercept)
        page=ctx.new_page()
        errors=[]
        page.on('pageerror',lambda e: errors.append(str(e)))
        page.set_default_timeout(5000)
        wait_for_extension(ctx)
        page.goto(TOP)
        panel = open_panel(page)
        chat=page.frame(url=CHAT)
        panel.click('#next')
        page.wait_for_timeout(550)
        panel.click('#enter')
        panel.fill('#question','오늘의 운세는?')
        panel.click('form button')
        choose=panel.locator('#stage[data-phase=choose]')
        choose.wait_for(timeout=16000)
        dialogs=[]
        def handle(dialog):
            dialogs.append(dialog.type)
            dialog.dismiss()
        page.on('dialog',handle)
        page.evaluate('location.reload()')
        page.wait_for_timeout(250)
        assert dialogs==['beforeunload'],dialogs
        page.close(run_before_unload=True)
        page.wait_for_timeout(250)
        assert dialogs.pop()=='beforeunload' and len(dialogs)==1
        page.evaluate("""() => {
            document.querySelector('h3').innerHTML='<a href="/ko/rooms/other"><span>다른 방</span></a>';
            document.body.dataset.room='local';
            document.addEventListener('click',event=>{
                const link=event.target.closest('a');
                if(!link) return;
                event.preventDefault();
                document.body.dataset.room='other';
                document.querySelector('h3').textContent='다른 방으로 이동';
                history.pushState({},'',link.href);
            });
        }""")
        page.click('a span')
        assert page.url==TOP and dialogs.pop()=='confirm',dialogs
        assert page.locator('body').get_attribute('data-room')=='local'
        panel.evaluate("document.querySelector('#close').click()")
        page.wait_for_timeout(200)
        assert dialogs.pop()=='confirm'
        panel.click('#back')
        panel.click('#stay')
        choose.wait_for()
        chat.fill('textarea','보관할 초안')
        page.evaluate("""() => {
            document.body.insertAdjacentHTML('afterbegin','<div style="position:fixed;inset:0;z-index:-1"></div>');
            document.body.insertAdjacentHTML('beforeend','<div style="position:fixed;top:0;right:0">알림</div>');
        }""")
        page.wait_for_timeout(150)
        assert page.locator('body').bounding_box()['width']<500
        page.evaluate("""() => {
            document.body.insertAdjacentHTML('beforeend','<div role="dialog" style="opacity:0">숨김</div><div role="dialog" style="position:fixed;left:-900px">밖</div><div id="tip" popover="manual">도움말</div>');
            document.querySelector('#tip').showPopover();
            document.body.insertAdjacentHTML('beforeend','<div role="dialog" style="position:fixed;top:0;left:200px"><button>메뉴</button></div>');
        }""")
        page.wait_for_timeout(250)
        assert page.locator('body').bounding_box()['width']<500,'hidden or tooltip'
        page.evaluate("document.querySelector('#tip').hidePopover()")
        page.evaluate("""() => {
            document.body.insertAdjacentHTML('beforeend','<button id="sheet" style="position:fixed;top:0;left:0;width:480px;height:100vh">닫기</button>');
            document.querySelector('#sheet').onclick=e=>e.target.remove();
        }""")
        page.wait_for_function('document.body.offsetWidth===innerWidth')
        for _ in range(9):
            page.wait_for_timeout(200)
            assert page.locator('body').bounding_box()['width']==1440,'oscillating sheet'
        page.click('#sheet')
        page.wait_for_function('document.body.offsetWidth<500')
        for frame in (page,chat):
            for attr in ('data-state','data-dismissed'):
                # data-state is observed. data-dismissed exercises the recovery timer.
                frame.evaluate("""attr=>{
                    const style=document.createElement('style');
                    style.textContent='.recovery['+attr+'="closed"] {display:none}';
                    document.head.append(style);
                    const popup=document.createElement('div');
                    popup.className='recovery';
                    popup.setAttribute('role','alertdialog');
                    popup.setAttribute(attr,'open');
                    popup.style.cssText='position:fixed;inset:0;z-index:999';
                    document.body.append(popup);
                }""",attr)
                page.wait_for_function('document.body.offsetWidth===innerWidth')
                page.wait_for_timeout(150)
                frame.evaluate("""attr=>document.querySelector('.recovery['+attr+'="open"]')
                                  .setAttribute(attr,'closed')""",attr)
                page.wait_for_function('document.body.offsetWidth<500',timeout=1100)
                choose.wait_for()
        print('PASS: top/chat data-state and unobserved popup close')
        for frame,kind in [(page,'ad'),(page,'dialog'),(page,'aria'),(chat,'ad'),(chat,'aria')]:
            frame.evaluate("""kind=>{
                const popup=document.createElement(kind==='dialog'?'dialog':'div');
                if(kind==='aria') popup.setAttribute('role','alertdialog');
                popup.style.cssText='position:fixed;inset:0;z-index:999;background:#0009;backdrop-filter:blur(5px)';
                if(kind==='dialog') popup.style.cssText='width:90vw;height:80vh';
                if(kind==='aria') popup.style.inset='30% 10% 30% 50%';
                popup.innerHTML='<button id="ad" style="position:fixed;left:55%;top:40%;padding:30px">광고 시작하기 1초 전<br>그냥 계속 광고 볼게요</button>';
                popup.firstChild.onclick=()=>popup.remove();
                document.body.append(popup);
                if(kind==='dialog') popup.showModal();
            }""",kind)
            page.wait_for_function('document.body.offsetWidth===innerWidth')
            if kind=='ad':
                page.screenshot(path=str(Path(tempfile.gettempdir())/('modal-top.jpg' if frame==page else 'modal-chat.jpg')))
            frame.click('#ad')
            page.wait_for_function('document.body.offsetWidth<500')
            choose.wait_for()
            assert panel.locator('#question').input_value()=='오늘의 운세는?'
            assert chat.input_value('textarea')=='보관할 초안'
            assert chat.evaluate('count')==1
        page.screenshot(path=str(Path(tempfile.gettempdir())/'modal-restored.jpg'))
        box=choose.bounding_box()
        page.mouse.click(box['x']+box['width']/2,box['y']+box['width']*.43)
        choose.wait_for(state='hidden')
        panel.locator('#stage[data-phase=ready]').wait_for(timeout=20000)
        widths=panel.locator('.spread img[src*="/1909/"]').evaluate_all('imgs=>imgs.map(i=>i.naturalWidth)')
        assert len(widths)==3 and min(widths)>0,widths
        print('Card widths after cancelled exits:',widths)
        page.remove_listener('dialog',handle)
        if '--exit' in sys.argv:
            assert panel.locator('#close').is_hidden()
            panel.click('#back')
            panel.click('#exit')
            panel.click('#close')
            assert page.url==TOP
        else:
            page.once('dialog',lambda dialog: dialog.accept())
            page.click('a span')
            assert page.url.endswith('/rooms/other') and page.locator('body').get_attribute('data-room')=='other'
        page.wait_for_function('document.body.offsetWidth===innerWidth')
        page.wait_for_timeout(900)
        assert panel.is_detached() and chat.evaluate('count')==1,(panel.is_detached(),chat.evaluate('count'),page.url)
        assert not errors,errors
        print('PASS: top backdrop/native/ARIA, chat backdrop/ARIA, tarot state, draft, one mock send, resumed pick')
    finally:
        ctx.close()


