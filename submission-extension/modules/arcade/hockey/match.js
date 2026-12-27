// 에어하키의 규칙과 물리를 담은 순수 모델. 화면·입력·전송은 전혀 모른다.
// timeline.js가 1/240초마다 tick()을 부르고, index.js는 상태를 읽어 그리기만 한다.
// 좌표는 960 × 480 경기면 기준이고 y는 아래로 갈수록 커진다. 왼쪽이 나, 오른쪽이 상대(CPU)다.

export const RINK_WIDTH = 960;
export const RINK_HEIGHT = 480;
export const PUCK_RADIUS = 19;
export const MALLET_RADIUS = 32;
export const WINNING_SCORE = 3;
// 240Hz면 퍽과 손잡이가 최고 속도로 마주 와도 한 틱에 퍽 반지름보다 적게 움직여 서로 뚫고 지나가지 않는다.
export const TICK_SECONDS = 1 / 240;

// ── 난도와 손맛을 정하는 값 (속도 단위: 경기면 좌표/초) ──
const PLAYER_SPEED = 1540;
const CPU_SPEED = 430;
const CPU_SWING_SPEED = 650;
const PUCK_MAX_SPEED = 1660;
const CPU_SERVE_DELAY = 0.64;
const GOAL_PAUSE_SECONDS = 1.15;
const STUCK_LIMIT_SECONDS = 2.5;

const GOAL_HALF_HEIGHT = 86;
const CENTER_Y = RINK_HEIGHT / 2;
const CPU_HOME_X = RINK_WIDTH - 124;
const CONTACT_DISTANCE = MALLET_RADIUS + PUCK_RADIUS;

/** 값을 min과 max 사이로 제한한다. */
const clamp = (value, min, max) => Math.max(min, Math.min(value, max));

/** 멈춰 있는 물체(퍽·손잡이) 하나를 만든다. */
const createBody = (x, y) => ({ x, y, vx: 0, vy: 0 });

/**
 * 손잡이를 목표 지점 쪽으로 한 틱 옮긴다.
 * 순간 이동 대신 속도로 움직여야 퍽을 칠 때 그 속도가 힘으로 전달된다.
 */
function moveMallet(mallet, target, onLeftSide, maxSpeed) {
  // 각자 자기 진영을 벗어나지 못하게 목표부터 제한한다.
  const minX = onLeftSide ? MALLET_RADIUS : RINK_WIDTH / 2 + MALLET_RADIUS;
  const maxX = onLeftSide ? RINK_WIDTH / 2 - MALLET_RADIUS : RINK_WIDTH - MALLET_RADIUS;
  const x = clamp(target.x, minX, maxX);
  const y = clamp(target.y, MALLET_RADIUS, RINK_HEIGHT - MALLET_RADIUS);
  const distance = Math.hypot(x - mallet.x, y - mallet.y) || 1;
  // 1 / TICK_SECONDS로 제한하면 가까운 목표를 지나치지 않고 정확히 멈춘다.
  const rate = Math.min(1 / TICK_SECONDS, maxSpeed / distance);
  mallet.vx = (x - mallet.x) * rate;
  mallet.vy = (y - mallet.y) * rate;
  mallet.x += mallet.vx * TICK_SECONDS;
  mallet.y += mallet.vy * TICK_SECONDS;
}

/** 위아래 벽이 없다고 치고 계산한 y를, 벽에 튕긴 뒤의 실제 y로 접어 넣는다. */
function reflectY(y) {
  const span = RINK_HEIGHT - 2 * PUCK_RADIUS;
  const offset = (((y - PUCK_RADIUS) % (2 * span)) + 2 * span) % (2 * span);
  return RINK_HEIGHT - PUCK_RADIUS - Math.abs(offset - span);
}

/**
 * 한 경기의 전체 상태.
 * phase 흐름: serve(서브 대기) → play(랠리) → goal(득점 표시) → serve … → end(3점 선승)
 * side·winner는 0이 나, 1이 상대다.
 */
export class Match {
  /** onSound(종류, 세기)는 충돌음 알림, random은 CPU 판단용 난수(재생하려면 시드 난수를 넣는다). */
  constructor(onSound = () => {}, random = Math.random) {
    this.onSound = onSound;
    this.random = random;
    this.score = [0, 0];
    this.winner = undefined;
    this.serve(0);
  }

  /** 퍽과 손잡이를 제자리로 돌리고 side 쪽에 서브를 준다. */
  serve(side) {
    this.player = createBody(120, CENTER_Y);
    this.playerTarget = createBody(120, CENTER_Y);
    // 새 서브마다 마우스로 손잡이를 다시 잡아야 한다. 판정은 timeline.js의 applyAction에 있다.
    this.mouseReady = false;
    this.cpu = createBody(RINK_WIDTH - 120, CENTER_Y);
    this.cpuTarget = createBody(RINK_WIDTH - 120, CENTER_Y);
    this.puck = createBody(side ? RINK_WIDTH - 300 : 300, CENTER_Y);
    this.puckAngle = 0;
    this.puckSpin = 0;
    this.phase = 'serve';
    this.side = side;
    // 아래는 모두 초 단위 타이머다.
    this.phaseDelay = side ? CPU_SERVE_DELAY : 0;
    this.cpuPlanDelay = 0;
    this.cpuSwingTime = 0;
    this.stuckTime = 0;
  }

