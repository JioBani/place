// 에어하키의 화면, 조작, 소리, 결과 전송을 맡는 파일. 게임센터 로비(../index.js)가 mount()를 부른다.
// 규칙과 물리는 match.js, 입력 시각 보정은 timeline.js에 있고 여기서는 그 상태를 읽어 그린다.
// HTML 뼈대는 맨 아래 gameMarkup()에 있다.

import { particle, plainLine } from '../../shared.js';
import { Match, RINK_WIDTH, RINK_HEIGHT, WINNING_SCORE } from './match.js';
import { Timeline } from './timeline.js';

const ARROW_KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
const SOUND_FILES = {
  strike: './strike.ogg',
  strike2: './strike2.ogg',
  rail: './rail.ogg',
  rail2: './rail2.ogg',
  goal: './goal.ogg',
  button: '../assets/audio/button.ogg',
  coin: '../assets/coin.ogg',
};
// 손가락이 이 거리(px)보다 많이 움직이면 탭이 아니라 스크롤로 본다.
const TAP_MOVE_LIMIT = 7;

const DEFAULT_FACE_SVG =
  '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M3 22a9 9 0 0 1 18 0"/></svg>';
const MALLET_SVG = `<svg viewBox="0 0 64 64" aria-hidden="true">
  <ellipse cx="38" cy="38" rx="32" ry="28" fill="#44476b" opacity=".38" stroke="none"/>
  <path d="M1 29C1 12 14 2 32 2S63 15 63 30V38C63 53 49 64 32 64S1 53 1 38Z" fill="var(--side)"/>
  <path d="M2 31C1 47 17 57 32 57S61 48 62 33" fill="none" stroke="var(--light)" stroke-width="1.6"/>
  <ellipse cx="32" cy="28" rx="30.5" ry="26" fill="var(--top)" stroke-width="2.2"/>
  <ellipse cx="32" cy="27" rx="21" ry="17" fill="var(--side)" stroke-width="1.8"/>
  <path d="M18 32L18 10C18 -10 45 -11 46 10L47 33Q32 40 18 32Z" fill="var(--cap)"/>
  <path d="M36 -1Q45 3 45 12L46 32Q42 34 37 34Q42 6 36 -1Z" stroke="none" fill="var(--top)"/>
  <path d="M22 12Q22 5 27 4Q30 4 29 7L25 13Q22 16 22 12Z" stroke="none" fill="var(--light)"/>
</svg>`;

/** 로비가 게임을 보여 주기 전에 기다리는 함수. 테이블 그림이 준비되지 않으면 빈 배경이 잠깐 보인다. */
export function prepare(root) {
  return root.shadowRoot.querySelector('#rink').decode();
}

/**
 * 제타 대화에 보낼 결과 문장을 만든다. 앞뒤 별표까지가 한 문장이다.
 * score는 [내 점수, 상대 점수], winner는 0이 나, 1이 상대다. 형식을 바꾸면 도움말 예문도 함께 고친다.
 */
function resultText({ winner, score }, partnerName) {
  const loserScore = score[1 - winner];
  const name = plainLine(partnerName);
  const subject = winner ? name + particle(name, '(이)가') : '내가';
  const scoreParticle = loserScore === 0 ? '으로' : '로';
  return `*${subject} 에어하키에서 ${score[winner]}대 ${loserScore}${scoreParticle} 이겼다.*`;
}

/** 점수 0~3을 전광판 숫자 그림으로 만든다. 꺼진 획도 흐리게 남겨 전광판처럼 보이게 한다. */
function scoreDigitSvg(digit) {
  const segments = [
    'M8 4H32',
    'M36 8V31',
    'M36 39V62',
    'M8 66H32',
    'M4 39V62',
    'M4 8V31',
    'M8 35H32',
  ];
  const litSegments = ['012345', '12', '01643', '01623'][digit];
  const paths = segments.map(
    (path, index) =>
      '<path d="' + path + '" opacity="' + (litSegments.includes(index) ? 1 : 0.1) + '"/>',
  );
  return '<svg viewBox="0 0 40 70">' + paths.join('') + '</svg>';
}

/**
 * 경기 좌표를 받아 요소를 옮기는 함수를 만든다. 자리가 그대로면 스타일을 다시 쓰지 않는다.
 * 경기면은 화면 너비의 80% × 40%다. cqw 단위라 창 크기가 바뀌어도 매 프레임 크기를 잴 필요가 없다.
 */
function createMover(element) {
  let x, y, rotation;
  return (body, angle = 0) => {
    if (x === body.x && y === body.y && rotation === angle) return;
    x = body.x;
    y = body.y;
    rotation = angle;
    element.style.transform = `translate(${(80 * x) / RINK_WIDTH}cqw,${(40 * y) / RINK_HEIGHT}cqw) rotate(${angle}rad)`;
  };
}

