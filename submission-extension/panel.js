import {gameContext} from './pause.js';
const modules = new Map();
// 장소 추가 시 assets의 카드와 modules/<module>/index.js의 mount를 연결한다.
// 게임별 진입 파일·스타일·도움말 등록은 README의 추가 절차를 따른다. module이 없으면 미리보기다.
const places = [
  {id:'arcade', module:'arcade', sendMode:'narration', card:'card0', halo:'#4b3860', title:'게임센터', line:'진 사람이 소원 들어주기!', enterLabel:'입장하기'},
  {id:'fortune', module:'tarot', sendMode:'text', card:'card1', halo:'#352c66', title:'운세', line:'우리의 미래가 궁금해', enterLabel:'입장하기'},
  {id:'board', module:'board', preserveOrder:true, sendMode:'narration', card:'card2', halo:'#583934', title:'보드게임', line:'주사위로 알아보는 서로의 마음', enterLabel:'게임 고르기'},
  {id:'library', card:'card3', halo:'#374d43', title:'도서관', line:'야, 오늘은 우리 도서관 데이트하자'},
  {id:'store', card:'card4', topHeight:320, halo:'#653d53', title:'백화점', line:'선물은 네가 고른 옷과 목걸이, 데이트엔 커플룩'},
  {id:'festival', card:'card5', halo:'#493458', title:'축제', line:'야시장 떡꼬치 하나씩 들고 나란히 보는 불꽃놀이'},
  {id:'camping', card:'card6', halo:'#304440', title:'캠핑', line:'우리 캠핑 가서 고기나 구워 먹을까?'}
];
// 패널 바깥 문서나 게임의 Shadow DOM에 들어가지 않고 셸 요소만 찾는다.
const $ = selector => document.querySelector(selector);
const deck = $('#deck');
// 장소 카드 파일은 확장과 웹에서 모두 패널 기준 상대 경로로 읽는다.
const asset = id => 'assets/' + id + '.png';
let current = 0;
let drag;
let port, active;
let covered = false;
const coverEvents = new EventTarget();

for (const {module,card:filename,topHeight=400,title,line} of places) {
  const card = document.createElement('div');
  card.className = 'card';
  card.classList.toggle('preview', !module);
  const image = `<img src="${asset(filename)}" alt="">`;
  const art = module ? image : `<div class="art">${image}</div>`;
  if (!module) {
    card.style.setProperty('--top-art',`url("assets/${filename}-top.svg")`);
    card.style.setProperty('--extension', topHeight);
  }
  card.innerHTML = `${art}<div class="caption"><h2>${title}</h2><span>${line}</span></div>`;
  deck.append(card);
}

// 패널 연결과 모듈 로드가 모두 끝난 장소만 입장할 수 있다.
function currentMount() {
  return port && modules.get(places[current].module);
}

// 화살표와 끌기, 키보드가 모두 첫 장과 마지막 장에서 멈추도록 한다.
function canMove(step) {
  return current + step >= 0 && current + step < places.length;
}

// 모듈 로드나 복귀 시에는 0을 전달해 현재 카드를 유지하면서 입장 가능 여부만 다시 계산한다.
function slide(step) {
  if (!canMove(step)) return;
  current += step;
  $('#prev').disabled = !canMove(-1);
  $('#next').disabled = !canMove(1);
  [...deck.children].forEach((card,i) => {
    const side = i - current;
    card.style.setProperty('--side',side);
    if (side) card.removeAttribute('aria-current');
    else card.setAttribute('aria-current','true');
  });
  $('output').textContent = (current+1) + ' / ' + places.length;
  $('output').setAttribute('aria-label', places[current].title);
  const ready = Boolean(currentMount());
  $('#enter').disabled = !ready;
  $('#enter span').textContent = ready ? places[current].enterLabel : '준비 중';
  $('main').style.setProperty('--halo', places[current].halo);
}
slide(0);
for (const place of places) {
  if (!place.module) continue;
  import(`./modules/${place.module}/index.js`).then(module => {
    if (typeof module.mount === 'function') {
      modules.set(place.module, module.mount);
      slide(0);
    }
  }).catch(() => { /* 불러오지 못한 장소는 입장 버튼을 비활성 상태로 둔다. */ });
}
// 처음과 끝에서 순환하지 않도록 키보드와 같은 이동 검사를 거친다.
$('#prev').onclick = () => slide(-1);
// 다음 장소가 준비 중이어도 카드는 살펴볼 수 있다.
$('#next').onclick = () => slide(1);

