import re
from pathlib import Path

HTTP=re.compile(r'^https?://')
ROOT=Path(__file__).resolve().parents[1]
TOP='https://zeta-ai.io/ko/rooms/local'
CHAT='https://frame.pingpong.ai/v2/index.html'
HTML="""<body style="background:#151516;color:white;margin:0">
<h3>테스트 대화</h3><iframe style="width:100%;height:80vh;border:none" src="https://frame.pingpong.ai/v2/index.html"></iframe>"""
FRAME="""<meta charset=utf-8><div id="zeta" style="color:white">
<div role="log"><div id="message-1"><button><img class="size-8" alt="테스트" src="https://image.zeta-ai.io/profile-image/plot/char/avatar.png"></button>
<div><img class="size-8" alt="NPC" src="https://image.zeta-ai.io/default.png"></div></div></div>
<div data-testid="composer-input-box"><textarea></textarea></div>
<button data-testid="chat-send-button">전송</button></div>
<script>
const button=document.querySelector('[data-testid=chat-send-button]');
window.count=0;
button.onclick=()=>{count++;document.querySelector('textarea').value='';
setTimeout(()=>button.disabled=true,160);setTimeout(()=>button.disabled=false,600)};
</script>"""

def intercept(route):
    url=route.request.url
    if url==TOP: route.fulfill(content_type='text/html; charset=utf-8',body=HTML)
    elif url==CHAT: route.fulfill(content_type='text/html; charset=utf-8',body=FRAME)
    elif url.startswith('https://image.zeta-ai.io/'): route.fulfill(content_type='image/svg+xml',body='<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"/>')
    else: route.abort()


def wait_for_extension(ctx, timeout=12000):
    """Wait for this fresh profile's MV3 worker before navigating to the mock room."""
    def relay(worker):
        return worker.url.startswith('chrome-extension://') and worker.url.endswith('/relay.js')

    for worker in ctx.service_workers:
        if relay(worker):
            return worker
    return ctx.wait_for_event('serviceworker', predicate=relay, timeout=timeout)


def open_panel(page, timeout=12000):
    """Click once after the launcher is hit-testable, then wait for a usable panel."""
    from playwright.sync_api import TimeoutError as PlaywrightTimeout

    stage = 'launcher hit test'
    try:
        # In this mock, the launcher is the only closed shadow host under html.
        # Resolve its hit target in the current viewport, including narrow tests.
        point = page.wait_for_function("""() => {
            const x = innerWidth - 80, y = innerHeight - 126;
            const host = document.elementFromPoint(x, y);
            return host?.matches('html > div') && !host.inert && [x, y];
        }""", timeout=timeout).json_value()
        stage = 'panel navigation'
        with page.expect_event('framenavigated', timeout=timeout, predicate=lambda frame:
                frame.url.startswith('chrome-extension://') and frame.url.endswith('/panel.html')) as mounted:
            page.mouse.click(*point)
        panel = mounted.value
        stage = 'panel connection and initial module'
        # The static HTML briefly exposes an enabled, empty button before panel.js runs.
        panel.locator('#enter:enabled > span:not(:empty)').wait_for(state='visible', timeout=timeout)
        return panel
    except PlaywrightTimeout as exc:
        raise AssertionError(f'MV3 startup failed at {stage}; frames={[f.url for f in page.frames]}') from exc

