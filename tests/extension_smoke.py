"""Local MV3 smoke test. All HTTP(S) requests are fulfilled or blocked in memory."""
import re
import shutil
import tempfile
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

from extension_fixture import ROOT, TOP, CHAT, HTTP, intercept, wait_for_extension, open_panel

MODULE="""export function mount(root,ctx) {
root.innerHTML='<button id="back">뒤로</button><button id="send">전송</button><output></output>';
const status=root.querySelector('output');
window.read=ctx.getCharacters;
window.readSelf=ctx.getSelfAvatar;
window.progress=ctx.setInProgress;
window.covers ??= [];
window.covered=ctx.covered;
ctx.onCoverChange(value=>{
  window.covers.push([value,ctx.covered(),document.hidden]);
  status.dataset.cover=String(value);
});
const unsubscribe=ctx.onCoverChange(()=>window.covers.push('unexpected'));
unsubscribe();
window.send=()=>ctx.send('test'.repeat(50)).catch(e=>window.cancelled=[e.name,e.delivery]);
window.delivery=text=>ctx.send(text).then(()=> 'sent',e=>e.delivery);
ctx.getCharacters().then(chars=>status.textContent=chars.map(c=>c.name).join(','));
root.querySelector('#back').onclick=ctx.back;
root.querySelector('#send').onclick=async()=>{
  status.textContent='waiting';
  try {await ctx.send('test');status.textContent='sent'} catch(e){status.dataset.delivery=e.delivery;status.textContent=e.message}
};
}"""