/** 게임을 root에 붙이고, 로비가 게임을 닫을 때 부를 정리 함수를 돌려준다. ctx 계약은 ../index.js에 있다. */
export function mount(root, ctx) {
  const { signal } = ctx;
  const panel = root.attachShadow({ mode: 'open' });
  panel.innerHTML = gameMarkup();

  // ── 화면 요소 ──
  const $ = (selector) => panel.querySelector(selector);
  const header = $('header');
  const stage = $('#stage');
  const board = $('#board');
  const surface = $('#surface');
  const puck = $('#puck');
  const backButton = $('#back');
  const coinButton = $('#insert');
  const coinToken = $('#token');
  const goalNotice = $('#notice');
  const serveHint = $('#hint');
  const finalPanel = $('#final');
  const deliveryStatus = $('#delivery');
  const retryButton = $('#retry');
  const continueButton = $('#continue');
  const picker = $('#choice');
  const pickerTitle = $('#title');
  const pickerMessage = $('#change');
  const rivalCard = $('#rival');
  const moreButton = $('#more');
  const roster = $('#list');
  const refundButton = $('#refund');
  const foldButton = $('#fold');
  const startButton = $('#start');
  const defaultPickerTitle = pickerTitle.textContent;
  const helpButton = ctx.tutorial?.('hockey', header);
  if (helpButton) helpButton.id = 'help';

  // ── 상태 ──
  // mode(화면 진행) 흐름. 랠리 안의 서브·득점은 match.phase가 따로 관리한다.
  //   ready → inserting → choosing → running → sending → ended → inserting(다음 판) …
  //   choosing → ready: 동전 반환
  //   sending → not-sent: 보내지 못함이 확실함. ‘다시 보내기’ → sending
  //   sending → unknown: 보냈는지 알 수 없음. ‘계속하기’ → ended
  let mode = 'ready';
  let match = new Match(playSound);
  let timeline; // 경기를 시작할 때 만든다. match는 그때부터 timeline.match를 가리킨다.
  let partner = { name: '상대' }; // 확정된 상대
  let candidate; // 선택창에 올라 있는 후보. manual이면 이름을 직접 입력한다.
  let pickerRequest; // 진행 중인 상대 조회
  let muted = false;
  const lastImpactAt = { strike: 0, rail: 0 }; // 충돌음이 마지막으로 난 시각
  let activePointerId = null; // 테이블을 누르고 있는 손가락이나 마우스
  let touchDrag; // 선택창에서 시작한 터치
  let coinAnimation;
  let frameRequest = null;

  // ── 소리 ──
  const sounds = {};
  for (const [name, file] of Object.entries(SOUND_FILES)) {
    sounds[name] = new Audio(new URL(file, import.meta.url));
  }

  /** 효과음을 낸다. 충돌음(strike·rail)은 speed가 셀수록 크고, 약하거나 연달아 나면 생략한다. */
  function playSound(name = 'button', speed = 0) {
    if (muted) return;
    const isImpact = name in lastImpactAt;
    if (isImpact) {
      const now = performance.now();
      if (speed < 90 || now - lastImpactAt[name] < 70) return;
      lastImpactAt[name] = now;
    }
    // 같은 충돌음이 반복되면 기계적으로 들려 두 녹음을 섞는다.
    const sound = sounds[isImpact && Math.random() < 0.5 ? name + '2' : name];
    if (isImpact) {
      const maxVolume = name === 'strike' ? 0.17 : 0.1;
      sound.volume = maxVolume * Math.min(1, 0.28 + speed / 1450);
    } else {
      sound.volume = { goal: 0.145, coin: 0.085 }[name] ?? 0.075;
    }
    sound.currentTime = 0;
    // 브라우저가 재생을 막아도 게임은 계속한다.
    sound.play().catch(() => {});
  }

  /** 나고 있는 소리를 모두 멈춘다. */
  function stopSounds() {
    for (const sound of Object.values(sounds)) sound.pause();
  }

  /** 음소거를 바꾸고, 켤 때는 버튼음으로 소리가 돌아왔음을 알린다. */
  function toggleMute(event) {
    muted = !muted;
    event.currentTarget.setAttribute('aria-pressed', muted);
    if (muted) stopSounds();
    else playSound();
  }
  $('#mute').onclick = toggleMute;

  // ── 플레이어 선택 ──
  /** 동전을 넣는다. 동전이 들어가는 움직임이 끝난 뒤 상대 선택창을 연다. */
  function insertCoin() {
    if (ctx.paused() || coinButton.disabled) return;
    if (mode !== 'ready' && mode !== 'ended') return;
    mode = 'inserting';
    candidate = null;
    coinButton.disabled = true;
    if (helpButton) helpButton.disabled = true;
    coinToken.removeAttribute('hidden');
    playSound('coin');
    coinAnimation = coinToken.animate(
      [
        { transform: 'translate(60%, -120%) rotate(-24deg)' },
        { offset: 0.45, transform: 'translate(0, -10%) scaleX(.52)' },
        { offset: 0.72, transform: 'scale(.155, .82)' },
        { transform: 'scale(.025, .36)' },
      ],
      { duration: 560, easing: 'ease-in-out' },
    );
    coinAnimation.onfinish = () => {
      coinAnimation = null;
      if (signal.aborted) return;
      coinToken.setAttribute('hidden', '');
      mode = 'choosing';
      // 지난 판의 점수판과 결과를 지우고 새 테이블을 보여 준다.
      match = new Match(playSound);
      setPartner({ name: '상대' });
      renderPhase();
      openPicker();
    };
  }
  coinButton.onclick = insertCoin;

  /**
   * 얼굴 칸에 사람 사진을 넣는다. 사진을 받는 동안이나 실패했을 때는 기본 그림이 보인다.
   * keepDefault면 이미 있는 그림을 그대로 두었다가 사진이 준비된 뒤 통째로 바꾼다.
   */
  function renderFace(container, person, keepDefault = false) {
    if (!keepDefault) container.innerHTML = DEFAULT_FACE_SVG;
    if (!person.avatar) return;
    const fallback = container.firstChild;
    const image = new Image();
    image.alt = '';
    // 사진 서버에 지금 보고 있는 페이지 주소를 알리지 않는다.
    image.referrerPolicy = 'no-referrer';
    image.onload = () => {
      // 받는 사이 다른 사람으로 바뀌었으면 늦게 온 사진을 버린다.
      if (signal.aborted || container.firstChild !== fallback) return;
      if (!keepDefault) container.append(image);
      else if (match.phase !== 'end') container.replaceChildren(image);
    };
    image.src = person.avatar;
  }

  /** 내 프로필 사진을 한 번만 불러온다. 없거나 실패하면 기본 그림을 그대로 쓴다. */
  async function loadSelfAvatar(faces) {
    let avatar;
    try {
      avatar = await ctx.getSelfAvatar?.();
    } catch {
      return;
    }
    // 결과 화면이 뜬 뒤에는 얼굴이 갑자기 바뀌지 않게 한다.
    if (!avatar || signal.aborted || match.phase === 'end') return;
    for (const face of faces) renderFace(face, { avatar }, true);
  }

  /** 상대를 확정하고 경기 화면의 사진과 이름표를 바꾼다. */
  function setPartner(person) {
    partner = person;
    renderFace($('#opponent .portrait'), partner);
    $('#opponent b').textContent = partner.name;
    $('#opponent').title = partner.name;
    $('.striker.blue').setAttribute('aria-label', partner.name + ' · 파란 손잡이');
  }

  /** 선택창을 ‘나 VS 상대’ 화면(false)과 다른 상대 목록(true) 사이에서 바꾼다. */
  function toggleOtherPlayers(open) {
    pickerTitle.textContent = open ? '다른 상대 고르기' : defaultPickerTitle;
    roster.hidden = foldButton.hidden = !open;
    refundButton.hidden = open;
    $('#pair').hidden = startButton.hidden = open || !candidate;
    moreButton.setAttribute('aria-expanded', open);
    roster.replaceChildren();
  }

  /** 최근 대화가 없을 때 쓰는 상대 이름 입력칸을 만든다. */
  function createNameInput() {
    const input = document.createElement('input');
    input.id = 'partner-name';
    input.placeholder = '상대 이름';
    input.autocomplete = 'off';
    input.setAttribute('aria-label', '상대 이름');
    input.value = candidate.name;
    input.oninput = () => {
      candidate.name = input.value;
      startButton.disabled = !!pickerRequest || !input.value.trim();
    };
    input.onkeydown = (event) => {
      // 한글 조합을 끝내는 Enter로 경기가 시작되지 않게 한다.
      if (event.key === 'Enter' && !event.isComposing && !event.repeat) {
        event.preventDefault();
        startButton.click();
      }
    };
    return input;
  }

  /** 지금 후보를 뺀 나머지 사람을 받은 순서대로 목록에 채운다. */
  function renderRoster(people) {
    for (const person of people) {
      if (person.id === candidate.id) continue;
      const button = document.createElement('button');
      const face = document.createElement('span');
      const label = document.createElement('span');
      face.className = 'ap-face';
      renderFace(face, person);
      label.className = 'ap-name';
      label.textContent = button.title = person.name;
      button.append(face, label);
      button.onclick = () => refreshPicker('pick', person);
      roster.append(button);
    }
    roster.scrollTop = 0;
  }

  /** 후보와 최근 대화 목록에 맞춰 선택창을 다시 그린다. */
  function renderPicker(people, openRoster) {
    renderFace($('#rival .ap-face'), candidate);
    const hasOthers = people.length >= 2;
    moreButton.hidden = !hasOthers;
    $('#rival .ap-mode').textContent = candidate.manual
      ? '상대 이름 입력'
      : hasOthers
        ? '상대 고르기'
        : '대결 상대';
    // 바꿀 상대가 있을 때만 상대 카드를 버튼처럼 누를 수 있다.
    if (hasOthers) {
      rivalCard.setAttribute('role', 'button');
      rivalCard.tabIndex = 0;
    } else {
      rivalCard.removeAttribute('role');
      rivalCard.removeAttribute('tabindex');
    }
    toggleOtherPlayers(openRoster && hasOthers);
    if (candidate.manual) $('#name').replaceChildren(createNameInput());
    else $('#name').textContent = candidate.name;
    if (!roster.hidden) renderRoster(people);
  }

  /** 상대를 조회하는 동안 선택창 조작을 잠그거나 푼다. ‘경기 시작’은 후보를 보고 따로 푼다. */
  function setPickerBusy(busy, nameInput) {
    moreButton.disabled = foldButton.disabled = roster.inert = busy;
    if (nameInput) nameInput.readOnly = busy;
  }

  /** 선택창에서 다음에 조작할 요소로 초점을 옮긴다. */
  function focusPicker() {
    let target;
    if (!roster.hidden) target = roster.firstElementChild;
    else if (!candidate) target = refundButton;
    else if (candidate.manual) target = $('#partner-name');
    else target = moreButton.hidden ? startButton : rivalCard;
    target?.focus({ preventScroll: true });
  }

  /**
   * 최근 대화를 다시 조회해 선택창을 갱신한다. action은 open, more, pick, start 중 하나다.
   * 창을 열어 둔 사이 대화방이 사라질 수 있어, 확정(start)할 때도 조회한 뒤 경기를 시작한다.
   */
  async function refreshPicker(action, requested = candidate) {
    if (pickerRequest || mode !== 'choosing' || picker.hidden || ctx.paused()) return;
    const request = (pickerRequest = {});
    const nameInput = $('#partner-name');
    startButton.disabled = true;
    setPickerBusy(true, nameInput);
    try {
      const people = await ctx.getCharacters();
      if (signal.aborted || pickerRequest !== request) return;
      // 직접 입력한 이름은 최근 대화가 여전히 하나도 없을 때만 쓴다.
      const current = requested?.manual
        ? !people.length && requested
        : people.find((person) => person.id === requested?.id);
      if (action === 'start' && current && current.name.trim() && !ctx.paused()) {
        setPartner({ ...current, name: current.name.trim() });
        closePicker();
        beginMatch();
        return;
      }
      candidate = current || people[0] || { name: '', manual: true };
      pickerMessage.textContent =
        requested && !current ? '상대가 바뀌었어요. 다시 골라 주세요.' : '';
      renderPicker(people, action === 'more');
      if (action === 'pick') playSound();
    } catch {
      if (!signal.aborted && pickerRequest === request) {
        pickerMessage.textContent = '상대를 불러오지 못했어요. 다시 시도해 주세요.';
      }
    } finally {
      // closePicker가 pickerRequest를 비웠으면 이미 끝난 조회이므로 선택창을 건드리지 않는다.
      if (!signal.aborted && pickerRequest === request) {
        pickerRequest = null;
        setPickerBusy(false, nameInput);
        startButton.disabled = !candidate?.name.trim();
        if (!ctx.paused()) focusPicker();
      }
    }
  }

  /** 선택창 뒤의 화면을 조작할 수 없게 하거나 되돌린다. */
  function setBackgroundInert(inert) {
    header.inert = backButton.inert = surface.inert = board.inert = inert;
  }

  /** 상대 선택창을 열고 최근 대화를 조회한다. */
  function openPicker() {
    if (mode !== 'choosing' || !picker.hidden || ctx.paused()) return;
    setBackgroundInert(true);
    picker.hidden = false;
    pickerMessage.textContent = '';
    pickerTitle.focus({ preventScroll: true });
    refreshPicker('open');
  }

  /** 선택창을 닫고 후보와 진행 중이던 조회를 비운다. */
  function closePicker() {
    picker.hidden = true;
    pickerRequest = candidate = null;
    toggleOtherPlayers(false);
    $('#name').replaceChildren();
    setBackgroundInert(false);
    if (helpButton) helpButton.disabled = false;
  }

  /** 동전을 돌려받고 처음 화면으로 돌아간다. */
  function refundCoin() {
    if (mode !== 'choosing' || picker.hidden || refundButton.hidden || ctx.paused()) return;
    closePicker();
    playSound();
    mode = 'ready';
    coinButton.disabled = false;
    coinButton.focus({ preventScroll: true });
  }

  /** 다른 상대 목록을 접고 ‘나 VS 상대’ 화면으로 돌아간다. */
  function foldRoster() {
    if (roster.hidden || ctx.paused()) return;
    toggleOtherPlayers(false);
    moreButton.focus({ preventScroll: true });
  }

  refundButton.onclick = refundCoin;
  foldButton.onclick = foldRoster;
  moreButton.onclick = () => {
    if (roster.hidden && !moreButton.hidden) refreshPicker('more');
  };
  // 상대 카드는 ‘더보기’와 같은 동작이라 그 버튼에 맡긴다. button 요소가 아니어서 키 입력도 직접 받는다.
  rivalCard.onclick = () => {
    if (!moreButton.hidden) moreButton.click();
  };
  rivalCard.onkeydown = (event) => {
    if (moreButton.hidden || !['Enter', ' '].includes(event.key)) return;
    event.preventDefault();
    if (!event.repeat) moreButton.click();
  };
  startButton.onclick = () => {
    if (!startButton.hidden) refreshPicker('start');
  };

  /** 상대가 확정되면 경기를 시작한다. */
  function beginMatch() {
    playSound();
    activePointerId = null;
    timeline = new Timeline(performance.now(), playSound);
    match = timeline.match;
    mode = 'running';
    coinButton.hidden = true;
    // 이때부터 결과 처리가 끝날 때까지, 나가려 하면 로비가 확인창을 띄운다.
    ctx.setInProgress(true);
    // 방향키가 바로 먹도록 테이블로 초점을 옮긴다.
    stage.focus({ preventScroll: true });
    renderPhase();
    updateFrameLoop();
  }

  // ── 화면 그리기 ──
  const movePuck = createMover(puck);
  const movePlayerMallet = createMover($('.striker.red'));
  const moveCpuMallet = createMover($('.striker.blue'));

  /** 퍽과 두 손잡이를 현재 위치로 옮긴다. 매 프레임 부른다. */
  function drawPieces() {
    movePlayerMallet(match.player);
    moveCpuMallet(match.cpu);
    if (!puck.hidden) movePuck(match.puck, match.puckAngle);
  }

  /** 위쪽 전광판의 점수를 바꾼다. */
  function renderScore() {
    const [myPoints, partnerPoints] = match.score;
    $('#score i:first-child').innerHTML = scoreDigitSvg(myPoints);
    $('#score i:last-child').innerHTML = scoreDigitSvg(partnerPoints);
    $('#score').setAttribute(
      'aria-label',
      `나 ${myPoints}점, ${partner.name} ${partnerPoints}점. ${WINNING_SCORE}점 선승`,
    );
  }

  /** 경기 종료 판에 승자와 최종 점수를 채운다. */
  function renderFinalScore() {
    const [myPoints, partnerPoints] = match.score;
    finalPanel.className = match.winner ? 'blue' : 'red';
    $('#finalOpponent').textContent = partner.name;
    $('#myPoints').textContent = myPoints;
    $('#theirPoints').textContent = partnerPoints;
    $('#finalScore').setAttribute(
      'aria-label',
      `승자 ${match.winner ? partner.name : '나'}. 나 ${myPoints}점, ${partner.name} ${partnerPoints}점`,
    );
  }

  /** 서브·랠리·득점·종료가 바뀔 때 화면을 맞춘다. */
  function renderPhase() {
    const { phase, side, winner } = match;
    renderScore();
    goalNotice.hidden = phase !== 'goal';
    if (!goalNotice.hidden) {
      goalNotice.className = winner ? 'blue' : 'red';
      goalNotice.textContent = winner ? '실점' : '득점!';
    }
    finalPanel.hidden = phase !== 'end';
    if (!finalPanel.hidden) renderFinalScore();
    surface.classList.toggle('active', mode === 'running');
    puck.hidden = phase === 'goal' || phase === 'end';
    drawPieces();
    const waitingForServe = mode === 'running' && phase === 'serve';
    serveHint.textContent = waitingForServe ? (side ? '상대 서브' : '내 서브') : '';
  }

  // ── 결과 전송 ──
  /** 경기가 끝났을 때 한 번 불려 최종 화면을 띄우고 결과를 보낸다. 자동 전송은 여기서만 시작한다. */
  function finishMatch() {
    // 화면이 경기 중 모습으로 남지 않도록 mode부터 바꾼다.
    mode = 'sending';
    renderPhase();
    sendResult(resultText(match, partner.name));
  }

  /**
   * 결과를 보내고 답변을 기다린다. 확실히 보내지 못했을 때(not-sent)만 다시 보낼 수 있다.
   * 보냈는지 모를 때 다시 보내면 대화에 같은 결과가 두 번 남을 수 있기 때문이다.
   */
  async function sendResult(text) {
    if (ctx.paused()) return;
    // 기다리는 동안 다음 동전이나 중복 전송을 받지 않도록 먼저 상태를 바꾼다.
    mode = 'sending';
    retryButton.hidden = true;
    retryButton.onclick = null;
    deliveryStatus.textContent = '결과 전송·답변 대기 중';
    try {
      await ctx.send(text);
    } catch (error) {
      if (signal.aborted) return;
      if (error?.delivery === 'not-sent') {
        mode = 'not-sent';
        deliveryStatus.textContent = '전송 실패 · 대화창을 확인해 주세요.';
        retryButton.hidden = false;
        retryButton.onclick = () => sendResult(text);
      } else {
        mode = 'unknown';
        deliveryStatus.textContent = '전송 확인 안 됨';
        continueButton.hidden = false;
      }
      return;
    }
    // 답변을 기다리는 사이 게임을 나갔으면 늦은 응답을 무시한다.
    if (!signal.aborted) finishResult('결과를 제타 대화창에 보냈어요.');
  }

  /** 전송 여부를 모르는 채로 결과 처리를 마친다. */
  function continueWithoutResend() {
    if (mode !== 'unknown' || ctx.paused()) return;
    continueButton.hidden = true;
    finishResult('전송 여부는 대화창에서 확인해 주세요.');
  }
  continueButton.onclick = continueWithoutResend;

  /** 결과 처리를 마치고 다음 동전을 받는다. */
  function finishResult(message) {
    mode = 'ended';
    deliveryStatus.textContent = message;
    // 전송이 정리된 뒤에 풀어야, 그전에 나가려 할 때 로비가 확인창을 띄운다.
    ctx.setInProgress(false);
    coinButton.disabled = coinButton.hidden = false;
  }

  // ── 입력 ──
  // 경기 중이면 로비가 확인창을 띄우고 멈춤을 알린다. 눌린 입력은 그때 setPaused가 놓는다.
  backButton.onclick = () => ctx.back();

  // 선택창 터치
  // 패널 iframe이 화면 가장자리에 붙어 있으면 Chromium이 목록 대신 바깥 페이지를 스크롤하거나,
  // 탭을 엉뚱한 버튼의 클릭으로 바꾼다. 그래서 목록 스크롤과 탭 판정을 직접 처리한다.
  /** 목록이나 이름 입력칸에서 시작한 한 손가락 터치를 기억한다. */
  function startTouchDrag(event) {
    const touch = event.touches[0];
    const tracked =
      event.touches.length === 1 &&
      (event.target.id === 'partner-name' || roster.contains(event.target));
    touchDrag = tracked
      ? { x: touch.clientX, y: touch.clientY, scrollTop: roster.scrollTop }
      : null;
  }

  /** 손가락이 움직인 만큼 상대 목록을 스크롤한다. */
  function moveTouchDrag(event) {
    if (!touchDrag || event.touches.length !== 1) return;
    const touch = event.touches[0];
    const scrolled = touchDrag.y - touch.clientY;
    if (Math.hypot(touchDrag.x - touch.clientX, scrolled) > TAP_MOVE_LIMIT) touchDrag.moved = true;
    if (touchDrag.moved && !roster.hidden) roster.scrollTop = touchDrag.scrollTop + scrolled;
  }

  /** 손을 뗀 자리가 처음 누른 버튼 위일 때만 누른 것으로 처리한다. */
  function finishTouch(event) {
    const drag = touchDrag;
    touchDrag = null;
    const control = event.target.closest('button,[role="button"],#partner-name');
    if (!control || !event.cancelable) return;
    // 브라우저가 만드는 클릭을 막고 아래에서 직접 누른다. 그러지 않으면 두 번 눌린다.
    event.preventDefault();
    if (control.disabled || event.touches.length || event.changedTouches.length !== 1) return;
    const { clientX, clientY } = event.changedTouches[0];
    if (drag && (drag.moved || Math.hypot(drag.x - clientX, drag.y - clientY) > TAP_MOVE_LIMIT))
      return;
    if (control.id === 'partner-name') {
      const box = control.getBoundingClientRect();
      if (clientX < box.left || clientX > box.right || clientY < box.top || clientY > box.bottom)
        return;
      if (mode === 'choosing' && !pickerRequest && !ctx.paused())
        control.focus({ preventScroll: true });
    } else if (control.contains(panel.elementFromPoint(clientX, clientY))) {
      control.click();
    }
  }

  picker.addEventListener('touchstart', startTouchDrag, { passive: true, signal });
  picker.addEventListener('touchmove', moveTouchDrag, { passive: true, signal });
  picker.addEventListener(
    'touchcancel',
    () => {
      touchDrag = null;
    },
    { signal },
  );
  panel.addEventListener('touchend', finishTouch, { passive: false, signal });

  // 손잡이 조작
  /** 누르고 있던 키와 포인터를 모두 놓는다. 창을 벗어나면 keyup이 오지 않아 손잡이가 계속 움직인다. */
  function releaseInput() {
    activePointerId = null;
    if (mode === 'running') timeline.input(performance.now(), { clear: true });
  }

  /** 포인터 위치를 경기 좌표로 바꿔 입력으로 넣는다. press는 테이블을 새로 눌렀다는 뜻이다. */
  function steerWithPointer(event, press = false) {
    if (!event.isPrimary || syncPause(event.timeStamp)) return;
    // 마우스는 누르지 않아도 따라오고, 터치는 테이블을 누른 손가락만 따라온다.
    const isMouse = event.pointerType === 'mouse';
    if (!isMouse && event.pointerId !== activePointerId) return;
    const box = surface.getBoundingClientRect();
    // 한 이벤트에 묶인 중간 위치까지 넣어야 빠른 스윙의 속도가 살아난다.
    const samples = event.getCoalescedEvents?.();
    for (const sample of samples?.length ? samples : [event]) {
      timeline.input(sample.timeStamp, {
        mouse: isMouse,
        press,
        x: (RINK_WIDTH * (sample.clientX - box.x)) / box.width,
        y: (RINK_HEIGHT * (sample.clientY - box.y)) / box.height,
      });
    }
  }

  /** 테이블을 누르면 그 포인터를 붙잡아, 테이블 밖으로 끌고 나가도 계속 조작되게 한다. */
  function pressSurface(event) {
    if (!event.isPrimary || syncPause(event.timeStamp)) return;
    activePointerId = event.pointerId;
    surface.setPointerCapture(activePointerId);
    steerWithPointer(event, true);
  }

  surface.onpointerdown = pressSurface;
  surface.onpointermove = (event) => steerWithPointer(event);
  surface.onpointerup = (event) => {
    if (event.pointerId === activePointerId) steerWithPointer(event);
  };
  surface.onlostpointercapture = () => {
    activePointerId = null;
  };

  // 키보드
  /** Tab 이동이 선택창 밖으로 나가지 않게 안에서 순환시킨다. */
  function cyclePickerFocus(backward) {
    const items = [
      ...picker.querySelectorAll('input:enabled,button:enabled,[tabindex="0"]'),
    ].filter((element) => !element.closest('[hidden],[inert]'));
    const index = items.indexOf(panel.activeElement);
    const next = backward ? items.at(Math.max(0, index) - 1) : items[index + 1] || items[0];
    (next || pickerTitle).focus();
  }

  /** 선택창이 열려 있을 때의 키. Esc는 목록부터 접고, 목록이 없으면 동전을 돌려준다. */
  function handlePickerKey(event) {
    if (event.key === 'Escape' && !event.repeat) {
      event.preventDefault();
      (roster.hidden ? refundButton : foldButton).click();
    } else if (event.key === 'Tab') {
      event.preventDefault();
      cyclePickerFocus(event.shiftKey);
    }
  }

  /** 키를 눌렀을 때. Esc는 나가기, 방향키는 손잡이 이동이다. */
  function handleKeyDown(event) {
    if (event.isComposing || event.altKey || event.metaKey || event.ctrlKey || ctx.paused()) return;
    if (!picker.hidden) {
      handlePickerKey(event);
      return;
    }
    if (panel.activeElement?.tagName === 'INPUT' && event.key !== 'Escape') return;
    if (event.key === 'Escape' && !event.repeat) {
      event.preventDefault();
      backButton.click();
    } else if (ARROW_KEYS.includes(event.key) && !syncPause(event.timeStamp)) {
      event.preventDefault();
      if (!event.repeat) timeline.input(event.timeStamp, { key: event.key, down: true });
    }
  }

  /** 방향키를 뗐을 때. */
  function handleKeyUp(event) {
    if (panel.activeElement?.tagName === 'INPUT') return;
    if (ARROW_KEYS.includes(event.key) && !syncPause(event.timeStamp)) {
      timeline.input(event.timeStamp, { key: event.key, down: false });
    }
  }

  document.addEventListener('keydown', handleKeyDown, { signal });
  document.addEventListener('keyup', handleKeyUp, { signal });
  window.addEventListener('blur', releaseInput, { signal });

  // ── 프레임 루프 ──
  /**
   * 일시 정지 여부를 경기 시계에 반영하고, 지금 경기를 진행하면 안 되는지 돌려준다.
   * 입력과 프레임보다 먼저 불러야 가려져 있던 시간이 경기 시간에 들어가지 않는다.
   */
  function syncPause(time, paused = ctx.paused()) {
    if (mode !== 'running') return true;
    timeline.setPaused(time, paused);
    return paused;
  }

  /** 도움말·확인창·탭 숨김으로 멈추거나 다시 보일 때, 경기와 동전 애니메이션을 함께 멈추고 잇는다. */
  function updateFrameLoop(paused = ctx.paused()) {
    coinButton.classList.toggle('paused', paused);
    if (paused) activePointerId = null;
    if (coinAnimation) {
      if (paused) coinAnimation.pause();
      else coinAnimation.play();
    }
    // 가려진 사이 동전 애니메이션이 끝났으면 미뤄 둔 선택창을 지금 연다.
    if (!paused && mode === 'choosing') openPicker();
    if (syncPause(performance.now(), paused)) {
      if (frameRequest !== null) cancelAnimationFrame(frameRequest);
      frameRequest = null;
    } else if (frameRequest === null) {
      frameRequest = requestAnimationFrame(runFrame);
    }
  }

  /** 한 프레임을 진행한다. 위치는 매번 옮기고, 나머지 화면은 경기 단계나 점수가 바뀔 때만 고친다. */
  function runFrame(now) {
    frameRequest = null;
    if (syncPause(now)) return;
    const { phase, side, winner } = match;
    const totalPoints = match.score[0] + match.score[1];
    timeline.advance(now);
    // 늦은 입력으로 되감으면 점수가 줄 수도 있어 단계뿐 아니라 점수까지 비교한다.
    const changed =
      match.phase !== phase ||
      match.side !== side ||
      match.winner !== winner ||
      match.score[0] + match.score[1] !== totalPoints;
    if (match.phase === 'end') finishMatch();
    else if (changed) renderPhase();
    else drawPieces();
    // 경기가 끝나면 finishMatch가 mode를 바꾸므로 루프도 여기서 멈춘다.
    if (mode === 'running') frameRequest = requestAnimationFrame(runFrame);
  }

  // ── 시작 ──
  const selfFaces = [$('#player .portrait'), $('#self .ap-face')];
  const defaultAvatar = new URL('../assets/player.svg', import.meta.url);
  for (const face of selfFaces) renderFace(face, { avatar: defaultAvatar });
  // 사진을 기다리느라 첫 화면이 늦어지지 않도록 await하지 않는다.
  loadSelfAvatar(selfFaces);
  setPartner(partner);
  ctx.onPauseChange(updateFrameLoop);
  renderPhase();

  // ── 정리 ──
  // 이벤트와 멈춤 알림은 게임을 나갈 때 저절로 풀리므로 나머지만 멈춘다.
  return () => {
    coinAnimation?.cancel();
    if (frameRequest !== null) cancelAnimationFrame(frameRequest);
    stopSounds();
    // 게임을 여러 번 드나들어도 재생기가 쌓이지 않게 소리 파일을 바로 놓는다.
    for (const sound of Object.values(sounds)) {
      sound.removeAttribute('src');
      sound.load();
    }
  };
}

