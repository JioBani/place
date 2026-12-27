// 커플 질문 카드. 화면은 다음 순서로 넘어간다.
//   묶음 고르기(showDecks) → 상대 정하기(partner.js) → 카드 뒤집기(flipCard)
//   → 문구 전송(revealCard) → 다음 장(nextCard) → 다시 카드 뒤집기
// 카드 문구는 deck.js, 편집 창은 editor.js, 화면 뼈대는 view.js에 있다.
import {particle} from '../../shared.js';
import {view,gameName,asset,image} from './view.js';
import {loadDeck,deckNames} from './deck.js';
import {openEditor} from './editor.js';
import {createPartnerPicker} from './partner.js';
import {createSound} from './sound.js';

const flipTime = 960;     // 카드가 다 뒤집히는 시간(ms). style.css의 draw·flip보다 길어야 한다.
const longLength = 27;    // 이 글자 수를 넘는 문구는 작은 글씨로 보여 준다.
const maxLayers = 18;     // 카드 더미 옆면에 그리는 종이의 최대 장수

// 목록에서 모듈을 불러오는 동안 스타일과 그림을 준비해 첫 장부터 함께 표시한다.
const art = {
  wood:image('walnut.svg'), flirt:image('art/back-some.svg'), couple:image('art/back-couple.svg'),
  ask:image('art/front-ask.svg'), act:image('art/front-act.svg')
};
const sheet = new CSSStyleSheet();
const css = await fetch(asset('style.css'));
if (!css.ok) throw new Error(gameName+' 스타일을 읽지 못했습니다.');
sheet.replaceSync(await css.text());
await Promise.all(Object.values(art).map(img => img.decode()));

/** 마지막 글자에 받침이 있는지 본다. 끝의 문장부호는 건너뛰고 숫자는 읽는 소리로 판단한다. */
function hasBatchim(text) {
  const last = text.replace(/[^\p{L}\p{N}]+$/u,'').at(-1);
  if (!last) return false;
  const code = last.charCodeAt(0);
  // 한글은 28개 단위로 받침이 바뀐다. 숫자는 영·일·삼·육·칠·팔에 받침이 있다.
  return code >= 0xac00 && code <= 0xd7a3 ? (code-0xac00) % 28 !== 0 : '013678'.includes(last);
}

/**
 * 뒤집은 카드 한 장을 제타 대화창에 보낼 한 줄로 만든다.
 * modules/shared.js의 plainLine은 이어진 줄바꿈을 공백 하나로 줄이지만 카드는 하나씩 공백으로 바꾸므로 쓰지 않는다.
 */
function resultText(name,text) {
  const quote = hasBatchim(text) ? '이라고' : '라고';
  const line = `${name}${particle(name,'(와)과')} 내가 뽑은 카드에는 '${text}'${quote} 적혀 있었다.`;
  // 제타에서 *는 서술문의 시작과 끝을 뜻하므로 문구 안의 *는 모양이 같은 전각으로 바꾼다.
  return '*'+line.replaceAll('*','＊').replace(/\r\n|[\r\n\u2028\u2029]/g,' ')+'*';
}

/**
 * 보드게임 목록에서 카드 게임을 골랐을 때 한 번 호출된다.
 * @param {HTMLElement} root 게임을 그릴 빈 요소
 * @param ctx 보드 공통 기능(전송·상대 조회·나가기). 항목 설명은 ../index.js에 있다.
 * @returns 게임을 나갈 때 부르는 정리 함수
 */
