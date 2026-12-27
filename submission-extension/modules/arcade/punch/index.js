/**
 * 펀치머신 게임.
 *
 * 게임센터(../index.js)가 mount()를 불러 화면에 붙인다. 동전 하나에 한 번 치고,
 * 한 번 칠 때마다 결과 문장을 ctx.send()에 넘긴다.
 * 움직임과 채점은 mechanics.js에 있다.
 */
import { particle, plainLine } from '../../shared.js';
import {
  bagCenter,
  clamp,
  gloveRestY,
  gloveX,
  isAligned,
  maxScore,
  pickAutoPunchTime,
  scorePunch,
  timing,
} from './mechanics.js';

/** 직접 플레이하는 사용자. 상대와 구분할 때 이 객체인지 비교한다. */
const self = { name: '나' };
const unconfirmedMessage = '전송 여부는 대화창에서 확인해 주세요.';

/** 대화창에 보낼 결과 문장. 도움말 4장의 예시와 형식이 같아야 한다. */
function resultText(person, points) {
  const name = plainLine(person.name).trim();
  const subject = person === self ? '나는' : name + particle(name, '(은)는');
  return `*${subject} 펀치머신에서 ${maxScore}점 만점에 ${points}점을 기록했다.*`;
}

/** 이 폴더를 기준으로 그림과 소리 파일의 주소를 만든다. */
const assetUrl = (file) => new URL(file, import.meta.url);

/** 점수에 따라 바늘이 올라가는 반원 눈금. 바늘은 #scale 선을 따라 움직인다. */
const powerDial = `   <svg id="dial" aria-hidden="true" viewBox="0 0 1200 800">
    <g transform="translate(90 32) scale(.79)">
     <path id="scale" d="M869 440C875 336 910 278 1019 252" fill="none" stroke="none"/>
     <g id="needle"><path d="M-2-8Q-10-43 0-49Q10-43 2-8L4 32 0 41-4 32Z" fill="#29253a" stroke="#fff0c2" stroke-width="3"/><circle r="7" fill="#bb4039" stroke="#1c1b32" stroke-width="3"/></g>
    </g>
   </svg>`;

/** 동전 투입구. #token은 들어가는 동전, #slot-light는 대기 중인 불빛이다. */
const coinSlot = `    <svg id="coin-slot" viewBox="0 0 200 160" aria-hidden="true">
     <defs><clipPath id="slot-mouth"><rect x="41" y="0" width="118" height="115" fill="white" stroke="none"/></clipPath></defs>
     <rect x="7" y="10" width="186" height="145" rx="18" fill="#624054"/>
     <rect x="7" y="5" width="186" height="143" rx="18" fill="#a5a0a2"/>
     <path d="M14 45V25q0-14 14-14h144l-13 10H33q-8 0-10 9Z" fill="#ffedcc" stroke="none"/>
     <path d="M13 119h154q11 0 11-11V32l9-8v105q0 13-13 13H25q-12 0-12-12Z" fill="#6b647b" stroke="none"/>
     <g fill="#62566b" stroke-width="3"><circle cx="27" cy="29" r="7"/><circle cx="173" cy="29" r="7"/></g>
     <path d="M24 32l6-6m140 0 6 6" stroke-width="3"/>
     <path d="M47 23q0-8 8-8h90q8 0 8 8v32l-37 21H84L47 55Z" fill="#39263b" stroke-width="4"/>
     <path d="M66 30l34 16 34-16M70 52l30 14 30-14" stroke="#94543b" stroke-width="12"/>
     <rect x="21" y="78" width="158" height="54" rx="14" fill="#4d3949"/>
     <rect x="30" y="86" width="140" height="38" rx="10" stroke="#a86441" stroke-width="7" fill="#161427"/>
     <g id="slot-light">
      <path d="M66 30l34 16 34-16M70 52l30 14 30-14" stroke="#ffe69a" stroke-width="12"/>
      <rect x="30" y="86" width="140" height="38" rx="10" stroke="#ffc15e" stroke-width="7"/>
      <path d="M42 86h116" stroke="#fff1b7" stroke-width="5"/>
     </g>
     <g clip-path="url(#slot-mouth)">
      <g id="token">
       <circle cx="100" cy="47" r="38" fill="#bf682f"/>
       <circle cx="100" cy="43" r="37" fill="#ffbf49"/>
       <circle cx="100" cy="43" r="28" stroke="#c26b30" stroke-width="3"/>
       <path d="M69 41a31 31 0 0 1 41-27" stroke="#fff2a6"/>
       <path d="M100 22l6 13 15 2-11 11 3 15-13-7-13 7 3-15-11-11 15-2Z" fill="#bd5e2d" stroke="#a34a29" stroke-width="2"/>
      </g>
     </g>
     <path d="M44 114h112" stroke="#705369" stroke-width="4"/>
    </svg>`;

/** 조준 안내. 글러브가 움직이는 레일, 노란 중앙 표시(#mark), 클릭하는 손(#tap)이다. */
const aimGuide = `   <div id="guide" hidden aria-hidden="true">
    <svg viewBox="0 0 1200 800">
     <path d="M460 541H740Q762 541 762 562T740 583H460Q438 583 438 562T460 541Z" fill="#3e4460" stroke-width="6"/>
     <path d="M458 551H743Q754 551 754 562T743 574H458Q446 574 446 562T458 551Z" fill="#14172d" stroke-width="3"/>
     <path d="M480 562H581M620 562H721" stroke="#c6c9dc" stroke-width="8" stroke-dasharray=".1 19.9"/>
     <path d="M402 562L424 540V584ZM798 562L776 540V584Z" fill="#fff0bd"/>
     <path d="M570 542L579 528H621L630 542V582L621 596H579L570 582Z" fill="#cb713d"/>
     <path d="M577 539H623V586H577Z" fill="#ffca58" stroke="none"/>
     <path d="M600 538V587" stroke="#fffbda" stroke-width="8"/>
     <path d="M568 453L600 464 632 453 600 492Z" fill="#ffca58" stroke-width="6"/>
     <path d="M582 463L600 471 619 463" stroke="#fff0bd" stroke-width="4"/>
     <g transform="translate(600 373)">
      <path id="mark" fill="#ffca58" stroke-width="4" d="M0-62L-14-79H14ZM62 0L79-14V14ZM0 62L14 79H-14ZM-62 0L-79 14V-14Z"/>
      <g id="tap">
       <g id="rays">
        <path d="M-2-28L-9-56M-24-19L-48-37M-30 3L-51 7" stroke-width="14"/>
        <path d="M-2-28L-9-56M-24-19L-48-37M-30 3L-51 7" stroke="#fff0bd" stroke-width="6"/>
       </g>
       <g transform="rotate(-26) scale(.95)">
        <path d="M-9 43V10C-9-4 10-4 10 10V33Q22 26 29 38Q42 32 47 44C56 40 66 47 65 56L64 80Q63 91 53 100H6L-21 72C-42 51-24 40-9 54Z" fill="#fff4d5" stroke-width="6"/>
        <path d="M-9 56V66L-23 54M10 35V50M29 38V52M47 44V57" stroke-width="4"/>
        <path d="M64 65Q59 84 34 84L-4 75L10 98H52Q65 85 64 65" fill="#f2b17f" stroke="none"/>
        <path d="M3 95Q32 90 57 94L58 111H3Z" fill="#6088c4"/>
        <path d="M12 101L35 100" stroke="#c6e0ee" stroke-width="4"/>
       </g>
      </g>
     </g>
    </svg>
   </div>`;

