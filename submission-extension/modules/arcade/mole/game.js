// 두더지 잡기의 규칙 모델. 화면·소리·DOM은 모르고 시간과 좌표만 받아 점수와 상태를 계산한다.
// index.js가 advanceTo·strikeAt으로 시간을 흘리고 타격을 넣으며, view.js가 그 상태를 읽어 그린다.
// 난도 조절: 등장 간격·노출 시간은 createSpawnEvents, 상대 실력은 chooseRivalTarget·playRival.

// 화면 크기와 무관한 게임판 좌표계. 타격 좌표와 그림이 모두 이 크기를 기준으로 한다.
export const board = { width: 1200, height: 800 };
// 망치로 칠 수 있는 세로 범위. 위는 점수판, 아래는 동전 투입구가 있는 조작부다.
export const playArea = { top: 145, bottom: 650 };
// 구멍 다섯 개의 중심, 원근에 따른 배율.
export const holes = [
  { x: 377, y: 279, scale: 0.87 },
  { x: 823, y: 279, scale: 0.87 },
  { x: 600, y: 405, scale: 0.97 },
  { x: 279, y: 531, scale: 1.07 },
  { x: 921, y: 531, scale: 1.07 },
];

export const turnSeconds = 20;
// 한 번 휘두르는 시간. 이 안에 들어온 다음 타격은 무시해 연타를 막는다.
export const swingSeconds = 0.178;
// 휘두르기 시작해 망치가 머리에 닿기까지의 시간.
export const contactSeconds = 0.045;
// 맞은 두더지가 내려가고 점수 표시가 사라질 때까지의 시간.
export const hitSeconds = 0.46;
const riseSeconds = 0.165;
const retreatSeconds = 0.21;
const pointsPerHit = 10;

// 판정은 항상 1/60초 단위로 계산한다. 화면 주사율이나 끊김이 점수에 영향을 주지 않게 하기 위해서다.
const ticksPerSecond = 60;
// 초를 틱으로 바꾸거나 시각을 비교할 때 소수 계산 오차를 흡수하는 여유.
const timeTolerance = 1e-9;

/** 0~1 진행률을 천천히 출발해 천천히 멈추는 움직임으로 바꾼다. */
const ease = (t) => t * t * (3 - 2 * t);

/** 구멍 속에 숨은 두더지. state는 down → up → retreat 또는 hit → down 순서로 바뀐다. */
const createHiddenMole = () => ({ state: 'down', age: 0, lift: 0 });

/**
 * 한 차례에 나올 두더지의 등장 시각·구멍·노출 시간을 미리 정한다.
 * 나와 상대가 같은 목록을 쓰므로 조건이 공평하고, 늦은 입력을 다시 계산해도 같은 상황이 나온다.
 */
function createSpawnEvents(random) {
  const events = [];
  // 구멍마다 앞 두더지의 동작이 완전히 끝나 다시 쓸 수 있는 틱.
  const readyFrames = holes.map(() => 0);
  // 첫 두더지는 0.4초 뒤에 나와 게임판을 살필 틈을 준다.
  let frame = Math.round(0.4 * ticksPerSecond);
  let previousHole = -1;
  let isPair = false;
  while (frame < (turnSeconds - 0.55) * ticksPerSecond) {
    // 같은 구멍에서 연달아 나오지 않게 한다.
    const freeHoles = readyFrames
      .map((readyFrame, i) => (readyFrame <= frame && i !== previousHole ? i : -1))
      .filter((i) => i !== -1);
    if (!freeHoles.length) {
      frame++;
      continue;
    }
    const progress = frame / (turnSeconds * ticksPerSecond);
    const hole = freeHoles[Math.floor(random() * freeHoles.length)];
    // 뒤로 갈수록 빨리 숨는다.
    const upSeconds = (1.08 - 0.68 * progress) * (0.935 + 0.13 * random());
    events.push({ frame, hole, upSeconds });
    // 마지막 순간에 맞더라도 넘어지는 동작이 끝난 뒤에만 구멍을 다시 쓴다.
    readyFrames[hole] =
      frame + Math.ceil((upSeconds + retreatSeconds + hitSeconds) * ticksPerSecond) + 2;
    previousHole = hole;
    // 처음 12초는 한 마리씩, 그 뒤에는 가끔 두 마리가 이어 나온다. 짧은 간격도 망치를 다시 들 시간보다는 길다.
    isPair = !isPair && progress >= 0.6 && random() < 0.09 + 0.14 * progress;
    const gapSeconds = isPair
      ? 0.235 + 0.085 * random()
      : (1.29 - 0.91 * progress) * (0.94 + 0.12 * random());
    frame += Math.round(gapSeconds * ticksPerSecond);
  }
  return events;
}