// 옆 카드를 탭한 경우와 끌어서 넘긴 경우를 구분하기 위해 시작 위치를 기억한다.
deck.onpointerdown = e => {
  const card = e.target.closest('.card');
  if (!e.isPrimary || e.button || !card) return;
  deck.setPointerCapture(e.pointerId);
  drag = {start:e.clientX,side:[...deck.children].indexOf(card) - current};
  deck.classList.add('drag');
};
// 양 끝에서는 더 갈 수 없는 방향으로 카드가 끌리지 않게 한다.
deck.onpointermove = e => {
  if (!drag || !e.isPrimary) return;
  const min = canMove(1) ? -80 : 0;
  const max = canMove(-1) ? 80 : 0;
  deck.style.setProperty('--drag', Math.max(min,Math.min(max,e.clientX-drag.start))+'px');
};
// 포인터가 취소되더라도 끌던 위치가 다음 조작에 남지 않게 한다.
deck.onlostpointercapture = () => {
  drag = null;
  deck.classList.remove('drag');
  deck.style.removeProperty('--drag');
};
// 작은 움직임은 탭으로 인정하고 그보다 큰 흔들림은 충분히 멀리 끌었을 때만 넘긴다.
deck.onpointerup = e => {
  if (!drag || !e.isPrimary) return;
  const distance = e.clientX-drag.start;
  if (Math.abs(distance)>36) slide(-Math.sign(distance));
  else if (Math.abs(distance)<7 && drag.side) slide(drag.side);
};

let seq = 0;
const pending = new Map();
// 상위 제타 문서가 넘긴 첫 포트만 받아 다른 창의 연결 요청을 차단한다.
window.addEventListener('message', event => {
  if (port || event.source!==parent || event.origin!=='https://zeta-ai.io' ||
      event.data!=='connect' || !event.ports.length) return;
  port = event.ports[0];
  slide(0);
  // 대화 연결을 잃은 게임이 이전 방으로 계속 요청하지 못하게 한다.
  port.addEventListener('close',() => {
    port = null;
    active?.abort();
    slide(0);
  });
  // 가림 알림은 요청 ID가 없으므로 대기 중인 응답과 따로 처리한다.
  port.onmessage = ({data:{type,covered:value,id,result}}) => {
    if (type==='cover') {
      if (covered!==value) {
        covered=value;
        coverEvents.dispatchEvent(new Event('change'));
      }
      return;
    }
    const call = pending.get(id);
    if (!call) return;
    pending.delete(id);
    if (result?.error || !Object.hasOwn(result ?? {},'value')) {
      const error = Error(result?.error || '메시지가 전송됐는지 확인할 수 없어요.');
      if (result?.error) error.delivery=result.delivery;
      call.reject(error);
    } else call.resolve(result.value);
  };
});

// 이탈 시 입력 중인 전송을 취소한다. 이미 클릭한 메시지는 회수할 수 없다.
function request(signal,type,text) {
  if (!port || signal.aborted) return Promise.reject(Error('대화창과 연결이 끊어졌어요.'));
  const id = ++seq;
  // 취소된 요청을 목록에서 지워 나중에 온 응답을 무시한다.
  const cancel = () => {
    if (type==='send') port?.postMessage({type:'cancelSend',id});
    const message = type==='send' ? '메시지가 갔는지 대화창에서 확인해 주세요.' : '요청을 취소했어요.';
    pending.get(id)?.reject(new DOMException(message,'AbortError'));
    pending.delete(id);
  };
  return new Promise((resolve,reject) => {
    pending.set(id,{resolve,reject});
    signal.addEventListener('abort',cancel,{once:true});
    port.postMessage({id,type,text});
  }).finally(() => {
    pending.delete(id);
    signal.removeEventListener('abort',cancel);
  });
}