/** '누가 플레이할까요?' 선택창. 카드와 목록은 아래 플레이어 선택 부분에서 채운다. */
const playerPicker = `   <section id="picker" class="arc-picker" role="dialog" aria-labelledby="picker-title" tabindex="-1" hidden>
    <div class="ap-panel">
     <h2 id="picker-title" class="ap-title">누가 플레이할까요?</h2>
     <div id="choices" class="ap-row" role="group" aria-label="플레이어 선택" hidden>
      <button id="more" class="ap-more" aria-label="다른 상대 더보기" aria-controls="rival-list" aria-expanded="false" hidden>더보기</button>
     </div>
     <p class="ap-notice">펀치를 칠 때마다 결과가 채팅에 자동으로 입력돼요.</p>
     <div id="rival-list" class="ap-list" role="group" aria-labelledby="picker-title" hidden></div>
     <div class="ap-actions"><button id="refund">동전 반환</button><button id="close-list" hidden>목록 접기</button></div>
    </div>
    <p id="pick-status" role="status"></p>
   </section>`;

/** 게임 화면 전체. z-index가 없으면 뒤에 적은 요소가 앞에 보인다. */
const markup = `<main>
<header>
 <h1>펀치머신</h1>
 <button id="mute" aria-label="음소거" aria-pressed="false"><svg viewBox="0 0 24 24"><path d="M3 9h4l5-5v16l-5-5H3z"/><path class="wave" d="M16 8q4 4 0 8M19 5q7 7 0 14"/><path class="silent" d="m16 10 5 5m0-5-5 5"/></svg></button>
</header>
<section id="room">
 <div id="stage" tabindex="-1" aria-label="펀치머신">
   <img class="art" id="case" src="${assetUrl('cabinet.svg')}" alt="" draggable="false">
   <button id="back" aria-label="게임센터로 돌아가기">
    <span><svg viewBox="0 0 32 26" aria-hidden="true"><path d="M2 13 15 2v6h15v10H15v6Z"/></svg>게임센터</span>
   </button>
   <div class="meter" id="score" aria-live="polite" aria-atomic="true">점수<svg viewBox="0 0 192 92"></svg></div>
   <div class="meter" id="high">최고 점수<svg viewBox="0 0 192 92"></svg></div>
${powerDial}
   <div id="hinge"><div id="bag"><img class="art" src="${assetUrl('bag.webp')}" alt="" draggable="false"></div></div>
   <button id="insert" aria-label="동전 넣기">
    <span>동전 넣기</span>
${coinSlot}
   </button>
   <section id="finish" aria-labelledby="finish-title" hidden>
    <h2 id="finish-title">게임 종료</h2>
    <div id="record"><b id="end-player"></b><strong id="final-score"></strong></div>
    <div id="delivery" hidden>
     <div role="status"><strong id="send-status"></strong><span id="send-detail"></span></div>
     <button id="retry" hidden>다시 보내기</button>
     <button id="continue" hidden>계속하기</button>
    </div>
    <p id="receipt" role="status"></p>
   </section>
${aimGuide}
   <div id="glove" hidden>
    <img class="art" src="${assetUrl('glove.svg')}" alt="" draggable="false">
    <div id="current"></div>
   </div>
${playerPicker}
 </div>
</section>
<dialog id="guest-dialog" aria-labelledby="guest-title">
 <h2 id="guest-title">상대 이름 입력</h2>
 <div id="guest-entry"></div>
 <button id="close-guest">돌아가기</button>
</dialog>
</main>`;

/** 숫자 한 자리를 이루는 막대 7개. 아래 digitSegments의 비트 순서와 같다. */
const segmentPaths = [
  'M6 1h46l-9 9H15Z',
  'M54 3v36l-5 5-5-5V13Z',
  'M49 48l5 5v36L44 79V53Z',
  'M6 91l9-9h28l9 9Z',
  'M4 53l5-5 5 5v26L4 89Z',
  'M4 3l10 10v26l-5 5-5-5Z',
  'M6 46l6-5h34l6 5-6 5H12Z',
];

/** 0~9마다 켜는 막대. 첫 번째 막대가 가장 낮은 비트다. */
const digitSegments = [63, 6, 91, 79, 102, 109, 125, 7, 127, 111];

/** 전광판 하나를 만들고, 세 자리 점수를 표시하는 함수를 돌려준다. */
function createScoreDisplay(meter) {
  const svg = meter.querySelector('svg');
  const drawDigit = (_, place) =>
    segmentPaths
      .map((path) => `<path transform="translate(${place * 64 + 3})" d="${path}"/>`)
      .join('');
  svg.innerHTML = Array.from({ length: 3 }, drawDigit).join('');
  const segments = [...svg.children];
  let shownScore;

  return (score) => {
    if (score === shownScore) return;
    shownScore = score;
    svg.setAttribute('aria-label', score + '점');
    const digits = String(score).padStart(3, '0');
    segments.forEach((segment, index) => {
      const digit = digits[Math.floor(index / 7)];
      const isLit = !!(digitSegments[digit] & (1 << (index % 7)));
      segment.classList.toggle('lit', isLit);
    });
  };
}