with tempfile.TemporaryDirectory() as td, sync_playwright() as pw:
    ext=Path(td)/'extension'
    shutil.copytree(ROOT/'submission-extension',ext)
    for name in ('arcade','board','tarot'):
        module=ext/'modules'/name/'index.js'
        module.parent.mkdir(parents=True,exist_ok=True)
        module.write_text(MODULE if name=='tarot' else """
export function mount(root,ctx) {
    const back=document.createElement('button');
    window.narrate=text=>ctx.send(text).then(()=> 'sent',error=>error.delivery);
    back.textContent=new URL('.',import.meta.url).pathname;
    back.onclick=ctx.back;
    root.attachShadow({mode:'open'}).append(back);
    return ()=>window.disposed=(window.disposed || 0)+1;
}""",encoding='utf-8')
    if '--slow' not in sys.argv:
        # Shorten the 90s deadline only in this disposable extension copy.
        chat_script=ext/'content.js'
        code=chat_script.read_text(encoding='utf-8')
        code,changes=re.subn(r'const RESPONSE_TIMEOUT_MS\s*=\s*90_?000;', 'const RESPONSE_TIMEOUT_MS = 1600;', code)
        assert changes==1
        chat_script.write_text(code,encoding='utf-8')
    ctx=pw.chromium.launch_persistent_context(str(Path(td)/'profile'),channel='chromium',headless=True,
        args=[f'--disable-extensions-except={ext}',f'--load-extension={ext}'],viewport={'width':1440,'height':900})
    try:
        ctx.route(HTTP,intercept)
        page=ctx.new_page()
        errors=[]
        page.on('pageerror',lambda e: errors.append(str(e)))
        page.on('console',lambda msg: errors.append(msg.text[:160]) if msg.type=='error' else None)
        page.set_default_timeout(3500)
        wait_for_extension(ctx)
        page.goto(TOP)
        panel = open_panel(page)
        page.screenshot(path=str(Path(tempfile.gettempdir())/'extension-panel.jpg'))
        chat=page.frame(url=CHAT)
        assert page.locator('body').bounding_box()['width'] < 500
        for name,position in [('arcade',1),('board',3)]:
            if position==3:
                panel.click('#next')
                panel.click('#next')
            panel.click('#enter')
            for invalid in ('plain','**bold**','* *','*a* *b*','*a\nb*'):
                assert panel.evaluate('text=>narrate(text)',invalid)=='not-sent'
            assert chat.evaluate('count')==0
            chat.fill('textarea','draft')
            assert panel.evaluate("narrate('*결과*')")=='not-sent'
            assert chat.input_value('textarea')=='draft'
            chat.fill('textarea','')
            panel.evaluate("() => {window.reply=narrate('*결과*')}")
            chat.wait_for_function('button.disabled')
            assert panel.evaluate("Promise.race([reply,new Promise(r=>setTimeout(()=>r('waiting'),20))])")=='waiting'
            assert panel.evaluate("narrate('*중복*')")=='not-sent'
            chat.wait_for_function('!button.disabled')
            assert panel.evaluate('window.reply')=='sent'
            assert chat.evaluate('count')==1
            if '--slow' not in sys.argv:
                chat.evaluate("""() => {
                    window.normal=button.onclick;
                    button.onclick=()=>{count++;document.querySelector('textarea').value=''};
                }""")
                assert panel.evaluate("narrate('*시간 초과*')")=='unknown'
                assert chat.evaluate('count')==2
                chat.evaluate("() => {button.onclick=window.normal}")
            before=chat.evaluate('count')
            # Hold the simulated response until the panel confirms the exit.
            chat.evaluate("""() => {
                window.restoreClick=button.onclick;
                button.onclick=()=>{count++;document.querySelector('textarea').value='';button.disabled=true};
            }""")
            panel.evaluate("() => {window.reply=narrate('*이탈*')}")
            chat.wait_for_function('button.disabled')
            panel.get_by_text(f'/modules/{name}/',exact=True).click()
            panel.locator('nav output').wait_for()
            assert panel.evaluate('window.reply')=='unknown'
            chat.evaluate("() => {button.onclick=window.restoreClick;button.disabled=false}")
            chat.wait_for_function('!button.disabled')
            assert chat.evaluate('count')==before+1
            chat.evaluate('count=0')
            assert panel.locator('nav output').inner_text()==f'{position} / 7'
            print('PASS',name,'narration, draft, duplicate, response, abort and no auto-retry')
        assert panel.evaluate('window.disposed')==2
        panel.click('#prev')
        page.wait_for_timeout(550)
        page.screenshot(path=str(Path(tempfile.gettempdir())/'extension-tarot.jpg'))
        panel.click('#enter')
        status=panel.locator('#activity output')
        status.filter(has_text='테스트').wait_for()
        def ranks():
            return panel.evaluate('async()=> (await read()).map(c=>[c.id,c.count,c.selected])')
        assert ranks()==[['char',1,True]]
        chat.evaluate("""() => {
          const el=document.querySelector('#message-1');
          const second=el.firstChild.cloneNode(true);
          second.firstChild.src='https://image.zeta-ai.io/profile-image/plot/second/2.png';
          el.append(second);
        }""")
        assert ranks()==[['second',1,True],['char',1,False]]
        chat.evaluate("const el=document.querySelector('#message-1');el.append(el.lastChild.cloneNode(true))")
        assert ranks()==[['second',2,True],['char',1,False]]
        # The recommended self portrait shares a path prefix with other speakers.
        # Only the current slide of the unnumbered reply should contribute.
        chat.evaluate("""() => {
          const photo=(name,path)=>'<button><img class="size-8" alt="'+name+
            '" src="https://image.zeta-ai.io/profile-image/123/'+path+'?w=32"></button>';
          const log=document.querySelector('#zeta [role=log]');
          log.innerHTML='<div id="message-1">'+photo('가람','a.png')+photo('다온','b.jpeg')+
            '<div class="ml-auto">'+photo('Guest','self.png')+'</div></div>'+
            '<section><div class="swiper"><div class="swiper-wrapper" style="transform:translate3d(0,0,0)">'+
            '<div class="swiper-slide">'+photo('다른 답변','hidden.png')+'</div>'+
            '<div class="swiper-slide swiper-slide-active"><div class="message-context-menu-trigger">'+
            photo('가람','happy.png')+'<div class="chat"><p><em>밤</em></p></div></div></div></div></div></section>';
        }""")
        assert ranks()==[['short:123:가람',2,True],['short:123:다온',1,False]]
        assert panel.evaluate('()=>readSelf()')=='https://image.zeta-ai.io/profile-image/123/self.png?w=256'
        # Replacing the virtual log must also drop the previous winner.
        # Apply the 16-message limit before excluding self and NPC messages.
        chat.evaluate("""() => {
          const log=document.querySelector('#zeta [role=log]');
          log.replaceChildren();
          for(const [id,name,n] of [['old','과거',22],['a','가람',6],['b','보라',2],
                                   ['c','초롱',1],['self','본인',4],['npc','NPC',3]]) {
            for(let i=0;i<n;i++){
              const msg=document.createElement('div');
              msg.id='message-'+log.childElementCount;
              if(id==='self') msg.className='ml-auto';
              const img=new Image();
              img.className='size-8';
              img.alt=name;
              img.src='https://image.zeta-ai.io/'+(id==='npc'?'default.png':'profile-image/plot/'+id+'/1.png');
              msg.appendChild(document.createElement('button')).append(img);
              log.append(msg);
            }
          }
        }""")
        assert ranks()==[['a',6,True],['b',2,False],['c',1,False]]
        # Virtual rows can be recycled out of order. The newest reply has no message id.
        chat.evaluate("""() => {
          const log=document.querySelector('#zeta [role=log]');
          log.replaceChildren();
          for(const i of [17,16,2,3,4,5,6,7,8,9,10,11,12,13,14,15,0,1]){
            const row=document.createElement('div');
            row.style.cssText='position:absolute;top:0;left:0;transform:translate3d(0,'+i*35+'px,0)';
            const section=document.createElement('section');
            if(i!==17 && i!==3) row.id='message-'+i;
            const id=i<2?'old':i===2?'boundary':i>=16?'new':null;
            if(id){
              const img=new Image();
              img.className='size-8';
              img.alt=id;
              img.src='https://image.zeta-ai.io/profile-image/plot/'+id+'/1.png';
              section.appendChild(document.createElement('button')).append(img);
            } else section.textContent='narration';
            row.append(section);
            log.append(row);
          }
        }""")
        assert ranks()==[['new',2,True],['boundary',1,False]]
        chat.evaluate("document.querySelector('#zeta [role=log]').replaceChildren()")
        assert ranks()==[]
        assert panel.evaluate("delivery('  ')")=='not-sent'
        chat.fill('textarea','draft')
        panel.click('#send')
        status.filter(has_text='작성 중인').wait_for()
        assert status.get_attribute('data-delivery')=='not-sent'
        assert chat.input_value('textarea')=='draft' and chat.evaluate('count')==0
        chat.fill('textarea','')
        panel.click('#send')
        page.wait_for_timeout(300)
        assert status.text_content()=='waiting'
        panel.click('#send')
        status.filter(has_text='이전 응답').wait_for()
        assert status.get_attribute('data-delivery')=='not-sent'
        status.filter(has_text='sent').wait_for()
        assert chat.evaluate('count')==1
        panel.evaluate('() => {window.send()}')
        chat.wait_for_function("document.querySelector('textarea').value.length > 0")
        panel.click('#back')
        panel.locator('nav output').wait_for()
        assert panel.evaluate('window.cancelled')==['AbortError','unknown']
        chat.wait_for_function("document.querySelector('textarea').value === ''")
        assert chat.evaluate('count')==1
        print('PASS exit during typing clears the prefix without a click')
        panel.click('#enter')
        panel.locator('#activity output').wait_for(state='attached')
        if '--slow' in sys.argv:
            chat.evaluate("""() => {
              button.onclick=()=>{
                count++;
                const next=button.cloneNode(true);
                next.disabled=true;
                setTimeout(()=>button.replaceWith(next),300);
                setTimeout(()=>{const end=next.cloneNode(true);end.disabled=false;next.replaceWith(end)},40000);
              };
            }""")
            panel.click('#send')
            page.wait_for_timeout(33000)
            assert status.text_content()=='waiting',status.text_content()
            status.filter(has_text='sent').wait_for(timeout=15000)
            print('PASS 40s worker and replaced buttons')
        else:
            chat.evaluate("""() => {
              button.onclick=()=>{
                count++;
                document.querySelector('textarea').value='';
                setTimeout(()=>button.disabled=true,3000);
                setTimeout(()=>button.disabled=false,3500);
              };
            }""")
            chat.fill('textarea','manual')
            chat.click('[data-testid=chat-send-button]')
            panel.click('#send')
            status.filter(has_text='이전 응답').wait_for()
            page.wait_for_timeout(3700)
            assert chat.evaluate('count')==2 and '이전 응답' in status.inner_text()
            assert chat.input_value('textarea')==''
            print('PASS manual submit 3s delay and abort')
            page.wait_for_timeout(1500)
            chat.evaluate("() => { button.onclick=()=>{count++}; }")
            assert chat.evaluate('count')==2
            assert panel.evaluate("delivery('timeout')")=='unknown'
            assert chat.evaluate('count')==3
            print('PASS delivery classification and no automatic retry')
            # Chromium generates trusted composition key events in the focused frame.
            ime=ctx.new_cdp_session(chat)
            chat.evaluate("""() => {
              window.keys=[];
              document.querySelector('textarea').onkeydown=e=>{
                if (e.key!=='Enter') return;
                e.preventDefault();
                keys.push([e.isTrusted,e.isComposing]);
                if (keys.length===2) { count++; e.target.value=''; }
              };
            }""")
            for submit in (False,True):
                chat.fill('textarea','')
                chat.focus('textarea')
                ime.send('Input.imeSetComposition',dict(text='한',selectionStart=1,selectionEnd=1))
                page.keyboard.press('Enter')
                assert chat.evaluate('keys.at(-1)')==[True,True]
                assert chat.input_value('textarea')==('' if submit else '한')
                assert panel.evaluate("delivery('ime')")=='not-sent'
                assert chat.evaluate('count')==(4 if submit else 3)
                if not submit: page.wait_for_timeout(5100)
            ime.detach()
            print('PASS IME commit and manual submit')
        def guarded():
            return page.evaluate("!dispatchEvent(new Event('beforeunload',{cancelable:true}))")
        panel.evaluate("progress(true)")
        page.wait_for_timeout(150)
        assert guarded()
        assert panel.evaluate('!covered() && covers.length===0')
        page.evaluate("""document.body.insertAdjacentHTML('beforeend',
            '<div role="alertdialog" id="blocking"><button onclick="this.parentElement.remove()">닫기</button></div>')""")
        page.wait_for_function('document.body.offsetWidth===innerWidth')
        page.click('#blocking button')
        page.wait_for_function('document.body.offsetWidth<500')
        panel.locator('#activity output[data-cover=false]').wait_for(state='attached')
        # The first visit's listener must have been removed by its abort.
        assert panel.evaluate('covers')==[[True,True,False],[False,False,False]]
        assert guarded() and not panel.is_detached()
        panel.evaluate("progress(false)")
        page.wait_for_timeout(150)
        assert not guarded()
        panel.evaluate("progress(true)")
        page.once('dialog',lambda d:d.accept())
        panel.click('#back')
        panel.locator('nav output').wait_for()
        page.wait_for_timeout(150)
        assert not guarded()
        assert panel.locator('nav output').inner_text()=='2 / 7'
        panel.click('#close')
        page.wait_for_timeout(200)
        assert page.locator('body').bounding_box()['width']==1440
        panel = open_panel(page)
        assert page.locator('body').bounding_box()['width'] < 500
        panel.click('#next')
        page.wait_for_timeout(550)
        panel.click('#enter')
        panel.locator('#activity output').wait_for(state='attached')
        panel.evaluate("progress(true)")
        page.wait_for_timeout(150)
        assert guarded()
        page.once('dialog',lambda d:d.accept())
        panel.evaluate("document.querySelector('#close').click()")
        page.wait_for_timeout(350)
        assert panel.is_detached() and not guarded()
        panel = open_panel(page)
        assert page.locator('body').bounding_box()['width'] < 500
        page.evaluate("history.pushState({}, '', '/ko/rooms/another')")
        page.wait_for_timeout(1000)
        assert page.locator('body').bounding_box()['width']==1440
        assert not errors,errors
        print('PASS')
    finally:
        ctx.close()