const home = $('main');
const activity = $('#activity');
// 메인과 도움말에 공통으로 필요한 iframe 좌표 보정은 패널당 한 번만 등록한다.
function installPanelTouchHandlers() {
  // Chromium이 터치 후 합성한 클릭 좌표에서 프레임 위치를 두 번 뺄 수 있다.
  // 메인과 도움말 버튼은 원래 터치 좌표로 해당 루트에서 다시 찾는다.
  document.addEventListener('touchend',event => {
    const button = event.composedPath()[0].closest?.('button');
    if (event.defaultPrevented || !event.cancelable ||
        !button?.matches('#home button, #tutorial button, button[data-tutorial]')) return;
    event.preventDefault();
    if (button.disabled || !button.isConnected || event.touches.length || event.changedTouches.length!==1) return;
    const {clientX,clientY} = event.changedTouches[0];
    const hit = button.getRootNode().elementFromPoint(clientX,clientY);
    if (button.contains(hit)) button.click();
  },{capture:true,passive:false});
  // 프레임 뒤 페이지가 스크롤되는 경우가 있어 도움말 내부의 세로 드래그만 처리한다.
  // 가로 슬라이드와 확대 동작은 그대로 둔다.
  document.addEventListener('pointerdown',event => {
    if (event.pointerType !== 'touch' || !event.isPrimary) return;
    const section = event.target.closest?.('#tutorial section');
    if (!section) return;
    const {pointerId,clientX:x,clientY:y} = event;
    const top = section.scrollTop;
    const gesture = new AbortController();
    const options = {capture:true,signal:gesture.signal};
    let vertical;
    // 가로로 넘기는 동작을 세로 스크롤로 오인하지 않도록 이동 방향을 확인한다.
    function drag(e) {
      if (e.pointerId !== pointerId) return;
      const dx = Math.abs(e.clientX-x), dy = e.clientY-y;
      if (vertical === undefined && Math.max(dx,Math.abs(dy)) > 6) vertical = Math.abs(dy) > dx;
      if (vertical) section.scrollTop = top-dy;
    }
    // 다른 손가락이 먼저 떨어져도 현재 드래그를 끝내지 않는다.
    function end(e) {
      if (e.pointerId !== pointerId) return;
      gesture.abort();
      if (e.type === 'pointerup') {
        drag(e);
        if (vertical) e.stopPropagation();
      }
    }
    document.addEventListener('pointermove',drag,options);
    document.addEventListener('pointerup',end,options);
    document.addEventListener('pointercancel',end,options);
  },{capture:true});
}
installPanelTouchHandlers();

// 이전 게임의 비동기 작업이 다음 입장 화면을 바꾸지 않도록 화면을 비우기 전에 중단한다.
function leave() {
  const old = active;
  active = null;
  old?.abort();
  activity.replaceChildren();
  activity.hidden = true;
  home.hidden = false;
  slide(0);
  $('#enter').focus();
}
// 상위 문서가 이탈 여부를 먼저 확인하도록 패널을 직접 제거하지 않는다.
$('#close').onclick = () => port?.postMessage({type:'close'});
// 전송 요청 전에 걸러낸 입력만 모듈에서 안전하게 다시 시도할 수 있다.
function notSent(message) {
  return Object.assign(Error(message), {delivery:'not-sent'});
}

/**
 * 장소의 mount(root, ctx)에 넘기는 입장별 API. 하위 게임의 수명은 각 장소가 관리한다.
 * signal                         퇴장 시 대기 작업과 구독을 중단하는 AbortSignal
 * covered() / onCoverChange(fn)  도움말·탭 숨김·제타 가림 중 하나라도 있으면 정지. 구독 시 해제 함수 반환
 * tutorial(id, container, signal) 도움말 버튼을 붙이고 해당 게임 종료 시 제거
 * getCharacters()                상대 목록 조회. id는 비교 전용, selected는 최초 추천이며 수동 선택이 우선
 * getSelfAvatar()                본인 사진 주소 조회. 없으면 null
 * setInProgress(value) / back()  진행 중 이탈 보호 설정 및 확인 후 장소 목록 복귀
 * send(text)                     게임 지문 한 줄 또는 타로 메시지를 전송하고 응답 완료까지 대기
 */
