// 입력을 실제 발생 시각에 맞춰 Match에 적용하는 층. index.js가 만들고 프레임마다 advance()를 부른다.
//
// 왜 필요한가: 화면이 버벅이면 keyup이나 포인터 묶음이 프레임보다 늦게 도착한다. 도착한 순서대로
// 적용하면 같은 조작도 화면 속도에 따라 결과가 달라진다. 그래서 늦은 입력이 오면 1초 간격 저장
// 지점으로 돌아가 그 시각부터 다시 계산한다. 이벤트 timeStamp와 프레임 시각은 기준점이 같다.

import { Match, MALLET_RADIUS, TICK_SECONDS } from './match.js';

const TICKS_PER_SECOND = Math.round(1 / TICK_SECONDS);
const KEYBOARD_SPEED = 880;
// 이 거리 안으로 마우스가 와야 손잡이를 잡은 것으로 본다.
const MOUSE_PICKUP_DISTANCE = MALLET_RADIUS * 1.5;

/** 한 경기의 입력 기록과 되감기를 관리한다. 시각은 모두 밀리초다. */
export class Timeline {
  /** onSound는 충돌음 알림. seed가 같고 입력이 같으면 경기 결과도 같다. */
  constructor(startTime, onSound, seed = 1 + Math.floor(Math.random() * 2147483646)) {
    this.startTime = startTime;
    this.pausedAt = null;
    this.tick = 0;
    this.actions = [];
    this.nextAction = 0;
    this.heldKeys = new Set();
    this.checkpoints = [];
    this.rewindTo = Infinity;
    this.seed = seed;
    const lastSoundTick = {};
    this.match = new Match(
      (kind, speed) => {
        // 되감아 다시 계산하는 구간의 소리는 이미 났으므로 한 번 더 내지 않는다.
        if (this.tick > (lastSoundTick[kind] ?? -1)) {
          lastSoundTick[kind] = this.tick;
          onSound(kind, speed);
        }
      },
      () => this.nextRandom(),
    );
    this.saveCheckpoint();
  }

  /** CPU용 시드 난수. 되감았을 때 CPU가 같은 선택을 하도록 seed도 저장 지점에 넣는다. */
  nextRandom() {
    this.seed = (this.seed * 48271) % 2147483647;
    return this.seed / 2147483647;
  }

  /** 시각을 경기 시작부터 센 틱 번호로 바꾼다. */
  tickAt(time) {
    return Math.max(0, Math.floor(((time - this.startTime) * TICKS_PER_SECOND) / 1000));
  }

  /** 입력 하나를 시간순으로 끼워 넣는다. 이미 지난 시각의 입력이면 되감기를 예약한다. */
  input(time, action) {
    if (this.pausedAt !== null) return;
    const at = time - this.startTime;
    const tick = this.tickAt(time);
    let index = this.actions.length;
    while (index && this.actions[index - 1].at > at) index--;
    this.actions.splice(index, 0, { at, tick, ...action });
    if (tick < this.tick) this.rewindTo = Math.min(tick, this.rewindTo);
  }

  /** 일시 정지를 켜고 끈다. 멈춘 시간만큼 시작 시각을 미뤄 경기 시간에서 뺀다. */
  setPaused(time, paused) {
    if (paused && this.pausedAt === null) {
      // 누르고 있던 키의 keyup은 가려진 동안 오지 않을 수 있어 먼저 입력을 모두 놓는다.
      this.input(time, { clear: true });
      this.pausedAt = time;
    } else if (!paused && this.pausedAt !== null) {
      this.startTime += Math.max(0, time - this.pausedAt);
      this.pausedAt = null;
    }
  }

  /** 되감을 수 있도록 현재 상태를 통째로 복사해 둔다. 함수인 onSound·random은 복사할 수 없어 뺀다. */
  saveCheckpoint() {
    const { onSound, random, ...matchState } = this.match;
    this.checkpoints.push({
      matchState: structuredClone(matchState),
      heldKeys: new Set(this.heldKeys),
      tick: this.tick,
      nextAction: this.nextAction,
      seed: this.seed,
    });
  }

  /** rewindTo 이전의 가장 가까운 저장 지점으로 돌아간다. */
  restoreCheckpoint() {
    while (this.checkpoints.at(-1).tick > this.rewindTo) this.checkpoints.pop();
    const saved = this.checkpoints.at(-1);
    // 같은 지점으로 또 돌아올 수 있으므로 저장본이 아니라 복사본을 넣는다.
    Object.assign(this.match, structuredClone(saved.matchState));
    this.heldKeys = new Set(saved.heldKeys);
    this.tick = saved.tick;
    this.nextAction = saved.nextAction;
    this.seed = saved.seed;
    this.rewindTo = Infinity;
  }

  /** 입력 하나를 해당 틱의 경기 상태에 반영한다. 종류는 clear, key, 좌표(마우스·터치) 세 가지다. */
  applyAction(action) {
    const { match } = this;
    if (action.clear) {
      this.heldKeys.clear();
      match.mouseReady = false;
      match.playerTarget = { x: match.player.x, y: match.player.y };
      return;
    }
    if (action.key) {
      if (action.down) this.heldKeys.add(action.key);
      else this.heldKeys.delete(action.key);
      return;
    }
    if (match.phase === 'goal') return;
    // 시작 버튼이나 지난 랠리 자리에 남은 커서가 곧바로 서브하지 않도록, 손잡이 근처로 오거나
    // 새로 누를 때까지 무시한다. 화면이 아니라 입력 틱에서 판정해야 프레임이 늦어도 결과가 같다.
    if (action.mouse && !match.mouseReady) {
      const distance = Math.hypot(action.x - match.player.x, action.y - match.player.y);
      if (!action.press && distance > MOUSE_PICKUP_DISTANCE) return;
      match.mouseReady = true;
    }
    match.playerTarget.x = action.x;
    match.playerTarget.y = action.y;
  }

  /** 누르고 있는 방향키를 손잡이 목표로 바꾼다. 키보드는 좌표가 없어 매 틱 조금 앞을 목표로 준다. */
  steerWithKeys() {
    const { match, heldKeys } = this;
    if (!heldKeys.size) return;
    const right = heldKeys.has('ArrowRight') - heldKeys.has('ArrowLeft');
    const down = heldKeys.has('ArrowDown') - heldKeys.has('ArrowUp');
    match.playerTarget.x = match.player.x + right * TICK_SECONDS * KEYBOARD_SPEED;
    match.playerTarget.y = match.player.y + down * TICK_SECONDS * KEYBOARD_SPEED;
  }

  /** time까지 경기를 진행한다. 늦은 입력이 있었다면 되감은 뒤 다시 계산한다. */
  advance(time) {
    // 되감기 전에 목표를 정해야 화면에 이미 보인 시점보다 뒤로 가지 않는다.
    const targetTick = Math.max(this.tick, this.tickAt(this.pausedAt ?? time));
    if (this.rewindTo < this.tick) this.restoreCheckpoint();
    while (this.tick < targetTick && this.match.phase !== 'end') {
      while (this.actions[this.nextAction]?.tick === this.tick) {
        this.applyAction(this.actions[this.nextAction++]);
      }
      this.steerWithKeys();
      this.match.tick();
      this.tick++;
      if (this.tick % TICKS_PER_SECOND === 0) this.saveCheckpoint();
    }
  }
}