/**
 * 얼굴 칸에 사진을 넣는다.
 * 원본보다 크게 늘리면 흐려지므로 사진 크기를 CSS에 알려 표시 크기를 제한한다.
 * 같은 사진을 두 곳에 보여 줄 때는 copy를 켠다. 끄면 먼저 넣은 자리에서 사라진다.
 */
function showPhoto(face, photo, copy = false) {
  const size = Math.min(photo.naturalWidth, photo.naturalHeight);
  if (size) face.style.setProperty('--photo-size', size + 'px');
  face.replaceChildren(copy ? photo.cloneNode() : photo);
}

/** 인물의 얼굴 칸을 만든다. 기본 그림을 먼저 보여 주고, 사진을 다 불러오면 바꾼다. */
function renderFace(person, defaultImage, className) {
  const face = document.createElement('span');
  face.className = className;
  face.innerHTML = '<img src="' + assetUrl(defaultImage) + '" alt="">';
  if (person.avatar) {
    const photo = new Image();
    photo.alt = '';
    photo.onload = () => showPhoto(face, photo);
    photo.src = person.avatar;
  }
  return face;
}

/** 그림을 모두 불러올 때까지 기다린다. 게임센터는 이 뒤에 게임 화면을 보여 준다. */
export function prepare(host) {
  return Promise.all([...host.shadowRoot.querySelectorAll('.art')].map((img) => img.decode()));
}

