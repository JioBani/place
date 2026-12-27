(() => {
  // 제타 최상위 문서의 installPanel은 방과 패널의 수명을 관리한다.
  // 채팅 iframe의 installChat만 대화 내용을 읽고 전송 버튼을 누른다.
  //
  // 연결과 요청 경로
  // 최상위 → 채팅 (postMessage)  identify-chat으로 문서 식별을 요청한다.
  // 채팅 → relay.js (identify)  발신자의 documentId를 돌려받는다.
  // 채팅 → 최상위 (postMessage)  zetaChatDocument로 ID를, zetaOverlay로 가림 여부를 알린다.
  // 최상위 → panel.js  connect로 MessagePort를 넘기고 이후 cover로 가림 상태를 알린다.
  // 패널 → 최상위 (포트)  progress는 이탈 보호를 바꾸고 close는 패널을 닫도록 요청한다.
  // leave는 장소에서 나가도 되는지 묻고 {id, result:{value}}로 허용 여부를 받는다.
  // 패널 → 최상위 → relay.js → 채팅  {id,type,text}의 type을 chat 요청의 action으로 전달한다.
  // 입력 중 이탈하면 cancelSend로 취소한다. 채팅은 클릭 직전 confirmSend로 같은 세션인지 확인한다.
  // characters는 상대 목록, selfAvatar는 본인 사진 주소 또는 null, send는 완료 시 null을 반환한다.
  // 최상위는 {value} 또는 {error, delivery}를 같은 id의 result로 돌려준다. delivery는 생략될 수 있다.
  // 새 채팅 요청은 panel.js의 ctx에서 request를 호출하고 installChat에서 action을 처리한다.
  //
  const SEND = '#zeta [data-testid="chat-send-button"]';
  const FIELD = '#zeta [data-testid="composer-input-box"] textarea';
  const ZETA_POPUP = '[data-sentry-source-file="Popup.tsx"]';
  const RESPONSE_TIMEOUT_MS = 90000;
  const LETTER_MS = 35;
  const BEFORE_CLICK_MS = 200;
  const RECENT_MESSAGES = 16;
  // 최신 답변은 메시지 ID가 없는 슬라이드 묶음으로 표시되기도 한다.
  const ZETA_REPLY = 'section:has(> .swiper > .swiper-wrapper > .swiper-slide .message-context-menu-trigger)';
  const PROFILE_IMAGE = 'https://image.zeta-ai.io/profile-image/';
  const USER_PLOT_IMAGE = 'https://image.zeta-ai.io/user-plot-chat-profile-image/';
  const USER_CHAT_IMAGE = /^https:\/\/image\.zeta-ai\.io\/user-chat-profile-image\/[^/?#]+\/[^/?#]+(?:[?#]|$)/;
  const zeta = 'https://zeta-ai.io';
  const chat = 'https://frame.pingpong.ai';
  if (window === top && location.origin === zeta) installPanel();
  if (window !== top && location.origin === chat) installChat();

  // 두 프레임에서 화면 밖에 있거나 크기가 없는 요소를 가림 판정에서 제외한다.
  function isVisible(el) {
    if (!el.checkVisibility({visibilityProperty:true,opacityProperty:true})) return false;
    const box=el.getBoundingClientRect();
    return box.width>0 && box.height>0 && box.bottom>0 && box.right>0 &&
      box.top<innerHeight && box.left<innerWidth;
  }
  // 일반 대화상자는 화면 높이의 30% 이상이거나 중앙을 덮는지 본다.
  // 가림막은 본문 폭의 95%(중점 x의 1.9배), 화면 높이의 90% 이상을 기준으로 삼는다.
  function createOverlayDetector() {
    let backdrop;
    const modal = 'dialog:modal,[aria-modal="true"],[role="alertdialog"],'+ZETA_POPUP;
    const dialogs = 'dialog[open],[role="dialog"],:popover-open,'+modal;
    // 본문 자체를 포함한 컨테이너와 그 위에 뜬 팝업을 구분한다.
    return function hasOverlay(content) {
      for (const el of document.querySelectorAll(dialogs)) {
        if (el.contains(content) || !isVisible(el)) continue;
        if (el.matches(modal)) return true;
        const box=el.getBoundingClientRect();
        if (box.height>=innerHeight*.3 || (box.left<=innerWidth/2 && box.right>=innerWidth/2 &&
            box.top<=innerHeight/2 && box.bottom>=innerHeight/2 && !el.matches(':popover-open'))) return true;
      }
      // 패널을 숨기면 본문이 넓어져 화면 중심이 가림막 밖으로 옮겨갈 수 있다.
      // 처음 감지한 폭을 기억해 같은 가림막이 보이는 동안 패널이 깜빡이지 않게 한다.
      if (backdrop && isVisible(backdrop.el) && backdrop.el.offsetWidth>=backdrop.width &&
          backdrop.el.offsetHeight>=innerHeight*.9 && getComputedStyle(backdrop.el).pointerEvents!=='none') return true;
      backdrop=null;
      const rect = document.body.getBoundingClientRect();
      const x = Math.min(innerWidth,rect.width)/2;
      for (const el of document.elementsFromPoint(x,innerHeight/2)) {
        // 채팅 본문 아래에 깔린 배경 그림까지 검사하지 않는다.
        if (el===content || el.matches('#zeta [role="log"]')) break;
        if (el.contains(content) || el===document.body || el===document.documentElement) continue;
        const style = getComputedStyle(el);
        if (style.position!=='fixed' && style.position!=='absolute') continue;
        const box = el.getBoundingClientRect();
        if (box.width >= x*1.9 && box.height >= innerHeight*.9 && isVisible(el) &&
            (style.position==='fixed' || style.backdropFilter!=='none' || Number(style.zIndex)>0)) {
          backdrop={el,width:Math.floor(x*1.9)};
          return true;
        }
      }
      return false;
    };
  }

  // 두 프레임 모두 팝업을 열고 닫을 때와 크기가 바뀔 때 가림 여부를 갱신한다.
  function watchOverlays(update) {
    let queued = false;
    // 한 프레임 안에 여러 변화가 생겨도 레이아웃은 한 번만 읽는다.
    const schedule = () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {queued=false;update();});
    };
    new MutationObserver(records => {
      if (queued) return;
      // 답변 글자만 바뀌면 건너뛴다. 대화 안에 요소가 추가되면 팝업일 수 있다.
      for (const change of records) {
        if (change.type==='childList' && change.target.closest('#zeta [role=log]') &&
            ![...change.addedNodes,...change.removedNodes].some(node=>node.nodeType===Node.ELEMENT_NODE)) continue;
        schedule();
        break;
      }
    }).observe(document.body,{
      subtree:true,childList:true,attributes:true,
      attributeFilter:['open','hidden','role','aria-modal','aria-hidden','data-state','inert','class','style']
    });
    document.addEventListener('toggle',schedule,true);
    document.addEventListener('transitionend',schedule,true);
    document.addEventListener('animationend',schedule,true);
    window.addEventListener('resize',schedule);
    schedule();
  }

  // 대화 너비를 확보하는 스타일과 패널을 함께 만들어 세션이 끝날 때 둘 다 제거할 수 있게 한다.
  function createPanelLayout() {
    const panel = document.createElement('iframe');
    const layout = document.createElement('style');
    const width = 'min(69vw, 100vw - 340px)';
    layout.textContent = '@media(min-width:760px){body{width:calc(100vw - '+width+')!important;margin-left:0!important;transform:translateZ(0)!important}}';
    panel.title = '제타플레이스';
    panel.style.cssText = 'position:fixed;top:0;right:0;border:0;height:100dvh;background:#17161f';
    const resize = () => panel.style.width = innerWidth < 760 ? '100vw' : width;
    resize();
    return {panel, layout, resize};
  }

  // 모델 선택 버튼 앞에 놓을 런처. 사이트의 제목과 도구에는 스타일을 덮어쓰지 않는다.
  function createLauncher() {
    const slot = document.createElement('span');
    const root = slot.attachShadow({mode:'closed'});
    const style = document.createElement('style');
    style.textContent = `
      :host {all:initial;display:block;flex:none;align-self:center}
      button {display:flex;align-items:center;justify-content:center;gap:5px;height:32px;
        border:0;border-radius:16px;padding:0 12px 0 10px;cursor:pointer;white-space:nowrap;
        color:#d2c5ff;background:#242426;font:600 13px/1 "Malgun Gothic",sans-serif;letter-spacing:-.45px}
      svg {width:18px;height:18px;fill:none;stroke:#b49aff;stroke-width:2.5;stroke-linecap:round;stroke-linejoin:round}
      button:hover {background:#302942}
      button:focus-visible {outline:2px solid #b49aff;outline-offset:2px}
      :host([compact]) button {width:32px;padding:0}
      :host([compact]) span {display:none}
      :host([floating]) button {position:fixed;right:18px;bottom:104px}
    `;
    const button = document.createElement('button');
    button.type = 'button';
    button.title = '제타플레이스';
    button.setAttribute('aria-label',button.title);
    const label = document.createElement('span');
    label.textContent = button.title;
    button.append(gamepadIcon(),label);
    root.append(style,button);
    return {slot,button};
  }

  // 최상위 문서 — 런처를 만들고 현재 방에 연결한 패널만 유지한다.
  function installPanel() {
    const hasOverlay=createOverlayDetector();
    const host = document.createElement('div');
    const shadow = host.attachShadow({mode:'closed'});
    const {slot,button:launcher} = createLauncher();
    host.style.cssText = 'all:initial;position:fixed;inset:0 0 auto auto;z-index:2147483647';
    const ids = new WeakMap();
    const chatOverlays = new WeakMap();
    let session;
    // 방 이동으로 헤더가 다시 그려질 수 있다. 모델 선택 도구가 없을 때도 입구를 유지한다.
    function placeLauncher() {
      if (session || !host.isConnected || host.inert) {
        slot.remove();
        return;
      }
      const model = document.querySelector('header [data-testid="chat-header-model"]');
      const nav = model?.closest('nav');
      const profile = nav?.querySelector('[data-testid="chat-header-profile"]');
      const group = profile?.nextElementSibling;
      const anchor = group===slot ? slot.nextElementSibling : group;
      if (anchor?.contains(model) && model.getClientRects().length) {
        slot.removeAttribute('floating');
        // 제목과 양쪽 도구를 위한 폭을 남기고, 좁은 헤더에서는 이름만 숨긴다.
        slot.toggleAttribute('compact',nav.clientWidth<416);
        if (slot.nextElementSibling!==anchor) anchor.before(slot);
      } else {
        slot.removeAttribute('compact');
        slot.setAttribute('floating','');
        if (slot.parentNode!==shadow) shadow.append(slot);
      }
    }
    // 여러 프레임에서 신호가 올 수 있어 문서 ID와 가림 상태를 발신 창별로 보관한다.
    window.addEventListener('message', e => {
      if (e.origin !== chat || !e.source) return;
      if (typeof e.data?.zetaOverlay==='boolean') {
        chatOverlays.set(e.source,e.data.zetaOverlay);
        updateOverlay();
        return;
      }
      if (typeof e.data?.zetaChatDocument !== 'string') return;
      ids.set(e.source,e.data.zetaChatDocument);
      if (session && !isCurrentSession(session)) closePanel();
    });
    // 대화방에서 보이는 채팅 프레임이 하나일 때만 연결 대상을 정한다.
    function findChatFrame() {
      if (!/^\/(?:[\w-]+\/)?rooms\/[^/]+/.test(location.pathname)) return null;
      const frames = [...document.querySelectorAll('iframe')].filter(frame =>
        frame.src.startsWith(chat+'/') && frame.getClientRects().length);
      return frames.length === 1 ? frames[0] : null;
    }
    // 방 주소와 프레임, 그 안의 문서 ID까지 일치해야 이전 세션의 요청을 전달할 수 있다.
    function isCurrentSession(state, frame=findChatFrame()) {
      return frame === state.frame && location.pathname === state.room &&
        frame.src === state.src && ids.get(frame.contentWindow) === state.documentId;
    }
    // 입력 중 닫힌 패널이나 이전 방에서 시작한 전송은 승인하지 않는다.
    chrome.runtime.onMessage.addListener((msg,sender,reply) => {
      if (sender.id!==chrome.runtime.id || msg.type!=='confirmSend') return;
      reply(Boolean(session && session.panel.isConnected && session.documentId===msg.documentId &&
        session.sends.has(msg.token) && isCurrentSession(session)));
    });
    function cancelSend(state, token) {
      if (!state.sends.delete(token)) return;
      chrome.runtime.sendMessage({type:'chat',documentId:state.documentId,action:'cancelSend',token})
        .catch(()=>{}); // 방 이동으로 이미 사라진 채팅 문서는 취소를 받을 수 없다.
    }
    // 가림 상태는 host.inert에 기록한다. 패널 로드 시 첫 cover를 보낼 때와 syncChatFrame이 재검사할 때도 이 값을 읽는다.
    function updateOverlay() {
      if (!host.isConnected) return;
      const frame = session?.frame ?? findChatFrame();
      const covered = Boolean(frame && (chatOverlays.get(frame.contentWindow) || hasOverlay(frame)));
      // 프레임을 제거하면 게임 상태와 기다리던 응답을 잃으므로 화면과 입력만 차단한다.
      const media = covered ? 'not all' : 'all';
      if (host.inert!==covered) {
        host.style.visibility = covered ? 'hidden' : 'visible';
        host.inert = covered;
        session?.port?.postMessage({type:'cover',covered});
      }
      if (session && session.layout.media!==media) session.layout.media = media;
      placeLauncher();
    }
    // 브라우저가 새로고침이나 탭 닫기를 확인할 수 있도록 기본 동작을 보류한다.
    const warn = event => {
      event.preventDefault();
      event.returnValue = true;
    };
    // 플레이 도중에만 이탈 경고를 걸어 종료한 게임이 다음 방의 새로고침을 막지 않게 한다.
    function setExitGuard(value) {
      session.inProgress = value;
      if (value) window.addEventListener('beforeunload',warn);
      else window.removeEventListener('beforeunload',warn);
    }
    // 플레이 중에만 패널 닫기, 장소 이탈, 방 이동을 확인한다.
    function allowExit() {
      return !session?.inProgress || window.confirm('지금 나가면 처음부터 다시 시작해야 해요. 나갈까요?');
    }
    // 다른 방 링크는 사이트가 화면을 바꾸기 전에 캡처 단계에서 이탈을 확인한다.
    window.addEventListener('click',event => {
      if (!session || event.defaultPrevented || event.button!==0 ||
          event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const link=event.composedPath().find(el=>el instanceof HTMLAnchorElement && el.href);
      if (!link || link.hasAttribute('download') || (link.target && !['_self','_top','_parent'].includes(link.target)) ||
          link.origin!==zeta || link.pathname===session.room || !link.pathname.includes('/rooms/')) return;
      if (allowExit()) return closePanel();
      event.preventDefault();
      event.stopImmediatePropagation();
    },true);
    // 뒤로·앞으로 이동(traverse)은 취소할 수 있을 때만 확인한다.
    window.navigation.addEventListener('navigate',event => {
      if (!session?.inProgress || !event.destination.sameDocument || event.defaultPrevented ||
          new URL(event.destination.url).pathname===session.room) return;
      // push·replace 시점에는 방이 이미 바뀌었을 수 있다. 주소 갱신을 막으면
      // 이전 세션에서 다른 방으로 보낼 수 있으므로 세션을 닫는다.
      if (event.navigationType==='traverse' && event.cancelable && !allowExit()) event.preventDefault();
      else closePanel();
    });
    // 주소 변경이 확정되면 이전 방에 남은 세션을 정리한다.
    window.navigation.addEventListener('currententrychange',() => {
      if (session && session.room!==location.pathname) closePanel();
    });
    // 방 전환과 패널 닫기가 겹쳐도 같은 세션을 두 번 정리하지 않는다.
    function closePanel() {
      if (!session) return;
      setExitGuard(false);
      for (const token of session.sends) cancelSend(session,token);
      session.port?.close();
      session.panel.remove();
      session.layout.remove();
      session = null;
      placeLauncher();
    }
    // 늦게 로드된 패널과 늦게 도착한 응답을 모두 연결 당시의 세션에 한정한다.
    function connectPanel(state) {
      const {panel, documentId} = state;
      if (session !== state) return;
      const {port1,port2} = new MessageChannel();
      state.port = port1;
      // 닫기는 대화 문서가 사라져도 허용한다. 나머지 요청은 방과 문서가 일치해야 한다.
      port1.onmessage = async ({data}) => {
        if (session !== state) return;
        if (data.type === 'close') {
          if (allowExit()) closePanel();
          return;
        }
        if (!isCurrentSession(state)) return closePanel();
        if (data.type==='cancelSend') return cancelSend(state,state.key+data.id);
        if (data.type==='progress') return setExitGuard(data.value===true);
        if (data.type==='leave') return port1.postMessage({id:data.id,result:{value:allowExit()}});
        let result;
        const token = data.type==='send' ? state.key+data.id : undefined;
        if (token) state.sends.add(token);
        try {
          result = await chrome.runtime.sendMessage({type:'chat',documentId,action:data.type,text:data.text,token});
        } catch {} finally {
          if (token) state.sends.delete(token);
        }
        if (state === session) port1.postMessage({id:data.id,result:result || {error:'대화창 연결을 확인해 주세요.'}});
      };
      panel.contentWindow.postMessage('connect',chrome.runtime.getURL('').slice(0,-1),[port2]);
      port1.postMessage({type:'cover',covered:host.inert});
    }

    // 열기 직전에 대화 문서를 다시 찾아 이전 방의 연결을 재사용하지 않는다.
    launcher.onclick = () => {
      const frame = findChatFrame();
      const documentId = frame && ids.get(frame.contentWindow);
      if (!documentId || session) return;
      const {panel, layout, resize} = createPanelLayout();
      const state = session = {panel,layout,frame,room:location.pathname,src:frame.src,documentId,resize,
        key:crypto.randomUUID(),sends:new Set()};
      slot.remove();
      // 프레임이 준비된 뒤에만 이번 세션의 포트를 넘긴다.
      panel.onload = () => connectPanel(state);
      panel.src = chrome.runtime.getURL('panel.html');
      document.head.append(layout);
      shadow.append(panel);
      updateOverlay();
    };
    let previousFrame;
    // 750ms마다 프레임 교체를 확인하고 문서 ID가 없으면 다시 요청한다. 가려진 패널도 다시 검사한다.
    function syncChatFrame() {
      const frame = findChatFrame();
      if (session && !isCurrentSession(session,frame)) closePanel();
      const attach = frame && ids.has(frame.contentWindow) && !host.isConnected;
      if (attach) document.documentElement.append(host);
      if (!frame && host.isConnected) {
        slot.remove();
        host.remove();
      }
      if (frame && !ids.has(frame.contentWindow)) frame.contentWindow.postMessage('identify-chat',chat);
      // 같은 프레임의 평소 변화는 DOM 감시와 크기 변경, 채팅 알림으로 처리한다.
      if (attach || previousFrame!==frame || host.inert) updateOverlay();
      else placeLauncher();
      previousFrame=frame;
    }
    watchOverlays(updateOverlay);
    window.addEventListener('resize',() => { session?.resize(); syncChatFrame(); });
    window.addEventListener('pagehide',closePanel);
    setInterval(syncChatFrame,750);
    syncChatFrame();
  }

  // 채팅 프레임 — 가림 상태와 문서 ID를 알리고 relay.js가 전달한 요청을 처리한다.
  function installChat() {
    const hasOverlay=createOverlayDetector();
    let lastOverlay, recovery;
    // 가림 여부가 바뀔 때만 최상위 문서에 알리고, 가려진 동안만 복구를 확인한다.
    function checkOverlay() {
      const field = document.querySelector(FIELD);
      const overlay = hasOverlay(field ?? document.querySelector('#zeta'));
      if (overlay===lastOverlay) return;
      lastOverlay=overlay;
      // DOM 변경이나 애니메이션 없이 팝업이 화면 밖으로 나갈 때도 가림을 해제한다.
      if (overlay) recovery=setInterval(checkOverlay,750);
      else clearInterval(recovery);
      parent.postMessage({zetaOverlay:overlay},zeta);
    }
    watchOverlays(checkOverlay);
    let busy = false;
    let pendingToken;
    let typing;
    let manualUntil = 0;
    // 직접 전송 직후에도 버튼이 잠시 활성 상태라서 자동 전송을 5초간 막는다.
    function markManualSubmit() {
      manualUntil = performance.now()+5000;
      typing?.abort();
    }
    document.addEventListener('click',e => {
      if (e.isTrusted && e.target.closest(SEND)) markManualSubmit();
    },true);
    document.addEventListener('keydown',e => {
      // 한글 조합을 확정하는 Enter도 메시지를 전송할 수 있다.
      if (e.isTrusted && e.key==='Enter' && !e.shiftKey &&
          e.target.matches(FIELD)) markManualSubmit();
    },true);
    // 초기 알림을 놓친 최상위 문서도 재요청으로 현재 문서 ID를 받을 수 있다.
    const identifyDocument = async () => {
      const id = await chrome.runtime.sendMessage({type:'identify'});
      parent.postMessage({zetaChatDocument:id},zeta);
    };
    window.addEventListener('message',e => {
      if (e.source===parent && e.origin===zeta && e.data==='identify-chat') identifyDocument();
    });
    identifyDocument();
    // 조회는 응답 대기 중에도 허용하되 같은 채팅에서 전송 두 건이 겹치지 않게 한다.
    chrome.runtime.onMessage.addListener((msg,sender,reply) => {
      if (sender.id!==chrome.runtime.id || msg.type!=='chat') return;
      if (msg.action==='characters') return void reply({value:characters()});
      if (msg.action==='selfAvatar') return void reply({value:selfAvatar()});
      if (msg.action==='cancelSend') {
        if (pendingToken===msg.token) {
          pendingToken=null;
          typing?.abort();
        }
        return void reply({value:null});
      }
      if (msg.action!=='send') return;
      if (busy || performance.now()<manualUntil)
        return void reply({error:'이전 응답을 기다리고 있어요.',delivery:'not-sent'});
      busy = true;
      pendingToken = msg.token;
      typing = new AbortController();
      const interrupted = () => pendingToken!==msg.token || performance.now()<manualUntil;
      send(msg.text, interrupted, msg.token, typing.signal).then(() => reply({value:null}),err => reply({error:err.message,delivery:err.delivery}))
        .finally(() => {busy=false; pendingToken=null; typing=null;});
      return true;
    });
  }

  // 채팅 프레임에서 상대 후보를 계산할 때 현재 렌더링된 행만 읽는다.
  function recentMessages() {
    // 가상 스크롤은 행을 재사용하므로 DOM 순서 대신 화면의 세로 위치로 정렬한다.
    // 새 답변은 id가 없을 수 있고, 두 선택자에 모두 걸리는 행은 한 번만 센다.
    const virtual = '[style*="translate3d"]';
    const rows = new Set();
    for (const log of document.querySelectorAll('#zeta [role=log]')) {
      for (const node of log.querySelectorAll('[id^="message-"], '+virtual+' > section, '+ZETA_REPLY)) {
        // 대안 답변들이 최근 16행을 중복 점유하지 않도록 상위 section만 센다.
        if (node.closest('.swiper-slide') && node.closest(ZETA_REPLY)) continue;
        const row = node.closest(virtual);
        rows.add(row && log.contains(row) && row!==log ? row : node);
      }
    }
    return [...rows].map(row => ({row, y:row.getBoundingClientRect().top}))
      .sort((a,b) => a.y-b.y).slice(-RECENT_MESSAGES).map(item => item.row);
  }

  // 작은 대화 사진을 게임에서도 쓸 수 있도록 기존 너비 요청값이 작을 때만 키운다.
  function avatarURL(src) {
    const avatar = new URL(src);
    const width = Number(avatar.searchParams.get('w'));
    if (width > 0 && width < 256) avatar.searchParams.set('w','256');
    return avatar.href;
  }

  // 상대와 추천 본인 사진은 같은 주소 형식을 쓰므로 주소 해석과 화자 판정을 구분한다.
  function profilePath(src) {
    if (!src.startsWith(PROFILE_IMAGE)) return null;
    const parts = new URL(src).pathname.split('/');
    const [, , plotId, characterOrFile, file] = parts;
    if (!plotId || !characterOrFile) return null;
    if (parts.length === 4) return {plotId};
    return parts.length === 5 && file ? {plotId, characterId:characterOrFile} : null;
  }

  // /profile-image/<plotId>/<characterId>/<file>은 characterId를 쓴다.
  // /profile-image/<plotId>/<file>은 같은 플롯의 화자를 이름으로 구분한다.
  // 표정에 따라 파일명이 달라질 수 있어 파일명은 비교용 ID에서 제외한다.
  function profileId(img, name) {
    const path = profilePath(img.src);
    if (!path) return null;
    return path.characterId ?? 'short:' + path.plotId + ':' + name;
  }

  // /user-plot-chat-profile-image/는 본인 전용이다. 추천 사진(/profile-image/)과
  // /user-chat-profile-image/<id>/<file>은 내 말풍선 안에서만 본인으로 인정한다.
  function isOwnAvatar(img) {
    if (img.src.startsWith(USER_PLOT_IMAGE)) return true;
    if (!img.closest('.ml-auto')) return false;
    return Boolean(profilePath(img.src)) || USER_CHAT_IMAGE.test(img.src);
  }

  // 다른 답변을 넘겨 볼 수 있는 경우 현재 선택한 답변만 집계한다.
  function inactiveReply(img) {
    const slide = img.closest('.swiper-slide');
    return slide && (slide.getAttribute('aria-hidden') === 'true' ||
      (!slide.classList.contains('swiper-slide-active') && slide.parentElement.querySelector(':scope > .swiper-slide-active')));
  }

  // 본인 사진이 여러 번 나타나면 화면에서 가장 아래에 보이는 사진을 쓴다.
  function selfAvatar() {
    // 본인 사진은 상대 후보를 정할 때 쓰는 최근 16개 제한을 받지 않는다.
    let latest, bottom = -Infinity;
    for (const img of document.querySelectorAll('#zeta [role=log] button > img.size-8')) {
      if (!isOwnAvatar(img) || inactiveReply(img) || !img.checkVisibility({visibilityProperty:true,opacityProperty:true})) continue;
      const y = img.getBoundingClientRect().top;
      if (y >= bottom) {
        latest = img;
        bottom = y;
      }
    }
    return latest ? avatarURL(latest.src) : null;
  }

  // 오래된 발화부터 읽으므로 최다 횟수와 같아질 때마다 방금 말한 사람이 최신 공동 1위다.
  function characters() {
    const speakers = new Map();
    let leader;
    // 본인과 미등록 화자의 메시지도 최근 16개에 포함한 뒤 상대별 횟수를 센다.
    for (const message of recentMessages()) {
      for (const img of message.querySelectorAll('button > img.size-8')) {
        const name = img.alt.trim();
        if (!name || img.closest('.ml-auto') || inactiveReply(img)) continue;
        const id = profileId(img, name);
        if (!id) continue;
        const count = (speakers.get(id)?.count ?? 0) + 1;
        const person = {id,name,avatar:avatarURL(img.src),count,selected:false};
        speakers.set(id,person);
        if (!leader || count >= leader.count) leader = person;
      }
    }
    if (leader) leader.selected = true;
    // 동률인 참가자의 첫 등장 순서는 게임 차례가 될 수 있으므로 유지한다.
    return [...speakers.values()].sort((a,b) => b.count-a.count);
  }

  // 클릭 전에 전송하지 않았음을 확신할 때만 not-sent로 분류한다.
  function notSent(message) {
    return Object.assign(Error(message),{delivery:'not-sent'});
  }

  // 실행 버튼과 입력 안내가 같은 게임패드 모양을 쓴다.
  function gamepadIcon() {
    const svg = 'http://www.w3.org/2000/svg';
    const icon = document.createElementNS(svg,'svg');
    icon.setAttribute('viewBox','0 0 28 28');
    icon.setAttribute('aria-hidden','true');
    const pad = document.createElementNS(svg,'path');
    pad.setAttribute('d','M10 6h8c5 0 6 3 7 9 1 7-2 9-6 4l-1-1h-8l-1 1c-4 5-7 3-6-4C4 9 5 6 10 6Z M7 12h5m-2.5-2.5v5m8-1h.1m2.4-3h.1');
    icon.append(pad);
    return icon;
  }

  // 입력 영역 안에 한 행을 확보해 입력창이 여러 줄로 커져도 마지막 말풍선을 덮지 않는다.
  function showTypingCard(field) {
    const dock = field.closest('[data-testid="chat-bottom-dock"]');
    const box = field.closest('[data-testid="composer-input-box"]');
    const row = document.createElement('div');
    row.style.cssText = 'box-sizing:border-box;display:flex;align-items:center;flex:0 0 36px;height:36px;min-width:0;padding:0 8px;pointer-events:none;user-select:none';
    const card = document.createElement('span');
    card.setAttribute('role','status');
    card.style.cssText = 'box-sizing:border-box;display:inline-flex;align-items:center;gap:6px;height:28px;border-radius:14px;padding:0 9px;border:0;background:#242426;color:#ececef;font-family:inherit;font-weight:500;font-size:13px;line-height:1.3;white-space:nowrap';
    const icon = gamepadIcon();
    icon.style.cssText = 'width:16px;height:16px;fill:none;stroke:#b49aff;stroke-width:2.6;stroke-linecap:round;stroke-linejoin:round';
    const label = document.createElement('span');
    const brand = document.createElement('span');
    brand.style.cssText = 'color:#d2c5ff;font-weight:600';
    brand.textContent = '제타플레이스';
    label.append(brand,'가 입력 중');
    card.append(icon,label);
    const dots = document.createElement('span');
    dots.setAttribute('aria-hidden','true');
    dots.style.cssText = 'display:inline-flex;gap:2px';
    // 점의 밝기만 바꿔 입력창과 글자 위치를 고정한다. 동작 줄이기에서는 카드 자체를 생략한다.
    for (const delay of [0,160,320]) {
      const dot = document.createElement('span');
      dot.style.cssText = 'width:4px;height:4px;border-radius:50%;background:#e0ceff;opacity:.45';
      dots.append(dot);
      dot.animate([{opacity:.45},{opacity:1,offset:.2},{opacity:.45,offset:.4},{opacity:.45}],
        {duration:1100,delay,iterations:Infinity,easing:'linear'});
    }
    card.append(dots);
    row.append(card);
    if (dock) dock.prepend(row);
    else box.before(row);
    return row;
  }

  // 이모지와 결합 문자를 쪼개지 않고, 경과 시간 기준으로 타이머 오차 누적을 피한다.
  async function typeMessage(field, button, text, interrupted, token, signal) {
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set;
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const events = new AbortController();
    const options = {capture:true, signal:events.signal};
    const initialURL = location.href;
    let prefix = '', edited = false, ownEvent, wake, scrollFrame, indicator;
    function stopTyping() {
      indicator?.remove();
      wake?.();
    }
    signal.addEventListener('abort',stopTyping,options);
    // 글자 사이 잠깐 잠겼다가 풀린 경우도 다른 전송과 겹칠 수 있다.
    let locked = false;
    const lockObserver = new MutationObserver(() => { locked = true; stopTyping(); });
    lockObserver.observe(button,{attributeFilter:['disabled']});
    lockObserver.observe(field,{attributeFilter:['disabled','readonly']});
    // 사용자가 같은 문자열을 다시 입력해도 우리 초안으로 간주하지 않는다.
    function onEdit(event) {
      if (event !== ownEvent) {
        edited = true;
        stopTyping();
      }
    }
    for (const type of ['beforeinput','input','compositionstart']) field.addEventListener(type,onEdit,options);
    const skip = () => document.hidden || motion.matches;
    const resume = () => { if (skip()) stopTyping(); };
    document.addEventListener('visibilitychange',resume,options);
    motion.addEventListener('change',resume,options);
    // 탭이 숨겨지면 백그라운드 타이머가 지연되기 전에 대기를 끝낸다.
    function wait(ms) {
      return new Promise(resolve => {
        const timer = setTimeout(resolve,ms);
        wake = () => { clearTimeout(timer); resolve(); };
      });
    }
    function write(value) {
      prefix = value;
      setter.call(field,value);
      ownEvent = new Event('input',{bubbles:true});
      field.dispatchEvent(ownEvent);
      ownEvent = null;
    }
    // 제타가 나중에 입력창 높이를 조절할 수 있어 다음 프레임에도 입력창 내부만 맞춘다.
    function followText() {
      if (!edited && !locked && !interrupted() && !skip() && field.value===prefix &&
          !field.disabled && !field.readOnly && !button.disabled && location.href===initialURL &&
          document.querySelector(FIELD)===field && document.querySelector(SEND)===button)
        field.scrollTop = field.scrollHeight;
    }
    // 첫 입력부터 마지막 클릭까지 같은 대화창과 같은 초안인 경우만 계속한다.
    function check() {
      if (edited || locked || lockObserver.takeRecords().length || interrupted() ||
          location.href!==initialURL || field.value!==prefix ||
          document.querySelector(FIELD)!==field || document.querySelector(SEND)!==button ||
          field.readOnly || field.disabled || button.disabled)
        throw notSent('메시지를 보내지 않았어요. 대화창의 입력 내용을 확인해 주세요.');
    }
    try {
      if (!skip()) {
        indicator = showTypingCard(field);
        const ends = Array.from(new Intl.Segmenter('ko',{granularity:'grapheme'}).segment(text),
          part => part.index + part.segment.length);
        const start = performance.now();
        let shown = 0;
        while (shown<ends.length && !skip()) {
          await wait((shown+1)*LETTER_MS - (performance.now()-start));
          check();
          if (skip()) break;
          const count = Math.min(ends.length,Math.floor((performance.now()-start)/LETTER_MS));
          if (count<=shown) continue;
          shown = count;
          write(text.slice(0,ends[shown-1]));
          check();
          followText();
          cancelAnimationFrame(scrollFrame);
          scrollFrame = requestAnimationFrame(followText);
        }
        if (!skip()) await wait(BEFORE_CLICK_MS);
      }
      check();
      if (prefix!==text) write(text);
      check();
      const approved = await chrome.runtime.sendMessage({type:'confirmSend',token}).catch(()=>false);
      if (approved!==true) throw notSent('대화창 연결을 확인해 주세요.');
      check();
    } catch (error) {
      if (!edited && prefix && field.value===prefix && document.querySelector(FIELD)===field) write('');
      throw error;
    } finally {
      indicator?.remove();
      cancelAnimationFrame(scrollFrame);
      lockObserver.disconnect();
      events.abort();
    }
  }

  // 클릭 이후 실패는 delivery 없이 전달해 panel.js에서 unknown으로 처리한다. notSent를 쓰면 중복 전송될 수 있다.
  // 전송 직후에도 버튼이 몇 초간 활성 상태여서 비활성으로 바뀌었다가 다시 활성화돼야 완료로 본다.
  // 화면을 다시 그릴 때 버튼도 교체될 수 있어 상태를 확인할 때마다 새로 찾는다.
  async function send(text, interrupted, token, signal) {
    const field = document.querySelector(FIELD);
    const button = document.querySelector(SEND);
    if (!field || !button || field.readOnly || field.disabled || button.disabled)
      throw notSent('대화창에서 답변이 끝난 뒤 다시 시도해 주세요.');
    if (field.value) throw notSent('작성 중인 메시지를 먼저 확인해 주세요.');
    if (typeof text !== 'string' || !text.trim() || (field.maxLength>=0 && text.length>field.maxLength))
      throw notSent('메시지 길이를 확인해 주세요.');
    await typeMessage(field,button,text,interrupted,token,signal);
    if (field.value!==text || interrupted() || document.querySelector(FIELD)!==field ||
        document.querySelector(SEND)!==button || field.disabled || field.readOnly || button.disabled)
      throw notSent('메시지를 보내지 않았어요. 대화창의 입력 내용을 확인해 주세요.');
    await new Promise((resolve,reject) => {
      let started = false;
      // 응답과 시간 초과 중 먼저 끝난 쪽이 감시를 해제해 다음 전송과 섞이지 않게 한다.
      function finish(error) {
        clearTimeout(timer);
        observer.disconnect();
        if (error) reject(Error(error)); else resolve();
      }
      const observer = new MutationObserver(() => {
        const current = document.querySelector(SEND);
        if (!current) return;
        if (current.disabled) started=true;
        else if (started) finish();
      });
      observer.observe(document.querySelector('#zeta'),{
        childList:true,subtree:true,attributes:true,attributeFilter:['disabled']
      });
      const timer = setTimeout(()=>finish('답장이 끝났는지 확인하지 못했어요. 대화창을 확인해 주세요.'),RESPONSE_TIMEOUT_MS);
      button.click();
    });
  }
})();
