import shutil, tempfile
from pathlib import Path
from extension_fixture import ROOT, TOP, CHAT, HTTP, intercept, wait_for_extension, open_panel
from playwright.sync_api import sync_playwright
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
        page.on('console',lambda msg: errors.append(msg.text[:180]) if msg.type=='error' else None)
        page.set_default_timeout(5000)
        wait_for_extension(ctx)
        page.goto(TOP)
        panel = open_panel(page)
        chat=page.frame(url=CHAT)
        chat.evaluate("""() => {
            window.sent=[];
            document.addEventListener('click',e=>{
                if(e.target===button) sent.push(document.querySelector('textarea').value);
            },true);
        }""")
        expected=0
        for pos,name in enumerate(['arcade','tarot','board'],1):
            if pos!=1: panel.click('#next')
            page.wait_for_timeout(550)
            assert (ext/'modules'/name/'index.js').is_file(),name
            panel.click('#enter')
            page.wait_for_timeout(1250)
            assert chat.evaluate('count')==expected
            page.screenshot(path=str(Path(tempfile.gettempdir())/('shell-places-'+name+'.jpg')))
            games={'arcade':['claw'],'tarot':[],'board':['marble','cap','card']}
            for game_id in games[name]:
                game = '#activity #game-claw' if name=='arcade' else f'#activity [data-game="{game_id}"]'
                panel.click(game)
                if name=='board':
                    # Hold the reply until we check that the next move is blocked.
                    chat.evaluate("""() => {button.onclick=()=>{
                        count++;
                        document.querySelector('textarea').value='';
                        button.disabled=true;
                    }}""")
                    panel.locator('#activity #delivery[data-state=idle]').wait_for()
                if game_id=='claw':
                    panel.click('#activity #insertCoin')
                    panel.click('#activity #choices .self')
                    panel.locator('#activity #hint.stick').wait_for()
                    panel.click('#activity #drop')
                elif game_id=='marble':
                    panel.click('#activity [data-version=some]')
                    panel.click('#activity #go')
                elif game_id=='cap':
                    panel.click('#activity #start')
                    # Only the final strike sends a result. Wait through the partner's turns.
                    strike=panel.locator('#activity #strike')
                    for _ in range(100):
                        if chat.evaluate('count')!=expected:
                            break
                        if strike.is_visible() and strike.is_enabled():
                            strike.click()
                        page.wait_for_timeout(400)
                else:
                    panel.click('#activity [data-deck=flirt]')
                    panel.click('#activity #table .card:enabled')
                page.wait_for_function("!dispatchEvent(new Event('beforeunload',{cancelable:true}))")
                if game_id in ('claw','marble'):
                    panel.click('#activity #back:visible')
                    panel.click('#activity #stay:visible')
                    assert page.evaluate("!dispatchEvent(new Event('beforeunload',{cancelable:true}))")
                expected+=1
                chat.wait_for_function('n=>count===n',arg=expected,timeout=20000)
                if name=='arcade':
                    # The same player takes the next attempt on this coin.
                    panel.locator('#activity #hint.stick').wait_for()
                else:
                    panel.locator('#activity #delivery[data-state=sending]').wait_for()
                    control={'marble':'#go','cap':'#strike','card':'#next'}[game_id]
                    assert panel.locator('#activity '+control).is_disabled()
                    page.screenshot(path=str(Path(tempfile.gettempdir())/('shell-send-'+game_id+'.jpg')))
                    assert chat.evaluate('button.disabled && count==='+str(expected))
                    chat.evaluate('button.disabled=false')
                    panel.locator('#activity #delivery[data-state=sent]').wait_for()
                    if game_id=='card':
                        panel.locator('#activity #next:enabled').wait_for()
                assert chat.evaluate(r"/^\*[^*\r\n]+\*$/.test(sent.at(-1))")
                if game_id in ('cap','card'):
                    # The mock partner is 테스트. Its final syllable has no batchim.
                    message=chat.evaluate('sent.at(-1)')
                    assert message.startswith('*테스트와 '),message
                    assert '테스트(이)가' not in message,message
                panel.click('#activity #back:visible')
                # Some games clear progress when the unit completes, others
                # keep the match active until the user confirms leaving.
                exit_button=panel.locator('#activity #leave:visible')
                exit_button.or_(panel.locator(game+':visible')).wait_for()
                if exit_button.is_visible():
                    exit_button.click()
                panel.locator(game).wait_for()
                page.wait_for_function("dispatchEvent(new Event('beforeunload',{cancelable:true}))")
                assert chat.evaluate('count')==expected
                print('PASS one narration',game_id)
            panel.click('#activity #room-back' if name=='arcade' else '#activity #back')
            panel.locator('nav output').wait_for()
            assert panel.locator('nav output').inner_text()==f'{pos} / 7'
            assert chat.evaluate('count')==expected and chat.input_value('textarea')==''
            print('PASS',name)
        assert not errors,errors
    finally:
        ctx.close()
