// 과녁 사격의 규칙과 계산만 담은 모델. 화면(DOM), 소리, 전송은 다루지 않는다.
// index.js가 한 판마다 ShootingRange를 하나 만들고 매 프레임 advance()로 시간을 흘린다.
// 좌표 단위는 모두 기기 그림 기준 1200 x 800이고, 시간은 이름에 Ms가 붙은 것만 밀리초, 나머지는 초다.

/** 동전 하나로 쏠 수 있는 발수. */
export const SHOTS = 5;

// 과녁 레일. 위층일수록 과녁이 작고 빠르며 점수가 높다.
// y: 과녁 중심 높이, hinge: 과녁이 넘어가는 축(레일) 높이, spacing: 과녁 간격,
// travel: 좌우로 움직이는 폭, angularSpeed: 왕복 각속도(음수면 반대 방향으로 출발).
// 최고 속도는 travel x |angularSpeed|이므로 난도를 바꿀 때는 이 두 값을 고친다.
const rows = [
  { y: 223, hinge: 248, points: 30, count: 1, spacing: 0, radius: 22, travel: 180, angularSpeed: 1.4 },
  { y: 303, hinge: 329, points: 20, count: 2, spacing: 390, radius: 23, travel: 100, angularSpeed: -2.05 },
  { y: 385, hinge: 412, points: 15, count: 4, spacing: 192, radius: 24, travel: 64, angularSpeed: 2.88 },
  { y: 472, hinge: 503, points: 10, count: 5, spacing: 162, radius: 28, travel: 42, angularSpeed: -3.2 },
];

/** 기기 그림의 크기와 조준 영역의 위쪽 끝, 과녁 레일. 화면 배치도 이 값을 쓴다. */
export const CABINET = { width: 1200, height: 800, aimTop: 130, rows };

/** 발사 반동이 이어지는 시간(초). 화면도 이 시간 동안만 총을 다시 그린다. */
export const RECOIL_SECONDS = 0.24;

const FLIGHT_SECONDS = 0.136; // 코르크가 총구에서 과녁까지 날아가는 시간
const RELOAD_MS = 460; // 발사 후 다음 발까지 기다리는 시간
const GUN_PIVOT = { x: 600, y: 732 }; // 총이 회전하는 중심. style.css의 #gun 위치와 맞물린다.
const AIM_BOUNDS = { left: 95, right: 1105, top: CABINET.aimTop, bottom: 510 };

const targetLayout = rows.flatMap(({ y, spacing, points, count, radius }, row) =>
  Array.from({ length: count }, (_, column) => ({
    y,
    row,
    offset: (column - (count - 1) / 2) * spacing,
    points,
    radius,
  })),
);

/** 만점. 한 번 넘어간 과녁은 다시 서지 않으므로 점수가 높은 과녁부터 발수만큼 더한 값이다. */
export const MAX_SCORE = targetLayout
  .map((target) => target.points)
  .sort((a, b) => b - a)
  .slice(0, SHOTS)
  .reduce((sum, points) => sum + points, 0);

// 점수별 경품. min점 이상이면 받는다. 낮은 점수부터 적어야 하며, gift는 style.css의 클래스 이름이다.
// 점수나 이름을 바꾸면 도움말(../tutorial/shoot/index.js)의 문구도 함께 고친다.
export const PRIZES = [
  { min: 10, gift: 'candy', name: '딸기 사탕' },
  { min: 40, gift: 'cat', name: '고양이 키링' },
  { min: 80, gift: 'bunny', name: '토끼 인형' },
];
export const NO_PRIZE = { gift: 'empty', name: '경품 없음' };

/** 점수에 맞는 경품을 고른다. 가장 낮은 기준에도 못 미치면 NO_PRIZE다. */
export function prizeFor(score) {
  return PRIZES.findLast(({ min }) => score >= min) ?? NO_PRIZE;
}

/** 값을 최솟값과 최댓값 사이로 제한한다. */
function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

/** 주어진 시각의 레일 중심 x. 양 끝에서 자연스럽게 느려지도록 사인 곡선으로 왕복한다. */
function railCenterAt({ travel, angularSpeed }, time) {
  return CABINET.width / 2 + travel * Math.sin(time * angularSpeed);
}

/** 주어진 시각의 과녁 중심 x. 명중 판정과 자동 조준이 현재가 아닌 시각의 위치를 물을 때 쓴다. */
function targetXAt(target, time) {
  return railCenterAt(rows[target.row], time) + target.offset;
}