/** 게임을 root에 붙이고, 나갈 때 부를 정리 함수를 돌려준다. */
export function mount(root, ctx) {
  const { signal } = ctx;
  const panel = root.attachShadow({ mode: 'open' });
  const style = document.createElement('link');
  style.rel = 'stylesheet';
  style.href = new URL('./style.css', import.meta.url);
  panel.innerHTML = markup;
  panel.prepend(style);

  // ── 화면 요소 ──
  /** 게임 화면 안의 요소를 찾는다. */
  const $ = (selector) => panel.querySelector(selector);
  const stage = $('#stage');
  const insertButton = $('#insert');
  const guide = $('#guide');
  const glove = $('#glove');
  const gloveBadge = $('#current');
  const bag = $('#bag');
  const bagFrames = $('#bag img');
  const dialPath = $('#scale');
  const dialLength = dialPath.getTotalLength();
  const needle = $('#needle');
  const showScore = createScoreDisplay($('#score'));
  const showBestScore = createScoreDisplay($('#high'));

  const picker = $('#picker');
  const pickerTitle = $('#picker-title');
  const pickStatus = $('#pick-status');
  const choices = $('#choices');
  const moreButton = $('#more');
  const rivalList = $('#rival-list');
  const closeListButton = $('#close-list');
  const refundButton = $('#refund');
  const nameDialog = $('#guest-dialog');
  const nameEntry = $('#guest-entry');

  const scoreCard = $('#finish');
  const receipt = $('#receipt');
  const delivery = $('#delivery');
  const sendStatus = $('#send-status');
  const sendDetail = $('#send-detail');
  const retryButton = $('#retry');
  const continueButton = $('#continue');

  const helpButton = ctx.tutorial?.('punch', $('header'));

  // ── 상태 ──
  // 진행 단계(mode)
  //   coin 동전 대기 → insert 동전 투입 → choose 사람 선택 → drop 백 내려옴 → ready 조준
  //   → fly 글러브 날아감 → impact 타격 → hold 결과 표시 → sending 전송 → coin
  //   전송 실패: sending → not-sent(안 보내짐, 다시 보내기) 또는 unknown(확인 불가, 계속하기)
  let mode = 'coin';
  let modeStartedAt = 0;
  let pausedAt = null; // 일시 정지한 시각. null이면 진행 중이다.
  let inProgress = false;
  let turnIndex = 0;
  let bestScore = 0;

  // 플레이어
  let actor = null; // 이번 판에 치는 사람
  let rivals = [];
  let shownRival = null; // 지금 상대 카드에 있는 사람. 선택창을 새로 열면 비운다.
  let rosterRequest = null; // 가장 최근의 상대 조회. 늦게 온 이전 응답을 버릴 때 비교한다.
  let typedName = '';
  let selfPhoto = null;

  let autoPunchAt = 0; // 자동 플레이가 칠 시각(조준 시작 후 ms)
  let punch = null; // scorePunch()의 결과

  let deferredDelivery = null; // 일시 정지 중에 도착해 미뤄 둔 전송 결과 처리

  let pickerTouch = null; // 선택창에서 누르기 시작한 손가락
  let tapTime = null; // 터치를 클릭으로 바꾸는 동안 기억하는 실제 터치 시각

  // 프레임. 마지막에 그린 값은 같은 그림을 다시 그리지 않으려고 기억한다.
  let animationId = 0;
  let timerId = 0;
  let drawnBagFrame;
  let drawnBagTilt;
  let drawnPower;

  /** 진행 여부를 게임센터에 알린다. 진행 중에 나가려 하면 게임센터가 확인창을 띄운다. */
  function setInProgress(value) {
    if (value === inProgress) return;
    inProgress = value;
    ctx.setInProgress(value);
  }

  // ── 소리 ──
  const sounds = {
    coin: new Audio(assetUrl('../assets/coin.ogg')),
    button: new Audio(assetUrl('../assets/audio/button.ogg')),
    impact: new Audio(assetUrl('impact.ogg')),
  };
  sounds.button.volume = 0.085;
  sounds.coin.volume = 0.085;
  let muted = false;

  /** 효과음을 처음부터 재생한다. 브라우저가 재생을 막아도 게임은 계속한다. */
  function playSound(name) {
    if (muted) return;
    sounds[name].currentTime = 0;
    sounds[name].play().catch(() => {});
  }

  /** 음소거하거나 게임을 나갈 때 재생 중인 소리를 모두 멈춘다. */
  function stopSounds() {
    for (const sound of Object.values(sounds)) sound.pause();
  }

  $('#mute').onclick = (event) => {
    muted = !muted;
    event.currentTarget.setAttribute('aria-pressed', muted);
    if (muted) stopSounds();
    else playSound('button');
  };

  // ── 플레이어 선택 ──
  /** 동전을 기다리는 상태로 돌아간다. 첫 판 전에는 보여 줄 점수판이 없다. */
  function waitForCoin() {
    mode = 'coin';
    actor = null;
    scoreCard.hidden = turnIndex === 0;
    insertButton.hidden = insertButton.disabled = false;
  }

  insertButton.onclick = () => {
    // mode를 확인해 연타해도 동전이 한 번만 들어간다.
    if (mode !== 'coin' || ctx.paused()) return;
    insertButton.disabled = true;
    scoreCard.hidden = true;
    setInProgress(true);
    playSound('coin');
    enterMode('insert');
  };

  /** 얼굴과 이름이 있는 선택 카드를 만든다. */
  function createCard(person) {
    const card = document.createElement('button');
    const face = renderFace(
      person,
      person === self ? '../assets/player.svg' : 'glove.svg',
      'ap-face',
    );
    const name = document.createElement('b');
    name.className = 'ap-name';
    card.title = name.textContent = person.name;
    card.replaceChildren(face, name);
    return card;
  }

  /** 선택창 첫 화면의 큰 카드. 누르면 바로 한 판을 시작한다. */
  function createPlayerCard(person) {
    const isSelf = person === self;
    const card = createCard(person);
    card.className = isSelf ? 'ap-self' : 'ap-other';
    const modeLabel = document.createElement('small');
    modeLabel.className = 'ap-mode';
    modeLabel.textContent = isSelf ? '직접 플레이 · 1회' : '자동 플레이 · 1회';
    card.append(modeLabel);
    // 터치로 누른 경우에는 만들어 낸 클릭이 아니라 손가락을 뗀 시각을 기준으로 삼는다.
    card.onclick = (event) => startTurn(person, tapTime ?? event.timeStamp);
    return card;
  }

  const myCard = createPlayerCard(self);

  /** 내 프로필 사진을 불러와 카드와 글러브에 넣는다. 실패하면 기본 그림을 그대로 쓴다. */
  async function loadSelfAvatar() {
    try {
      const url = await ctx.getSelfAvatar?.();
      if (signal.aborted || typeof url !== 'string' || !url.trim()) return;
      const photo = new Image();
      photo.alt = '';
      photo.src = url;
      await photo.decode();
      if (signal.aborted) return;
      selfPhoto = photo;
      showPhoto(myCard.firstElementChild, photo);
      // 사진이 늦게 와서 이미 내가 치는 중이면 글러브에도 바로 넣는다.
      if (actor === self) showPhoto(gloveBadge.firstElementChild, photo, true);
    } catch {
      // 사진이 없어도 게임에는 지장이 없다.
    }
  }

  /** 선택창을 열고 대화 상대를 조회한다. 조회하는 동안에도 '나'는 바로 고를 수 있다. */
  async function openPicker() {
    mode = 'choose';
    shownRival = null;
    moreButton.hidden = true;
    pickStatus.textContent = '';
    const loadingCard = createPlayerCard({ name: '확인 중' });
    loadingCard.disabled = true;
    choices.replaceChildren(myCard, loadingCard, moreButton);
    picker.hidden = choices.hidden = false;
    myCard.focus({ preventScroll: true });

    const request = (rosterRequest = ctx.getCharacters());
    const list = await request.catch(() => null);
    // 기다리는 사이 판이 시작됐거나 동전을 돌려받았으면 이 응답은 쓰지 않는다.
    if (signal.aborted || request !== rosterRequest || mode !== 'choose') return;
    if (!list) {
      // 조회 실패를 '상대 없음'으로 보면 엉뚱한 이름을 입력하게 되므로 구분한다.
      loadingCard.title = loadingCard.querySelector('.ap-name').textContent = '확인 실패';
      pickStatus.textContent = '상대를 확인할 수 없어요';
      return;
    }
    refreshPicker(list);
  }

  /**
   * 상대 카드를 새 목록에 맞춘다. preferred가 목록에 있으면 그 사람을, 없으면 셸이 추천한
   * 사람(selected)을 보여 준다. 목록이 비면 이름을 입력하는 카드를 보여 준다.
   */
  function refreshPicker(list, preferred = shownRival) {
    rivals = list;
    if (list.length) typedName = '';
    const selected =
      list.find((rival) => rival.id === preferred?.id) ||
      list.find((rival) => rival.selected) ||
      list[0];
    shownRival = selected || null;
    const rivalCard = createPlayerCard(selected || { name: '이름 입력' });
    if (!list.length) {
      rivalCard.setAttribute('aria-haspopup', 'dialog');
      rivalCard.setAttribute('aria-controls', 'guest-dialog');
      rivalCard.onclick = openNameDialog;
    }
    moreButton.hidden = list.length < 2;
    moreButton.onclick = () => toggleOtherPlayers(true, selected);
    // 상대 카드만 바꾼다. 줄 전체를 바꾸면 '나'에 있던 키보드 포커스가 사라진다.
    choices.querySelector('.ap-other').replaceWith(rivalCard);
    return rivalCard;
  }

  /**
   * '더보기' 목록을 열거나 접는다. 목록에는 지금 카드에 있는 상대(selected)를 뺀 나머지를 보여 준다.
   */
  function toggleOtherPlayers(open, selected) {
    if (open) {
      const blocked = moreButton.hidden || choices.inert || ctx.paused();
      if (mode !== 'choose' || blocked) return;
      pickStatus.textContent = '';
    }
    choices.hidden = refundButton.hidden = open;
    rivalList.hidden = closeListButton.hidden = !open;
    moreButton.setAttribute('aria-expanded', String(open));
    pickerTitle.textContent = open ? '다른 상대 고르기' : '누가 플레이할까요?';
    rivalList.replaceChildren();
    if (!open) {
      moreButton.focus({ preventScroll: true });
      return;
    }
    for (const person of rivals) {
      if (person.id === selected.id) continue;
      const card = createCard(person);
      card.onclick = (event) => startTurn(person, tapTime ?? event.timeStamp, true);
      rivalList.append(card);
    }
    rivalList.scrollTop = 0;
    rivalList.firstElementChild?.focus({ preventScroll: true });
  }

  /** 대화 상대가 없을 때 이름을 직접 입력하는 창을 연다. */
  function openNameDialog() {
    const blocked = choices.inert || ctx.paused() || nameDialog.open;
    if (mode !== 'choose' || rivals.length || blocked) return;
    const input = document.createElement('input');
    input.id = 'guest';
    input.placeholder = '상대 이름 입력';
    input.setAttribute('aria-label', '상대 이름');
    input.autocomplete = 'off';
    input.autofocus = true;
    input.value = typedName;
    const startButton = document.createElement('button');
    startButton.textContent = '자동 플레이';
    startButton.onclick = (event) => {
      const name = input.value.trim();
      if (name) startTurn({ name }, tapTime ?? event.timeStamp);
    };
    input.oninput = () => {
      typedName = input.value;
      startButton.disabled = !typedName.trim();
    };
    // 전에 입력한 이름이 남아 있을 수 있어, 열자마자 버튼 상태를 맞춘다.
    input.oninput();
    input.onkeydown = (event) => {
      // 이름을 쓰는 키가 게임 단축키로 전달되지 않게 막는다.
      event.stopPropagation();
      if (event.isComposing) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        backToCards();
      }
      if (event.key === 'Enter' && !event.repeat) {
        event.preventDefault();
        startButton.click();
      }
    };
    input.onkeyup = (event) => event.stopPropagation();
    nameEntry.replaceChildren(input, startButton);
    nameDialog.showModal();
  }

  /** 상대 목록이나 이름 입력창을 닫고 선택창 첫 화면으로 돌아간다. */
  function backToCards() {
    // 진행 중인 상대 확인도 취소한다. 닫은 뒤 늦은 응답으로 판이 시작되면 안 된다.
    rosterRequest = null;
    choices.inert = false;
    if (nameDialog.open) {
      nameDialog.close();
      nameEntry.replaceChildren();
    }
    if (!rivalList.hidden) toggleOtherPlayers(false);
  }
  closeListButton.onclick = $('#close-guest').onclick = backToCards;
  nameDialog.oncancel = (event) => {
    event.preventDefault();
    backToCards();
  };

  /** 확인창이나 도움말을 닫은 뒤, 지금 고를 수 있는 첫 버튼으로 포커스를 돌려준다. */
  function focusPicker() {
    let target = rivalList.firstElementChild;
    if (rivalList.hidden) target = choices.inert ? refundButton : myCard;
    target?.focus({ preventScroll: true });
  }

  /** 선택창을 닫는다. 진행 중이던 상대 조회의 늦은 응답도 이때 무효가 된다. */
  function closePicker() {
    rosterRequest = null;
    choices.inert = false;
    picker.hidden = choices.hidden = true;
  }

  refundButton.onclick = () => {
    const blocked = refundButton.hidden || ctx.paused() || nameDialog.open;
    if (mode !== 'choose' || blocked) return;
    closePicker();
    setInProgress(false);
    waitForCoin();
    insertButton.focus({ preventScroll: true });
  };

  /**
   * 고른 상대가 아직 대화에 있는지 다시 조회한다. 바로 시작해도 되면 최신 정보를 돌려준다.
   * 선택창을 열어 둔 사이 대화가 바뀔 수 있고, 결과는 그 대화에 전송되기 때문이다.
   * null이면 시작하지 않는다. 동전은 그대로 남아 다시 고를 수 있다.
   */
  async function recheckRival(person, fromList) {
    choices.inert = true;
    const request = (rosterRequest = ctx.getCharacters());
    const list = await request.catch(() => null);
    if (signal.aborted || request !== rosterRequest || mode !== 'choose') return null;
    backToCards();
    if (!list) {
      pickStatus.textContent = '상대를 다시 확인해 주세요';
      if (!ctx.paused()) choices.querySelector('.ap-other').focus({ preventScroll: true });
      return null;
    }
    // 직접 입력한 이름에는 id가 없다. 대화 상대가 여전히 없을 때만 그 이름을 쓴다.
    const latest = person.id
      ? list.find((rival) => rival.id === person.id)
      : !list.length && person;
    if (!latest || ctx.paused()) {
      // 확인하는 사이 정지했으면 고른 상대를, 고른 상대가 사라졌으면 카드에 있던 상대를 남긴다.
      const rivalCard = refreshPicker(list, latest || shownRival);
      if (!ctx.paused()) rivalCard.focus({ preventScroll: true });
      if (!latest) pickStatus.textContent = '상대가 바뀌었어요. 다시 골라 주세요';
      return null;
    }
    if (fromList) {
      // 목록에서 고르면 먼저 큰 카드로 보여 준다. 그 카드를 눌러야 시작한다.
      refreshPicker(list, latest).focus({ preventScroll: true });
      return null;
    }
    return latest;
  }

  /** 고른 사람으로 한 판을 시작한다. selectedAt은 선택한 입력의 시각이다. */
  async function startTurn(person, selectedAt, fromList = false) {
    if (mode !== 'choose' || choices.inert || ctx.paused()) return;
    // 이미 닫힌 화면의 카드가 뒤늦게 눌린 경우는 무시한다.
    if (fromList !== choices.hidden) return;
    if (person !== self) {
      person = await recheckRival(person, fromList);
      if (!person) return;
    }
    actor = person;
    stage.classList.toggle('cpu', actor !== self);
    showGloveBadge(person);
    playSound('button');
    insertButton.hidden = true;
    closePicker();
    showScore(0);
    drawPower(0);
    // 스페이스바가 버튼이 아니라 타격으로 이어지도록 무대에 포커스를 둔다.
    stage.focus({ preventScroll: true });
    // 내 차례는 입력 시각부터 재야 기기 속도와 상관없이 점수가 같다.
    // 상대 차례는 조회가 오래 걸려도 움직임을 처음부터 볼 수 있게 지금부터 잰다.
    enterMode('drop', person === self ? selectedAt : performance.now());
  }

  // ── 화면 그리기 ──
  /** 글러브 손등에 이번에 치는 사람의 얼굴을 넣는다. */
  function showGloveBadge(person) {
    const face = renderFace(person, person === self ? '../assets/player.svg' : 'glove.svg', 'face');
    face.setAttribute('role', 'img');
    face.setAttribute('aria-label', person.name);
    gloveBadge.replaceChildren(face);
    if (person === self && selfPhoto) showPhoto(face, selfPhoto, true);
  }

  /**
   * 샌드백을 그린다. bag.webp에는 -6°부터 4° 간격으로 그린 30장이 6열로 들어 있다.
   * tilt는 글러브가 중앙을 벗어나 맞았을 때 좌우로 기우는 각도다.
   */
  function drawBag(degrees, tilt = 0) {
    const frame = clamp(Math.round((degrees + 6) / 4), 0, 29);
    if (frame !== drawnBagFrame) {
      drawnBagFrame = frame;
      const column = frame % 6;
      const row = Math.floor(frame / 6);
      bagFrames.style.transform = `translate(${(-column * 100) / 6}%,${-row * 20}%)`;
    }
    if (tilt !== drawnBagTilt) {
      drawnBagTilt = tilt;
      bag.style.transform = `rotate(${tilt}deg)`;
    }
  }

  /** 글러브를 기기 좌표에 놓는다. 무대 폭 1200이 100cqw라서 12로 나눈다. */
  function drawGlove(x, y, scale = 1) {
    glove.style.transform = `translate(${x / 12}cqw,${y / 12}cqw) translate(-50%,-25%) scale(${scale})`;
  }

  /** 반원 눈금의 바늘을 0(시작)~1(끝) 위치에 놓고, 눈금 선의 방향에 맞춰 돌린다. */
  function drawPower(power) {
    if (power === drawnPower) return;
    drawnPower = power;
    const distance = dialLength * clamp(power, 0, 1);
    const before = dialPath.getPointAtLength(Math.max(0, distance - 1));
    const after = dialPath.getPointAtLength(distance + 1);
    const angle = (Math.atan2(after.y - before.y, after.x - before.x) * 180) / Math.PI;
    needle.setAttribute('transform', `translate(${before.x} ${before.y}) rotate(${angle})`);
  }

  /** 접힌 백이 내려와 살짝 흔들리다 멎는다. 첫 판은 이미 내려와 있어 움직이지 않는다. */
  function drawBagDrop(elapsed) {
    if (turnIndex === 0) return;
    const progress = Math.min(1, elapsed / timing.bagDrop);
    const settling = elapsed - timing.bagDrop;
    drawBag(
      progress < 1
        ? 96 * Math.cos((progress * Math.PI) / 2)
        : -6 * Math.sin(settling / 52) * Math.exp(-settling / 150),
    );
  }

  /** 조준 중인 글러브를 그리고, 만점 구간에 들어오면 노란 표시를 강조한다. */
  function drawAim(elapsed) {
    const x = gloveX(elapsed);
    drawGlove(x, gloveRestY);
    guide.classList.toggle('aligned', isAligned(x));
  }

  /** 글러브가 백으로 날아가는 모습을 그린다. 백에 닿으면 true를 돌려준다. */
  function drawFlight(elapsed) {
    const progress = Math.min(1, elapsed / punch.flightMs);
    const eased = progress ** 1.5;
    drawGlove(
      punch.startX + (punch.hitX - punch.startX) * eased,
      gloveRestY + (bagCenter.y - gloveRestY) * eased,
      1 - 0.24 * eased,
    );
    return progress === 1;
  }

  /** 백이 접히고 바늘이 오르며 글러브가 떨어진다. 모두 끝나면 true를 돌려준다. */
  function drawImpact(elapsedSinceHit) {
    const elapsed = Math.max(0, elapsedSinceHit - timing.hitStop);
    const progress = Math.min(1, elapsed / punch.foldMs);
    drawPower((progress * punch.points) / maxScore);
    drawBag(
      96 * (1 - (1 - progress) ** 1.32),
      (punch.hitX - bagCenter.x) * 0.092 * Math.sin(Math.PI * progress),
    );
    // 백은 늦어도 320ms 안에 다 접힌다. 글러브는 그때 화면 아래로 벗어난다.
    if (elapsed > 320) return true;
    drawGlove(punch.hitX, bagCenter.y + 465 * (elapsed / 315) ** 2, 0.76);
    return false;
  }

  // ── 타격 ──
  /** 선택한 뒤 조준을 시작할 때까지 기다리는 시간. */
  function readyDelay() {
    return turnIndex ? timing.nextReady : timing.firstReady;
  }

  /** 조준을 시작한다. 자동 플레이는 이때 칠 시각을 정한다. */
  function startAiming() {
    mode = 'ready';
    drawBag(0);
    glove.hidden = guide.hidden = false;
    if (actor === self) stage.classList.add('ready');
    else autoPunchAt = pickAutoPunchTime(actor.id || actor.name, turnIndex);
  }

  /**
   * 클릭이나 스페이스바 입력으로 친다.
   * 화면이 늦게 그려져도 점수가 달라지지 않게, 처리한 시각이 아니라 입력한 시각으로 계산한다.
   */
  function tryPunch(inputAt) {
    const canPunch = mode === 'drop' || mode === 'ready';
    if (actor !== self || !canPunch || syncPause()) return;
    // 조준 화면이 그려지기 전에 입력이 먼저 도착할 수 있어 단계가 아니라 시각으로 판단한다.
    const sinceSelect = inputAt - modeStartedAt;
    const aimedFor = sinceSelect - readyDelay();
    if (aimedFor < 0 || sinceSelect < timing.selectGuard) return;
    stage.focus({ preventScroll: true });
    throwPunch(aimedFor);
  }

  /** 점수를 확정하고 글러브를 날린다. 단계가 바뀌므로 같은 판에서 두 번 칠 수 없다. */
  function throwPunch(aimedFor) {
    punch = scorePunch(aimedFor);
    drawBag(0);
    glove.hidden = false;
    guide.hidden = true;
    stage.classList.remove('ready');
    drawGlove(punch.startX, gloveRestY);
    enterMode('fly');
  }

  /** 글러브가 백에 닿은 순간. 소리를 내고 점수와 최고 점수를 표시한다. */
  function landPunch() {
    drawGlove(punch.hitX, bagCenter.y, 0.76);
    sounds.impact.volume = punch.volume;
    playSound('impact');
    showScore(punch.points);
    bestScore = Math.max(bestScore, punch.points);
    showBestScore(bestScore);
    enterMode('impact');
  }

  // ── 결과 전송 ──
  /** 점수판을 보여 준다. 시간은 다시 재지 않아 resultHold는 맞은 순간부터 센다. */
  function showScoreCard() {
    mode = 'hold';
    $('#end-player').textContent = actor.name;
    $('#final-score').textContent = punch.points + '점';
    receipt.textContent = '';
    scoreCard.hidden = false;
  }

  /** 결과를 한 번 보낸다. 실패하면 메시지가 나가지 않은 경우와 알 수 없는 경우를 구분한다. */
  async function sendResult() {
    mode = 'sending';
    delivery.hidden = retryButton.hidden = continueButton.hidden = true;
    sendStatus.textContent = sendDetail.textContent = '';
    let outcome = 'sent';
    let reason;
    try {
      await ctx.send(resultText(actor, punch.points));
    } catch (error) {
      // 셸이 '보내기 전에 멈췄다'고 알린 경우만 다시 보낼 수 있다. 나머지는 이미 갔을 수 있다.
      outcome = error?.delivery === 'not-sent' ? 'not-sent' : 'unknown';
      reason = error?.message;
    }
    finishDelivery(outcome, reason);
  }

  /**
   * 전송 결과에 따라 다음 단계로 넘어간다.
   * 나가기 확인창이 떠 있으면 닫을 때까지 미룬다. 바로 처리하면 진행 중 표시가 풀려
   * 확인창 뒤에서 판이 끝나 버린다.
   */
  function finishDelivery(outcome, reason) {
    if (signal.aborted) return;
    if (ctx.paused()) {
      deferredDelivery = () => finishDelivery(outcome, reason);
      return;
    }
    if (outcome === 'sent') {
      finishTurn();
    } else if (outcome === 'not-sent') {
      const detail = reason || '대화창을 확인한 뒤 다시 보내 주세요.';
      showDeliveryProblem(outcome, '결과 전송 실패', detail);
    } else {
      showDeliveryProblem(outcome, '전송 확인 안 됨', unconfirmedMessage);
    }
  }

  /** 전송 문제를 알린다. 중복 전송을 막으려고 '다시 보내기'는 안 보내진 게 확실할 때만 보인다. */
  function showDeliveryProblem(outcome, title, detail) {
    mode = outcome;
    delivery.hidden = false;
    sendStatus.textContent = title;
    sendDetail.textContent = detail;
    retryButton.hidden = outcome !== 'not-sent';
    continueButton.hidden = outcome !== 'unknown';
  }

  retryButton.onclick = () => {
    if (mode === 'not-sent' && !ctx.paused()) sendResult();
  };
  continueButton.onclick = () => {
    if (mode === 'unknown' && !ctx.paused()) finishTurn(false);
  };

  /** 한 판을 끝내고 다음 동전을 기다린다. confirmed는 전송을 확인했는지다. */
  function finishTurn(confirmed = true) {
    turnIndex++;
    delivery.hidden = true;
    receipt.textContent = confirmed ? '결과를 채팅에 입력했어요.' : unconfirmedMessage;
    setInProgress(false);
    waitForCoin();
    insertButton.focus({ preventScroll: true });
  }

  // ── 입력 ──
  stage.onpointerdown = (event) => {
    // 두 번째 손가락, 오른쪽 버튼, 기기 안의 버튼을 누른 입력은 타격이 아니다.
    if (!event.isPrimary || event.button !== 0 || event.target.closest('button')) return;
    tryPunch(event.timeStamp);
  };

  document.addEventListener(
    'keydown',
    (event) => {
      if (event.isComposing || event.altKey || event.metaKey || event.ctrlKey) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        if (event.repeat) return;
        // 열린 창부터 닫고, 닫을 창이 없으면 게임에서 나간다.
        if (nameDialog.open || !rivalList.hidden) backToCards();
        else ctx.back();
      } else if (event.code === 'Space' && inProgress && panel.activeElement === stage) {
        event.preventDefault();
        if (!event.repeat) tryPunch(event.timeStamp);
      }
    },
    { signal },
  );

  // Tab을 누르면 열린 창 안에서만 포커스를 옮긴다.
  // 이름 입력칸이 키 입력을 막기 전에 받아야 해서 capture로 듣는다.
  document.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'Tab' || event.ctrlKey || event.metaKey || event.altKey || ctx.paused())
        return;
      let popup = null;
      if (nameDialog.open) popup = nameDialog;
      else if (mode === 'choose') popup = picker;
      if (!popup) return;
      const controls = [...popup.querySelectorAll('button:enabled,input:enabled')].filter(
        (control) => !control.closest('[hidden],[inert]'),
      );
      if (!controls.length) return;
      event.preventDefault();
      event.stopPropagation();
      const index = controls.indexOf(panel.activeElement);
      const last = controls.length - 1;
      let next = index === last ? 0 : index + 1;
      if (event.shiftKey) next = index <= 0 ? last : index - 1;
      controls[next].focus();
    },
    { capture: true, signal },
  );

  $('#back').onclick = () => {
    // 확인창에서 '계속하기'를 누르면 포커스가 돌아온다. 돌아가기 버튼에 남아 있으면
    // 스페이스바가 버튼을 다시 누르므로 미리 옮겨 둔다.
    if (mode === 'choose') focusPicker();
    else if (inProgress) stage.focus({ preventScroll: true });
    ctx.back();
  };

  /** 누르기 시작한 자리에서 9px 안이면 탭, 더 움직였으면 목록 스크롤로 본다. */
  function isTap(touch) {
    return (
      pickerTouch &&
      touch &&
      touch.identifier === pickerTouch.identifier &&
      Math.hypot(touch.clientX - pickerTouch.clientX, touch.clientY - pickerTouch.clientY) <= 9
    );
  }

  panel.addEventListener(
    'touchstart',
    (event) => {
      pickerTouch = mode === 'choose' && event.touches.length === 1 ? event.touches[0] : null;
    },
    { signal, passive: true },
  );
  panel.addEventListener(
    'touchmove',
    (event) => {
      if (pickerTouch && !isTap(event.touches[0])) pickerTouch = null;
    },
    { signal, passive: true },
  );
  panel.addEventListener(
    'touchcancel',
    () => {
      pickerTouch = null;
    },
    { signal, passive: true },
  );

  // 손가락을 뗀 버튼을 직접 클릭한다. 확장 프로그램처럼 iframe 안에 있으면
  // 브라우저가 만드는 클릭 위치가 어긋날 수 있다. 돌아가기 버튼은 게임센터가 처리한다.
  panel.addEventListener(
    'touchend',
    (event) => {
      const control = event.target.closest('button,#guest');
      if (!control || control.disabled || control.id === 'back') return;
      if (event.defaultPrevented || !event.cancelable) return;
      if (mode === 'choose' && control.id !== 'guest') {
        const tapped = isTap(event.changedTouches[0]);
        pickerTouch = null;
        if (!tapped) {
          // 스크롤을 끝낸 자리에 있던 카드가 눌리지 않게 한다.
          event.preventDefault();
          return;
        }
      }
      if (event.touches.length || event.changedTouches.length !== 1) return;
      const { clientX, clientY } = event.changedTouches[0];
      if (!control.contains(panel.elementFromPoint(clientX, clientY))) return;
      if (control.id === 'guest') {
        // 이미 입력 중이면 커서 이동과 글자 선택을 브라우저에 맡긴다.
        if (panel.activeElement !== control) {
          event.preventDefault();
          control.focus({ preventScroll: true });
        }
        return;
      }
      event.preventDefault();
      // click()이 만드는 이벤트에는 새 시각이 찍힌다. 조준 시간은 실제 터치 시각부터 재야 한다.
      tapTime = event.timeStamp;
      try {
        control.click();
      } finally {
        tapTime = null;
      }
    },
    { signal, passive: false },
  );

  // ── 프레임 루프 ──
  /** 단계를 바꾸고 그 단계의 시간을 startedAt부터 잰다. */
  function enterMode(nextMode, startedAt = performance.now()) {
    mode = nextMode;
    modeStartedAt = startedAt;
    stopFrame();
    scheduleFrame();
  }

  /** 예약한 프레임을 취소한다. 정지하거나 단계가 바뀔 때 이전 예약이 겹치지 않게 한다. */
  function stopFrame() {
    cancelAnimationFrame(animationId);
    clearTimeout(timerId);
    animationId = timerId = 0;
  }

  /** 다음 updateFrame()을 예약한다. 화면이 바뀌지 않는 단계는 타이머로 한 번만 깨운다. */
  function scheduleFrame() {
    if (pausedAt !== null || signal.aborted) return;
    const stillFor = {
      insert: timing.coin, // 동전 움직임은 CSS가 맡는다.
      drop: turnIndex ? 0 : timing.firstReady, // 첫 판은 백이 이미 내려와 있다.
      hold: timing.resultHold,
    }[mode];
    if (stillFor) {
      const remaining = Math.ceil(modeStartedAt + stillFor - performance.now());
      timerId = setTimeout(() => updateFrame(performance.now()), Math.max(0, remaining));
    } else if (['drop', 'ready', 'fly', 'impact'].includes(mode)) {
      animationId = requestAnimationFrame(updateFrame);
    }
  }

  /** 지금 단계를 한 프레임 진행한다. 단계가 끝나면 다음 단계의 함수를 부르고 멈춘다. */
  function updateFrame(now) {
    if (syncPause()) return;
    const elapsed = Math.max(0, now - modeStartedAt);
    switch (mode) {
      case 'insert':
        if (elapsed >= timing.coin) return openPicker();
        break;
      case 'drop':
        drawBagDrop(elapsed);
        if (elapsed >= readyDelay()) {
          startAiming();
          drawAim(elapsed - readyDelay());
        }
        break;
      case 'ready': {
        const aimedFor = elapsed - readyDelay();
        // 프레임이 늦어도 점수가 바뀌지 않게, 지금 시각이 아니라 미리 정한 시각으로 친다.
        if (actor !== self && aimedFor >= autoPunchAt) return throwPunch(autoPunchAt);
        drawAim(aimedFor);
        break;
      }
      case 'fly':
        if (drawFlight(elapsed)) return landPunch();
        break;
      case 'impact':
        if (drawImpact(elapsed)) {
          glove.hidden = true;
          showScoreCard();
        }
        break;
      case 'hold':
        if (elapsed >= timing.resultHold) return sendResult();
        break;
      default:
        return;
    }
    scheduleFrame();
  }

  /**
   * 게임센터의 일시 정지 상태를 따른다. 정지 중이면 true를 돌려준다.
   * 확인창, 도움말, 가려진 탭이 정지에 해당한다. 멈춘 시간만큼 시작 시각을 뒤로 밀어
   * 글러브가 멈춘 자리에서 이어서 움직이게 한다.
   */
  function syncPause() {
    if (ctx.paused()) {
      if (pausedAt === null) {
        pausedAt = performance.now();
        stopFrame();
        stage.classList.add('paused');
      }
      return true;
    }
    if (pausedAt !== null) {
      modeStartedAt += performance.now() - pausedAt;
      pausedAt = null;
      stage.classList.remove('paused');
      // 도움말을 닫으면 포커스가 도움말 버튼에 남는다. 스페이스바로 칠 수 있게 무대로 옮긴다.
      if (helpButton && panel.activeElement === helpButton) {
        if (mode === 'choose') focusPicker();
        else if (mode === 'ready' || mode === 'drop') stage.focus({ preventScroll: true });
      }
      const resumeDelivery = deferredDelivery;
      deferredDelivery = null;
      if (resumeDelivery) resumeDelivery();
      else scheduleFrame();
    }
    return false;
  }

  // ── 시작과 정리 ──
  // 화면이 멈춰 있는 단계에서도 정지와 재개를 알아야 해서 프레임과 별도로 구독한다.
  ctx.onPauseChange(syncPause);
  showScore(0);
  showBestScore(0);
  drawBag(0);
  drawPower(0);
  waitForCoin();
  // 사진을 기다리지 않고 게임을 먼저 보여 준다.
  loadSelfAvatar();

  /** 게임을 나갈 때 남은 예약과 소리를 멈춘다. 이벤트와 정지 구독은 게임센터가 끝낸다. */
  return function dispose() {
    stopFrame();
    stopSounds();
  };
}
