// 보드게임 장소의 첫 화면. 게임 목록, 나가기 확인창, 전송 안내줄을 맡고 고른 게임을 연다.
//
// 흐름: 목록 → openGame → 게임의 mount(host, ctx) → 나가기 → closeGame → 목록
//
// 새 게임을 넣는 순서. 네 곳에서 모두 같은 게임 이름을 쓴다.
//   1. <게임 폴더>/index.js에서 mount(host, ctx)를 내보내고, 아래 games에 등록한다.
//   2. view.js의 게임 목록에 data-game 버튼을 넣는다.
//   3. delivery.js의 notices에 전송 안내 문구를 넣는다.
//   4. tutorial/<이름>/index.js와 그림을 만들고, 게임에서 ctx.tutorial('<이름>', 헤더)를 부른다.
import {createDelivery} from './delivery.js';
import {isProfileImage} from './shared.js';
import {menuView} from './view.js';

const games = {
  marble: () => import('./marble/index.js'),
  cap: () => import('./cap/index.js'),
  card: () => import('./card/index.js')
};
/** 이 폴더 안의 파일을 불러올 주소로 바꾼다. */
const asset = path => new URL(path,import.meta.url).href;

/** 목록에 쓸 그림을 미리 읽기 시작한다. */
function loadImage(path) {
  const img=new Image();
  img.alt='';
  img.src=asset(path);
  return img;
}

// 이 파일을 불러오는 동안 스타일과 그림을 모두 준비해 목록이 처음부터 제 크기로 보이게 한다.
const artwork={
  mat:loadImage('art/mat.svg'), rabbit:loadImage('art/teal.svg'), cat:loadImage('art/amber.svg'),
  cap:loadImage('cap/art/cap.svg'), some:loadImage('card/art/back-some.svg'), couple:loadImage('card/art/back-couple.svg')
};
const menuStyle=new CSSStyleSheet();
const response=await fetch(asset('menu.css'));
if(!response.ok)throw new Error('보드게임 목록 스타일을 읽지 못했습니다.');
menuStyle.replaceSync(await response.text());
// 그림 하나를 읽지 못해도 게임은 할 수 있으므로 실패를 기다리기만 하고 넘긴다.
await Promise.allSettled(Object.values(artwork).map(img=>img.decode()));

/**
 * 게임이 <link>로 붙인 스타일이 적용될 때까지 기다린다. 스타일 없는 화면이 잠깐 보이는 것을 막는다.
 * CSSStyleSheet로 스타일을 넣은 게임은 link가 없어 바로 끝난다.
 * 웹 버전의 스타일은 @import를 쓰는데 CSSStyleSheet가 이를 무시하므로 두 방식을 함께 둔다.
 */
async function waitForStyles(host) {
  const link=host.shadowRoot?.querySelector('link[rel="stylesheet"]');
  if(!link || link.sheet)return;
  await new Promise((resolve,reject)=>{
    link.addEventListener('load',resolve,{once:true});
    link.addEventListener('error',reject,{once:true});
  });
}

