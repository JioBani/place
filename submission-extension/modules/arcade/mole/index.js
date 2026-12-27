// 두더지 잡기의 화면과 진행. 게임센터 방(arcade/index.js)이 prepare와 mount를 부른다.
// 규칙과 점수는 game.js, 캔버스 그림은 view.js가 맡고, 여기서는 둘을 버튼·소리·채팅 전송과 잇는다.
import { board, playArea, Round, turnSeconds } from './game.js';
import { createRenderer } from './view.js';
import { particle, plainLine } from '../../shared.js';

const coinMs = 620;
const handoffMs = 1800;
// 터치가 이 거리(px)보다 움직이면 누르기가 아니라 목록 넘기기로 본다.
const dragThreshold = 8;
const selfPlayer = { name: '나', avatar: new URL('../assets/player.svg', import.meta.url).href };

const markup = `
  <link rel="stylesheet" href="${new URL('./style.css', import.meta.url)}">
  ${['mole', 'mallet'].map((name) => `<img hidden class="art" id="art-${name}" src="${new URL('./' + name + '.svg', import.meta.url)}" alt="">`).join('')}
  <main><header>
    <h1>두더지 잡기</h1>
    <button id="mute" aria-label="음소거" aria-pressed="false"><svg viewBox="0 0 24 24"><path d="M3 9h4l5-5v16l-5-5H3z"/><path class="wave" d="M16 8q4 4 0 8M19 5q7 7 0 14"/><path class="silent" d="m16 10 5 5m0-5-5 5"/></svg></button>
  </header>
  <section><div id="stage" tabindex="-1">
    <img class="art" id="art-cabinet" src="${new URL('./cabinet.svg', import.meta.url)}" alt="" draggable="false">
    <div id="hud">
      <div>남은 시간<output id="timer"></output></div>
      <strong>두더지 잡기</strong>
      <div>점수<output id="score"></output></div>
    </div>
    <canvas width="1200" height="800" aria-label="두더지가 올라오면 클릭하거나 터치하세요."></canvas>
    <span id="cursor" hidden></span>
    <div id="picker" class="arc-picker ap-duel" role="dialog" tabindex="-1" aria-labelledby="pickTitle" hidden>
      <div class="ap-panel">
        <h2 id="pickTitle" class="ap-title">누구랑 플레이할까요?</h2>
        <div id="choices" class="ap-row" role="group" aria-label="대결 상대 선택"></div>
        <div id="moreList" class="ap-list" role="group" hidden></div>
        <p class="ap-notice">대결이 끝나면 결과가 채팅에 자동으로 입력돼요.</p>
        <div class="ap-actions">
          <button id="refund">동전 반환</button>
          <button id="start" disabled>경기 시작</button>
        </div>
        <p id="pickNote" role="status"></p>
      </div>
    </div>
    <div id="handoff" role="status" hidden>
      <h2 id="myResult"></h2>
      <div>이제 <span id="nextPlayer"></span> 차례</div>
    </div>
    <div id="report" role="group" aria-labelledby="summary" hidden>
      <h2 id="summary">경기 종료</h2>
      <div id="outcome" role="status"><b id="victor"></b><span id="verdict"></span></div>
      <div id="results">
        <div id="active">
          <div id="mine"><span></span><strong></strong></div>
          <div id="rival"><span></span><strong></strong></div>
        </div>
      </div>
      <p id="notice" aria-live="polite"></p>
      <div id="actions">
        <button id="retry" hidden>다시 보내기</button>
        <button id="skip" hidden>그만하기</button>
        <button id="continue" hidden>계속하기</button>
      </div>
    </div>
    <footer>
      <button id="back" aria-label="게임센터로 돌아가기">
        <span><svg viewBox="0 0 28 24" aria-hidden="true"><path d="M2 12 14 2v6h12v8H14v6Z"/></svg>게임센터</span>
      </button>
      <button id="coin" aria-label="동전 넣기">
        <svg viewBox="0 0 468 104" aria-hidden="true">
          <g stroke="#211f34" stroke-width="5">
            <path d="M16 8H452Q463 8 463 21V86Q463 101 451 101H16Q5 101 5 88V21Q5 8 16 8Z" fill="#31615c"/>
            <rect x="4" y="3" width="460" height="91" rx="15" fill="#99b799"/>
            <path d="M13 20Q13 11 23 11H444" stroke="#fff0bf" fill="none"/>
            <path d="M13 75Q13 86 25 86H445Q455 86 455 75" stroke="#64867b" fill="none"/>
            <rect x="28" y="18" width="182" height="62" rx="8" fill="#f9bc50"/>
            <path d="M35 35V27Q35 25 42 25H201" stroke="#fff1b2" stroke-width="6"/>
            <path d="M34 72H202" stroke="#d7843e"/>
            <rect x="222" y="18" width="129" height="62" rx="10" fill="#244247"/>
            <path d="M228 32V28Q228 24 234 24H340" stroke="#192c37"/>
            <path d="M231 74H340Q345 74 345 68" stroke="#497069" stroke-width="4"/>
            <g id="coinGuide" fill="#ffe083" stroke="#c27c37" stroke-width="3">
              <path d="M234 30H251L268 49L251 68H234L250 49Z"/>
              <path d="M270 30H287L304 49L287 68H270L286 49Z"/>
              <path d="M306 30H323L340 49L323 68H306L322 49Z"/>
            </g>
            <g id="coinSlot">
              <rect x="363" y="10" width="71" height="78" rx="9" fill="#617583"/>
              <path d="M370 76V19H427" stroke="#d9e0c8" stroke-width="6"/>
              <path d="M426 26V80H374" stroke="#364755" stroke-width="6"/>
              <rect id="slotRim" x="378" y="12" width="40" height="74" rx="10" fill="#ffcb59" stroke-width="4"/>
              <path d="M383 46V24Q383 17 389 17H404" stroke="#fff6c2" stroke-width="4"/>
              <path d="M413 54V74Q413 81 407 81H392" stroke="#bf793e" stroke-width="4"/>
              <rect x="390" y="17" width="16" height="64" rx="6" fill="#171627" stroke-width="3"/>
              <path d="M394 23V75" stroke="#383044" stroke-width="3"/>
            </g>
            <g fill="#f6deb0" stroke-width="3">
              <circle cx="17" cy="49" r="6"/><circle cx="449" cy="49" r="6"/>
              <path d="M14 52L20 46M446 52L452 46"/>
            </g>
            <g transform="translate(262 49)">
              <g id="token">
                <circle cx="4" cy="4" r="35" fill="#cb793e"/>
                <circle r="35" fill="#ffc452"/>
                <path d="M-30 5A30 30 0 0 1 14-26" fill="none" stroke="#fff4bf"/>
                <circle r="25" fill="#ed9d38" stroke="#a05b36" stroke-width="3"/>
                <path d="M-12-10L0-17H7V11H13V18H-11V11H-4V-5L-10-2Z" fill="#fff0ac" stroke="#81412c" stroke-width="3"/>
              </g>
            </g>
          </g>
        </svg>
        <span>동전 넣기</span>
      </button>
      <strong id="reference" hidden></strong>
    </footer>
  </div></section></main>`;

