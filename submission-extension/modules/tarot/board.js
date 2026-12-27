import { TarotReading } from './reading.js';
import { createSound } from './audio.js';
const assetRoot = new URL('./assets/', import.meta.url);

const { names, partnerChoices, draw } = TarotReading;
const last = names.length - 1;
const middle = Math.floor(names.length / 2);

// 부채꼴과 금선은 view.js의 SVG 폭 1000을 기준으로 그린다.
// 원의 중심은 무대 아래에 있고 카드의 기준점은 board.css .fan button의 top(47.6cqw)이다.
const FAN = { width: 1000, centerX: 500, centerY: 1316, cardRadius: 840, threadRadius: 950, arcDeg: 55.6 };
const CARD_TOP = FAN.centerY - FAN.cardRadius;
const HIT = { inner: 767, outer: 995, edgeDeg: 2.7 };
/** 부채꼴 가운데를 0도로 두고 카드 간격을 균등하게 나눈다. */
function angleOf(i) {
  return FAN.arcDeg * (i / last - 0.5);
}
/** 카드 번호를 금선과 카드를 그리는 원 위의 좌표로 바꾼다. */
function point(i, radius = FAN.threadRadius) {
  const a = (angleOf(i) * Math.PI) / 180;
  return [FAN.centerX + radius * Math.sin(a), FAN.centerY - radius * Math.cos(a)];
}
/** 카드의 시작 위치를 기준으로 펼친 뒤의 이동량과 회전각을 구한다. */
function pose(i) {
  const [x, y] = point(i, FAN.cardRadius);
  return (
    'translate(' +
    (x - FAN.centerX) / (FAN.width / 100) +
    'cqw,' +
    (y - CARD_TOP) / (FAN.width / 100) +
    'cqw) rotate(' +
    angleOf(i) +
    'deg)'
  );
}
/** 섞기 전에는 카드를 조금씩 어긋나게 포개 둔다. */
const pile = (i) => 'translate(' + (i - middle) * 0.018 + 'cqw,' + -i * 0.025 + 'cqw) rotate(0deg)';
/** 무대 폭으로 정규화한 반경과 각도에서 가장 가까운 카드 번호를 찾는다. 범위 밖은 -1이다. */
function hit(stage, event) {
  const box = stage.getBoundingClientRect();
  const dx = (event.clientX - box.left) / box.width - FAN.centerX / FAN.width;
  const dy = FAN.centerY / FAN.width - (event.clientY - box.top) / box.width;
  const radius = Math.hypot(dx, dy);
  const angle = (Math.atan2(dx, dy) * 180) / Math.PI;
  if (
    radius < HIT.inner / FAN.width ||
    radius > HIT.outer / FAN.width ||
    Math.abs(angle) > FAN.arcDeg / 2 + HIT.edgeDeg
  )
    return -1;
  return Math.max(0, Math.min(last, Math.round((angle / FAN.arcDeg + 0.5) * last)));
}