/** 게임 전체의 HTML. id는 style.css와 mount()가 함께 쓰므로 바꿀 때는 두 곳을 같이 고친다. #back은 로비(../index.js)도 찾는다. */
function gameMarkup() {
  return `<link rel="stylesheet" href="${new URL('./style.css', import.meta.url)}">
  <main>
    <header>
      <h1>에어하키</h1>
      <button id="mute" aria-label="음소거" aria-pressed="false"><svg viewBox="0 0 24 24"><path d="M3 9h4l5-5v16l-5-5H3z"/><path class="wave" d="M16 8q4 4 0 8M19 5q7 7 0 14"/><path class="silent" d="m16 10 5 5m0-5-5 5"/></svg></button>
    </header>
    <section id="room">
      <div id="stage" tabindex="-1" aria-label="에어하키">
        <img id="rink" src="${new URL('./rink.svg', import.meta.url)}" alt="" draggable="false">
        <button id="back" aria-label="게임센터로 돌아가기">
          <span><svg viewBox="0 0 32 26" aria-hidden="true"><path d="M2 13 15 2v6h15v10H15v6Z"/></svg>게임센터</span>
        </button>
        <div id="board">
          <div id="score" role="status"><i></i><b>3점 선승</b><i></i></div>
        </div>
        <div id="player" class="side red"><span class="portrait" aria-hidden="true"></span><b>나</b></div>
        <div id="opponent" class="side blue"><span class="portrait" aria-hidden="true"></span><b></b></div>
        <div id="surface">
          <div id="puck"><svg viewBox="0 0 38 38" aria-hidden="true">
            <ellipse cx="19" cy="20" rx="18" ry="17" fill="#302e48"/>
            <ellipse cx="19" cy="17" rx="18" ry="16" fill="#575574"/>
            <path d="M5 13Q8 5 19 5" stroke="#938ba3" stroke-width="2"/>
          </svg></div>
          <div class="striker red" role="img" aria-label="나 · 빨간 손잡이">${MALLET_SVG}</div>
          <div class="striker blue" role="img">${MALLET_SVG}</div>
          <div id="notice" hidden role="status"></div>
          <div id="final" hidden role="status">
            <b class="finalTitle">경기 종료</b>
            <div id="finalScore">
              <div class="finalSide"><small>승자</small><b>나</b></div>
              <i id="myPoints"></i><span aria-hidden="true">:</span><i id="theirPoints"></i>
              <div class="finalSide"><small>승자</small><b id="finalOpponent"></b></div>
            </div>
            <div id="delivery"></div>
          </div>
          <button id="retry" hidden>다시 보내기</button>
          <button id="continue" hidden>계속하기</button>
        </div>
        <div id="hint" role="status"></div>
        <button id="insert" aria-label="동전 넣기">
          <svg viewBox="0 0 390 112" aria-hidden="true">
            <path d="M7 20Q7 9 24 9H365Q383 9 383 21V94Q383 109 366 109H24Q7 109 7 94Z" fill="#2a335b"/>
            <rect x="6" y="4" width="378" height="97" rx="15" fill="#9d9aad"/>
            <path d="M10 64V20Q10 8 23 8H366Q379 8 379 21V64Z" fill="#d4ced0" stroke="none"/>
            <path d="M16 42V21Q16 15 24 15H359" fill="none" stroke="#ffefd7"/>
            <rect x="35" y="9" width="74" height="88" rx="18" fill="#525679"/>
            <rect x="40" y="12" width="64" height="80" rx="14" fill="#a85a39" stroke-width="3"/>
            <rect x="54" y="17" width="36" height="70" rx="11" fill="#9993a3" stroke-width="3"/>
            <path d="M58 60V30Q58 21 65 21H78" fill="none" stroke="#fff2cf" stroke-width="3"/>
            <rect x="63" y="24" width="18" height="57" rx="6" fill="#10162a" stroke="#30304b"/>
            <rect x="116" y="18" width="235" height="70" rx="9" fill="#85513e"/>
            <rect x="116" y="16" width="235" height="67" rx="9" fill="#ffda9e"/>
            <path d="M340 22H178" fill="none" stroke="#fff0c3"/>
            <path d="M125 16H175V83H125Q116 83 116 74V25Q116 16 125 16Z" fill="#34304a"/>
            <path d="M144 32L129 50L144 68M164 32L149 50L164 68" fill="none" stroke="#b25c39" stroke-width="9"/>
            <g fill="#787790" stroke-width="2.5">
              <circle cx="23" cy="52" r="7"/><circle cx="367" cy="52" r="7"/>
              <path d="M19 56L27 48M363 48L371 56"/>
            </g>
          </svg>
          <svg class="slot-light" viewBox="0 0 180 112" aria-hidden="true">
            <path d="M43 26Q43 15 54 15H90Q101 15 101 26V77Q101 89 90 89H54Q43 89 43 77Z
                     M51 28Q51 15 64 15H80Q93 15 93 28V76Q93 89 80 89H64Q51 89 51 76Z" fill-rule="evenodd" fill="#ffbf52"/>
            <path d="M47 64V28M97 75V34" stroke="#fff0a7" stroke-width="5"/>
            <path d="M144 32L129 50L144 68M164 32L149 50L164 68" fill="none" stroke="#ffcf70" stroke-width="8"/>
          </svg>
          <strong>동전 넣기</strong>
          <svg id="token" viewBox="0 0 82 82" hidden aria-hidden="true">
            <circle cx="41" cy="43" r="36" fill="#a75932"/>
            <circle cx="41" cy="39" r="36" fill="#ffcd65"/>
            <circle cx="41" cy="39" r="28" fill="#e89942" stroke="#ad5a31" stroke-width="3"/>
            <path d="M14 31Q22 10 43 10" fill="none" stroke="#fff3bd"/>
            <path d="M41 20L47 32L61 34L51 44L53 57L41 51L29 57L31 44L21 34L35 32Z" fill="#ffe497" stroke="#ab562e" stroke-width="2.5"/>
          </svg>
        </button>
        <div id="choice" class="arc-picker ap-duel" role="dialog" aria-modal="true" aria-labelledby="title" hidden>
          <div class="ap-panel">
            <h2 id="title" class="ap-title" tabindex="-1">누구랑 플레이할까요?</h2>
            <div id="pair" class="ap-row" hidden>
              <div id="self" class="ap-self">
                <span class="ap-face"></span><b class="ap-name">나 (고정)</b><span class="ap-mode">직접 플레이</span>
              </div>
              <strong id="versus" class="ap-vs" aria-hidden="true">VS</strong>
              <div id="rival" class="ap-other">
                <span class="ap-face"></span><span id="name" class="ap-name"></span><span class="ap-mode"></span>
              </div>
              <button id="more" class="ap-more" aria-expanded="false" aria-controls="list" aria-label="상대 더보기" hidden>더보기</button>
            </div>
            <div id="list" class="ap-list" role="group" aria-label="다른 상대" hidden></div>
            <div id="change" role="status"></div>
            <p class="ap-notice">경기가 끝나면 승자와 점수를 제타 대화창에 보내요.</p>
            <div class="ap-actions">
              <button id="refund">동전 반환</button>
              <button id="fold" hidden>목록 접기</button>
              <button id="start" hidden disabled>경기 시작</button>
            </div>
          </div>
        </div>
      </div>
    </section>
  </main>`;
}