function createModuleContext(place, session) {
  const {signal} = session;
  const {sendMode} = place;
  let inProgress = false;
  // 세션 종료 후에는 이탈 보호를 다시 켜지 않고 마지막 해제 알림만 허용한다.
  function setInProgress(value) {
    if (inProgress===value || signal.aborted && value) return;
    inProgress=value;
    port?.postMessage({type:'progress',value});
  }
  signal.addEventListener('abort',()=>setInProgress(false),{once:true});
  return {
    signal,
    ...gameContext(place.module, signal, () => covered, coverEvents),
    setInProgress,
    // 이탈 확인을 기다리는 동안 다른 장소가 열렸다면 새 화면을 닫지 않는다.
    back: async () => {
      if (!await request(signal,'leave').catch(()=>false)) return;
      if (active===session) leave();
    },
    // 타로는 여러 줄을 허용하지만 게임 결과는 별표 한 쌍으로 감싼 한 줄이어야 한다.
    send: async text => {
      if (signal.aborted) throw new DOMException('이미 끝났어요.','AbortError');
      if (sendMode!=='text' && sendMode!=='narration')
        throw notSent('여기서는 대화창에 메시지를 보낼 수 없어요.');
      if (typeof text!=='string' || !text.trim())
        throw notSent('보낼 내용을 확인해 주세요.');
      if (sendMode==='narration' && (!/^\*[^*\r\n\u2028\u2029]+\*$/.test(text) || !text.slice(1,-1).trim()))
        throw notSent('게임 결과를 메시지로 만들지 못했어요.');
      try {
        await request(signal,'send',text);
      } catch (error) {
        // 셸은 자동 재전송하지 않는다. 모듈은 미전송이 확실한 not-sent에서만 수동 재시도를 허용할 수 있다.
        if (error.delivery!=='not-sent') error.delivery='unknown';
        throw error;
      }
    },
    // 본인 사진을 읽지 못해도 기본 그림으로 계속할 수 있다.
    getSelfAvatar: () => request(signal,'selfAvatar').catch(() => null),
    // 직접 입력과 후보 조회 실패를 구분할 수 있도록 조회 오류는 모듈에 전달한다.
    getCharacters: async () => {
      const people = await request(signal,'characters');
      // 참가자 순서가 곧 경기 차례인 곳은 추천 표시만 바꾸고 목록을 재배열하지 않는다.
      const selected = people.findIndex(person => person.selected);
      if (!place.preserveOrder && selected > 0) people.unshift(...people.splice(selected,1));
      return people;
    }
  };
}

// 로드가 끝나지 않은 장소와 이미 입장 중인 장소의 중복 실행을 막는다.
$('#enter').onclick = () => {
  const mount = currentMount();
  if (!mount || active) return;
  const session = active = new AbortController();
  const {signal} = session;
  const ctx = createModuleContext(places[current], session);
  try {
    // 입장할 때마다 새 요소를 만들어 모듈이 독립된 Shadow DOM을 붙일 수 있게 한다.
    const root = document.createElement('div');
    activity.append(root);
    home.hidden = true;
    activity.hidden = false;
    const dispose = mount(root,ctx);
    if (typeof dispose==='function') signal.addEventListener('abort',dispose,{once:true});
  } catch {
    if (active!==session) return;
    leave();
    $('#enter span').textContent = '불러오지 못했어요 · 다시 시도';
  }
};
window.addEventListener('pagehide',() => active?.abort());
// 게임 입력이나 한글 조합에 쓰는 키가 장소 선택까지 바꾸지 않게 한다.
document.addEventListener('keydown', e => {
  if (active || e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return;
  if (e.key==='Escape') $('#close').click();
  if (e.key==='ArrowRight') slide(1);
  if (e.key==='ArrowLeft') slide(-1);
});