/** 사격 한 판. 조준, 발사, 명중, 재장전, 자동 플레이를 계산한다. */
export class ShootingRange {
  /** random은 자동 플레이가 과녁과 오차를 정할 때만 쓴다. 검증에서는 고정된 난수를 넣는다. */
  constructor(random = Math.random) {
    this.random = random;
    this.time = 0;
    this.hits = 0;
    this.score = 0;
    this.ammo = SHOTS;
    this.aimX = GUN_PIVOT.x;
    this.aimY = (rows[1].y + rows[2].y) / 2;
    this.shot = null; // 날아가는 중이거나 재장전 중인 한 발
    this.readyAtMs = 0; // 직접 플레이에서 다음 발을 쏠 수 있는 시각
    this.autoAim = null; // 자동 플레이가 겨누는 중인 한 발의 계획
    this.railCenters = rows.map((rail) => railCenterAt(rail, 0));
    this.targets = targetLayout.map((target, index) => ({
      ...target,
      index,
      hitAt: null, // 맞은 시각. null이면 아직 서 있다.
    }));
  }

  /** 조준점을 옮긴다. 과녁판 밖은 겨눌 수 없다. */
  aimAt(x, y) {
    this.aimX = clamp(x, AIM_BOUNDS.left, AIM_BOUNDS.right);
    this.aimY = clamp(y, AIM_BOUNDS.top, AIM_BOUNDS.bottom);
  }

  /** 총열의 각도, 길이, 총구 위치. 그림을 그릴 때와 코르크의 출발점을 정할 때 함께 쓴다. */
  get barrel() {
    const age = this.shot?.age ?? 1;
    const recoil =
      age < RECOIL_SECONDS ? Math.sin((age / RECOIL_SECONDS) * Math.PI) * Math.exp(-9 * age) : 0;
    const angle = Math.atan2(this.aimX - GUN_PIVOT.x, GUN_PIVOT.y - this.aimY);
    // 멀리 겨눌수록 총열을 길게 보이되, 총구가 맨 앞 레일을 가리기 전에 길이를 제한한다.
    const reach = 162 + (415 - this.aimY) * 0.36 + Math.abs(this.aimX - GUN_PIVOT.x) * 0.18;
    const limit = (189 - 34 * Math.abs(Math.sin(angle))) / Math.cos(angle);
    const length = Math.min(reach, limit) - 47 * recoil;
    return {
      angle,
      length,
      x: GUN_PIVOT.x + Math.sin(angle) * length,
      y: GUN_PIVOT.y - Math.cos(angle) * length,
    };
  }

  /**
   * 한 발을 쏜다. 쏘지 못하는 상태면 false를 돌려준다.
   * 직접 플레이는 입력 시각(정지 시간을 뺀 밀리초)을 넘긴다. 화면이 끊겨도 재장전 460ms를
   * 정확히 지키기 위해서다. 자동 플레이는 넘기지 않고, 앞 발의 재장전이 끝났는지만 본다.
   */
  fire(inputMs) {
    const reloading = inputMs === undefined ? this.shot : inputMs < this.readyAtMs;
    if (!this.ammo || reloading) return false;
    if (inputMs !== undefined) {
      // 프레임이 늦으면 재장전 시간은 지났는데 앞 코르크가 아직 날아가는 중일 수 있다.
      // 그대로 덮어쓰면 앞 발의 명중이 사라지므로 착탄까지 먼저 계산한다.
      if (this.shot && !this.shot.landed) this.advance(FLIGHT_SECONDS - this.shot.age);
      this.shot = null;
      this.readyAtMs = inputMs + RELOAD_MS;
    }
    this.ammo--;
    const muzzle = this.barrel;
    this.shot = {
      x: this.aimX,
      y: this.aimY,
      fromX: muzzle.x,
      fromY: muzzle.y,
      age: 0,
      landed: false,
    };
    return true;
  }