/** 셸이 보드게임 장소에 들어올 때 부른다. shellCtx는 셸의 panel.js가 만든다. */
export function mount(root,shellCtx) {
  const shadow=root.attachShadow({mode:'open'});
  shadow.adoptedStyleSheets=[menuStyle];
  shadow.innerHTML=menuView;
  const $=selector=>shadow.querySelector(selector);
  const menu=$('main'), stage=$('#stage'), leaveDialog=$('dialog'), deliveryBar=$('#delivery');
  const status=$('[role="status"]');
  menu.prepend(artwork.mat);
  $('.pieces').append(artwork.rabbit,artwork.cat);
  $('.cap').append(artwork.cap);
  $('.cards').append(artwork.some,artwork.couple);

  // 열려 있는 게임 하나의 정보. 목록에 있을 때는 null이다.
  //   button 누른 목록 버튼 · controller 게임을 닫을 때 쓰는 신호 · ready 화면이 준비됐는지
  //   playing 승부가 진행 중인지 · delivery 전송 처리 · cleanup 게임의 정리 함수
  //   onLeaveDialog 나가기 확인창 알림
  let current=null;

  // ── 가림: 도움말·사이트 팝업·숨은 탭 때문에 게임이 보이지 않는 상태 ──

  const coverEvents=new EventTarget();
  let lastCovered;

  /** 화면을 맞추고 열린 게임에 알린다. 도움말·팝업·탭 숨김은 셸의 pause.js가 하나로 합쳐 준다. */
  function updateCover() {
    const next=shellCtx.covered();
    // 처음 부를 때와 셸의 알림이 겹쳐도 한 번만 처리한다.
    if(lastCovered===next)return;
    lastCovered=next;
    root.toggleAttribute('data-covered',next);
    coverEvents.dispatchEvent(new Event('change'));
  }
  shellCtx.onCoverChange(updateCover);
  updateCover();

  // ── 게임에 넘기는 ctx ──

  /**
   * 게임의 mount(host, ctx)가 받는 기능을 만든다. 여기 적힌 항목은 세 게임 모두에 항상 제공한다.
   * 등록한 알림은 게임이 닫힐 때 signal로 함께 풀리므로 게임이 따로 해제하지 않아도 된다.
   *
   * 게임 수명
   *   signal                 게임이 닫히면 취소된다. await 뒤에는 signal.aborted를 확인해야 한다.
   *   setInProgress(값)      승부 중이면 true. 이때 나가려고 하면 확인창을 띄운다.
   *   back()                 나가기 요청. 승부 중이 아니면 바로 목록으로 돌아간다.
   *   mount의 반환값         게임이 닫힐 때 한 번 부르는 정리 함수. 없어도 된다.
   *
   * 결과 전송 (delivery.js)
   *   send(문장)             결과를 보내고, 다음으로 진행해도 될 때 끝난다. 한 번에 하나만 보낼 수 있다.
   *   clearDelivery()        다음 차례를 시작할 때 '전송 완료' 안내를 지운다.
   *
   * 화면 멈춤
   *   covered()              지금 가려져 있는지 알려 준다.
   *   onCoverChange(함수)    가려지거나 다시 보일 때 true/false로 부른다. 등록할 때는 부르지 않는다.
   *                          먼저 끊어야 하면 반환된 해제 함수를 부른다.
   *   onLeaveDialogChange(함수)  나가기 확인창이 열리고 닫힐 때 부른다. 등록할 때도 현재 값을 한 번 알려 준다.
   *                          게임마다 함수 하나만 등록할 수 있다. 확인창 중에도 화면을 멈춰야 하는
   *                          게임만 쓰며, 지금은 병뚜껑만 쓴다.
   *   멈추는 방법은 게임마다 다르다. 마블은 진행 중인 Animation을 모아 멈추고, 카드는 CSS 움직임을
   *   getAnimations()로 멈추며, 병뚜껑은 매 프레임 직접 그리므로 그리기를 멈춘다.
   *
   * 상대와 도움말
   *   getCharacters()        대화 상대 목록 [{id, name, avatar, selected}]을 새로 읽는다. 실패할 수 있다.
   *                          selected는 최근 대화에서 가장 많이 말한 한 명이다. 같으면 최근에 말한 사람이다.
   *   getSelfAvatar()        내 프로필 사진 주소. 없거나 읽지 못하면 null이다.
   *   tutorial(이름, 부모)   도움말 버튼을 붙이고 그 버튼을 돌려준다. 게임이 닫히면 버튼과 창도 사라진다.
   */
  function createGameContext(session) {
    const {signal}=session.controller;
    /** 늦게 온 호출이 이미 닫힌 게임이나 새로 연 게임을 건드리지 않게 확인한다. */
    const isOpen=()=>current===session && !shellCtx.signal.aborted;
    return {
      signal,
      tutorial:(id,container)=>shellCtx.tutorial(id,container,signal),
      covered:shellCtx.covered,
      onCoverChange(listener) {
        /** 이벤트 대신 가림 여부만 게임에 넘긴다. */
        const notify=()=>listener(lastCovered);
        coverEvents.addEventListener('change',notify,{signal});
        return ()=>coverEvents.removeEventListener('change',notify);
      },
      send:session.delivery.send,
      clearDelivery:session.delivery.clearDelivery,
      async getSelfAvatar() {
        if(!isOpen())return null;
        try {
          const url=await shellCtx.getSelfAvatar?.();
          // 기다리는 사이 게임이 닫혔으면 결과를 버린다.
          return isOpen() && isProfileImage(url) ? url : null;
        } catch { return null; }
      },
      async getCharacters() {
        signal.throwIfAborted();
        const people=await shellCtx.getCharacters();
        signal.throwIfAborted();
        return people;
      },
      setInProgress(value) {
        if(!isOpen())return;
        session.playing=value;
        shellCtx.setInProgress(value);
      },
      onLeaveDialogChange(listener) {
        session.onLeaveDialog=listener;
        listener(leaveDialog.open);
      },
      back() {
        if(!isOpen() || leaveDialog.open)return;
        if(!session.playing)return returnToMenu();
        session.onLeaveDialog?.(true);
        leaveDialog.showModal();
      }
    };
  }

  // ── 게임 열고 닫기 ──

  /** 고른 게임을 불러와 연다. 준비되는 동안에는 목록을 그대로 보여 준다. */
  async function openGame(button) {
    if(current || shellCtx.signal.aborted)return;
    const session=current={button,controller:new AbortController(),ready:false,playing:false};
    const {signal}=session.controller;
    /** 불러오는 사이 다른 화면으로 나가지 않았는지 확인한다. */
    const isOpen=()=>current===session && !shellCtx.signal.aborted;
    status.textContent='';
    try {
      const game=await games[button.dataset.game]();
      if(!isOpen())return;
      const host=document.createElement('div');
      stage.append(host);
      // 게임이 크기를 잴 수 있도록 자리는 차지하되 보이지 않게 한다(menu.css의 aria-busy).
      stage.setAttribute('aria-busy','true');
      stage.hidden=false;
      session.delivery=createDelivery(deliveryBar,shellCtx,signal,leaveDialog,button.dataset.game);
      session.cleanup=game.mount(host,createGameContext(session));
      await waitForStyles(host);
      if(!isOpen())return;
      menu.hidden=true;
      stage.removeAttribute('aria-busy');
      deliveryBar.hidden=false;
      session.ready=true;
      // 게임이 Esc로 확인창을 열면 같은 키 입력이 그 창을 바로 닫을 수 있다.
      // 게임보다 늦게 등록해야 하므로 mount 뒤에 둔다.
      document.addEventListener('keydown',event=>{
        if(event.key==='Escape' && leaveDialog.open) event.preventDefault();
      },{signal});
    } catch {
      if(!isOpen())return;
      returnToMenu();
      status.textContent='게임을 불러오지 못했어요. 다시 선택해 주세요.';
    }
  }

  /** 게임을 닫고 목록을 다시 보여 준다. 게임의 정리 함수가 실패해도 목록은 돌아온다. */
  function closeGame() {
    const session=current;
    if(!session)return;
    current=null;
    if(leaveDialog.open) leaveDialog.close();
    session.controller.abort();
    deliveryBar.hidden=true;
    try {session.cleanup?.();} finally {
      shellCtx.setInProgress(false);
      stage.replaceChildren();
      stage.removeAttribute('aria-busy');
      stage.hidden=true;
      status.textContent='';
      menu.hidden=false;
    }
  }

  /** 목록으로 돌아가 방금 하던 게임 버튼에 초점을 둔다. */
  function returnToMenu() {
    const {button}=current;
    closeGame();
    button.focus();
  }

  /** 나가기 확인창에서 '계속하기'를 골랐을 때 멈춘 게임과 미뤄 둔 전송을 이어 간다. */
  function keepPlaying() {
    if(!leaveDialog.open)return;
    leaveDialog.close();
    current?.onLeaveDialog?.(false);
    current?.delivery.resume();
  }

  // ── 버튼과 키 ──

  $('#back').onclick=shellCtx.back;
  $('#stay').onclick=keepPlaying;
  $('#leave').onclick=returnToMenu;
  // 브라우저가 창만 닫으면 게임이 멈춘 채 남으므로 직접 닫는다.
  leaveDialog.oncancel=event=>{
    event.preventDefault();
    keepPlaying();
  };

  // 확인창이 열렸거나 게임을 불러오는 중에는 게임보다 먼저 Esc를 처리해야 해서 capture로 받는다.
  document.addEventListener('keydown',event=>{
    if(event.key!=='Escape'||event.isComposing||event.repeat)return;
    if(leaveDialog.open) {
      event.preventDefault();
      event.stopImmediatePropagation();
      keepPlaying();
    } else if(!current) shellCtx.back();
    else if(!current.ready) {
      event.preventDefault();
      event.stopImmediatePropagation();
      returnToMenu();
    }
  },{capture:true,signal:shellCtx.signal});

  for(const button of shadow.querySelectorAll('[data-game]'))button.onclick=()=>openGame(button);
  // 확장 프레임에서 탭 이후 합성 클릭의 좌표가 어긋나면 원래 터치 위치로 판정한다.
  menu.addEventListener('touchend',event=>{
    if(event.defaultPrevented || !event.cancelable)return;
    const button=event.target.closest?.('button[data-game]');
    if(!button)return;
    event.preventDefault();
    if(event.touches.length || event.changedTouches.length!==1 || button.disabled || !button.isConnected)return;
    const {clientX,clientY}=event.changedTouches[0];
    if(button.contains(shadow.elementFromPoint(clientX,clientY)))button.click();
  },{passive:false,signal:shellCtx.signal});

  /** 셸이 보드게임 장소를 떠날 때 부른다. 그림은 다음에 다시 쓰도록 떼어만 둔다. */
  return ()=>{
    closeGame();
    for(const img of Object.values(artwork))img.remove();
  };
}