// ── 화면 도우미 ──

/** 프로필 사진용 이미지를 만든다. 사진 서버에 현재 페이지 주소가 전달되지 않게 한다. */
function createPhoto() {
  const photo = new Image();
  photo.alt = '';
  photo.referrerPolicy = 'no-referrer';
  return photo;
}

/** 동그란 얼굴을 만든다. 사진이 없거나 아직 못 읽었으면 기본 사람 그림이 보인다. */
function renderFace(person, className = 'face') {
  const face = document.createElement('span');
  face.className = className;
  face.setAttribute('aria-hidden', 'true');
  face.innerHTML =
    '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M3 22a9 9 0 0 1 18 0"/></svg>';
  if (person.avatar) {
    const photo = createPhoto();
    photo.hidden = true;
    photo.onload = () => {
      photo.hidden = false;
    };
    face.append(photo);
    photo.src = person.avatar;
  }
  return face;
}

/** element 안을 얼굴과 이름으로 채운다. 이름이 잘려도 볼 수 있게 title에도 넣는다. */
function renderPlayer(element, person, face = renderFace(person)) {
  const name = document.createElement('b');
  name.textContent = person.name;
  element.title = person.name;
  element.replaceChildren(face, name);
}

// 숫자 0~9마다 불이 켜지는 전광판 획. 획 a~g의 위치는 style.css의 .a~.g가 정한다.
const litSegments = [
  'abcdef',
  'bc',
  'abdeg',
  'abcdg',
  'bcfg',
  'acdfg',
  'acdefg',
  'abc',
  'abcdefg',
  'abcdfg',
];

/** 시간과 점수를 전광판 숫자로 그린다. 프레임마다 불리므로 값이 그대로면 건너뛴다. */
function renderDigits(element, value, width) {
  const digits = String(value).padStart(width, '0');
  if (element.getAttribute('aria-label') === digits) return;
  element.setAttribute('aria-label', digits);
  element.innerHTML = Array.from(digits, (digit) => {
    const segments = [...'abcdefg'].map(
      (segment) =>
        '<i class="' + segment + (litSegments[digit].includes(segment) ? ' lit' : '') + '"></i>',
    );
    return '<span>' + segments.join('') + '</span>';
  }).join('');
}

/** 채팅에 보낼 결과 한 줄을 만든다. 제출본 도움말 4장의 예시도 이 형식이므로 바꾸면 함께 고친다. */
function resultText(rival, myScore, rivalScore) {
  // 제타는 *…*를 행동 지문으로 읽으므로 이름의 *는 전각으로, 줄바꿈은 공백으로 바꾼다.
  const name = plainLine(rival.name).trim();
  // 받침에 맞춰 '이'나 '가'를 붙인다. 한글로 끝나지 않는 이름에는 '(이)가'가 그대로 붙는다.
  const rivalSubject = name + particle(name, '(이)가');
  const verdict =
    myScore === rivalScore ? '비겼다' : (myScore > rivalScore ? '내가' : rivalSubject) + ' 이겼다';
  return `*두더지 잡기 대결에서 내가 ${myScore}점, ${rivalSubject} ${rivalScore}점을 얻어 ${verdict}.*`;
}

/** 그림을 모두 읽을 때까지 기다린다. 방은 이 약속이 끝난 뒤에 게임을 보여 준다. */
export function prepare(root) {
  return Promise.all([...root.shadowRoot.querySelectorAll('.art')].map((image) => image.decode()));
}

