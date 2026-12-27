/**
 * 인형뽑기 화면과 진행. 방(../index.js)이 mount를 불러 연다.
 * 화면 구조는 view.js, 집게와 인형의 물리는 machine.js, 천 그리기는 stuffing.js에 있다.
 * 이 파일은 플레이어 선택, 레버 입력, 결과 전송, 프레임 루프를 맡는다.
 */
import { particle, plainLine } from '../../shared.js';
import { renderFabric } from './stuffing.js';
import { CraneMachine, CABINET, COLUMNS, TOYS } from './machine.js';
import { view } from './view.js';

const ATTEMPTS_PER_COIN = 3;
/** 물리 한 단계의 길이(초). 화면 주사율과 관계없이 결과가 같도록 고정한다. */
const STEP = 1 / 120;
/** 진행 시간(초). result는 다음 시도까지의 간격이고 나머지는 자동 플레이가 보고, 옮기고, 내리는 시점이다. */
const TIMING = { result: 0.85, look: 0.35, aim: 1.15, drop: 2.4 };
/** 기계 좌표를 화면 비율(%)로 바꾼다. */
const xPct = (x) => (100 * x) / CABINET.width;
const yPct = (y) => (100 * y) / CABINET.height;
// 바닥보다 조금 아래를 기준으로 잡아, 바닥에 놓인 인형의 그림자도 살짝 비치게 한다.
const SHADOW_FADE_Y = CABINET.floor + 10;

/**
 * 제타 대화창에 보낼 결과 한 줄을 만든다.
 * won은 이번 시도에서 뽑은 인형, contact는 집게가 건드린 인형, slipped는 들었다가 놓쳤는지다.
 */
function resultText({ isMe, name, won, slipped, contact }) {
  // 다른 게임과 달리 이름 안의 연속 공백도 하나로 줄인다.
  const playerName = plainLine(name).replace(/\s+/g, ' ').trim();
  const who = isMe ? '나는' : playerName + particle(playerName, '(은)는');
  let result;
  if (won.length) result = describePrizes(won) + ' 뽑았다.';
  else if (slipped && contact) result = TOYS[contact.id].name + ' 인형을 놓쳤다.';
  else if (contact) result = TOYS[contact.id].name + ' 인형을 뽑지 못했다.';
  else result = '인형을 뽑지 못했다.';
  return '*' + who + ' 인형뽑기에서 ' + result + '*';
}

/** 뽑은 인형을 종류별로 묶어 조사까지 붙인다. 예: '토끼 인형 두 개와 곰 인형을' */
function describePrizes(won) {
  const counts = new Map();
  for (const { id } of won) counts.set(id, (counts.get(id) || 0) + 1);
  const items = Array.from(counts, ([id, count]) => {
    const label = TOYS[id].name + ' 인형';
    return count === 1 ? label : label + ' ' + (['', '', '두', '세', '네'][count] || count) + ' 개';
  });
  // 문구는 '인형' 또는 '개'로만 끝나므로 조사도 두 가지면 된다.
  const last = items.pop();
  const prefix = items.length
    ? items.join(', ') + (items.at(-1).endsWith('개') ? '와 ' : '과 ')
    : '';
  return prefix + last + (last.endsWith('개') ? '를' : '을');
}

/** 화면에 보일 그림을 미리 푼다. 방이 이 작업을 기다린 뒤 게임을 보여 준다. */
export function prepare(host) {
  return Promise.all([...host.shadowRoot.querySelectorAll('.art')].map((image) => image.decode()));
}

