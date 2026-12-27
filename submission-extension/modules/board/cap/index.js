// 병뚜껑 꼬리치기. 번갈아 꼬리를 튕기다가 끊은 사람이 진다.
//
// 파일 역할
//   index.js        한 판의 진행: 차례, 힘 게이지, 시간, 결과 전송
//   participants.js 참가자 고르기 창, 프로필 표시, 아래쪽 버튼
//   tail.js         꼬리의 물리와 찢어짐(난도)
//   paint.js, art/foil.js  탁자와 꼬리 그리기
//   sound.js        효과음
//
// 한 판의 흐름(phase)
//   setup   참가자를 고르는 중
//   human   내 차례. 게이지가 왕복하며 누르기를 기다린다.
//   cpu     상대 차례. 같은 게이지가 정해진 순간에 저절로 멈춘다.
//   locked  게이지가 멈춘 채 잠깐 기다린다.
//   moving  타격 뒤 꼬리가 흔들리거나 날아간다. 안 끊어졌으면 다음 사람의 human/cpu로 간다.
//   sending 꼬리가 끊어져 결과를 보드 공통 전송(../delivery.js)에 맡긴 상태
//   sent    전송은 끝났지만 화면이 가려져 마무리를 미룬 상태
//   result  결과 화면. '한 판 더'나 '참가자 선택'으로 다시 시작한다.
import {createTail, world, rivet} from './tail.js';
import {paintTable, createStripRenderer} from './paint.js';
import {createSounds} from './sound.js';
import {createParticipants, participantsMarkup} from './participants.js';
import {particle, plainLine} from '../../shared.js';

// 시간은 모두 밀리초다.
const sweepTime = 900;     // 게이지가 약에서 강까지 가는 시간. 줄이면 맞추기 어려워진다.
const lockTime = 330;      // 멈춘 게이지를 보여 준 뒤 실제로 때리기까지의 시간
const contactTime = 40;    // 손가락이 닿은 채 멈춰 반짝임이 보이는 시간
const swingTime = 920;     // 타격부터 다음 차례까지의 시간
const breakTime = 1100;    // 꼬리가 끊어져 날아갈 때 결과가 나오기까지의 시간
const stepsPerSecond = 180; // 물리를 1초에 나눠 계산하는 최소 횟수. 줄이면 흔들림이 거칠어진다.

/** 이 폴더의 파일을 가리키는 주소. */
const asset = path => new URL(path, import.meta.url).href;

/**
 * 대화창에 보낼 결과 한 줄. 실제 전송과 재시도는 보드 공통 전송(../delivery.js)이 맡는다.
 * @param others 나를 뺀 참가자
 * @param loser 꼬리를 끊은 상대. 내가 끊었으면 null이다.
 */
function resultText(others, loser) {
  // 문장 전체를 감싸는 별표는 남겨야 하므로 이름만 다듬는다.
  const names = others.map(person => plainLine(person.name).trim());
  const together = names.join(', ')+particle(names.at(-1), '(와)과'); // 조사는 바로 앞의 마지막 이름에 맞춘다.
  const loserName = loser && plainLine(loser.name).trim();
  const actor = loser ? loserName+particle(loserName, '(이)가') : '내가';
  return `*${together} 번갈아 병뚜껑 꼬리를 튕기다 마지막에 ${actor} 치자 꼬리가 끊어져 ${actor} 졌다.*`;
}

/** 큰 제목이 넘치지 않도록 8자가 넘는 이름을 줄인다. */
function shortName(person) {
  const chars = Array.from(person.name);
  return chars.length>8 ? chars.slice(0,7).join('')+'…' : person.name;
}

/**
 * 게임을 root 안에 띄운다. 보드게임 목록(../index.js)이 부른다.
 * @param ctx 보드가 주는 기능 모음. 항목 설명은 ../index.js에 있다.
 * @returns 게임을 나갈 때 부르는 정리 함수
 */