  /** CPU가 다음에 갈 곳을 정한다. 매 틱 부르지 않아 사람처럼 반응이 늦고 가끔 빗나간다. */
  planCpuMove() {
    const { puck, cpu, random } = this;
    const incoming = puck.vx > 80;
    const arrival = incoming ? clamp((CPU_HOME_X - puck.x) / puck.vx, 0, 0.64) : 0;
    const arrivalY = reflectY(puck.y + arrival * puck.vy);
    // 기본은 수비: 골문 앞으로 돌아가되 각도를 조금씩 잘못 읽는다.
    this.cpuTarget.x = CPU_HOME_X;
    this.cpuTarget.y = CENTER_Y + clamp(arrivalY - CENTER_Y, -87, 87) + (random() - 0.5) * 54;

    const hittable =
      puck.x > RINK_WIDTH / 2 - 20 &&
      puck.vx > -320 &&
      (puck.vx < 320 || puck.x > RINK_WIDTH * 0.72);
    if (!hittable) return;

    const puckIsBehind = puck.x > cpu.x + 12 && cpu.x < RINK_WIDTH - MALLET_RADIUS - 3;
    if (puckIsBehind) {
      // 바로 치면 자책골이 되므로 퍽 뒤로 돌아간다.
      this.cpuTarget.x = RINK_WIDTH - MALLET_RADIUS;
      this.cpuTarget.y = puck.y + (puck.y < CENTER_Y ? 78 : -78);
      return;
    }
    // 공격: 32%는 벽치기, 나머지는 골문 안 임의 지점을 노리고 퍽 너머까지 휘두른다.
    const bankShot = random() < 0.32;
    const aimY = bankShot
      ? puck.y < CENTER_Y
        ? -CENTER_Y
        : RINK_HEIGHT + CENTER_Y
      : CENTER_Y + (random() - 0.5) * 170;
    const slope = clamp((aimY - puck.y) / puck.x, -0.84, 0.84);
    const lead = clamp((cpu.x - puck.x) / 700, 0, 0.18);
    this.cpuTarget.x = puck.x - 62;
    this.cpuTarget.y = reflectY(puck.y + lead * puck.vy) - slope * 45 + (random() - 0.5) * 20;
    this.cpuSwingTime = 0.24;
  }

  /** 손잡이와 퍽이 닿았으면 겹침을 풀고 퍽을 튕겨 낸다. 첫 타격이 서브를 랠리로 바꾼다. */
  hitPuck(mallet) {
    const { puck } = this;
    const dx = puck.x - mallet.x;
    const dy = puck.y - mallet.y;
    const distance = Math.hypot(dx, dy);
    if (distance >= CONTACT_DISTANCE) return;
    const normalX = dx / distance;
    const normalY = dy / distance;
    puck.x = mallet.x + normalX * CONTACT_DISTANCE;
    puck.y = mallet.y + normalY * CONTACT_DISTANCE;

    // 이미 멀어지는 중이면 위치만 바로잡는다. 다시 치면 힘이 두 번 더해진다.
    const closingSpeed = (mallet.vx - puck.vx) * normalX + (mallet.vy - puck.vy) * normalY;
    if (closingSpeed <= 0) return;
    puck.vx += 1.88 * closingSpeed * normalX;
    puck.vy += 1.88 * closingSpeed * normalY;
    // 스치듯 치면 손잡이의 옆 방향 움직임이 조금만 전달되고 퍽이 회전한다.
    const slip = clamp(
      (mallet.vy - puck.vy) * normalX - (mallet.vx - puck.vx) * normalY,
      -700,
      700,
    );
    puck.vx -= 0.04 * slip * normalY;
    puck.vy += 0.04 * slip * normalX;
    this.puckSpin = slip * 0.021;
    const speedLimit = Math.min(1, PUCK_MAX_SPEED / Math.hypot(puck.vx, puck.vy));
    puck.vx *= speedLimit;
    puck.vy *= speedLimit;
    this.phase = 'play';
    this.onSound('strike', closingSpeed);
  }

  /** 벽 하나와의 충돌. normal은 벽에서 경기면 안쪽을 향하는 방향, distance는 벽까지 거리다. */
  bounceOffWall(normalX, normalY, distance) {
    if (distance >= PUCK_RADIUS) return;
    const { puck } = this;
    puck.x += (PUCK_RADIUS - distance) * normalX;
    puck.y += (PUCK_RADIUS - distance) * normalY;
    const speed = puck.vx * normalX + puck.vy * normalY;
    if (speed >= 0) return;
    puck.vx -= 1.91 * speed * normalX;
    puck.vy -= 1.91 * speed * normalY;
    this.onSound('rail', -speed);
  }