export function mount(root,ctx) {
  const shadow = root.attachShadow({mode:'open'});
  shadow.adoptedStyleSheets = [sheet];
  shadow.innerHTML = view();
  // 카드 화면 안에서 요소 하나($) 또는 전부(all)를 찾는다.
  const $ = selector => shadow.querySelector(selector);
  const all = selector => [...shadow.querySelectorAll(selector)];
  const main = $('main'), header = $('header'), table = $('#table');
  const topCard = $('.card'), nextButton = $('#next'), instruction = $('#instruction');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  // 첫 프레임의 나뭇결과 윗장은 CSS 배경의 추가 로드를 기다리지 않는다.
  $('section').prepend(art.wood);
  for (const name of ['ask','act']) main.style.setProperty('--'+name,'url("'+art[name].src+'")');

  // 게임 상태
  const decks = {flirt:loadDeck('flirt'),couple:loadDeck('couple')};
  let deckId;             // 고른 묶음. 묶음 선택 화면에서는 null
  let drawPile = [];      // 아직 나오지 않은 카드. 비면 묶음 전체로 다시 채운다
  let currentCard;        // 마지막으로 뒤집은 카드. 첫 장을 뒤집기 전에는 없다
  let phase;              // draw(뒤집기 전) → flipping → sending(전송·응답 대기) → answer(다음 장 가능)
  // 도움말이나 다른 탭에 가려진 동안 시간을 멈추기 위한 상태
  let covered = ctx.covered();
  let flipTimer, flipEndsAt, flipRemaining;
  let answerWaiting = false;    // 가려진 사이 응답이 와서 다시 보일 때 다음 단계로 넘긴다
  let pausedAnimations = [];

  const sound = createSound(ctx.signal,() => covered || $('#mute').ariaPressed === 'true');
  const picker = createPartnerPicker(shadow,ctx,waitForDraw);

  /** 단계를 바꾸고, 단계에 딸린 화면 표시를 한곳에서 맞춘다. */
  function setPhase(value) {
    phase = value;
    const revealed = phase === 'sending' || phase === 'answer';
    table.classList.toggle('open',phase !== 'draw');
    table.classList.toggle('settled',revealed);
    nextButton.hidden = !revealed;
    nextButton.disabled = phase !== 'answer';
    instruction.hidden = phase !== 'draw';
    // 첫 장을 뒤집은 뒤에는 상대와 묶음을 바꿀 수 없다.
    const locked = phase !== 'draw' || !!currentCard;
    picker.lock(locked);
    $('#choose').hidden = locked;
  }

  // ── 묶음 고르기 ──

  /** 카드 묶음 두 개를 고르는 첫 화면을 보여 준다. */
  function showDecks() {
    // 찾는 중이던 상대가 늦게 도착해 이 화면을 바꾸지 않게 한다.
    picker.cancel();
    $('#play').hidden = $('#choose').hidden = true;
    $('#deckName').textContent = gameName;
    $('#sets').hidden = false;
    for (const button of all('[data-deck]')) {
      const id = button.dataset.deck;
      const preview = button.closest('.set').querySelector('.preview');
      showLayers(preview,decks[id].length);
      if (art[id].parentNode !== preview) preview.append(art[id]);
      if (deckId === id) button.focus({preventScroll:true});
    }
    deckId = null;
  }

  /** 고른 묶음을 탁자에 올리고 상대를 찾기 시작한다. */
  function startDeck(id) {
    deckId = id;
    $('#deckName').textContent = deckNames[id];
    $('#sets').hidden = true;
    $('#play').hidden = false;
    main.style.setProperty('--back','url("'+art[id].src+'")');
    $('.back').replaceChildren(art[id]);
    picker.start();
  }

  /** 카드 더미의 두께를 남은 장수에 맞춘다. */
  function showLayers(target,count) {
    // 윗장부터의 깊이는 유지하고, 장수 차이만큼 맨 아래 종이만 더하거나 뺀다.
    const layers = Math.min(count,maxLayers);
    const shown = target.querySelectorAll('i').length;
    for (let i = shown; i > layers; i--) target.firstElementChild.remove();
    for (let i = shown; i < layers; i++) {
      const layer = document.createElement('i');
      layer.style.setProperty('--depth',i+1);
      target.prepend(layer);
    }
    target.hidden = !layers;
  }

  // ── 카드 뒤집기 → 전송 → 다음 장 ──

  /** 뒤집을 카드를 탁자에 놓고 기다린다. 상대가 바뀔 때도 다시 불린다. */
  function waitForDraw() {
    setPhase('draw');
    instruction.textContent = currentCard ? '' :
      picker.partner ? '맨 위 카드를 뒤집어 보세요.' : picker.hint();
    // 맨 위 한 장은 topCard가 보여 주므로 더미에서는 뺀다.
    showLayers($('#stack'),(drawPile.length || decks[deckId].length)-1);
    topCard.disabled = !picker.partner;
    topCard.ariaLabel = '맨 위 카드 뒤집기 · 카드 내용 자동 전송';
    topCard.querySelector('strong').textContent = '';
  }

  /** 남은 카드에서 한 장을 무작위로 뽑는다. 다 쓰면 다시 채우되 같은 카드가 연달아 나오지 않게 한다. */
  function drawCard() {
    const deck = decks[deckId];
    if (!drawPile.length) {
      drawPile = deck.slice();
      // 재충전 직후 한 번만 직전 카드를 추첨 범위 밖인 맨 뒤로 둔다.
      if (currentCard) drawPile.push(...drawPile.splice(drawPile.indexOf(currentCard),1));
    }
    const skipLast = currentCard && drawPile.length === deck.length && drawPile.length > 1;
    const candidates = skipLast ? drawPile.length-1 : drawPile.length;
    [currentCard] = drawPile.splice(Math.floor(Math.random()*candidates),1);
    return currentCard;
  }

  /** 맨 위 카드를 뒤집는다. 앞면 내용을 먼저 채우고 뒤집는 동작을 시작한다. */
  function flipCard() {
    if (ctx.signal.aborted || covered || !picker.partner || phase !== 'draw') return;
    setPhase('flipping');
    // 첫 장부터는 나가기 전에 확인을 받도록 보드에 알린다.
    if (!currentCard) ctx.setInProgress(true);
    sound.play('flip');
    const {kind,text} = drawCard();
    const words = topCard.querySelector('strong');
    topCard.querySelector('em').textContent = kind;
    topCard.classList.toggle('act',kind === '행동');
    words.textContent = text;
    words.classList.toggle('long',text.length > longLength);
    topCard.ariaLabel = kind+' · '+text;
    topCard.disabled = true;
    scheduleReveal(reducedMotion.matches ? 0 : flipTime);
  }

  /** 뒤집는 동작이 끝날 때 문구를 공개하도록 예약한다. 가려져 멈추면 남은 시간으로 다시 예약한다. */
  function scheduleReveal(delay) {
    flipEndsAt = performance.now()+delay;
    flipTimer = setTimeout(revealCard,delay);
  }

  /** 공개한 문구를 대화창에 보내고, 상대의 응답이 끝나면 다음 장을 허용한다. */
  async function revealCard() {
    if (covered || ctx.signal.aborted || phase !== 'flipping') return;
    setPhase('sending');
    // 전송 실패 시 재시도와 계속하기는 보드 공통 UI가 같은 요청에서 처리한다.
    try { await ctx.send(resultText(picker.partner.name,currentCard.text)); }
    catch { return; }
    if (ctx.signal.aborted) return;
    if (covered) answerWaiting = true;
    else allowNext();
  }

  /** 다음 카드 버튼을 켠다. */
  function allowNext() {
    answerWaiting = false;
    setPhase('answer');
    if (!$('dialog[open]')) nextButton.focus({preventScroll:true});
  }

  /** 읽은 카드를 치우고 새 카드를 놓는다. */
  function nextCard() {
    if (covered || ctx.signal.aborted || phase !== 'answer') return;
    // 지난 카드의 '전송 완료' 안내를 지운다.
    ctx.clearDelivery();
    sound.play('next');
    if (!reducedMotion.matches) {
      // 실제 카드는 곧바로 다음 장이 되므로 복사본이 날아가게 한다.
      const discard = topCard.querySelector('.front').cloneNode(true);
      discard.classList.add('discard');
      discard.classList.toggle('act',topCard.classList.contains('act'));
      discard.ariaHidden = 'true';
      table.append(discard);
      discard.onanimationend = discard.onanimationcancel = () => discard.remove();
    }
    waitForDraw();
    topCard.focus({preventScroll:true});
  }

  // ── 화면이 가려질 때와 게임을 나갈 때 ──

  /** 도움말이나 다른 탭에 가려지면 카드와 소리를 멈추고, 다시 보이면 이어 간다. */
  function coverChanged(value) {
    if (ctx.signal.aborted || covered === value) return;
    covered = value;
    if (covered) {
      // 이미 뽑은 카드를 유지한 채 화면의 움직임과 공개 시점을 함께 멈춘다.
      if (phase === 'flipping') {
        clearTimeout(flipTimer);
        flipRemaining = Math.max(0,flipEndsAt-performance.now());
      }
      pausedAnimations = main.getAnimations({subtree:true}).filter(animation => animation.playState === 'running');
      for (const animation of pausedAnimations) animation.pause();
      sound.pause();
    } else {
      for (const animation of pausedAnimations) if (animation.playState === 'paused') animation.play();
      pausedAnimations = [];
      sound.resume();
      if (phase === 'flipping') scheduleReveal(flipRemaining);
      if (answerWaiting) allowNext();
    }
  }

  /** 게임을 나갈 때 타이머와 소리를 멈춘다. 그림은 다음 판에서 다시 쓰므로 화면에서 떼어 두기만 한다. */
  function cleanup() {
    clearTimeout(flipTimer);
    sound.stop();
    for (const img of Object.values(art)) img.remove();
    shadow.replaceChildren();
  }

  // ── 버튼과 이벤트 연결 ──

  for (const button of all('[data-deck]')) button.onclick = () => startDeck(button.dataset.deck);
  for (const button of all('[data-edit]')) button.onclick = () => {
    const id = button.dataset.edit;
    openEditor($,id,decks[id],(deck,message) => {
      decks[id] = deck;
      $('#message').textContent = message;
      showDecks();
    });
  };
  topCard.onclick = flipCard;
  nextButton.onclick = nextCard;
  $('#choose').onclick = showDecks;
  $('#back').onclick = () => ctx.back();
  $('#mute').onclick = () => {
    const mute = $('#mute'), off = mute.ariaPressed !== 'true';
    mute.ariaPressed = String(off);
    mute.ariaLabel = off ? '효과음 켜기' : '음소거';
    if (off) sound.stop();
    else sound.play('next');
  };
  for (const close of all('.close')) close.onclick = () => close.closest('dialog').close();

  // 모달 창이 열리면 바깥은 조작할 수 없어 같은 도움말 버튼을 창 안으로 옮긴다.
  const help = ctx.tutorial('card',header);
  for (const dialog of all('dialog')) {
    const slot = dialog.querySelector('.close')?.parentElement ?? dialog;
    dialog.addEventListener('beforetoggle',event => {
      if (event.newState === 'open') slot.append(help);
      else if (help.parentNode === slot) header.append(help);
    },{signal:ctx.signal});
  }

  reducedMotion.addEventListener('change',event => {
    // 첫 프레임 전에 동작 줄이기를 켜면 애니메이션 취소 이벤트도 발생하지 않는다.
    if (event.matches) for (const card of table.querySelectorAll('.discard')) card.remove();
  },{signal:ctx.signal});
  document.addEventListener('keydown',event => {
    // 창이 열려 있으면 Esc는 그 창을 닫는 데 쓰인다.
    if (covered || event.key !== 'Escape' || event.isComposing || event.repeat || $('dialog[open]')) return;
    event.preventDefault();
    ctx.back();
  },{signal:ctx.signal});
  ctx.onCoverChange(coverChanged);

  showDecks();
  return cleanup;
}