// 한 판의 연출 시간만 멈춘다. 셸이 보낸 대화 요청은 가려진 동안에도 끝날 수 있다.
function createTimeline(signal, sound, reduced) {
  let paused = false,
    resume,
    remaining,
    deadline,
    pauseTimer;
  /** 가려진 시간을 제외하고 남은 연출 시간만 기다린다. */
  function runDelay() {
    deadline = performance.now() + remaining;
    pauseTimer = setTimeout(() => {
      const done = resume;
      resume = null;
      done();
    }, remaining);
  }
  // 숨겨진 프레임은 대기 중인 애니메이션을 누락할 수 있어 직접 추적한다.
  const movements = new Set();
  // 남은 시간을 보존하는 대기는 한 번에 하나만 가능하다. 반드시 await로 순차 호출한다.
  // 동시에 호출하면 앞선 대기의 재개 함수가 덮여 진행이 멈춘다.
  const pause = (ms) =>
    new Promise((resolve) => {
      if (signal.aborted) return;
      resume = resolve;
      remaining = ms;
      if (!paused) runDelay();
    });
  signal.addEventListener(
    'abort',
    () => {
      clearTimeout(pauseTimer);
      movements.forEach((animation) => animation.cancel());
    },
    { once: true }
  );
  /** 판을 떠날 때 함께 취소하도록 실행 중인 애니메이션을 등록한다. */
  function animate(element, frames, duration, delay = 0, easing = 'ease-in-out') {
    if (signal.aborted || reduced.matches) return Promise.resolve();
    const animation = element.animate(frames, { duration, delay, easing, fill: 'backwards' });
    movements.add(animation);
    if (paused) freeze(animation);
    return animation.finished
      .catch((error) => {
        if (!signal.aborted) throw error;
      })
      .finally(() => movements.delete(animation));
  }
  /** 현재 프레임에서 멈추고 복귀할 때 같은 위치부터 재생한다. */
  function freeze(animation) {
    // 숨김 직후 프레임을 건너뛰더라도 같은 시점에 재개하도록 재생 위치를 고정한다.
    const time = animation.currentTime;
    animation.pause();
    animation.currentTime = time ?? 0;
  }
  return {
    animate,
    pause, // 비동기 응답이 가려진 동안 도착하면 남은 시간 0으로 등록해 복귀할 때 이어 간다.
    untilVisible: () => pause(0),
    get paused() {
      return paused;
    },
    /** 가림이 바뀌면 효과음과 대기 시간, 카드 움직임을 함께 멈추거나 재개한다. */
    setPaused(hidden) {
      if (hidden === paused) return;
      paused = hidden;
      sound.setPaused(hidden);
      if (resume) {
        if (hidden) {
          clearTimeout(pauseTimer);
          remaining = Math.max(0, deadline - performance.now());
        } else runDelay();
      }
      for (const animation of movements) {
        if (hidden) freeze(animation);
        else if (animation.playState === 'paused') animation.play();
      }
    }
  };
}