export function mount(root, ctx) {
  const {signal} = ctx;
  const shadow = root.attachShadow({mode: 'open'});
  shadow.innerHTML = markup();
  const $ = selector => shadow.querySelector(selector);
  const board = $('article'), powerMeter = $('#power'), strikeButton = $('#strike');
  const assembly = $('#assembly');
  const helpButton = ctx.tutorial('cap', $('header'));
  const pivot = placeCap();

  let phase = 'setup';
  let tail = createTail();
  let players = [];          // 이번 판의 순서. 0번이 항상 나다.
  let turn = 0;              // 지금까지 넘어간 차례 수. 사람 수로 나눈 나머지가 지금 차례다.
  let power = 0;             // 게이지가 가리키는 힘 1~100
  let cpuStop = Infinity;    // 상대가 게이지를 멈출 시각(차례 시작부터의 시간)
  let myLossTitle = '패배!';

  // 게임 시계. elapsed는 현재 단계에서 흐른 시간이며 가려진 동안은 늘지 않는다.
  let animation, lastFrame = 0, elapsed = 0;
  let covered = ctx.covered(), confirming = false, paused = false;
  let drawStrip, renderPending = false;

  const sounds = createSounds($('#sound'));
  const participants = createParticipants({
    $, ctx, helpButton,
    isRoundOver: () => phase==='result',
    clearTable,
    startRound
  });
  const {me} = participants;

  /** 지금 차례인 사람의 순서(0이 나). */
  const currentIndex = () => turn%players.length;
  /** 지금 차례인 사람. */
  const currentPlayer = () => players[currentIndex()];

  /** 탁자 비율과 뚜껑 그림의 위치를 맞추고, 타격 때 뚜껑이 도는 중심을 돌려준다. */
  function placeCap() {
    // cap.svg는 폭 320이고, 가운데가 x=160, 꼬리가 붙은 자리가 (302,146)이다.
    const scale = .8;
    $('#stage').style.setProperty('--ratio', world.width/world.height);
    Object.assign($('#cap').style, {
      width: 320*scale/world.width*100+'%',
      left: (rivet.x-302*scale)/world.width*100+'%',
      top: (rivet.y-146*scale)/world.height*100+'%'
    });
    const center = {x: rivet.x-(302-160)*scale, y: rivet.y};
    assembly.style.transformOrigin = center.x/world.width*100+'% 50%';
    return center;
  }

  // ── 한 판의 진행 ─────────────────────────────────────────

  /** 고른 참가자로 새 판을 시작한다. participants가 목록을 다시 확인한 뒤 부른다. */
  function startRound() {
    players = [me, ...participants.chosen()];
    turn = 0;
    tail = createTail();
    // 이때부터 나가려고 하면 보드가 확인창을 띄운다.
    ctx.setInProgress(true);
    participants.hideButtons();
    powerMeter.hidden = false;
    board.classList.add('playing');
    render();
    beginTurn();
    startClock();
  }

  /** 지금 차례인 사람을 표시하고 게이지를 처음부터 움직인다. */
  function beginTurn() {
    const myTurn = currentPlayer()===me;
    phase = myTurn ? 'human' : 'cpu';
    participants.showSeats(players, currentIndex());
    showTitle(myTurn ? '내 차례' : shortName(currentPlayer())+' 차례',
      turn===0 ? '타이밍에 맞춰 꼬리를 눌러요.' : '');
    board.classList.toggle('ready', myTurn);
    powerMeter.classList.remove('locked');
    strikeButton.hidden = strikeButton.disabled = !myTurn;
    elapsed = 0;
    // 상대는 게이지가 강을 막 지난 때부터 약에 거의 닿을 때까지 중 아무 때나 멈춘다.
    cpuStop = myTurn ? Infinity : sweepTime*(1.04+.93*Math.random());
    updatePower();
  }

  /** 흐른 시간에 맞춰 게이지를 약→강→약으로 왕복시킨다. */
  function updatePower() {
    const distance = Math.abs(1-(elapsed/sweepTime)%2); // 강이면 0, 약이면 1
    const next = 100-Math.round(99*distance);
    if (next!==power) {
      power = next;
      powerMeter.style.setProperty('--power', (power-1)/99*100+'%');
      powerMeter.ariaValueNow = String(power);
      powerMeter.ariaValueText = power<34 ? '약' : power<70 ? '중' : '강';
    }
    if (elapsed>=cpuStop) stopPower();
  }

  /** 게이지를 멈춰 이번 타격의 힘을 정한다. 내 입력과 상대 차례가 함께 쓴다. */
  function stopPower() {
    if (paused || (phase!=='human' && phase!=='cpu')) return;
    phase = 'locked';
    elapsed = 0;
    lastFrame = performance.now();
    board.classList.remove('ready');
    powerMeter.classList.add('locked');
    strikeButton.hidden = strikeButton.disabled = true;
    $('#help').textContent = '';
  }

  /** 정해진 힘으로 꼬리를 때린다. 이때 끊어질지가 결정된다. */
  function hit() {
    phase = 'moving';
    const force = tail.strike(power);
    sounds.play('flick', .48+.52*force);
    elapsed = 0;
    render();
  }

  /** 움직임이 끝나면 다음 차례로 넘기거나, 끊어졌으면 결과를 한 번 보낸다. */
  async function settle() {
    if (!tail.broken) {
      turn++;
      beginTurn();
      startClock();
      return;
    }
    phase = 'sending';
    board.ariaBusy = 'true';
    const loser = currentPlayer()===me ? null : currentPlayer();
    powerMeter.hidden = true;
    showTitle(loser ? shortName(loser)+' 패배!' : myLossTitle);
    // 실패 안내와 다시 보내기는 보드 공통 전송(../delivery.js)이 맡는다.
    // 여기서는 처리가 끝날 때까지 기다리고, 도중에 게임을 나가면 그대로 끝낸다.
    try { await ctx.send(resultText(players.slice(1), loser)); } catch { return; }
    if (signal.aborted) return;
    // 화면이 가려져 있으면 updatePause()가 돌아올 때 finish()를 부른다.
    if (paused) phase = 'sent';
    else finish();
  }

  /** 결과 화면으로 바꾸고 다시 시작할 수 있게 한다. */
  function finish() {
    board.removeAttribute('aria-busy');
    phase = 'result';
    ctx.setInProgress(false);
    participants.showReplay();
    strikeButton.hidden = powerMeter.hidden = true;
  }

  /** 결과 화면에서 참가자 고르기로 돌아갈 때 탁자를 새 병뚜껑으로 치운다. */
  function clearTable() {
    phase = 'setup';
    board.classList.remove('playing');
    tail = createTail();
    render();
    $('#turn').replaceChildren();
  }

  // ── 시간과 일시정지 ───────────────────────────────────────

  /** 지금부터 시간을 재며 매 프레임을 돌린다. 멈춘 상태면 updatePause()가 대신 시작한다. */
  function startClock() {
    lastFrame = performance.now();
    if (!paused) animation = requestAnimationFrame(frame);
  }

  /** 한 프레임. 게이지, 대기, 꼬리 움직임이 모두 이 시계 하나로 흐른다. */
  function frame(now) {
    if (paused || signal.aborted) return;
    const previous = elapsed;
    elapsed += Math.max(0, now-lastFrame);
    lastFrame = Math.max(now, lastFrame);
    if (phase==='locked') {
      if (elapsed>=lockTime) hit();
    } else if (phase==='moving') {
      if (moveTail(previous)) {
        settle();
        return;
      }
    } else {
      updatePower();
    }
    animation = requestAnimationFrame(frame);
  }

  /** previous부터 elapsed까지 꼬리를 움직인다. 이번 움직임이 다 끝났으면 true. */
  function moveTail(previous) {
    const duration = tail.broken ? breakTime : swingTime;
    // 닿아 있는 시간은 빼고, 끝난 뒤의 시간은 넘기지 않는다.
    const seconds = Math.max(0, Math.min(elapsed, duration)-Math.max(previous, contactTime))/1000;
    // 프레임이 늦어도 잘게 나눠 계산해 띠가 튀지 않게 한다.
    const steps = Math.ceil(seconds*stepsPerSecond);
    for (let i = 0; i<steps; i++) {
      if (tail.step(seconds/steps)) sounds.play('drop');
    }
    if (steps) render();
    return elapsed>=duration;
  }

  /**
   * 정지 여부를 다시 정한다. 화면이 가려졌거나 나가기 확인창이 떠 있으면 멈춘다.
   * 둘은 따로 풀리므로 하나라도 남아 있으면 계속 멈춰 있다.
   */
  function updatePause() {
    const next = covered || confirming;
    if (paused===next || signal.aborted) return;
    paused = next;
    $('main').classList.toggle('paused', paused);
    if (paused) {
      cancelAnimationFrame(animation);
      sounds.pause();
      return;
    }
    if (renderPending) render();
    sounds.resume();
    if (phase==='sent') finish();
    else if (['human','cpu','locked','moving'].includes(phase)) startClock();
  }

  // ── 화면 ────────────────────────────────────────────────

  /** 탁자와 꼬리를 그린다. 가려진 동안에는 미뤘다가 돌아올 때 한 번만 그린다. */
  function render() {
    renderPending = paused;
    if (paused) return;
    if (!drawStrip) {
      paintTable($('#table'));
      drawStrip = createStripRenderer($('#strip'), pivot);
    }
    assembly.style.transform = 'rotate('+tail.recoil+'rad)';
    drawStrip(tail);
  }

  /** 위쪽에 지금 차례인 사람의 얼굴과 제목, 도움말 한 줄을 띄운다. */
  function showTitle(title, help = '') {
    const label = document.createElement('strong');
    label.id = 'title';
    label.textContent = title;
    const portrait = participants.portraitOf(currentPlayer());
    // 사진이 없는 사람도 아래 참가자 줄과 같은 색으로 보이게 한다.
    portrait.dataset.seat = String(currentIndex()%3);
    $('#turn').replaceChildren(portrait, label);
    $('#help').textContent = help;
  }

  /** 내 사진이 뜨면 '나'라는 글자가 가려지므로 패배 제목에 '내'를 붙인다. 늦게 떠도 고쳐 쓴다. */
  function nameMyLoss() {
    myLossTitle = '내 패배!';
    if (['sending','sent','result'].includes(phase) && currentPlayer()===me) {
      $('#title').textContent = myLossTitle;
    }
  }

  // ── 입력과 보드 연결 ──────────────────────────────────────

  // 탁자 어디를 눌러도 친다. 누르는 순간에 반응하도록 click이 아닌 pointerdown을 쓴다.
  board.onpointerdown = event => {
    if (phase==='human' && event.button===0 && event.isPrimary) stopPower();
  };
  // 화면 낭독기처럼 click만 보내는 입력을 위한 것이다. 내 차례가 아니면 버튼이 꺼져 있다.
  strikeButton.onclick = stopPower;
  $('#back').onclick = ctx.back;

  document.addEventListener('keydown', event => {
    if (paused || participants.isOpen() || event.isComposing || event.repeat) return;
    if (event.key==='Escape') {
      event.preventDefault();
      ctx.back();
      return;
    }
    const strikeKey = event.key===' ' || event.key==='Enter';
    // 돌아가기나 효과음 버튼에 포커스가 있을 때 그 버튼 대신 꼬리를 치지 않게 한다.
    const onBoard = document.activeElement===document.body ||
      shadow.activeElement===board || shadow.activeElement===strikeButton;
    if (strikeKey && phase==='human' && onBoard && !event.defaultPrevented) {
      event.preventDefault();
      stopPower();
    }
  }, {signal});

  // 확인창이나 도움말을 닫으면 버튼에 남은 포커스를 탁자로 옮겨 바로 키보드로 칠 수 있게 한다.
  // 두 알림은 게임이 닫힐 때 보드가 풀어 주므로 여기서 해제하지 않는다.
  ctx.onLeaveDialogChange(value => {
    if (confirming && !value && shadow.activeElement===$('#back')) board.focus({preventScroll: true});
    confirming = value;
    updatePause();
  });
  ctx.onCoverChange(value => {
    if (!value && shadow.activeElement===helpButton && phase!=='setup' && phase!=='result') {
      board.focus({preventScroll: true});
    }
    covered = value;
    updatePause();
  });

  updatePause(); // 화면이 가려진 채 시작했으면 처음부터 멈춰 있어야 한다.
  render();
  participants.refresh();
  participants.loadMyPhoto(nameMyLoss);

  /** 게임을 나갈 때 보드가 한 번 부른다. */
  return () => {
    cancelAnimationFrame(animation);
    sounds.stop();
    participants.close();
  };
}