/** 두더지 한 마리의 시간을 dt초만큼 흘려 높이(lift: 0 숨음, 1 다 올라옴)와 상태를 바꾼다. */
function moveMole(mole, dt) {
  mole.age += dt;
  const age = mole.age;
  if (mole.state === 'up') {
    // 다 올라온 뒤에는 용수철처럼 살짝 흔들리다 멈춘다.
    mole.lift =
      age < riseSeconds
        ? ease(age / riseSeconds)
        : 1 + 0.045 * Math.sin(65 * (age - riseSeconds)) * Math.exp(-17 * (age - riseSeconds));
    if (age > mole.upSeconds) Object.assign(mole, { age: 0, state: 'retreat' });
  } else if (mole.state === 'retreat') {
    mole.lift = 1 - ease(Math.min(age / retreatSeconds, 1));
    if (age > retreatSeconds) Object.assign(mole, createHiddenMole());
  } else if (mole.state === 'hit') {
    // 망치가 실제로 닿은 뒤부터 맞은 높이에서 눌려 내려간다.
    mole.lift = mole.hitLift * (1 - Math.min(1, Math.max(0, (age - contactSeconds) / 0.107))) ** 2;
    if (age > hitSeconds) Object.assign(mole, createHiddenMole());
  }
}

/** 한 사람의 20초 차례. 내 차례와 상대 차례가 같은 규칙을 쓰고, 상대 차례만 스스로 망치를 움직인다. */
export class Round {
  constructor(isRival = false, random = Math.random, events = createSpawnEvents(random)) {
    this.isRival = isRival;
    this.random = random;
    // 상대의 반응 속도는 판마다 조금 다르다. 내 점수는 보지 않으므로 점수에 맞춰 봐주거나 강해지지 않는다.
    if (isRival) this.rivalReaction = 0.1 + 0.02 * random();
    this.events = events;
    // 받아들인 내 타격 기록. 늦게 도착한 입력이 있을 때 처음부터 다시 계산하는 데 쓴다.
    this.inputs = [];
    this.mallet = { x: 770, y: 485, visible: false };
    this.reset();
  }

  /** 시간을 0초로 되돌린다. 등장 목록과 타격 기록은 다시 계산할 때 필요하므로 남긴다. */
  reset() {
    this.score = this.elapsed = this.frame = this.spawnCount = 0;
    this.swing = this.aim = null;
    this.moles = holes.map(createHiddenMole);
    this.rivalDelay = 0;
  }

  /** 다음 타격이 가능해질 때까지 남은 초. 0이면 바로 칠 수 있다. */
  get cooldown() {
    return this.swing ? Math.max(0, this.swing.start + swingSeconds - this.elapsed) : 0;
  }

  /** 동전을 넣기 전 대기 화면. 두더지 다섯 마리가 모두 올라와 멈춰 있다. */
  static preview() {
    const round = new Round(false, Math.random, []);
    round.moles = holes.map(() => ({ state: 'up', lift: 1, age: 0 }));
    return round;
  }

  /** 내 망치를 (x, y)로 옮긴다. 칠 수 있는 세로 범위를 벗어나면 보이지 않는 상태가 된다. */
  moveMallet(x, y) {
    this.mallet = { x, y, visible: y >= playArea.top && y <= playArea.bottom };
  }

  /** 포인터가 게임판을 떠났을 때 망치를 보이지 않는 상태로 바꾼다. */
  hideMallet() {
    this.mallet.visible = false;
  }

  /** 차례 시작 뒤 seconds초까지 빠진 틱 없이 계산한다. 그사이 상대가 친 결과('hit')가 있으면 돌려준다. */
  advanceTo(seconds) {
    if (seconds < this.elapsed) return;
    const until = Math.min(turnSeconds, seconds);
    const lastFrame = Math.floor(until * ticksPerSecond + timeTolerance);
    let result;
    while (this.frame < lastFrame) {
      this.elapsed = ++this.frame / ticksPerSecond;
      result = this.simulate(1 / ticksPerSecond) || result;
    }
    this.elapsed = until;
    return result;
  }

  /** 한 틱을 계산한다. 순서는 두더지 등장 → 움직임 → 상대의 조작이다. */
  simulate(dt) {
    const event = this.events[this.spawnCount];
    if (event?.frame === this.frame) {
      this.moles[event.hole] = { state: 'up', lift: 0, age: 0, upSeconds: event.upSeconds };
      this.spawnCount++;
    }
    for (const mole of this.moles) moveMole(mole, dt);
    if (this.isRival && this.elapsed < turnSeconds) return this.playRival(dt);
  }