// 판마다 독립된 화면과 상태를 만들고 셸에 가림 제어만 돌려준다.
export function startBoard(root, ctx) {
  // 결과 칸의 DOM 순서는 reading.js의 추첨과 결과 문안 순서(나, 상대, 관계)와 같아야 한다.
  const { signal } = ctx;
  const slots = [...root.querySelectorAll('.spread button')].map((button) => {
    const tile = document.createElement('span');
    tile.className = 'tile';
    const face = new Image();
    face.alt = '';
    tile.append(face);
    const label = document.createElement('span');
    button.append(tile, label);
    return { button, tile, face, label };
  });

  const sound = createSound(root.querySelector('#mute'), signal);
  const hint = root.querySelector('.actions [role=status]');
  let partnerName;
  const turn = document.createElement('span');
  turn.setAttribute('role', 'status');
  turn.className = 'turn';
  turn.innerHTML =
    '<i aria-hidden="true">✦</i><strong dir="auto"></strong><span></span><i aria-hidden="true">✦</i>';
  const leave = root.querySelector('#leave');
  const stay = leave.querySelector('#stay');
  const form = root.querySelector('form');
  const input = form.querySelector('input');
  const heading = root.querySelector('#stage h2 span');
  const fan = root.querySelector('.fan');
  const retry = root.querySelector('#retry');
  const again = root.querySelector('#again');
  const actions = root.querySelector('.actions');

  const stage = root.querySelector('#stage');
  const fanCards = names.map((_, i) => {
    const button = document.createElement('button');
    button.style.setProperty('--rest', pose(i));
    button.ariaLabel = i + 1 + '번째 카드';
    fan.append(button);
    return button;
  });
  const viewer = root.querySelector('#viewer');
  const caption = root.querySelector('#caption');
  const advance = root.querySelector('#continue');
  const thread = root.querySelector('.thread');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let drawn, deck, queuedSlot, zoomedSlot;
  const sky = root.querySelector('#sky');
  for (let i = 0; i < 36; i++) {
    const star = document.createElement('i');
    star.style.cssText =
      'left:' + ((i * 47.3) % 99) + '%;top:' + ((i * 33.8) % 100) + '%;animation-delay:-' + i * 0.11 + 's';
    sky.append(star);
  }
  const cursor = document.createElement('div');
  cursor.className = 'partner-cursor';
  cursor.hidden = true;
  cursor.setAttribute('aria-hidden', 'true');
  const portrait = new Image();
  portrait.alt = '';
  portrait.hidden = true;
  portrait.onload = () => (portrait.hidden = false);
  cursor.append(portrait);
  stage.append(cursor);
  // 본인 사진을 불러오지 못하면 기본 별을 그대로 둔다.
  async function loadSelfPortrait() {
    const url = await ctx.getSelfAvatar();
    if (!url || signal.aborted) return;
    const image = new Image();
    image.alt = '';
    image.className = 'self';
    image.referrerPolicy = 'no-referrer';
    image.onload = () => {
      if (!signal.aborted) cursor.append(image);
    };
    image.src = url;
  }
  loadSelfPortrait();
  let zoomAnimating = false;
  const zoomTile = viewer.querySelector('.tile');
  const zoomFace = zoomTile.querySelector('img');

  let hovered = -1;
  const timeline = createTimeline(signal, sound, reduced);
  const { pause, animate, untilVisible } = timeline;
  // 확대창을 닫기 전에도 마지막 공개가 끝나면 결과를 처리한다.
  const allOpen = () => slots.every((p) => p.button.classList.contains('open'));

  // 단계 전환과 이탈 보호
  // 미전송으로 수동 재시도를 기다리는 동안에도 이탈을 보호한다.
  const inProgress = (phase) =>
    Boolean(phase) && !['idle', 'failed', 'complete', 'uncertain'].includes(phase);
  /** 진행 중인 판에서만 이탈을 확인한다. */
  function returnToPlaces() {
    if (!inProgress(stage.dataset.phase)) return ctx.back();
    if (!leave.open) {
      leave.showModal();
      stay.focus();
    }
  }
  // 사용자 차례가 끝나면 같은 덱에서 두 번 선택할 수 없다.
  const canPick = () => stage.dataset.phase === 'choose';
  /** 단계가 바뀔 때 입력 가능 범위와 셸의 이탈 보호를 함께 갱신한다. */
  function setPhase(phase) {
    if (signal.aborted) return;
    const protect = inProgress(phase);
    const changed = inProgress(stage.dataset.phase) !== protect;
    stage.dataset.phase = phase;
    if (changed) ctx.setInProgress(protect);
    if (leave.open && !protect) leave.close();
    leave.querySelector('p').textContent =
      phase === 'sending'
        ? '결과 전송 중이에요. 나가면 대화창에서 확인해 주세요.'
        : '나가면 결과가 대화에 남지 않아요.';
    fan.inert = !canPick();
    fanCards.forEach((button) => (button.disabled = fan.inert));
    form.hidden = phase !== 'idle';
    root.querySelector('header').classList.toggle('playing', form.hidden);
    actions.hidden = !form.hidden;
    retry.hidden = phase !== 'unsent';
    again.hidden = phase === 'idle' || protect;
  }
  /** 전송 여부를 알 수 없을 때는 재시도 없이 대화 확인을 안내한다. */
  function showUncertain(subject) {
    setPhase('uncertain');
    hint.textContent = subject + ' 전송 여부가 불확실해요. 다시 보내지 않으니 대화창을 확인해 주세요.';
  }

  // 질문부터 세 장 공개와 결과 전송까지
  /** 입장과 새 질문에서 이전 판을 비우고 상대를 확인한다. */
  function reset() {
    ctx.refresh();
    drawn = [];
    queuedSlot = zoomedSlot = -1;
    stage.classList.remove('resolved');
    setPhase('idle');
    thread.replaceChildren();
    heading.removeAttribute('title');
    heading.textContent = '우리 둘의 타로';
    input.value = '';
    hint.textContent = '';
    fanCards.forEach((choice, i) => {
      choice.hidden = false;
      choice.className = '';
      choice.style.transform = pile(i);
    });
    for (const { button, label } of slots) {
      button.disabled = true;
      button.className = 'empty';
      label.textContent = button.dataset.position;
    }
  }
  /** 상대를 다시 확인한 뒤 질문 처리와 섞기를 시작한다. */
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (form.hidden || signal.aborted) return;
    const question = input.value.trim();
    if (!question || input.readOnly) return;
    // 상대 확인 중 질문 수정과 중복 제출을 함께 막는다.
    input.readOnly = true;
    const partner = await ctx.confirmPartner();
    if (timeline.paused) await untilVisible();
    input.readOnly = false;
    if (!partner || signal.aborted) return;
    partnerName = partner.name;
    portrait.hidden = true;
    if (partner.avatar) portrait.src = partner.avatar;
    else portrait.removeAttribute('src');
    heading.textContent = heading.title = question;
    setPhase('shuffle');
    // 섞는 동안 도착한 실패도 값으로 받아 연출이 끝난 뒤 한 번만 판정한다.
    const reply = ctx.send(TarotReading.questionText(partnerName, question)).catch((error) => error || {});
    deck = TarotReading.deal();
    if (!(await shuffle(reply)) || signal.aborted) return;
    setPhase('choose');
    announceTurn(0);
    hint.textContent = '상대를 생각하며 한 장 골라 보세요';
    fanCards.forEach((button) => (button.tabIndex = -1));
    fanCards[middle].tabIndex = 0;
    if (!root.activeElement) fanCards[middle].focus({ preventScroll: true });
  };
  /** 섞기 연출과 질문 처리가 모두 끝나야 덱을 펼친다. */
  async function shuffle(reply) {
    sound('shuffle');
    hovered = -1;
    fanCards.forEach((b, i) => (b.style.transform = pile(i)));
    await Promise.all(
      fanCards.map((b, i) =>
        animate(
          b,
          [
            { transform: pile(i) },
            { transform: 'translateY(-1.25cqw) rotate(-4deg)' },
            { transform: pile(i) }
          ],
          430,
          i * 7
        )
      )
    );
    for (const direction of [1, -1]) {
      const riffle = fanCards.map((b, i) => {
        const sign = (i % 2 ? 1 : -1) * direction;
        return animate(
          b,
          [
            { transform: pile(i) },
            {
              transform: 'translate(' + sign * 6 + 'cqw,' + sign * 3.6 + 'cqw) rotate(' + -sign * 14 + 'deg)',
              offset: 0.35
            },
            {
              transform: 'translate(' + sign * 4 + 'cqw) rotate(' + -sign * 6 + 'deg) scale(1.07)',
              offset: 0.64
            },
            { transform: pile(i) }
          ],
          600,
          i * 10
        );
      });
      await pause(210);
      await Promise.all(riffle);
    }
    setPhase('waiting');
    const failure = await reply;
    if (timeline.paused) await untilVisible();
    if (signal.aborted) return false;
    if (failure) {
      if (failure.delivery === 'not-sent') {
        setPhase('failed');
        hint.textContent = failure.message;
      } else showUncertain('질문');
      return false;
    }
    setPhase('spread');
    hint.textContent = '';
    // 애니메이션 종료 후에도 펼쳐진 위치에 남도록 기본 스타일을 먼저 적용한다.
    fanCards.forEach((b) => b.style.removeProperty('transform'));
    // 각 카드가 제자리에 닿는 즉시 합성을 끝내도록 종료 시간을 따로 계산한다.
    const landings = fanCards.map((_, i) => ({
      transform: pose(i),
      offset: 0.35 + (0.65 * Math.acos(1 - (2 * i) / last)) / Math.PI
    }));
    await Promise.all(
      fanCards.map((b, i) => {
        const end = landings[i].offset;
        const frames = [
          { transform: pile(i), offset: 0, easing: 'ease-in-out' },
          { transform: landings[0].transform, offset: 0.28 / end },
          ...landings.slice(0, i + 1).map(({ transform, offset }) => ({ transform, offset: offset / end }))
        ];
        return animate(b, frames, 1510 * end, 0, 'linear');
      })
    );
    return true;
  }
  /** 고르는 사람의 표시를 해당 칸으로 옮긴다. */
  function announceTurn(index) {
    const { tile, button } = slots[index];
    stage.dataset.turn = button.dataset.by;
    button.classList.add('pending');
    if (index === 2) return;
    turn.classList.remove('leaving');
    turn.querySelector('strong').textContent = turn.title = index === 0 ? '나' : partnerName;
    turn.querySelector('strong').classList.toggle('long', [...turn.title].length > 5);
    turn.querySelector('span').textContent = '고르는 중';
    tile.append(turn);
  }
  /** 현재 카드의 회전각에 맞춰 커서를 이동한다. */
  function track(i) {
    cursor.hidden = i < 0;
    if (i < 0) return;
    cursor.style.setProperty('--angle', angleOf(i) + 'deg');
  }
  /** 선택 후보와 이웃 카드를 함께 들어 올린다. */
  function lift(indices) {
    if (stage.dataset.turn === 'me') track(indices[0] ?? -1);
    const valid = indices.filter((i) => i >= 0);
    fanCards.forEach((b, i) => {
      const dist = Math.min(...valid.map((n) => Math.abs(i - n)));
      b.classList.toggle('lift', dist === 0);
      b.classList.toggle('near', dist === 1);
      if (dist > 0 && dist <= 2) {
        const closest = valid.find((n) => Math.abs(n - i) === dist);
        b.style.setProperty('--side', Math.sign(i - closest));
      }
      b.classList.toggle('far', dist === 2);
    });
  }
  /** 이미 추첨한 상대 카드까지 커서가 후보를 오가는 과정을 보여 준다. */
  async function ponder(myIndex, partnerIndex) {
    const candidates = partnerChoices(myIndex);
    const end = candidates.indexOf(partnerIndex);
    const start = end < candidates.length / 2 ? candidates.length - 2 : 1;
    const stop = Math.round((start + end) / 2);
    const back = stop + Math.sign(start - end) * 2;
    /** 후보 목록 안의 순번을 실제 카드 번호로 바꾼다. */
    function pointAt(slot) {
      const i = candidates[slot];
      track(i);
      lift([i]);
    }
    pointAt(reduced.matches ? end : start);
    cursor.hidden = false;
    if (reduced.matches) {
      await pause(1000);
      return;
    }
    await pause(320);
    for (const [from, to, duration] of [
      [start, stop, 610],
      [stop, back, 270],
      [back, end, 710]
    ]) {
      const step = Math.sign(to - from);
      for (let slot = from; slot !== to; slot += step) {
        pointAt(slot + step);
        await pause(duration / Math.abs(to - from));
      }
      if (to !== end) await pause(290);
    }
  }
  /** 부채꼴의 선택 지점에 금선 표식을 놓는다. */
  function mark(i, label, radius = FAN.threadRadius, size = 10) {
    const [x, y] = point(i, radius);
    const marker = document.createElementNS(thread.namespaceURI, 'g');
    marker.setAttribute('transform', 'translate(' + x + ' ' + y + ') scale(' + size / 10 + ')');
    marker.innerHTML = '<circle r="10"/><circle r="4"/>';
    marker.classList.add(label);
    thread.append(marker);
  }
  /** 두 선택 지점에서 가운데로 금선을 그린다. */
  async function connect(myIndex, partnerIndex) {
    const mid = (myIndex + partnerIndex) / 2;
    // 양 끝점은 그대로 두고, 두 카드가 가까울 때만 가운데 표시를 바깥으로 밀어 겹침을 피한다.
    const close = Math.abs(myIndex - partnerIndex) < 4;
    const jointRadius = FAN.threadRadius + (close ? 19 : 0);
    const target = point(mid, jointRadius);
    const lines = [myIndex, partnerIndex].map((start) => {
      const path = document.createElementNS(thread.namespaceURI, 'path');
      const curve = close
        ? ' Q' + point(start, FAN.threadRadius + 10)
        : ' A' + FAN.threadRadius + ' ' + FAN.threadRadius + ' 0 0 ' + (start < mid ? 1 : 0);
      path.setAttribute('d', 'M' + point(start) + curve + ' ' + target);
      path.setAttribute('pathLength', 1);
      path.setAttribute('stroke-dasharray', '1');
      thread.prepend(path);
      return animate(path, [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], 920);
    });
    await Promise.all(lines);
    mark(mid, 'joint', jointRadius);
  }
  /** 세 장을 한 번에 뽑고 나, 상대, 관계 순서로 놓은 뒤 공개를 허용한다. */
  async function select(myIndex) {
    setPhase('drawing');
    const { partner: partnerIndex, center, selected, cards } = draw(deck, myIndex);
    drawn = cards;
    for (const [index, i] of selected.entries()) {
      if (signal.aborted) return;
      const { button, tile, face } = slots[index];
      const card = drawn[index];
      face.src = assetRoot.href + '1909/' + String(card.id).padStart(2, '0') + '.jpg';
      face.classList.toggle('reversed', card.side === '역');
      if (index) announceTurn(index);
      if (index === 0) hint.textContent = '';
      if (index === 1) await ponder(myIndex, partnerIndex);
      if (index === 2) {
        hint.textContent = '두 사람 사이에서 관계 카드가 뽑히고 있어요';
        await connect(myIndex, partnerIndex);
        lift(center);
        await pause(780);
      }
      lift([i]);
      await pause(index ? 530 : 180);
      cursor.hidden = true;
      turn.classList.add('leaving');
      const choice = fanCards[i];
      const box = stage.getBoundingClientRect();
      const dest = tile.getBoundingClientRect();
      const x = dest.left + dest.width / 2 - box.left - box.width * (FAN.centerX / FAN.width);
      const y = dest.top + dest.height / 2 - box.top - box.width * (CARD_TOP / FAN.width);
      if (index < 2)
        mark(
          i,
          index ? 'theirs' : 'own',
          FAN.threadRadius,
          Math.min(10, Math.abs(myIndex - partnerIndex) * 4)
        );
      choice.classList.add('travelling');
      await animate(
        choice,
        [
          {},
          { transform: 'translate(' + x + 'px,' + y * 0.46 + 'px) rotate(0deg) scale(1.18)', offset: 0.54 },
          { transform: 'translate(' + x + 'px,' + y + 'px) scale(' + dest.width / choice.offsetWidth + ')' }
        ],
        index === 2 ? 1100 : 860
      );
      turn.remove();
      delete stage.dataset.turn;
      choice.hidden = true;
      lift([]);
      button.className = '';
      button.disabled = false;
      sound(index === 1 ? 'brush2' : 'brush1');
    }
    hint.textContent = '궁금한 카드부터 뒤집어 보세요';
    await Promise.all(
      slots.map(({ tile }, i) =>
        animate(
          tile,
          [
            { transform: 'none' },
            { transform: 'translateY(-1cqw)', boxShadow: '0 0 2cqw #ffcb70' },
            { transform: 'none' }
          ],
          440,
          i * 130
        )
      )
    );
    setPhase('ready');
    if (signal.aborted) return;
    if (queuedSlot >= 0) {
      slots[queuedSlot].button.classList.remove('queued');
      reveal(queuedSlot);
    } else slots[0].button.focus({ preventScroll: true });
  }
  /** 확대 화면과 원래 칸 사이의 위치와 크기 차이를 구한다. */
  function offsetFrom(button) {
    const box = zoomTile.getBoundingClientRect();
    const target = button.querySelector('.tile').getBoundingClientRect();
    return (
      'translate(' +
      (target.left + target.width / 2 - box.left - box.width / 2) +
      'px,' +
      (target.top + target.height / 2 - box.top - box.height / 2) +
      'px) scale(' +
      target.width / box.width +
      ')'
    );
  }
  /** 고른 칸을 확대하고 처음 뒤집을 때만 공개 효과를 재생한다. */
  async function reveal(index) {
    if (signal.aborted || zoomedSlot !== -1) return;
    zoomAnimating = true;
    zoomedSlot = index;
    const { button, tile, label, face } = slots[index];
    const card = drawn[index];
    const repeat = button.classList.contains('open');
    zoomFace.src = face.src;
    zoomFace.className = face.className;
    caption.textContent = card.position + '　·　' + card.name + '　' + card.side + '방향';
    viewer.classList.toggle('bond', index === 2);
    viewer.hidden = false;
    stage.querySelector('.reading').inert = true;
    viewer.focus({ preventScroll: true });
    const start = offsetFrom(button);
    tile.style.visibility = 'hidden';
    if (!repeat) sound('flip2', reduced.matches ? 0 : index === 2 ? 0.54 : 0.38);
    const tilt = index === 0 ? -6 : index === 1 ? 6 : 0;
    await animate(
      zoomTile,
      [
        { transform: start + ' rotateY(' + (repeat ? 180 : 0) + 'deg)' },
        {
          transform: 'rotateZ(' + tilt + 'deg) rotateY(' + (repeat ? 180 : 82) + 'deg) scale(.92)',
          offset: 0.43
        },
        { transform: 'rotateY(180deg) scale(1.045)', offset: 0.84 },
        { transform: 'rotateY(180deg)' }
      ],
      repeat ? 410 : index === 2 ? 1240 : 870
    );
    if (signal.aborted) return;
    if (!repeat) {
      button.classList.add('open');
      const name = document.createElement('span');
      name.className = 'name';
      name.textContent = card.name + ' · ' + card.side + '방향';
      label.append(name);
    }
    finishReveal();
    advance.textContent = allOpen() ? '세 장 함께 보기' : '다른 카드 보기';
    viewer.classList.add('visible');
    zoomAnimating = false;
    advance.focus({ preventScroll: true });
  }
  /** 확대를 닫고 아직 뒤집지 않은 카드로 초점을 돌린다. */
  async function dismiss() {
    if (zoomAnimating || zoomedSlot < 0) return;
    zoomAnimating = true;
    viewer.classList.remove('visible');
    const { button, tile } = slots[zoomedSlot];
    const end = offsetFrom(button);
    await animate(zoomTile, [{ transform: 'rotateY(180deg)' }, { transform: end + ' rotateY(180deg)' }], 390);
    if (signal.aborted) return;
    tile.style.visibility = '';
    viewer.hidden = true;
    stage.querySelector('.reading').inert = false;
    zoomedSlot = -1;
    zoomAnimating = false;
    const closed = slots.filter((p) => !p.button.classList.contains('open'));
    if (closed.length) {
      hint.textContent = '';
      closed[0].button.focus({ preventScroll: true });
    } else {
      // 확대 카드가 돌아온 뒤에만 별자리를 표시한다.
      stage.classList.add('resolved');
      (!retry.hidden ? retry : again.hidden ? button : again).focus({ preventScroll: true });
    }
  }
  // 이탈 확인 중에는 전송을 보류한다. 계속하기를 누르면 같은 함수에서 다시 판정한다.
  function finishReveal() {
    if (stage.dataset.phase === 'ready' && allOpen() && !leave.open) commitResult();
  }
  /** 마지막 카드 공개가 끝나면 결과를 처리한다. 미전송이 확실할 때만 수동 재시도를 허용한다. */
  async function commitResult() {
    if (signal.aborted) return;
    hint.textContent = '';
    setPhase('sending');
    try {
      await ctx.send(TarotReading.resultText(partnerName, drawn));
      if (timeline.paused) await untilVisible();
    } catch (error) {
      if (timeline.paused) await untilVisible();
      if (signal.aborted) return;
      if (error?.delivery === 'not-sent') {
        setPhase('unsent');
        hint.textContent = error.message + ' 대화창이 준비되면 ‘결과 보내기’를 눌러 주세요.';
        return;
      }
      return showUncertain('결과');
    }
    setPhase('complete');
  }

  /** 이탈과 재시도, 공개 예약, 확대 화면의 입력을 한 판에 한 번 연결한다. */
  function bindControls() {
    stay.onclick = () => leave.close();
    leave.querySelector('#exit').onclick = () => {
      ctx.setInProgress(false);
      ctx.back();
    };
    leave.onclose = finishReveal;
    root.querySelector('#back').onclick = returnToPlaces;
    document.addEventListener(
      'keydown',
      (event) => {
        if (event.defaultPrevented || timeline.paused) return;
        if (event.key === 'Escape' && !event.isComposing && !event.repeat) {
          if (leave.open) return;
          event.preventDefault();
          if (viewer.hidden) returnToPlaces();
          else dismiss();
        }
      },
      { signal }
    );
    again.onclick = () => {
      reset();
      input.focus();
    };
    retry.onclick = () => {
      if (stage.dataset.phase === 'unsent') commitResult();
    };
    viewer.onclick = dismiss;
    viewer.onkeydown = (e) => {
      if (e.key === 'Tab') {
        e.preventDefault();
        (zoomAnimating ? viewer : advance).focus({ preventScroll: true });
      }
    };
    slots.forEach(({ button }, index) => {
      button.onclick = () => {
        // 세 장을 놓기 전에 누른 칸은 첫 공개 순서로 예약한다.
        if (stage.dataset.phase === 'drawing') {
          queuedSlot = queuedSlot === index ? -1 : index;
          slots.forEach((p, i) => p.button.classList.toggle('queued', i === queuedSlot));
        } else reveal(index);
      };
    });
  }
  /** 부채꼴 위의 포인터와 키보드 선택을 같은 추첨 경로로 보낸다. */
  function bindFanInput() {
    // 확장 프레임에서는 합성 클릭이 위치 보정을 두 번 받기도 한다.
    // 게임 조작에만 원래 터치 좌표를 쓰고 도움말은 셸에 맡긴다.
    let tap;
    root.addEventListener(
      'touchstart',
      (e) => {
        tap = null;
        const control = e.target.closest('button,#viewer');
        if (!control || control.hasAttribute('data-tutorial') || e.touches.length !== 1 || timeline.paused)
          return;
        const { identifier, clientX: x, clientY: y } = e.touches[0];
        tap = { control, identifier, x, y };
      },
      { signal, passive: true }
    );
    /** 손가락이 바뀌거나 허용 거리 밖으로 움직인 경우 탭을 취소한다. */
    function moved(touch) {
      return (
        !touch ||
        touch.identifier !== tap.identifier ||
        Math.hypot(touch.clientX - tap.x, touch.clientY - tap.y) > 12
      );
    }
    root.addEventListener(
      'touchmove',
      (e) => {
        if (tap && moved(e.touches[0])) tap = null;
      },
      { signal, passive: true }
    );
    root.addEventListener(
      'touchcancel',
      () => {
        tap = null;
      },
      { signal }
    );
    root.addEventListener(
      'touchend',
      (e) => {
        const control = e.target.closest('button,#viewer');
        if (!control || control.hasAttribute('data-tutorial') || e.defaultPrevented || !e.cancelable) return;
        e.preventDefault();
        const touch = e.changedTouches[0];
        const valid = tap?.control === control && !moved(touch);
        tap = null;
        if (
          !valid ||
          timeline.paused ||
          e.touches.length ||
          e.changedTouches.length !== 1 ||
          control.disabled
        )
          return;
        const target = root.elementFromPoint(touch.clientX, touch.clientY);
        if (fan.contains(control)) {
          const i = hit(stage, touch);
          if (canPick() && fan.contains(target) && i >= 0) select(i);
        } else if (control.contains(target)) control.click();
      },
      { signal, passive: false }
    );
    stage.onpointermove = (e) => {
      if (!canPick()) return;
      const i = hit(stage, e);
      if (i === hovered) return;
      hovered = i;
      lift([i]);
    };
    stage.onpointerleave = () => {
      hovered = -1;
      if (canPick()) lift([]);
    };
    // 포인터는 좌표로, 키보드 등 detail이 0인 클릭은 버튼 번호로 한 번만 처리한다.
    stage.onclick = (e) => {
      if (!canPick() || !e.detail) return;
      const i = hit(stage, e);
      if (i >= 0) select(i);
    };
    fanCards.forEach((button, i) => {
      button.onfocus = () => {
        if (canPick() && button.matches(':focus-visible')) lift([i]);
      };
      button.onclick = (e) => {
        if (canPick() && !e.detail) select(i);
      };
      button.onkeydown = (e) => {
        if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
        e.preventDefault();
        const next = Math.min(last, Math.max(0, i + (['ArrowUp', 'ArrowRight'].includes(e.key) ? 1 : -1)));
        button.tabIndex = -1;
        const target = fanCards[e.key === 'Home' ? 0 : e.key === 'End' ? last : next];
        target.tabIndex = 0;
        target.focus();
      };
    });
  }
  bindControls();
  bindFanInput();
  reset();
  return { setPaused: timeline.setPaused };
}