  /** 벽과 골문 기둥에 튕기고, 퍽이 골문을 완전히 지나면 득점으로 처리한다. */
  checkWallsAndGoals() {
    const { puck } = this;
    this.bounceOffWall(0, 1, puck.y);
    this.bounceOffWall(0, -1, RINK_HEIGHT - puck.y);
    for (const wallX of [0, RINK_WIDTH]) {
      if (Math.abs(puck.y - CENTER_Y) >= GOAL_HALF_HEIGHT) {
        this.bounceOffWall(wallX ? -1 : 1, 0, wallX ? RINK_WIDTH - puck.x : puck.x);
        continue;
      }
      // 골문 높이에는 벽이 없으므로 가까운 기둥 모서리와의 충돌만 본다.
      const postY = CENTER_Y + (puck.y < CENTER_Y ? -GOAL_HALF_HEIGHT : GOAL_HALF_HEIGHT);
      const dx = puck.x - wallX;
      const dy = puck.y - postY;
      const distance = Math.hypot(dx, dy);
      if (distance > 0) this.bounceOffWall(dx / distance, dy / distance, distance);
    }
    if (puck.x <= -PUCK_RADIUS || puck.x >= RINK_WIDTH + PUCK_RADIUS) {
      this.winner = puck.x < 0 ? 1 : 0;
      this.score[this.winner]++;
      this.phase = 'goal';
      this.phaseDelay = GOAL_PAUSE_SECONDS;
      this.onSound('goal', 1000);
    }
  }

  /** 벽과 손잡이 사이에 낀 퍽을 빼내고, 오래 멈춰 있으면 가까운 쪽 서브로 다시 시작한다. */
  releaseStuckPuck() {
    const { player, cpu, puck } = this;
    for (const mallet of [player, cpu]) {
      const dx = puck.x - mallet.x;
      const dy = puck.y - mallet.y;
      if (Math.hypot(dx, dy) < CONTACT_DISTANCE - 1) {
        // 눌린 방향으로는 벽에 막히므로 그 옆 방향으로 밀어낸다.
        if (Math.abs(dx) > Math.abs(dy)) puck.vy = (dy < 0 ? -1 : 1) * 470;
        else puck.vx = (dx < 0 ? -1 : 1) * 470;
      }
    }
    const nearlyStopped = Math.hypot(puck.vx, puck.vy) < 45;
    this.stuckTime = nearlyStopped ? this.stuckTime + TICK_SECONDS : 0;
    if (this.stuckTime > STUCK_LIMIT_SECONDS) this.serve(puck.x < RINK_WIDTH / 2 ? 0 : 1);
  }

  /** 경기를 1/240초 진행한다. 순서를 바꾸면 같은 입력에서도 경기 결과가 달라진다. */
  tick() {
    if (this.phase === 'end') return;
    this.phaseDelay -= TICK_SECONDS;
    if (this.phase === 'goal') {
      if (this.phaseDelay > 0) return;
      // 실점한 쪽이 다음 서브를 받는다.
      if (this.score[this.winner] === WINNING_SCORE) this.phase = 'end';
      else this.serve(1 - this.winner);
      return;
    }

    const { player, cpu, puck } = this;
    moveMallet(player, this.playerTarget, true, PLAYER_SPEED);
    this.cpuPlanDelay -= TICK_SECONDS;
    this.cpuSwingTime -= TICK_SECONDS;
    // 내 서브 중에는 CPU가 움직이지 않고, 자기 서브는 잠깐 기다린 뒤 시작한다.
    const cpuMayAct = this.phaseDelay <= 0 && (this.phase === 'play' || this.side);
    if (this.cpuPlanDelay <= 0 && cpuMayAct) {
      this.planCpuMove();
      this.cpuPlanDelay = 0.084 + this.random() * 0.074;
    }
    moveMallet(cpu, this.cpuTarget, false, this.cpuSwingTime > 0 ? CPU_SWING_SPEED : CPU_SPEED);

    puck.x += puck.vx * TICK_SECONDS;
    puck.y += puck.vy * TICK_SECONDS;
    // 공기 테이블이라 마찰은 아주 작게 준다.
    puck.vx *= 0.99934;
    puck.vy *= 0.99934;
    this.puckAngle += this.puckSpin * TICK_SECONDS;
    this.puckSpin *= 0.998;

    this.hitPuck(player);
    this.hitPuck(cpu);
    this.checkWallsAndGoals();
    // 방금 골이 났다면 phase가 goal이므로 끼임 처리를 건너뛴다.
    if (this.phase === 'play') this.releaseStuckPuck();
  }
}