/** root 안에 게임을 띄우고, 나갈 때 방이 부를 정리 함수를 돌려준다. ctx의 약속은 arcade/index.js 맨 위에 있다. */
export function mount(root, ctx) {
  const { signal } = ctx;
  const shadow = root.attachShadow({ mode: 'open' });
  shadow.innerHTML = markup;
  const $ = (selector) => shadow.querySelector(selector);

  const stage = $('#stage');
  const canvas = $('canvas');
  const hudTitle = $('#hud strong');
  const cursor = $('#cursor');
  const footer = $('footer');
  const coinButton = $('#coin');
  const coinToken = $('#token');
  const myScoreLabel = $('#reference');

  const picker = $('#picker');
  const pickerTitle = $('#pickTitle');
  const pickerNote = $('#pickNote');
  const versusRow = $('#choices');
  const rosterList = $('#moreList');
  const refundButton = $('#refund');
  const startButton = $('#start');

  const handoff = $('#handoff');
  const nextPlayer = $('#nextPlayer');
  const report = $('#report');
  const myNameplate = $('#mine').firstElementChild;
  const myPoints = $('#mine').lastElementChild;
  const rivalNameplate = $('#rival').firstElementChild;
  const rivalPoints = $('#rival').lastElementChild;
  const notice = $('#notice');
  const retryButton = $('#retry');
  const skipButton = $('#skip');
  const continueButton = $('#continue');

  const draw = createRenderer(canvas, cursor, $('#art-mole'), $('#art-mallet'));

  // ── 상태 ──

  // 진행 단계:
  //   ready(동전 대기) → inserting(동전 투입) → choose(상대 선택) → play(내 차례) → handoff(교대)
  //   → play(상대 차례) → sending(결과 전송) → end(끝, 동전을 다시 넣을 수 있음)
  // 전송하지 못하면 sending → not-sent(다시 보내기·그만하기), 전송 여부를 모르면 sending → unknown(계속하기).
  // choose에서 동전을 반환하면 ready로 돌아간다.
  let mode = 'ready';
  let modeStartedAt = 0; // 현재 단계가 시작된 시각.
  let pausedAt = null; // 멈춘 시각. 멈추지 않았으면 null이다.

  let round; // 지금 차례의 Round. 대기 중에는 그림용 미리보기다.
  let rival;
  let myScore;
  let pendingResult; // 채팅에 보낼 결과. 다시 보내기도 같은 문장을 쓴다.
  let reachedEnd = false; // 20초가 지난 프레임을 이미 한 번 그렸는지.

  let candidate; // 지금 대결 상대로 올라 있는 사람.
  let pendingFocus; // 멈춘 동안 미뤄 둔 초점 대상.
  let pickerRequest = 0; // 상대 조회 번호.

  let muted = false;
  let swipe; // 진행 중인 터치의 시작점.
  let stageVisible = true;
  let frameId = 0;
  let handoffTimer = 0;

  /** 게임이 멈춰 있어야 하는지. 화면 밖이거나, 도움말·나가기 확인창 등이 덮었거나, 이미 게임을 나간 때다. */
  const isPaused = () => !stageVisible || ctx.paused();
  /** 브라우저 시각(ms)을 현재 차례의 경과 시간(초)으로 바꾼다. */
  const toTurnSeconds = (timeStamp) => (timeStamp - modeStartedAt) / 1000;

  // ── 소리 ──

  const sounds = {};
  for (const [name, volume] of [
    ['button', 0.065],
    ['land', 0.26],
    ['prize', 0.045],
    ['coin', 0.085],
  ]) {
    const path = name === 'coin' ? '../assets/coin.ogg' : '../assets/audio/' + name + '.ogg';
    const audio = new Audio(new URL(path, import.meta.url));
    audio.volume = volume;
    sounds[name] = audio;
  }

  /** 효과음을 처음부터 재생한다. 브라우저가 재생을 막아도 게임은 계속되어야 하므로 오류는 무시한다. */
  function playSound(name) {
    if (muted) return;
    const sound = sounds[name];
    sound.currentTime = 0;
    sound.play().catch(() => {});
  }

  /** 재생 중인 효과음을 모두 멈춘다. */
  function stopSounds() {
    for (const sound of Object.values(sounds)) sound.pause();
  }

  /** 두더지를 맞혔을 때만 소리를 낸다. 뒷줄일수록 멀리 있으므로 작게 낸다. */
  function playHitSound(result) {
    if (result !== 'hit') return;
    const nearness = (round.swing.y - playArea.top) / (playArea.bottom - playArea.top);
    sounds.land.volume = 0.16 + 0.1 * Math.max(0, Math.min(1, nearness));
    playSound('land');
  }

  // ── 플레이어 선택 ──

  // 내 얼굴은 하나만 만들어 선택창 → 망치 손잡이 → 결과창으로 옮겨 쓴다. 사진이 늦게 와도 한 번만 바꾸면 된다.
  const selfFace = renderFace(selfPlayer);
  renderPlayer(myNameplate, selfPlayer, selfFace);

  /** 내 프로필 사진을 받아 기본 그림과 바꾼다. 받지 못하면 기본 그림을 그대로 쓴다. */
  async function loadSelfAvatar() {
    let url;
    try {
      url = await ctx.getSelfAvatar?.();
    } catch {
      return;
    }
    if (signal.aborted || !url) return;
    const photo = createPhoto();
    photo.onload = () => {
      if (!signal.aborted) selfFace.replaceChildren(photo);
    };
    photo.src = url;
  }

  /** 선택창을 연다. 뒤쪽 조작부는 눌리지 않게 막는다. */
  function openPicker() {
    mode = 'choose';
    picker.hidden = false;
    footer.inert = true;
    pickerTitle.textContent = '누구랑 플레이할까요?';
    refundButton.textContent = '동전 반환';
    startButton.textContent = '경기 시작';
    startButton.hidden = false;
    refreshPicker('open');
  }

  /** 선택창을 닫고 비운다. 번호를 올려 아직 오지 않은 상대 조회 결과도 버린다. */
  function closePicker() {
    pickerRequest++;
    candidate = pendingFocus = null;
    picker.hidden = rosterList.hidden = versusRow.hidden = true;
    footer.inert = versusRow.inert = rosterList.inert = false;
    if (selfFace.className === 'ap-face') {
      selfFace.className = 'face';
      myNameplate.prepend(selfFace);
    }
    versusRow.replaceChildren();
    rosterList.replaceChildren();
  }

  /** 최근에 말한 캐릭터가 없을 때 상대 이름을 직접 적는 칸을 만든다. */
  function createNameInput(person) {
    const input = document.createElement('input');
    input.id = 'partnerName';
    input.placeholder = '상대 이름';
    input.setAttribute('aria-label', '상대 이름 직접 입력');
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.value = person.name;
    input.oninput = () => {
      person.name = input.value;
      startButton.disabled = versusRow.inert || !input.value.trim();
    };
    input.onkeydown = (e) => {
      // Tab과 Escape는 선택창 전체의 조작이므로 아래 onKeyDown까지 올려 보낸다.
      if (e.key === 'Tab' || (e.key === 'Escape' && !e.isComposing)) return;
      e.stopPropagation();
      // 한글 조합을 끝내는 Enter로 경기가 시작되지 않게 한다.
      if (e.isComposing || e.repeat) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        startButton.click();
      }
    };
    return input;
  }

  /** 대결 화면의 카드 한 장을 만든다. changeable이면 눌러서 다른 상대를 고를 수 있다. */
  function createPlayerCard(person, isSelf, changeable = false) {
    const card = document.createElement(changeable ? 'button' : 'div');
    const nameLabel = document.createElement('span');
    const roleLabel = document.createElement('span');
    card.className = isSelf ? 'ap-self' : 'ap-other';
    nameLabel.className = 'ap-name';
    roleLabel.className = 'ap-mode';
    nameLabel.textContent = card.title = isSelf ? '나 (고정)' : person.name;
    roleLabel.textContent = isSelf ? '직접 플레이' : changeable ? '상대 고르기' : '대결 상대';
    if (changeable) card.onclick = () => refreshPicker('more');
    if (person.manual) {
      nameLabel.replaceChildren(createNameInput(person));
      roleLabel.textContent = '상대 이름 입력';
    }
    if (isSelf) selfFace.className = 'ap-face';
    card.append(isSelf ? selfFace : renderFace(person, 'ap-face'), nameLabel, roleLabel);
    return card;
  }

  /** 선택창 안으로 초점을 옮긴다. 멈춘 동안에는 위에 뜬 창의 초점을 뺏지 않도록 재개할 때까지 미룬다. */
  function focusInPicker(control) {
    pendingFocus = isPaused() ? control : null;
    if (!pendingFocus) control.focus({ preventScroll: true });
  }

  /** '나 VS 상대' 화면을 그린다. 상대가 여럿일 때만 '더보기'를 보인다. */
  function renderVersus(hasOthers, action) {
    pickerTitle.textContent = '누구랑 플레이할까요?';
    const versus = document.createElement('span');
    const moreButton = document.createElement('button');
    versus.className = 'ap-vs';
    versus.textContent = 'VS';
    moreButton.className = 'ap-more';
    moreButton.textContent = '더보기';
    moreButton.setAttribute('aria-label', '상대 더보기');
    moreButton.setAttribute('aria-controls', 'moreList');
    moreButton.hidden = !hasOthers;
    moreButton.onclick = () => refreshPicker('more');
    const rivalCard = createPlayerCard(candidate, false, hasOthers);
    versusRow.replaceChildren(createPlayerCard(selfPlayer, true), versus, rivalCard, moreButton);
    if (hasOthers) focusInPicker(action === 'close' ? moreButton : rivalCard);
    else focusInPicker(candidate.manual ? rivalCard.querySelector('input') : startButton);
  }

  /** 지금 후보를 뺀 나머지 상대 목록을 그린다. 순서는 받은 그대로, 많이 말한 순서다. */
  function renderRoster(characters) {
    pickerTitle.textContent = '다른 상대 고르기';
    rosterList.setAttribute('aria-label', '다른 상대 ' + (characters.length - 1) + '명');
    for (const person of characters) {
      if (person.id === candidate.id) continue;
      const button = document.createElement('button');
      const name = document.createElement('span');
      name.className = 'ap-name';
      name.textContent = button.title = person.name;
      button.append(renderFace(person, 'ap-face'), name);
      button.className = 'character';
      button.onclick = () => refreshPicker('pick', person);
      rosterList.append(button);
    }
    rosterList.scrollTop = 0;
    focusInPicker(rosterList.firstElementChild);
  }

  /** 상대 목록을 펼치거나 접는다. 대결 화면은 목록과 번갈아 보이고, 반환 버튼은 펼친 동안 '목록 접기'가 된다. */
  function toggleOtherPlayers(open) {
    rosterList.hidden = !open;
    rosterList.replaceChildren();
    startButton.hidden = versusRow.hidden = open;
    startButton.disabled = !candidate.name.trim();
    startButton.textContent = '경기 시작';
    refundButton.textContent = open ? '목록 접기' : '동전 반환';
  }

  /** 받은 상대 목록으로 대결 화면이나 다른 상대 목록을 그린다. */
  function renderPicker(characters, action) {
    const hasOthers = characters.length > 1;
    const open = action === 'more' && hasOthers;
    toggleOtherPlayers(open);
    if (open) renderRoster(characters);
    else renderVersus(hasOthers, action);
  }

  /** 상대를 불러오지 못했을 때 '다시 찾기'를 보인다. */
  function renderPickerError() {
    candidate = null;
    versusRow.replaceChildren();
    rosterList.hidden = versusRow.hidden = true;
    refundButton.textContent = '동전 반환';
    startButton.hidden = startButton.disabled = false;
    startButton.textContent = '다시 찾기';
    pickerNote.textContent = '상대를 확인할 수 없어요.';
    focusInPicker(startButton);
  }

  /**
   * 최신 상대 목록을 받아 선택창을 갱신한다. 창을 연 뒤에도 대화가 이어져 상대가 바뀔 수 있어 매번 다시 조회한다.
   * action: open 처음 열기, more 목록 펼치기, close 목록 접기, pick 목록에서 고르기, start 경기 시작.
   */
  async function refreshPicker(action, requested = candidate) {
    if (mode !== 'choose' || versusRow.inert || isPaused()) return;
    const requestId = ++pickerRequest;
    // 조회하는 동안 버튼이 막혀도 초점이 창 밖으로 나가지 않게 창 자체로 옮겨 둔다.
    picker.focus({ preventScroll: true });
    versusRow.inert = rosterList.inert = startButton.disabled = true;
    pickerNote.textContent = '';
    const characters = await ctx.getCharacters().catch(() => null);
    // 기다리는 사이 나갔거나 동전을 반환했으면 늦은 결과를 쓰지 않는다.
    if (signal.aborted || mode !== 'choose' || requestId !== pickerRequest) return;
    versusRow.inert = rosterList.inert = false;
    if (!characters) {
      renderPickerError();
      return;
    }
    // 직접 적은 이름은 최근에 말한 캐릭터가 한 명도 없을 때만 쓸 수 있다.
    const current = requested?.manual
      ? characters.length
        ? null
        : requested
      : characters.find((person) => person.id === requested?.id);
    if (action === 'start' && current?.name.trim() && !isPaused()) {
      startMatch({ ...current, name: current.name.trim() });
      return;
    }
    candidate = current || characters[0] || { manual: true, name: '' };
    pickerNote.textContent = requested && !current ? '상대가 바뀌었어요. 다시 확인해 주세요.' : '';
    renderPicker(characters, action);
    if (action === 'pick' && current && !isPaused()) playSound('button');
  }

  // ── 화면 그리기 ──

  /** 남은 시간과 점수를 전광판에 쓴다. */
  function renderHud() {
    renderDigits($('#timer'), Math.max(0, Math.ceil(turnSeconds - round.elapsed)), 2);
    renderDigits($('#score'), round.score, 3);
  }

  /** 동전이 아래에서 올라와 투입구로 들어가는 한 프레임을 그리고, 다 들어가면 선택창을 연다. */
  function animateCoin(now) {
    const progress = Math.min(1, Math.max(0, (now - modeStartedAt) / coinMs));
    // 앞 76%는 투입구까지 옮기는 구간, 마지막 24%는 안으로 사라지는 구간이다.
    const slide = Math.min(1, progress / 0.76);
    const x = 136 * slide * slide * (3 - 2 * slide);
    const y = 96 * Math.max(0, 1 - progress / 0.22) ** 2 - 7 * Math.sin(Math.PI * slide);
    const edge = 1 - 0.83 * slide;
    const depth = Math.min(1, (1 - progress) / 0.24);
    coinToken.setAttribute(
      'transform',
      `translate(${x} ${y}) scale(${edge * depth} ${(1 - 0.23 * slide) * depth})`,
    );
    if (progress < 1) requestFrame();
    else openPicker();
  }

  // ── 경기 진행 ──

  /** 동전을 넣기 전의 대기 화면으로 되돌린다. */
  function showReady() {
    round = Round.preview();
    mode = 'ready';
    myScore = pendingResult = rival = null;
    hudTitle.textContent = '두더지 잡기';
    report.hidden = myScoreLabel.hidden = true;
    closePicker();
    coinButton.hidden = false;
    coinButton.disabled = false;
    coinToken.removeAttribute('transform');
    stage.classList.remove('manual');
    canvas.classList.remove('aim');
    renderDigits($('#timer'), turnSeconds, 2);
    renderDigits($('#score'), 0, 3);
    draw(round, false);
    syncLoop();
  }

  /** 고른 상대와 대결을 시작한다. 이때부터 결과 전송이 끝날 때까지 나가려면 확인을 거친다. */
  function startMatch(person) {
    playSound('button');
    ctx.setInProgress(true);
    rival = person;
    closePicker();
    coinButton.hidden = true;
    renderPlayer(rivalNameplate, rival);
    stage.focus({ preventScroll: true });
    beginTurn(new Round());
  }

  /** 한 사람의 20초 차례를 시작한다. */
  function beginTurn(nextRound) {
    mode = 'play';
    handoff.hidden = true;
    round = nextRound;
    modeStartedAt = performance.now();
    pausedAt = null;
    reachedEnd = false;
    stage.classList.toggle('manual', !round.isRival);
    canvas.classList.remove('aim');
    myScoreLabel.hidden = !round.isRival;
    // 이번에 칠 사람의 얼굴을 망치 손잡이로 옮긴다. 상대 얼굴은 교대 안내에 나와 있던 것이다.
    cursor.append((round.isRival ? nextPlayer : myNameplate).firstElementChild);
    hudTitle.textContent = round.isRival ? '상대 차례' : '내 차례';
    renderHud();
    syncLoop();
  }

  /** 내 차례와 같은 등장 목록으로 상대 차례를 시작한다. */
  function beginRivalTurn() {
    handoffTimer = 0;
    if (mode !== 'handoff' || isPaused()) return;
    beginTurn(new Round(true, Math.random, round.events));
  }

  /** 차례가 끝나면 얼굴을 이름표로 돌려놓고, 교대하거나 대결을 마친다. */
  function finishTurn() {
    (round.isRival ? rivalNameplate : myNameplate).prepend(cursor.firstElementChild);
    if (round.isRival) finishMatch();
    else startHandoff();
  }

  /** 내 점수를 보여 주고 상대 차례를 예고한다. 다음 차례는 syncLoop가 건 타이머로 시작된다. */
  function startHandoff() {
    myScore = round.score;
    mode = 'handoff';
    modeStartedAt = performance.now();
    myScoreLabel.textContent = '내 점수 ' + myScore + '점';
    stage.classList.remove('manual');
    canvas.classList.remove('aim');
    hudTitle.textContent = '차례 교대';
    $('#myResult').textContent = '내 차례 끝 · ' + myScore + '점';
    renderPlayer(nextPlayer, rival, rivalNameplate.firstElementChild);
    handoff.hidden = false;
    syncLoop();
  }

  /** 두 사람의 점수로 승패를 보여 주고 결과를 채팅으로 보낸다. */
  function finishMatch() {
    const rivalScore = round.score;
    const isDraw = myScore === rivalScore;
    pendingResult = resultText(rival, myScore, rivalScore);
    playSound('prize');
    myScoreLabel.hidden = true;
    hudTitle.textContent = '경기 종료';
    $('#victor').textContent = isDraw ? '' : myScore > rivalScore ? '나' : rival.name;
    $('#verdict').textContent = isDraw ? '무승부' : '승리!';
    myPoints.textContent = myScore + '점';
    rivalPoints.textContent = rivalScore + '점';
    report.hidden = false;
    sendResult();
  }

  // ── 결과 전송 ──

  /**
   * 결과를 채팅에 보낸다. 대결마다 한 번 부르고, 확실히 전송되지 않았을 때만 '다시 보내기'로 또 부른다.
   * 전송됐는지 모를 때 다시 보내면 같은 결과가 두 번 올라갈 수 있으므로 '계속하기'만 보인다.
   */
  async function sendResult() {
    mode = 'sending';
    notice.textContent = '';
    notice.setAttribute('aria-busy', 'true');
    retryButton.hidden = skipButton.hidden = continueButton.hidden = true;
    try {
      await ctx.send(pendingResult);
    } catch (error) {
      if (!signal.aborted) showSendFailure(error);
      return;
    }
    if (!signal.aborted) finishDelivery('결과를 채팅에 입력했어요.');
  }

  /** 전송 실패를 알리고 다음에 할 일을 고르게 한다. */
  function showSendFailure(error) {
    notice.removeAttribute('aria-busy');
    if (error?.delivery === 'not-sent') {
      mode = 'not-sent';
      notice.textContent = error.message || '결과를 채팅에 입력하지 못했어요.';
      retryButton.hidden = skipButton.hidden = false;
    } else {
      mode = 'unknown';
      notice.textContent = '전송 확인 안 됨 · 전송 여부는 대화창에서 확인해 주세요.';
      continueButton.hidden = false;
    }
  }

  /** 전송 처리를 끝내고 나가기 확인을 푼 뒤, 다시 동전을 넣을 수 있게 한다. */
  function finishDelivery(message) {
    mode = 'end';
    ctx.setInProgress(false);
    notice.removeAttribute('aria-busy');
    notice.textContent = message;
    retryButton.hidden = skipButton.hidden = continueButton.hidden = true;
    coinToken.removeAttribute('transform');
    coinButton.hidden = coinButton.disabled = false;
  }

  /** 전송 실패 버튼을 눌러도 되는 때인지 확인한다. */
  const canAnswer = (expectedMode) => mode === expectedMode && !isPaused();

  // ── 입력 ──

  /** 동전 넣기. 결과 화면에서 누르면 대기 화면으로 되돌린 뒤 바로 새 판을 시작한다. */
  function insertCoin() {
    if (isPaused()) return;
    if (mode === 'end') showReady();
    if (mode !== 'ready') return;
    mode = 'inserting';
    coinButton.disabled = true;
    modeStartedAt = performance.now();
    pausedAt = null;
    stage.focus({ preventScroll: true });
    playSound('coin');
    syncLoop();
  }

  /** 목록이 펼쳐져 있으면 접고, 아니면 동전을 돌려주고 대기 화면으로 간다. */
  function refundCoin() {
    if (mode !== 'choose' || isPaused()) return;
    if (!rosterList.hidden) {
      refreshPicker('close');
      return;
    }
    playSound('button');
    showReady();
    coinButton.focus({ preventScroll: true });
  }

  /** 포인터 위치를 게임판 좌표로 바꿔 망치를 옮기고, 옮긴 망치를 돌려준다. */
  function followPointer(e) {
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) * board.width) / rect.width;
    const y = ((e.clientY - rect.top) * board.height) / rect.height;
    round.moveMallet(x, y);
    canvas.classList.toggle('aim', round.mallet.visible);
    return round.mallet;
  }

  /** 포인터를 따라가던 망치를 내려놓는다. */
  function parkMallet() {
    round.hideMallet();
    canvas.classList.remove('aim');
  }

  /** 클릭이나 터치한 자리를 친다. 처리가 늦어도 누른 순간의 상태로 판정하도록 이벤트 시각을 넘긴다. */
  function onPointerDown(e) {
    if (e.button !== 0 || !e.isPrimary || mode !== 'play' || round.isRival || isPaused()) return;
    e.preventDefault();
    const { x, y, visible } = followPointer(e);
    if (visible) playHitSound(round.strikeAt(x, y, toTurnSeconds(e.timeStamp)));
  }

  /** Tab으로 옮기는 초점이 선택창 안에서만 돌게 한다. */
  function movePickerFocus(e) {
    e.preventDefault();
    const controls = [...picker.querySelectorAll('button:enabled,input:enabled')].filter(
      (control) => !control.closest('[hidden],[inert]'),
    );
    if (!controls.length) return;
    const step = e.shiftKey ? -1 : 1;
    const index = controls.indexOf(shadow.activeElement);
    const next = index >= 0 ? index + step : e.shiftKey ? -1 : 0;
    controls.at(next % controls.length).focus();
  }

  /** 키보드 입력을 선택창 초점 이동, 뒤로 가기로 나눈다. */
  function onKeyDown(e) {
    if (e.key === 'Tab' && mode === 'choose' && !isPaused()) {
      movePickerFocus(e);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      if (e.repeat) return;
      if (mode === 'choose') refundButton.click();
      else ctx.back();
    }
  }

  // 위치가 옮겨진 iframe에서는 상대 목록의 세로 스크롤이 브라우저 기본 동작으로 안 될 때가 있어 직접 움직인다.
  /** 상대 목록이나 이름 칸에서 시작한 한 손가락 터치의 시작점을 기억한다. */
  function onSwipeStart(e) {
    const touch = e.touches[0];
    const tracked =
      e.touches.length === 1 && (e.target.id === 'partnerName' || rosterList.contains(e.target));
    swipe = tracked
      ? { x: touch.clientX, y: touch.clientY, scrollTop: rosterList.scrollTop }
      : null;
  }

  /** 손가락을 따라 상대 목록을 스크롤한다. */
  function onSwipeMove(e) {
    if (!swipe || e.touches.length !== 1) return;
    const touch = e.touches[0];
    const dy = swipe.y - touch.clientY;
    if (Math.hypot(swipe.x - touch.clientX, dy) > dragThreshold) swipe.moved = true;
    if (swipe.moved && !rosterList.hidden) rosterList.scrollTop = swipe.scrollTop + dy;
  }

  /**
   * 터치를 뗀 자리의 버튼을 직접 누른다.
   * Chromium은 iframe 위치를 한 번 더 뺀 엉뚱한 좌표로 click을 만들 때가 있어, 기본 click을 막고 뗀 좌표로 확인한다.
   */
  function onTouchEnd(e) {
    const drag = swipe;
    swipe = null;
    const control = e.target.closest('button,#partnerName');
    if (!control && e.target !== canvas) return;
    e.preventDefault();
    if (!control || control.disabled || e.touches.length || e.changedTouches.length !== 1) return;
    const { clientX: x, clientY: y } = e.changedTouches[0];
    // 목록을 넘기다 뗀 것은 상대를 고른 것으로 보지 않는다.
    if (drag && (drag.moved || Math.hypot(drag.x - x, drag.y - y) > dragThreshold)) return;
    const box = control.getBoundingClientRect();
    if (x < box.left || x > box.right || y < box.top || y > box.bottom) return;
    if (control.id !== 'partnerName') control.click();
    else if (mode === 'choose' && !versusRow.inert && !isPaused())
      control.focus({ preventScroll: true });
  }

  coinButton.onclick = insertCoin;
  refundButton.onclick = refundCoin;
  startButton.onclick = () => {
    // 후보가 없으면 버튼이 '다시 찾기'인 상태이므로 처음부터 다시 조회한다.
    if (!startButton.disabled && rosterList.hidden) refreshPicker(candidate ? 'start' : 'open');
  };
  retryButton.onclick = () => {
    if (canAnswer('not-sent')) sendResult();
  };
  skipButton.onclick = () => {
    if (canAnswer('not-sent')) finishDelivery('결과를 채팅에 입력하지 않았어요.');
  };
  continueButton.onclick = () => {
    if (canAnswer('unknown')) finishDelivery('전송 여부는 대화창에서 확인해 주세요.');
  };
  $('#back').onclick = () => ctx.back();
  $('#mute').onclick = () => {
    muted = !muted;
    $('#mute').setAttribute('aria-pressed', muted);
    if (muted) stopSounds();
    else playSound('button');
  };
  canvas.onpointermove = (e) => {
    if (mode === 'play' && !round.isRival) followPointer(e);
  };
  canvas.onpointerleave = parkMallet;
  canvas.onpointerdown = onPointerDown;
  picker.addEventListener('touchstart', onSwipeStart, { signal, passive: true });
  picker.addEventListener('touchmove', onSwipeMove, { signal, passive: true });
  picker.addEventListener(
    'touchcancel',
    () => {
      swipe = null;
    },
    { signal },
  );
  shadow.addEventListener('touchend', onTouchEnd, { signal, passive: false });
  document.addEventListener('keydown', onKeyDown, { signal });
  // 도움말 '?' 버튼은 셸이 머리줄 오른쪽 끝에 붙인다.
  ctx.tutorial?.('mole', $('header'));

  // ── 프레임 루프 ──

  /** 멈춘 시간만큼 시작 시각을 뒤로 밀어, 도움말을 보는 동안 남은 시간이 줄지 않게 한다. */
  function syncPause() {
    if (mode !== 'play' && mode !== 'handoff' && mode !== 'inserting') return;
    if (isPaused()) {
      pausedAt ??= performance.now();
    } else if (pausedAt !== null) {
      modeStartedAt += performance.now() - pausedAt;
      pausedAt = null;
    }
  }

  /** 예약한 프레임과 교대 타이머를 취소한다. */
  function stopLoop() {
    cancelAnimationFrame(frameId);
    clearTimeout(handoffTimer);
    frameId = handoffTimer = 0;
  }

  /** 다음 프레임을 예약한다. 멈춘 동안에는 예약하지 않고, 재개할 때 syncLoop가 다시 건다. */
  function requestFrame() {
    if (!isPaused()) frameId = requestAnimationFrame(onFrame);
  }

  /** 단계가 바뀌거나 멈춤·재개가 일어났을 때 부른다. 현재 단계에 필요한 프레임이나 타이머만 새로 건다. */
  function syncLoop() {
    stopLoop();
    syncPause();
    coinButton.classList.toggle('paused', isPaused());
    if (mode === 'choose' && pendingFocus) focusInPicker(pendingFocus);
    if (mode === 'handoff' && !isPaused()) {
      const remaining = handoffMs - (performance.now() - modeStartedAt);
      handoffTimer = setTimeout(beginRivalTurn, Math.max(0, remaining));
    } else if (mode === 'play' || mode === 'inserting') {
      requestFrame();
    }
  }

  /** 한 프레임. 규칙을 현재 시각까지 진행하고 전광판과 게임판을 그린다. */
  function onFrame(now) {
    frameId = 0;
    syncPause();
    if (isPaused()) return;
    if (mode === 'inserting') {
      animateCoin(now);
      return;
    }
    if (mode !== 'play') return;
    playHitSound(round.advanceTo(toTurnSeconds(now)));
    renderHud();
    if (round.elapsed >= turnSeconds) {
      // 20초 직전에 누른 입력이 아직 처리를 기다릴 수 있어 한 프레임 뒤에 끝낸다.
      // 바로 끝내면 제때 친 마지막 타격이 사라진다. 20초 이후의 입력은 strikeAt이 거른다.
      if (reachedEnd) finishTurn();
      else reachedEnd = true;
    }
    draw(round, mode === 'play');
    if (mode === 'play') requestFrame();
  }

  // ── 시작 ──

  // 캔버스 해상도를 화면 크기와 배율에 맞춘다. 지나치게 커지지 않게 2400px로 제한하고 3:2 비율을 지킨다.
  const resizeObserver = new ResizeObserver(() => {
    if (!canvas.clientWidth) return;
    const width = Math.min(2400, Math.round((canvas.clientWidth * devicePixelRatio * 1.3) / 3) * 3);
    if (canvas.width !== width) {
      canvas.width = width;
      canvas.height = (width * 2) / 3;
    }
    draw(round, mode === 'play');
  });
  // 게임판이 화면 밖으로 나가면 멈춘다.
  const visibilityObserver = new IntersectionObserver(([entry]) => {
    if (stageVisible === entry.isIntersecting) return;
    stageVisible = entry.isIntersecting;
    syncLoop();
  });
  for (const image of shadow.querySelectorAll('.art')) {
    image.addEventListener('load', () => draw(round, mode === 'play'), { signal, once: true });
  }
  showReady();
  loadSelfAvatar();
  // 방은 등록하는 즉시 현재 멈춤 상태로 한 번 부르므로, 위에서 화면을 다 준비한 뒤에 등록한다.
  ctx.onPauseChange(syncLoop);
  resizeObserver.observe(canvas);
  visibilityObserver.observe(stage);

  // ── 정리 ──

  return () => {
    stopLoop();
    resizeObserver.disconnect();
    visibilityObserver.disconnect();
    stopSounds();
    draw.dispose();
  };
}