/** 게임을 host 안에 만들고 정리 함수를 돌려준다. ctx의 계약은 ../index.js 맨 위에 있다. */
export function mount(root, ctx) {
  const { signal } = ctx;
  const panel = root.attachShadow({ mode: 'open' });
  const sheet = document.createElement('link');
  sheet.rel = 'stylesheet';
  sheet.href = new URL('./style.css', import.meta.url);
  panel.innerHTML = view;
  panel.prepend(sheet);

  /** 게임 화면 안에서 요소 하나를 찾는다. */
  const $ = (selector) => panel.querySelector(selector);
  const stage = $('#stage');
  const rig = $('#rig');
  const guide = $('#guide');
  const clawHead = $('#claw');
  const fingers = Array.from(clawHead.querySelectorAll('.left'));
  // 레버의 DOM id는 hint다. 화면 테스트가 이 id를 쓰고 있어 이름을 바꾸지 않았다.
  const lever = $('#hint');
  const dropButton = $('#drop');
  const coinSlot = $('#insertCoin');
  const coinToken = $('#token');
  const choices = $('#choices');
  const manualEntry = $('#manual');
  const otherPlayers = $('#otherPlayers');
  // 설정, 전송 실패, 게임 종료 창이 함께 쓰는 덮개.
  const veil = $('#veil');

  // ── 상태 ──
  // 진행: coin → inserting → choose → aim(직접) 또는 partner(자동) → cycle → sending → result.
  // result 다음에는 aim/partner로 돌아가고, 세 번을 마치면 end가 된다. '한 판 더'는 coin부터다.
  // 전송 실패: sending → 'not-sent'(다시 전송하면 sending) 또는 'unknown'(계속하면 result).
  let mode = 'coin';
  let elapsed = 0; // 현재 mode에서 지난 시간(초)
  let usedAttempts = 0;
  let level = 'easy';
  let prizes = [];
  let prizesBeforeDrop = 0; // 이번 시도에서 새로 뽑은 인형을 가려내는 기준
  let autoPlan = null; // 자동 플레이가 정한 목표
  let inProgress = false; // 나갈 때 확인창이 필요한지

  // 플레이어
  const me = { name: '나', avatar: new URL('../assets/player.svg', import.meta.url).href };
  let actor = null;
  let shownActor;
  let characters = [];
  let characterIndex = 0;
  let rosterRequest = 0; // 늦게 도착한 이전 조회 결과를 버리기 위한 번호

  // 전송
  let pendingText = '';
  let deliveryTitle = '';
  let hasUnknownDelivery = false;

  // 입력
  let drag = null;
  let heldSpeed = 0; // 레버를 기울인 방향과 세기(-1~1)
  let aimState = null;
  let pickerTouch;
  let focusBeforeModal;

  // 프레임과 소리
  let frameId = null;
  let previousFrameAt;
  let unspentTime = 0;
  let muted = false;

  const machine = new CraneMachine(award, play);
  const toyViews = new WeakMap(); // 같은 종류가 여러 개 있어 종류 번호가 아닌 인형 객체로 찾는다.

  // ── 소리 ──
  const sounds = {};
  sounds.coin = new Audio(new URL('../assets/coin.ogg', import.meta.url));
  sounds.coin.volume = 0.085;
  for (const [id, volume] of [
    ['button', 0.085],
    ['land', 0.29],
    ['prize', 0.046],
  ]) {
    const audio = new Audio(new URL('../assets/audio/' + id + '.ogg', import.meta.url));
    audio.volume = volume;
    sounds[id] = audio;
  }

  /** 효과음을 처음부터 재생한다. 브라우저가 재생을 막아도 게임은 계속한다. */
  function play(id) {
    if (muted) return;
    const audio = sounds[id];
    audio.currentTime = 0;
    audio.play().catch(() => {});
  }

  $('#mute').onclick = (e) => {
    muted = !muted;
    e.currentTarget.setAttribute('aria-pressed', muted);
    if (muted) Object.values(sounds).forEach((audio) => audio.pause());
    else play('button');
  };

  // ── 플레이어 선택 ──
  /** 내 사진을 받아 오면 이미 그려진 기본 그림까지 바꾼다. */
  async function loadSelfAvatar() {
    try {
      const url = await ctx.getSelfAvatar?.();
      if (!url || signal.aborted) return;
      const image = new Image();
      image.referrerPolicy = 'no-referrer';
      image.src = url;
      // 깨진 사진으로 바뀌지 않도록 끝까지 열린 것을 확인한 뒤 쓴다.
      await image.decode();
      if (signal.aborted) return;
      me.avatar = url;
      for (const node of panel.querySelectorAll('.face.selfPhoto'))
        node.replaceWith(renderFace(me));
    } catch {
      /* 사진을 못 받으면 기본 그림을 그대로 쓴다. */
    }
  }

  /** 얼굴 요소를 만든다. 사진이 열릴 때까지는 사람 모양 그림을 보여 준다. */
  function renderFace(person) {
    const node = document.createElement('span');
    node.className = person === me ? 'face selfPhoto' : 'face';
    node.setAttribute('aria-hidden', 'true');
    node.innerHTML =
      '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M3 22a9 9 0 0 1 18 0"/></svg>';
    if (person.avatar) {
      const image = new Image();
      image.alt = '';
      image.referrerPolicy = 'no-referrer';
      image.onload = () => {
        if (!signal.aborted) node.replaceChildren(image);
      };
      image.src = person.avatar;
    }
    return node;
  }

  /** 선택창의 플레이어 버튼을 만든다. nameInput이 있으면 직접 입력한 이름을 쓰는 버튼이다. */
  function createPlayerButton(person, nameInput) {
    const button = document.createElement('button');
    button.className = person === me ? 'self ap-self' : 'character ap-other';
    button.title = person.name;
    const label = document.createElement('b');
    label.textContent = person.name;
    label.className = 'ap-name';
    const photo = renderFace(person);
    photo.classList.add('ap-face');
    const caption = document.createElement('span');
    caption.className = 'ap-mode';
    caption.textContent =
      (person === me ? '직접 플레이' : '자동 플레이') + ' · ' + ATTEMPTS_PER_COIN + '회';
    button.append(photo, label, caption);
    button.onclick = () => choosePlayer(button, person, nameInput);
    return button;
  }

  /** 누른 플레이어로 첫 시도를 시작한다. 상대라면 지금 대화방에 있는지 다시 확인한다. */
  async function choosePlayer(button, person, nameInput) {
    if (
      mode !== 'choose' ||
      !veil.hidden ||
      choices.inert ||
      !choices.contains(button) ||
      ctx.paused()
    )
      return;
    if (nameInput && !nameInput.value.trim()) {
      nameInput.focus();
      return;
    }
    let selected = me;
    if (person !== me) {
      // 선택창을 띄워 둔 사이 대화방이 바뀔 수 있어 목록을 새로 받는다.
      const request = ++rosterRequest;
      choices.inert = true;
      let latest;
      try {
        latest = await fetchCharacters();
      } catch {
        return;
      } finally {
        if (request === rosterRequest) {
          choices.inert = false;
          if (!panel.activeElement && !ctx.paused()) button.focus({ preventScroll: true });
        }
      }
      // 기다리는 동안 창이 닫히거나 목록이 바뀌었으면 이 선택은 버린다.
      if (
        ctx.paused() ||
        !veil.hidden ||
        mode !== 'choose' ||
        !choices.contains(button) ||
        (nameInput && !nameInput.value.trim())
      )
        return;
      selected = nameInput
        ? !latest.length && { name: nameInput.value.trim() }
        : latest.find((c) => (person.id ? c.id === person.id : c.name === person.name));
      if (!selected) {
        renderRoster(latest);
        choices.querySelector('.self').focus({ preventScroll: true });
        return;
      }
    }
    actor = selected;
    play('button');
    beginAttempt();
  }

  /** 첫 상대만 보이는 화면과 다른 상대 전체 목록을 오간다. */
  function toggleOtherPlayers(open) {
    choices.hidden = $('#refund').hidden = open;
    otherPlayers.hidden = $('#fold').hidden = !open;
    $('#playerTitle').textContent = open ? '다른 상대 고르기' : '누가 플레이할까요?';
    otherPlayers.replaceChildren();
    if (!open) return;
    characters.forEach((person, index) => {
      if (index === characterIndex) return;
      const button = document.createElement('button');
      const label = document.createElement('b');
      const photo = renderFace(person);
      photo.classList.add('ap-face');
      label.className = 'ap-name';
      label.textContent = button.title = person.name;
      button.append(photo, label);
      button.onclick = () => {
        if (mode !== 'choose' || ctx.paused() || !otherPlayers.contains(button)) return;
        characterIndex = index;
        showChoices();
        choices.querySelector('.character').focus();
      };
      otherPlayers.append(button);
    });
    otherPlayers.scrollTop = 0;
    otherPlayers.firstElementChild?.focus({ preventScroll: true });
  }

  $('#fold').onclick = () => {
    toggleOtherPlayers(false);
    choices.querySelector('.more')?.focus();
  };

  /** 나, 현재 상대, 더보기 버튼을 그린다. */
  function showChoices() {
    toggleOtherPlayers(false);
    manualEntry.hidden = true;
    manualEntry.replaceChildren();
    // 목록을 기다리는 동안 '나' 버튼의 초점이 풀리지 않게 그 버튼은 다시 만들지 않는다.
    if (!choices.firstElementChild) choices.append(createPlayerButton(me));
    while (choices.childElementCount > 1) choices.lastElementChild.remove();
    if (characters.length) choices.append(createPlayerButton(characters[characterIndex]));
    if (characters.length > 1) {
      const more = document.createElement('button');
      more.className = 'more ap-more';
      more.textContent = '더보기';
      more.setAttribute('aria-label', '다른 상대 더보기');
      more.setAttribute('aria-controls', 'otherPlayers');
      more.onclick = () => toggleOtherPlayers(true);
      choices.append(more);
    }
  }

  /** 대화방의 상대 목록을 받는다. 이름이 비어 있는 상대는 뺀다. */
  async function fetchCharacters() {
    return (await ctx.getCharacters()).filter((c) => c.name?.trim());
  }

  /** 선택창을 열 때 상대 목록을 새로 조회한다. 실패하면 다시 조회 버튼을 둔다. */
  async function refreshPicker() {
    const request = ++rosterRequest;
    choices.inert = false;
    characters = [];
    characterIndex = 0;
    showChoices();
    let list;
    try {
      list = await fetchCharacters();
    } catch {
      if (signal.aborted || request !== rosterRequest || mode !== 'choose') return;
      const retry = document.createElement('button');
      retry.className = 'ap-other';
      retry.textContent = '상대 다시 조회';
      retry.onclick = () => {
        choices.querySelector('.self').focus({ preventScroll: true });
        refreshPicker();
      };
      choices.append(retry);
      return;
    }
    if (signal.aborted || request !== rosterRequest || mode !== 'choose') return;
    renderRoster(list);
  }

  /** 조회한 목록을 그린다. 상대가 한 명도 없으면 이름을 직접 입력하게 한다. */
  function renderRoster(list) {
    characters = list;
    characterIndex = 0;
    showChoices();
    if (characters.length) return;
    const input = document.createElement('input');
    input.id = 'guestName';
    input.placeholder = '상대 이름';
    input.setAttribute('aria-label', input.placeholder);
    input.autocomplete = 'off';
    input.maxLength = 32;
    const guest = createPlayerButton({ name: '상대 이름 입력' }, input);
    guest.setAttribute('aria-label', '입력한 상대 선택');
    input.onkeydown = (e) => {
      // 한글을 조합하는 중의 Enter는 글자 확정이므로 선택으로 보지 않는다.
      if (e.key === 'Enter' && !e.isComposing && !e.repeat) {
        e.preventDefault();
        guest.click();
      }
    };
    manualEntry.hidden = false;
    manualEntry.append(input);
    choices.append(guest);
  }

  // ── 진행 ──
  /** 나갈 때 확인창이 필요한지 방에 알린다. 값이 바뀔 때만 보낸다. */
  function setInProgress(value) {
    if (inProgress === value) return;
    inProgress = value;
    ctx.setInProgress(value);
  }

  /** 동전 넣기 전 상태로 되돌리고, 기계에 인형을 새로 채워 화면 요소를 만든다. */
  function reset() {
    hasUnknownDelivery = false;
    mode = 'coin';
    actor = null;
    characterIndex = 0;
    usedAttempts = 0;
    elapsed = 0;
    prizes = [];
    coinToken.removeAttribute('transform');
    choices.replaceChildren();
    clearInput();
    machine.reset();
    $('#toys').replaceChildren();
    for (const toy of machine.toys) toyViews.set(toy, createToyView(toy));
    updateControls();
    draw();
  }

  coinSlot.onclick = () => {
    if (mode !== 'coin' || ctx.paused() || !veil.hidden) return;
    mode = 'inserting';
    elapsed = 0;
    updateControls();
    play('coin');
    startFrames();
  };

  $('#refund').onclick = () => {
    if (mode !== 'choose' || ctx.paused()) return;
    // 진행 중인 상대 조회가 늦게 끝나도 선택창이 다시 그려지지 않게 한다.
    rosterRequest++;
    mode = 'coin';
    elapsed = 0;
    choices.replaceChildren();
    coinToken.removeAttribute('transform');
    updateControls();
    coinSlot.focus();
  };

  /** 다음 시도를 연다. 나는 직접 조준하고 상대는 자동으로 조준한다. */
  function beginAttempt() {
    mode = actor === me ? 'aim' : 'partner';
    elapsed = 0;
    autoPlan = null;
    updateControls();
    draw(false);
    // 선택창 버튼에 초점이 남으면 스페이스바가 집게 대신 그 버튼을 누른다.
    stage.focus();
    startFrames();
  }

  /** 집게를 내린다. 버튼, 스페이스바, 자동 플레이가 모두 이 함수를 쓴다. */
  function dropClaw(event) {
    if (!['aim', 'partner'].includes(mode) || !veil.hidden || ctx.paused()) return;
    // 화면이 늦게 그려져도 누른 순간의 집게 위치에서 내리도록 그 시각까지 먼저 진행한다.
    if (mode === 'aim') advanceAim(event.timeStamp);
    usedAttempts++;
    setInProgress(true);
    clearInput();
    mode = 'cycle';
    prizesBeforeDrop = prizes.length;
    machine.start(level);
    play('button');
    updateControls();
    startFrames();
  }

  /** 배출구로 떨어진 인형을 획득으로 기록한다. machine.js가 부른다. */
  function award(toy) {
    const toyView = toyViews.get(toy);
    toyView.element.remove();
    toyView.shadow.remove();
    prizes.push({ id: toy.id, owner: actor });
    play('prize');
    showGlitter();
  }

  /** 게임 시간을 한 단계 진행한다. 조준(aim)만은 advanceAim이 따로 맡는다. */
  function advanceGame(dt) {
    if (mode === 'inserting') {
      insertCoin(dt);
      return;
    }
    if (mode === 'sending') return;
    const previousPhase = machine.phase;
    if (mode !== 'result') machine.tick(dt);
    // 집게가 제자리로 돌아온 순간에 한 번만 보낸다. 이때 결과가 확정된다.
    if (mode === 'cycle' && previousPhase !== machine.phase && machine.phase === 'idle') {
      finishDrop();
      return;
    }
    elapsed += dt;
    if (mode === 'result' && elapsed > TIMING.result) {
      if (usedAttempts === ATTEMPTS_PER_COIN) {
        mode = 'end';
        updateControls();
        openModal('end');
      } else beginAttempt();
      return;
    }
    if (mode === 'partner') playAutomatically();
  }

  /** 동전이 들어가는 0.52초를 그리고, 끝나면 선택창을 연다. */
  function insertCoin(dt) {
    elapsed += dt;
    const t = Math.min(1, elapsed / 0.52);
    const ease = t * t * (3 - 2 * t);
    coinToken.setAttribute(
      'transform',
      'translate(' +
        (26 + 54 * ease) +
        ' 35) scale(' +
        (1 - 0.93 * ease) +
        ' 1) translate(-26 -35)',
    );
    if (t === 1) {
      mode = 'choose';
      elapsed = 0;
      refreshPicker();
      updateControls();
      choices.querySelector('.self').focus({ preventScroll: true });
    }
  }

  /** 상대 차례의 자동 조작. 잠시 살펴보고, 집게를 옮기고, 멈추면 내린다. */
  function playAutomatically() {
    if (elapsed > TIMING.look && !autoPlan) autoPlan = machine.planCpu(level);
    if (!autoPlan || elapsed <= TIMING.aim) return;
    machine.aimAt(autoPlan.x);
    if (elapsed > TIMING.drop && Math.abs(machine.target - machine.x) < 2) dropClaw();
  }

  // ── 화면 그리기 ──
  /** 요소를 화면 비율(%) 위치에 놓는다. */
  function placeAt(node, x, y) {
    node.style.left = x + '%';
    node.style.top = y + '%';
  }

  /** 인형 그림 한 칸을 보여 주는 요소를 만든다. */
  function createPlush(id) {
    const span = document.createElement('span');
    span.className = 'plush';
    const column = ((id % COLUMNS) * 100) / (COLUMNS - 1);
    const row = Math.floor(id / COLUMNS) * 100;
    span.style.setProperty('--sprite', column + '% ' + row + '%');
    return span;
  }

  /** 인형 하나의 그림, 천 캔버스, 그림자를 만들어 기계 안에 넣는다. */
  function createToyView(toy) {
    const element = document.createElement('div');
    element.className = 'toy';
    element.style.width = xPct(toy.size) + '%';
    const canvas = document.createElement('canvas');
    canvas.hidden = true;
    canvas.width = canvas.height = 280;
    element.append(createPlush(toy.id), canvas);
    const shadow = document.createElement('div');
    shadow.className = 'shadow';
    shadow.style.width = xPct(toy.size / 1.75) + '%';
    // 그림자는 모든 인형보다 뒤에 있어야 하므로 맨 앞에 끼운다.
    $('#toys').prepend(shadow);
    $('#toys').append(element);
    return { element, canvas, shadow };
  }

  const fabricImage = new Image();
  fabricImage.src = new URL('./assets/plush.png', import.meta.url);
  fabricImage.onload = () => {
    if (!signal.aborted) draw();
  };
  const spritePixels = []; // 인형 종류별 원본 픽셀. 한 번만 읽어 다시 쓴다.
  const fabricScratch = {};

  /** 천이 눈에 띄게 변했을 때만 인형을 다시 그린다. 픽셀 계산이 무거워 매번 그리지 않는다. */
  function drawFabric(toy) {
    if (!fabricImage.naturalWidth) return;
    const toyView = toyViews.get(toy);
    const { canvas } = toyView;
    const size = canvas.width;
    const { x, y } = toy.cloth;
    const { drawnX, drawnY } = toyView;
    const changed =
      !drawnX ||
      x.some(
        (value, i) => Math.abs(value - drawnX[i]) > 0.002 || Math.abs(y[i] - drawnY[i]) > 0.002,
      );
    if (!changed) return;
    (toyView.drawnX ??= new Float32Array(x.length)).set(x);
    (toyView.drawnY ??= new Float32Array(y.length)).set(y);
    if (!spritePixels[toy.id]) {
      const context = canvas.getContext('2d');
      const cell = fabricImage.naturalWidth / COLUMNS;
      const cellX = (toy.id % COLUMNS) * cell;
      const cellY = Math.floor(toy.id / COLUMNS) * cell;
      context.drawImage(fabricImage, cellX, cellY, cell, cell, 0, 0, size, size);
      spritePixels[toy.id] = new Uint32Array(context.getImageData(0, 0, size, size).data.buffer);
    }
    renderFabric(canvas, spritePixels[toy.id], toy.cloth, TOYS[toy.id].glasses, fabricScratch);
    toyView.element.firstChild.hidden = true;
    canvas.hidden = false;
  }

  /** 인형이 떨어진 배출구 위에 별 12개를 퍼뜨린다. */
  function showGlitter() {
    for (let i = 0; i < 12; i++) {
      const star = document.createElement('span');
      star.className = 'glow';
      star.textContent = '✦';
      placeAt(star, 12, 66);
      stage.append(star);
      const angle = (i * Math.PI) / 6;
      star.animate(
        [
          { opacity: 1, scale: 0.4 },
          { scale: 1, offset: 0.37 },
          {
            opacity: 0,
            scale: 0,
            transform: 'translate(' + Math.cos(angle) * 10 + 'cqw,' + Math.sin(angle) * 9 + 'cqw)',
          },
        ],
        { duration: 650, delay: i * 18, fill: 'both' },
      ).onfinish = () => star.remove();
    }
  }

  /** 현재 mode에 맞춰 버튼 잠금, 선택창, 남은 횟수, 레버 사진을 맞춘다. */
  function updateControls() {
    const choosing = mode === 'choose';
    const unpaid = mode === 'coin' || mode === 'inserting';
    const busy = !choosing && mode !== 'aim' && mode !== 'coin';
    coinSlot.disabled = mode !== 'coin';
    coinSlot.classList.toggle('paid', !unpaid);
    $('#players').hidden = !choosing;
    for (const el of [$('#deck'), $('#hud'), $('main header')]) el.inert = choosing;
    lever.classList.toggle('stick', mode === 'aim');
    if (mode !== 'partner' && mode !== 'aim') lever.style.removeProperty('--tilt');
    stage.classList.toggle('busy', busy);
    choices.hidden = !choosing;
    for (const button of panel.querySelectorAll('#deck button,#settings')) button.disabled = busy;
    dropButton.disabled = mode !== 'aim';
    $('#coins b').textContent = unpaid ? 0 : ATTEMPTS_PER_COIN - usedAttempts;
    // 사진을 매번 새로 만들면 깜빡이므로 플레이어가 바뀔 때만 바꾼다.
    if (shownActor !== actor) {
      shownActor = actor;
      $('#badge').replaceChildren(...(actor ? [renderFace(actor)] : []));
    }
  }

  /** 집게와 인형을 그린다. 조준 중에는 더미가 그대로이므로 updatePile을 false로 넘긴다. */
  function draw(updatePile = true) {
    drawClaw();
    if (updatePile) for (const toy of machine.toys) drawToy(toy);
  }

  /** 집게, 줄, 조준선을 현재 물리 상태대로 그린다. */
  function drawClaw() {
    const { x, y, angle } = machine;
    if (mode === 'partner') {
      // 상대 차례에는 집게 속도에 맞춰 레버도 함께 기울인다.
      const tilt = Math.max(-1, Math.min(1, machine.vx / 250)) * 30;
      lever.style.setProperty('--tilt', tilt + 'deg');
    }
    placeAt(rig, xPct(x), yPct(y));
    // 감아올린 줄은 천장 레일 위로 보이지 않게 자른다.
    const railTop = xPct(CABINET.motorY - y) + 'cqw';
    $('#motor').style.top = railTop;
    rig.style.clipPath = 'inset(' + railTop + ' -20cqw -80cqw)';
    $('#rope').style.height = Math.max(0, xPct(y - CABINET.motorY) + 0.55) + 'cqw';
    clawHead.style.rotate = machine.roll + 'rad';
    for (const [i, finger] of fingers.entries()) {
      finger.style.setProperty('--angle', (machine.arms[i]?.angle ?? angle) + 'deg');
    }
    rig.classList.toggle('aligned', mode === 'aim' || machine.grip != null);
    guide.hidden = mode !== 'aim';
    if (!guide.hidden) {
      placeAt(guide, xPct(x), yPct(y + 110));
      guide.style.height = yPct(Math.max(0, machine.surfaceAt(x) - y - 120)) + '%';
    }
  }

  /** 인형 하나의 모양, 앞뒤 순서, 위치, 그림자를 바뀐 것만 고쳐 그린다. */
  function drawToy(toy) {
    const toyView = toyViews.get(toy);
    const { position, angle } = toy.body;
    drawFabric(toy);
    // 잡힌 인형이 맨 앞, 집게에 가려지면 안 되는 인형이 그다음이다.
    const depth = machine.grip?.toy === toy ? '3' : machine.inFront(toy) ? '2' : '';
    if (toyView.depth !== depth) toyView.element.style.zIndex = toyView.depth = depth;
    if (toyView.angle !== angle) {
      toyView.angle = angle;
      toyView.element.style.transform =
        'translate(-50%,-50%) rotate(' + angle + 'rad) translateY(' + toy.offset + '%)';
    }
    if (toyView.x !== position.x || toyView.y !== position.y) {
      toyView.x = position.x;
      toyView.y = position.y;
      placeAt(toyView.element, xPct(position.x), yPct(position.y));
      placeAt(toyView.shadow, xPct(position.x), yPct(CABINET.floor));
      // 바닥에서 멀어질수록 그림자를 옅게 한다.
      const height = SHADOW_FADE_Y - position.y - toy.h / 2;
      toyView.shadow.style.opacity = Math.max(0, 1 - height / 80);
    }
  }

  // ── 결과 전송 ──
  /** 집게가 돌아와 결과가 확정되면 이번 시도의 문장을 만들어 보낸다. */
  function finishDrop() {
    pendingText = resultText({
      isMe: actor === me,
      name: actor.name,
      won: prizes.slice(prizesBeforeDrop),
      slipped: machine.slipped,
      contact: machine.contact,
    });
    sendResult();
  }

  /**
   * pendingText를 한 번 보내고 상대의 답변이 끝날 때까지 기다린다.
   * 확실히 안 보내졌을 때(not-sent)만 다시 전송할 수 있다. 확인이 안 되면(unknown)
   * 같은 문장이 두 번 갈 수 있어 다시 보내지 않고 사용자가 확인하고 넘어가게 한다.
   */
  async function sendResult() {
    mode = 'sending';
    dropButton.textContent = '전송·응답 대기';
    // 답변을 기다리는 동안 나가면 확인창이 뜨게 한다.
    setInProgress(true);
    try {
      await ctx.send(pendingText);
    } catch (error) {
      if (signal.aborted) return;
      mode = error?.delivery === 'not-sent' ? 'not-sent' : 'unknown';
      if (mode === 'unknown') hasUnknownDelivery = true;
      deliveryTitle = mode === 'not-sent' ? '결과 전송 실패' : '전송 확인 안 됨';
      // 안내창은 프레임 루프가 연다. 일시 정지 중에 실패해도 재개한 뒤에 보인다.
      startFrames();
      return;
    } finally {
      if (!signal.aborted) dropButton.textContent = '집게 내리기';
    }
    if (signal.aborted) return;
    deliveryTitle = '';
    finishAttempt();
  }

  /** 전송을 마친 시도를 끝낸다. 잠시 뒤 다음 시도나 종료창으로 넘어간다. */
  function finishAttempt() {
    pendingText = '';
    setInProgress(false);
    mode = 'result';
    elapsed = 0;
    startFrames();
  }

  // ── 창 ──
  /** 덮개 창을 연다. kind는 settings, delivery, end 가운데 하나다. */
  function openModal(kind) {
    clearInput();
    focusBeforeModal = panel.activeElement;
    veil.hidden = false;
    setBackgroundInert(true);
    const isSettings = kind === 'settings';
    const isEnd = kind === 'end';
    veil.classList.toggle('finished', isEnd);
    $('#receipt').hidden = !isEnd;
    if (isEnd) {
      $('#receipt').textContent = hasUnknownDelivery
        ? '전송 여부는 대화창에서 확인해 주세요.'
        : '결과를 제타 대화창에 보냈어요.';
      $('#ok').setAttribute('aria-describedby', 'copy receipt');
    } else $('#ok').removeAttribute('aria-describedby');
    if (isEnd) setInProgress(false);
    $('fieldset').hidden = !isSettings;
    $('#copy').hidden = isSettings;
    $('#ok').hidden = kind === 'delivery';
    $('#deliveryActions').hidden = kind !== 'delivery';
    $('#shelf').replaceChildren();
    if (kind === 'delivery') {
      showDeliveryProblem();
      return;
    }
    $('#title').textContent = isSettings ? '난이도 설정' : '게임 종료';
    if (isEnd) showPrizes();
    $('#copy').textContent = isSettings
      ? ''
      : prizes.length
        ? '인형 ' + prizes.length + '개를 뽑았어요!'
        : '아쉽게 놓쳤어요!';
    $('#ok').textContent = isEnd ? '한 판 더' : '닫기';
    $('#ok').focus();
  }

  /** 전송 실패 내용을 채운다. 안 보내졌으면 다시 전송, 확인이 안 되면 계속하기만 보여 준다. */
  function showDeliveryProblem() {
    const canRetry = mode === 'not-sent';
    $('#title').textContent = deliveryTitle;
    // 앞뒤의 지문 표시 *를 떼고 보여 준다.
    $('#copy').textContent =
      pendingText.slice(1, -1) +
      '\n' +
      (canRetry
        ? '대화창을 확인한 뒤 다시 전송해 주세요.'
        : '대화창에서 전송 여부를 확인해 주세요.');
    $('#retry').hidden = !canRetry;
    $('#continue').hidden = canRetry;
    $(canRetry ? '#retry' : '#continue').focus();
  }

  /** 종료창에 뽑은 인형을 늘어놓는다. */
  function showPrizes() {
    for (const { id, owner } of prizes) {
      const figure = document.createElement('figure');
      figure.append(createPlush(id), TOYS[id].name);
      figure.title = owner.name + ' · ' + TOYS[id].name;
      $('#shelf').append(figure);
    }
  }

  /** 창이 떠 있는 동안 뒤쪽 화면을 누르거나 초점을 옮기지 못하게 한다. */
  function setBackgroundInert(inert) {
    for (const el of [$('#deck'), $('#players'), $('#hud'), $('main header')]) el.inert = inert;
  }

  /** 창을 닫고 멈췄던 진행을 이어 간다. */
  function closeModal() {
    veil.hidden = true;
    setBackgroundInert(false);
    startFrames();
  }

  $('fieldset').onchange = (e) => (level = e.target.value);
  $('#retry').onclick = () => {
    if (mode !== 'not-sent' || ctx.paused() || veil.hidden) return;
    closeModal();
    sendResult();
  };
  $('#continue').onclick = () => {
    if (mode !== 'unknown' || ctx.paused() || veil.hidden) return;
    closeModal();
    finishAttempt();
  };
  $('#abandon').onclick = () => ctx.back();
  $('#ok').onclick = () => {
    if ($('#ok').hidden || veil.hidden) return;
    closeModal();
    if (mode === 'end') {
      reset();
      stage.focus();
    } else focusBeforeModal?.focus();
  };
  $('#settings').onclick = (e) => {
    stopAim(e);
    openModal('settings');
  };
  $('#back').onclick = (e) => {
    stopAim(e);
    ctx.back();
  };

  // ── 입력 ──
  // 조준은 화면을 그린 시각이 아니라 입력이 일어난 시각(timeStamp)으로 계산한다.
  // 화면 갱신이 늦거나 느린 기기에서도 레버를 놓은 바로 그 위치에 집게가 서야 하기 때문이다.
  // 이 규칙이 깨지면 손을 뗀 뒤에도 집게가 조금 더 밀려간다.

  /** 레버 입력이 바뀐 시각과 그때의 집게 상태를 기준점으로 남긴다. */
  function anchorAim(startedAt) {
    const { x, vx, target, time, angle } = machine;
    aimState = { startedAt, steps: 0, origin: { x, vx, target, time, angle } };
    startFrames();
  }

  /** 기준점부터 now까지 집게를 고정 간격으로 움직인다. */
  function advanceAim(now) {
    if (!aimState) return;
    const steps = Math.max(0, Math.floor(((now - aimState.startedAt) * 120) / 1000));
    // 프레임이 입력보다 앞서 나갔으면 기준점으로 되돌려 입력 시각까지만 다시 계산한다.
    if (steps < aimState.steps) {
      Object.assign(machine, aimState.origin);
      aimState.steps = 0;
    }
    while (aimState.steps < steps) {
      aimState.steps++;
      // 키보드는 짧게 누르면 한 칸만 가고, 0.16초 넘게 눌러야 계속 움직인다.
      if (heldSpeed && (drag || aimState.steps > 120 * 0.16)) machine.nudge(heldSpeed);
      machine.tick(STEP);
      // 집게가 더 움직일 수 없으면 남은 계산을 건너뛴다. 오래 멈췄다 돌아와도 느려지지 않는다.
      if (
        !machine.vx &&
        machine.x === machine.target &&
        (!heldSpeed || machine.clampToRail(machine.x + heldSpeed) === machine.x)
      ) {
        aimState.steps = steps;
        break;
      }
    }
  }

  /** 잡고 있던 레버와 키 입력을 모두 놓은 상태로 만든다. */
  function clearInput() {
    if (drag) {
      const { id } = drag;
      // releasePointerCapture가 부르는 이벤트에서 다시 들어오지 않도록 먼저 비운다.
      drag = null;
      lever.classList.remove('grabbed');
      if (lever.hasPointerCapture(id)) lever.releasePointerCapture(id);
    }
    aimState = null;
    heldSpeed = 0;
    lever.classList.remove('keyTilt');
    lever.style.removeProperty('--tilt');
  }

  /** 입력이 끝난 시각의 위치에 집게를 바로 세운다. */
  function stopAim(e) {
    if (mode !== 'aim' || !aimState) return;
    advanceAim(e.timeStamp);
    clearInput();
    machine.stop();
    draw(false);
  }

  lever.onpointerdown = (e) => {
    if (e.button || !e.isPrimary || drag || mode !== 'aim' || ctx.paused() || !veil.hidden) return;
    stopAim(e);
    stage.focus({ preventScroll: true });
    lever.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, startX: e.clientX, travel: lever.clientWidth * 0.26 };
    lever.classList.add('grabbed');
    anchorAim(e.timeStamp);
  };
  lever.onpointermove = (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    // 한 프레임에 합쳐진 움직임도 하나씩 처리해야 빠른 조작이 정확하다.
    const samples = e.getCoalescedEvents();
    for (const sample of samples.length ? samples : [e]) {
      const amount = Math.max(-1, Math.min(1, (sample.clientX - drag.startX) / drag.travel));
      lever.style.setProperty('--tilt', amount * 30 + 'deg');
      // 속도를 몇 단계로 나눠, 조금 기울였을 때 손떨림에 속도가 흔들리지 않게 한다.
      const distance = Math.abs(amount);
      const speed =
        Math.sign(amount) *
        (distance < 0.12 ? 0 : distance < 0.46 ? 0.16 : distance < 0.76 ? 0.55 : 1);
      if (speed === heldSpeed) continue;
      // 속도 단계가 바뀐 시각까지 이전 속도로 움직인 뒤 그 자리에서 다시 시작한다.
      advanceAim(sample.timeStamp);
      machine.stop();
      heldSpeed = speed;
      anchorAim(sample.timeStamp);
      draw(false);
    }
  };
  lever.onpointerup =
    lever.onpointercancel =
    lever.onlostpointercapture =
      (e) => {
        if (drag?.id === e.pointerId) stopAim(e);
      };

  /** 방향키를 눌렀을 때. 한 번 누를 때마다 한 칸씩 목표를 더한다. */
  function pressArrow(direction, e) {
    if (drag || mode !== 'aim' || !veil.hidden || ctx.paused()) return;
    advanceAim(e.timeStamp);
    clearInput();
    heldSpeed = direction;
    lever.classList.add('keyTilt');
    lever.style.setProperty('--tilt', direction * 30 + 'deg');
    // 집게가 아직 가는 중이어도 빠르게 누른 횟수만큼 움직이도록 현재 위치가 아닌 목표에 더한다.
    machine.aimAt(machine.target + direction * 12);
    anchorAim(e.timeStamp);
    play('button');
  }

  /** 방향키를 뗐을 때. 이미 정해진 목표까지는 마저 간다. */
  function releaseArrow(e, direction) {
    if (drag) return;
    if (heldSpeed !== direction) return;
    advanceAim(e.timeStamp);
    clearInput();
    anchorAim(e.timeStamp);
    draw(false);
  }

  window.addEventListener('blur', stopAim, { signal });
  dropButton.onclick = dropClaw;

  panel.addEventListener(
    'touchstart',
    (e) => {
      pickerTouch = mode === 'choose' && e.touches.length === 1 ? e.touches[0] : null;
    },
    { passive: true, signal },
  );
  panel.addEventListener(
    'touchmove',
    (e) => {
      if (!pickerTouch) return;
      const point = e.touches[0];
      // 선택창에서 목록을 밀어 넘긴 것은 누른 것으로 보지 않는다.
      if (
        !point ||
        Math.hypot(point.clientX - pickerTouch.clientX, point.clientY - pickerTouch.clientY) > 10
      )
        pickerTouch = null;
    },
    { passive: true, signal },
  );
  // 확장 패널(iframe)에서는 터치 뒤 브라우저가 만드는 클릭의 좌표가 어긋날 수 있다.
  // 그 클릭을 막고, 손가락을 뗀 곳이 처음 누른 버튼 위일 때만 직접 누른다.
  panel.addEventListener(
    'touchend',
    (e) => {
      if (e.defaultPrevented || !e.cancelable) return;
      e.preventDefault();
      if (mode === 'choose' && !pickerTouch) return;
      pickerTouch = null;
      const target = e.target.closest('button,input,label');
      if (target?.id === 'guestName') {
        target.focus();
        return;
      }
      if (!target || target.disabled || e.touches.length || e.changedTouches.length !== 1) return;
      const { clientX, clientY } = e.changedTouches[0];
      if (!target.contains(panel.elementFromPoint(clientX, clientY))) return;
      // 집게 내리기는 손을 뗀 시각이 필요해 click 대신 이 이벤트를 바로 넘긴다.
      if (target === dropButton) dropClaw(e);
      else target.click();
    },
    { passive: false, signal },
  );

  /** 선택창이 열린 동안의 키 입력. Esc로 한 단계 닫고, Tab은 창 안에서만 돈다. */
  function handlePickerKey(e) {
    if (e.key === 'Escape' && !e.repeat) {
      e.preventDefault();
      $(otherPlayers.hidden ? '#refund' : '#fold').click();
    }
    if (e.key === 'Tab') {
      const controls = [...$('#players').querySelectorAll('button:enabled,input')].filter(
        (el) => !el.closest('[inert],[hidden]'),
      );
      const index = controls.indexOf(panel.activeElement);
      e.preventDefault();
      const next =
        index < 0
          ? e.shiftKey
            ? controls.length - 1
            : 0
          : (index + (e.shiftKey ? -1 : 1) + controls.length) % controls.length;
      controls[next]?.focus();
    }
  }

  document.addEventListener(
    'keydown',
    (e) => {
      if (mode === 'choose' && !e.isComposing) {
        handlePickerKey(e);
        return;
      }
      if (
        e.composedPath()[0]?.id === 'guestName' ||
        e.isComposing ||
        e.repeat ||
        e.ctrlKey ||
        e.altKey ||
        e.metaKey
      )
        return;
      if (e.key === 'Escape') {
        // 전송 실패창은 Esc로 닫지 않는다. 결과를 처리하거나 나가야 한다.
        if (mode === 'not-sent' || mode === 'unknown') ctx.back();
        else if (!veil.hidden) $('#ok').click();
        else $('#back').click();
        return;
      }
      if (!veil.hidden || mode !== 'aim') return;
      if (['ArrowRight', 'ArrowLeft'].includes(e.key)) {
        e.preventDefault();
        stage.focus();
        pressArrow(e.key === 'ArrowRight' ? 1 : -1, e);
      }
      // 버튼에 초점이 있으면 스페이스바는 그 버튼을 누르는 키다.
      if (e.code === 'Space' && !panel.activeElement?.closest('button')) {
        e.preventDefault();
        dropClaw(e);
      }
    },
    { signal },
  );
  document.addEventListener(
    'keyup',
    (e) => {
      if (e.composedPath()[0]?.id === 'guestName') return;
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft')
        releaseArrow(e, e.key === 'ArrowRight' ? 1 : -1);
    },
    { signal },
  );

  // ── 프레임 루프 ──
  /** 화면을 계속 갱신해야 하는지 판단한다. 기다리는 동안에는 루프를 멈춰 전력을 아낀다. */
  function needsFrame() {
    if (ctx.paused() || !veil.hidden) return false;
    if (['coin', 'choose', 'sending', 'end'].includes(mode)) return false;
    if (mode !== 'aim') return true;
    // 조준 중에는 집게가 실제로 움직일 때만 그린다.
    return (
      aimState &&
      (machine.vx ||
        machine.x !== machine.target ||
        (heldSpeed && machine.clampToRail(machine.x + heldSpeed) !== machine.x))
    );
  }

  /** 필요할 때만 루프를 시작한다. 이미 돌고 있으면 그대로 두므로 상태를 바꾼 곳마다 불러도 된다. */
  function startFrames() {
    if (frameId !== null || !needsFrame()) return;
    previousFrameAt = performance.now();
    frameId = requestAnimationFrame(frame);
  }

  /** 루프를 멈추고 아직 쓰지 않은 시간을 버린다. */
  function stopFrames() {
    if (frameId !== null) cancelAnimationFrame(frameId);
    frameId = null;
    unspentTime = 0;
  }

  /** 지난 시간만큼 고정 단계로 나눠 진행하고 화면을 그린다. */
  function frame(now) {
    if (!needsFrame()) {
      stopFrames();
      return;
    }
    // 잠깐 멈췄다 돌아와도 게임이 한꺼번에 건너뛰지 않게 한 프레임을 0.08초로 제한한다.
    unspentTime += Math.max(0, Math.min(0.08, (now - previousFrameAt) / 1000));
    previousFrameAt = now;
    if (mode === 'not-sent' || mode === 'unknown') {
      unspentTime = 0;
      openModal('delivery');
    } else if (mode === 'aim') {
      unspentTime = 0;
      advanceAim(now);
      draw(false);
    } else if (unspentTime >= STEP) {
      const modeBefore = mode;
      const isWaiting = modeBefore === 'inserting' || modeBefore === 'result';
      while (unspentTime >= STEP) {
        advanceGame(STEP);
        unspentTime -= STEP;
        // 동전 넣기나 결과 표시가 끝났으면 남은 시간을 다음 상태에 쓰지 않는다.
        if (isWaiting && mode !== modeBefore) break;
      }
      if (!isWaiting) draw(modeBefore === 'cycle' || mode === 'cycle');
    }
    if (needsFrame()) frameId = requestAnimationFrame(frame);
    else stopFrames();
  }

  // ── 시작과 정리 ──
  ctx.tutorial?.('claw', $('main header'));
  $('#chatNotice').textContent = '집게가 돌아올 때마다 결과를 제타 대화창에 보내요.';
  stage.style.setProperty('--pit-ratio', CABINET.clipY / CABINET.height);
  loadSelfAvatar();
  reset();
  stage.focus();
  // 도움말, 확인창, 화면 숨김으로 멈출 때는 누르고 있던 레버부터 놓는다.
  ctx.onPauseChange((paused) => {
    if (paused) {
      stopAim({ timeStamp: performance.now() });
      stopFrames();
    } else startFrames();
  });
  return () => {
    stopFrames();
    Object.values(sounds).forEach((audio) => audio.pause());
  };
}