/** 게임 화면의 뼈대. 아래쪽 버튼과 참가자 창은 participants.js에 있다. */
function markup() {
  return `
    <link rel="stylesheet" href="${asset('style.css')}">
    <main>
      <canvas id="table"></canvas>
      <img class="bottle" alt="" draggable="false" src="${asset('art/bottle.svg')}">
      <img class="glass" alt="" draggable="false" src="${asset('art/glass.svg')}">
      <div class="sticks" aria-hidden="true"><i></i><i></i></div>
      <header>
        <button id="back" aria-label="돌아가기"><svg viewBox="0 0 24 24"><path d="M15 4l-8 8 8 8"/></svg></button>
        <h1>병뚜껑 꼬리치기</h1>
        <button id="sound" aria-label="효과음" aria-pressed="true"><svg viewBox="0 0 24 24"><path d="M3 9h4l6-5v16l-6-5H3z"/><path class="on" d="M16 8q4 4 0 8m3-11q6 7 0 14"/><path class="off" d="M16 10l5 5m0-5-5 5"/></svg></button>
      </header>
      <section aria-live="polite">
        <div id="turn"></div>
        <div id="help"></div>
      </section>
      <article tabindex="-1" aria-label="병뚜껑 꼬리치기">
        <div id="power" hidden aria-label="이번 타격의 힘" role="meter" aria-valuemin="1" aria-valuemax="100">
          <span>강</span>
          <div class="rail">
            <div class="scale"></div>
            <div class="slider"><div class="needle"><span></span></div></div>
          </div>
          <span>약</span>
        </div>
        <div id="stage">
          <div id="assembly">
            <canvas id="strip"></canvas>
            <img id="cap" alt="" draggable="false" src="${asset('art/cap.svg')}">
          </div>
        </div>
        <button id="strike" aria-label="병뚜껑 꼬리 튕기기" hidden disabled></button>
      </article>
      ${participantsMarkup}
    </main>`;
}