  /**
   * 내가 seconds초에 (x, y)를 친 것을 판정해 'hit'·'miss'를 돌려준다. 칠 수 없는 때면 undefined다.
   * 기준은 처리한 시각이 아니라 실제로 누른 시각이다. 그래야 화면이 끊겨도 제때 친 타격이 인정된다.
   */
  strikeAt(x, y, seconds) {
    if (this.isRival || seconds < 0 || seconds >= turnSeconds) return;
    if (this.swing && seconds - this.swing.start < swingSeconds - timeTolerance) return;
    // 화면이 입력보다 먼저 그려져 시간이 지나갔다면, 앞선 타격만 다시 넣어 누른 순간의 상태를 되살린다.
    if (seconds < this.elapsed) {
      this.reset();
      for (const input of this.inputs) {
        this.advanceTo(input.start);
        this.strike(input.x, input.y);
      }
    }
    this.advanceTo(seconds);
    const result = this.strike(x, y);
    if (result) this.inputs.push(this.swing);
    return result;
  }

  /** (x, y)에 맞는 두더지의 구멍 번호를 찾는다. 없으면 -1이다. */
  findHitHole(x, y) {
    return this.moles.findIndex(({ state, lift }, i) => {
      const hole = holes[i];
      if (lift < 0.12 || state === 'hit') return false;
      // 올라온 머리 끝부터 구멍 앞 테두리까지를 감싸는 타원 안이면 맞은 것으로 본다.
      const top = hole.y + hole.scale * (52 - 178 * lift);
      const bottom = hole.y + 66 * hole.scale;
      return (
        ((x - hole.x) / (109 * hole.scale)) ** 2 +
          ((y - (top + bottom) / 2) / ((bottom - top) / 2 + 8 * hole.scale)) ** 2 <=
        1
      );
    });
  }

  /** 지금 시각에 망치를 휘두르고 맞았으면 점수를 올린다. 나와 상대가 함께 쓰는 판정이다. */
  strike(x, y) {
    if (this.cooldown > timeTolerance || this.elapsed >= turnSeconds) return;
    this.swing = { x, y, start: this.elapsed };
    const holeIndex = this.findHitHole(x, y);
    if (holeIndex === -1) return 'miss';
    const mole = this.moles[holeIndex];
    Object.assign(mole, { state: 'hit', hitLift: mole.lift, age: 0 });
    this.score += pointsPerHit;
    return 'hit';
  }

  /**
   * 상대가 노릴 두더지를 골라 망치의 이동 계획을 만든다. 노릴 것이 없으면 null이다.
   * 눈에 보인 뒤에야 반응하고 먼 곳은 늦게 닿으므로, 사람처럼 놓치는 두더지가 생긴다.
   */
  chooseRivalTarget() {
    const holeIndex = this.moles.findIndex(
      (mole) => mole.state === 'up' && mole.age > 0.13 && !mole.tried,
    );
    if (holeIndex === -1) return null;
    const target = this.moles[holeIndex];
    // 한 번 노린 두더지는 놓쳐도 다시 노리지 않는다.
    target.tried = true;
    const hole = holes[holeIndex];
    // 매번 정확히 한가운데를 치지 않도록 겨냥 위치를 조금 흩뜨린다.
    const x = hole.x + (this.random() - 0.5) * 56;
    const y = hole.y - 18 + (this.random() - 0.5) * 30;
    const reactionSeconds = this.rivalReaction + this.random() * 0.06;
    const travelSeconds = 0.12 + Math.hypot(x - this.mallet.x, y - this.mallet.y) / 5500;
    return {
      target,
      holeIndex,
      x,
      y,
      fromX: this.mallet.x,
      fromY: this.mallet.y,
      start: this.elapsed + reactionSeconds,
      travelSeconds,
    };
  }

  /** 상대의 한 틱. 목표를 고르고, 망치를 옮기고, 도착했을 때 아직 있으면 친다. */
  playRival(dt) {
    this.rivalDelay -= dt;
    if (this.rivalDelay > 0) return;
    this.aim ??= this.chooseRivalTarget();
    if (!this.aim) return;
    const { target, holeIndex, x, y, fromX, fromY, start, travelSeconds } = this.aim;
    if (target.state === 'down') {
      this.aim = null;
      return;
    }
    if (this.elapsed < start) return;
    const progress = Math.min(1, (this.elapsed - start) / travelSeconds);
    this.mallet.x = fromX + (x - fromX) * ease(progress);
    // 옮기는 동안 망치를 살짝 들어 올려 호를 그리게 한다.
    this.mallet.y = fromY + (y - fromY) * ease(progress) - Math.sin(progress * Math.PI) * 46;
    if (progress < 1) return;
    this.aim = null;
    // 늦었으면 빈 구멍을 치지 않고 곧바로 다음 목표를 찾는다.
    if (this.findHitHole(x, y) !== holeIndex) {
      this.rivalDelay = 0.04;
      return;
    }
    // 친 뒤에는 자세를 고치는 시간이 든다. 줄이면 상대가 더 자주 쳐서 점수가 오른다.
    this.rivalDelay = 0.83 + this.random() * 0.06;
    return this.strike(x, y);
  }
}