  /** 지금 그릴 코르크의 위치, 크기, 회전. 쏜 코르크가 없으면 null이다. */
  get cork() {
    const shot = this.shot;
    if (!shot) return null;
    const { x, y, fromX, fromY, age } = shot;
    const progress = age / FLIGHT_SECONDS;
    if (progress < 1) {
      return {
        x: fromX + (x - fromX) * progress,
        y: fromY + (y - fromY) * progress - 48 * progress * (1 - progress),
        scale: 1 - 0.58 * progress,
        angle: 0,
      };
    }
    // 착탄 뒤에는 뒤판에서 튕겨 나와 앞턱 뒤로 떨어진다.
    const sinceImpact = age - FLIGHT_SECONDS;
    return {
      x: x + shot.bounce * sinceImpact,
      y: y - 92 * sinceImpact + 5200 * sinceImpact * sinceImpact,
      scale: 0.42 + 0.3 * sinceImpact,
      angle: shot.bounce * 0.13 * sinceImpact,
    };
  }

  /**
   * 자동 플레이가 다음에 쏠 과녁, 겨누는 시간, 조준 오차를 정한다.
   * 난수를 뽑는 순서(과녁, 시간, 가로 오차, 세로 오차)가 바뀌면 같은 난수라도 결과가 달라진다.
   */
  planAutoShot() {
    const standing = this.targets.filter((target) => target.hitAt === null);
    const target = standing[Math.floor(this.random() * standing.length)];
    const duration = 0.66 + this.random() * 0.34;
    // 난수 두 개를 더해 작은 오차가 큰 오차보다 자주 나오게 한다. 78을 키우면 상대가 더 자주 빗맞힌다.
    const aimError = () => (this.random() + this.random() - 1) * 78;
    this.autoAim = {
      fromX: this.aimX,
      fromY: this.aimY,
      target,
      startedAt: this.time,
      duration,
      errorX: aimError(),
      errorY: aimError() * 0.83,
    };
  }

  /** 자동 플레이의 조준점을 과녁 쪽으로 옮기고, 조준이 끝나면 쏜다. 쏜 프레임에만 true다. */
  followAutoAim() {
    const { fromX, fromY, target, startedAt, duration, errorX, errorY } = this.autoAim;
    const progress = Math.min(1, (this.time - startedAt) / duration);
    const ease = progress * progress * (3 - 2 * progress);
    // 코르크가 날아가는 동안 과녁도 움직이므로 비행 시간의 절반만큼 뒤의 위치를 겨눈다.
    const leadX = targetXAt(target, this.time + FLIGHT_SECONDS * 0.5);
    this.aimAt(fromX + (leadX + errorX - fromX) * ease, fromY + (target.y + errorY - fromY) * ease);
    if (progress < 1) return false;
    this.autoAim = null;
    return this.fire();
  }

  /**
   * 시간을 흘려 과녁과 코르크를 움직이고, 이번에 일어난 일을 돌려준다.
   * 'hit' 명중, 'miss' 빗나감, 'ready' 재장전 끝, 'done' 마지막 발까지 끝. 아무 일도 없으면 undefined다.
   * nowMs는 직접 플레이에서만 넘기며, fire()와 같은 시계로 재장전이 끝났는지 본다.
   */
  advance(seconds, nowMs) {
    this.time += seconds;
    rows.forEach((rail, row) => {
      this.railCenters[row] = railCenterAt(rail, this.time);
    });

    const shot = this.shot;
    if (!shot) return undefined;
    shot.age += seconds;
    if (!shot.landed && shot.age >= FLIGHT_SECONDS) return this.landShot(shot);

    const reloaded = nowMs === undefined ? shot.age >= RELOAD_MS / 1000 : nowMs >= this.readyAtMs;
    if (!shot.landed || !reloaded) return undefined;
    this.shot = null;
    return this.ammo ? 'ready' : 'done';
  }

  /** 날아간 코르크의 명중을 판정하고 점수를 더한다. */
  landShot(shot) {
    // 프레임 간격과 상관없이 결과가 같도록, 지금이 아니라 실제로 닿은 시각의 과녁 위치로 판정한다.
    const impactAt = this.time - shot.age + FLIGHT_SECONDS;
    const target = this.targets.find(
      (candidate) =>
        candidate.hitAt === null &&
        Math.hypot(targetXAt(candidate, impactAt) - shot.x, candidate.y - shot.y) <=
          candidate.radius,
    );
    shot.landed = true;
    if (!target) {
      shot.bounce = (shot.x - GUN_PIVOT.x) * -0.25 || 80;
      return 'miss';
    }
    shot.bounce = (shot.x - targetXAt(target, impactAt)) * 3;
    target.hitAt = impactAt;
    this.hits++;
    this.score += target.points;
    return 'hit';
  }
}
