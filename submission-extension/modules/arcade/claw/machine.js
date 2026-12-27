/**
 * 인형뽑기의 물리 모델. 집게 이동, 인형 더미, 잡기와 미끄러짐을 계산한다.
 * index.js가 만들어 쓰며 화면 요소는 전혀 모른다. 충돌 계산은 Matter.js,
 * 천이 눌리는 모양은 stuffing.js에 맡긴다.
 * 성공 여부를 난수로 정하지 않는다. 두 집게발이 실제로 닿아 버티는 힘으로만 결정된다.
 * 좌표는 기계 그림(1200×800) 기준이고 시간 단위는 모두 초다.
 */
import { Stuffing } from './stuffing.js';
import Matter from './vendor/matter.min.js';

const { Engine, Bodies, Body, Composite, Constraint, Vector, Query, Events } = Matter;

export const CABINET = {
  width: 1200,
  height: 800,
  homeX: 625,
  floor: 650,
  releaseX: 163,
  clipY: 664,
  motorY: 98,
};
/** plush.png 한 줄에 들어 있는 인형 수. */
export const COLUMNS = 3;
/** plush.png의 왼쪽 위부터 순서대로 적은 인형 목록. 아래 RACKS의 숫자가 이 순번이다. */
export const TOYS = [
  { name: '안경 고양이', glasses: true, w: 129, h: 154, mass: 1.02, size: 194 },
  { name: '토끼', w: 105, h: 162, mass: 0.91, size: 191 },
  { name: '펭귄', w: 121, h: 142, mass: 1.06, size: 193 },
  { name: '곰', w: 115, h: 145, mass: 1.09, size: 194 },
  { name: '병아리', w: 112, h: 122, mass: 0.82, size: 186 },
  { name: '왕관 두더지', w: 110, h: 143, mass: 1.04, size: 190 },
];

/** 난이도. squeeze는 버티는 힘, friction은 미끄러짐 저항, aimError는 자동 플레이의 조준 오차다. */
const LEVELS = {
  easy: { squeeze: 1.68, friction: 0.74, aimError: 32 },
  normal: { squeeze: 1.55, friction: 0.69, aimError: 29 },
  hard: { squeeze: 1.29, friction: 0.6, aimError: 26 },
};

// 집게가 쉬는 높이와 다 벌린 각도.
const HOME_Y = 108;
const OPEN_ANGLE = 20;
// 집게 그림의 확대 배율과, 집게 중심에서 두 어깨 축까지의 세로 거리.
const CLAW_SCALE = 1.14;
const SHOULDER_Y = 54.72;
// 빈손으로 짧게 돌아올 때도 더미가 가라앉을 시간이 남도록 정한 값.
const RETURN_SECONDS = 1.13;
const RELEASE_SECONDS = 0.96;

/** 인형을 떨어뜨릴 자리. 아래층부터 [x, y, 각도, 크기 배율]. */
const SPAWN_SLOTS = [
  [333, 550, -0.13, 1.14],
  [458, 566, 0.28, 0.83],
  [573, 560, -0.24, 1.06],
  [698, 570, 0.18, 0.85],
  [820, 562, -0.18, 1.05],
  [940, 566, 0.13, 0.82],
  [1066, 552, 0.14, 1.12],
  [385, 366, -0.27, 0.96],
  [494, 390, 0.22, 0.78],
  [624, 358, 0.08, 1.12],
  [752, 388, 0.27, 0.8],
  [865, 360, -0.26, 1.03],
  [1000, 396, 0.22, 0.97],
  [498, 244, -0.35, 0.74],
  [756, 244, 0.38, 0.73],
];
/**
 * 자리마다 놓을 인형의 TOYS 순번. 종류별 수량을 고르게 맞췄고,
 * 가라앉은 뒤에도 집을 수 있는 인형이 남는지(쉬움·보통 4~5개, 어려움 3개) 확인한 배치다.
 */
const RACKS = [
  '342134212035441',
  '310231234542144',
  '313421054243142',
  '240231354342141',
  '215431304342214',
  '340221521343441',
];

/** 값을 min과 max 사이로 제한한다. */
const clamp = (value, min, max) => Math.max(min, Math.min(value, max));
/** 0~1 진행도를 천천히 출발해 천천히 멈추는 곡선으로 바꾼다. */
const smooth = (t) => t * t * (3 - 2 * t);
/** 인형이 거의 멈췄는지 본다. */
const isCalm = ({ body }) => body.speed <= 0.65 && Math.abs(body.angularVelocity) <= 0.03;

// 게임을 다시 열어도 같은 배치가 연달아 나오지 않도록 남은 배치를 모듈에 기억한다.
// 배치 순서만 남기며 뽑은 인형이나 물리 상태는 남기지 않는다.
let previousRack;
let remainingRacks = [];

/** 아직 쓰지 않은 배치 하나를 고른다. 모두 쓰면 다시 채우되 직전 배치는 피한다. */
function nextRack() {
  if (!remainingRacks.length) remainingRacks = RACKS.slice();
  const options = remainingRacks.filter((rack) => rack !== previousRack);
  previousRack = options[Math.floor(Math.random() * options.length)];
  remainingRacks.splice(remainingRacks.indexOf(previousRack), 1);
  return previousRack;
}

/**
 * 집게 기계 한 대.
 * phase는 idle → descend → close → lift → transport → release → return → idle로 돈다.
 * 잡기에 실패해도 배출구까지 갔다가 돌아온다.
 */
export class CraneMachine {
  /**
   * @param award 인형이 배출구로 떨어졌을 때 부른다. 획득한 인형을 넘긴다.
   * @param sound 효과음 이름을 받아 재생한다.
   */
  constructor(award, sound) {
    this.award = award;
    this.sound = sound;
  }

  /** 새 판을 준비한다. 물리 세계와 인형 더미를 새로 만들고 집게를 처음 자리에 둔다. */
  reset() {
    this.rack = nextRack();
    this.engine = Engine.create({
      positionIterations: 9,
      velocityIterations: 7,
      constraintIterations: 4,
    });
    this.engine.gravity.y = 1.25;
    this.watchImpacts();
    this.world = this.engine.world;
    this.x = this.target = CABINET.homeX;
    this.vx = 0;
    this.y = HOME_Y;
    this.angle = OPEN_ANGLE;
    this.roll = 0;
    this.arms = [];
    this.phase = 'idle';
    this.grip = null;
    this.addWalls();
    this.loadStablePile();
    // 첫 화면부터 천이 눌린 모양으로 보이도록 변형만 미리 진행한다.
    for (let i = 0; i < 45; i++) this.deformToys(1 / 120);
    this.freezeToys();
  }

  /** 세게 부딪힌 인형을 출렁이게 하고 착지음을 낸다. */
  watchImpacts() {
    let lastSoundAt = 0;
    Events.on(this.engine, 'collisionStart', ({ pairs }) => {
      // 더미를 처음 쌓는 동안의 충돌은 소리와 출렁임에서 뺀다.
      if (this.phase === 'idle') return;
      for (const { bodyA, bodyB } of pairs) {
        const speed = Math.abs(bodyA.velocity.y - bodyB.velocity.y);
        if (speed < 2) continue;
        for (const body of [bodyA, bodyB]) {
          if (body.isStatic) continue;
          const toy = this.toys.find((toy) => toy.body === body);
          if (toy) toy.bounce = Math.max(toy.bounce, Math.min(0.165, speed * 0.019));
        }
      }
      // 여러 인형이 한꺼번에 닿아도 소리가 겹치지 않게 간격을 둔다.
      if (this.engine.timing.timestamp - lastSoundAt < 240) return;
      const hard = pairs.some(
        ({ bodyA, bodyB }) => Vector.magnitude(Vector.sub(bodyA.velocity, bodyB.velocity)) > 3.4,
      );
      if (hard) {
        this.sound('land');
        lastSoundAt = this.engine.timing.timestamp;
      }
    });
  }

  /** 바닥, 양쪽 벽, 배출구 칸막이, 천장을 세운다. */
  addWalls() {
    const wall = (x, y, w, h) => Bodies.rectangle(x, y, w, h, { isStatic: true, friction: 0.65 });
    // 칸막이 윗면은 그림의 배출구 턱(y=512)과 같다. 배출구 위 빈 곳에서
    // 미끄러진 인형을 받칠 수 있도록 칸막이를 높게 세웠다.
    Composite.add(this.world, [
      wall(710, 690, 940, 80),
      wall(1175, 400, 52, 900),
      wall(26, 400, 48, 900),
      wall(247, 628, 20, 232),
      wall(600, 36, 1200, 120),
    ]);
  }

  /** 안정된 더미가 나올 때까지 최대 세 번 섞고, 그래도 안 되면 흔들지 않은 기본 배치를 쓴다. */
  loadStablePile() {
    for (let attempt = 0; attempt <= 3; attempt++) {
      this.loadPile(attempt < 3);
      if (attempt === 3) break;
      // 이미 배출구로 넘어갔거나 집게가 지나갈 높이까지 쌓인 더미는 버린다.
      const usable = this.toys.every(
        ({ body }) =>
          body.position.x >= 300 &&
          body.bounds.min.y > 275 &&
          body.speed < 0.65 &&
          Math.abs(body.angularVelocity) < 0.03,
      );
      if (usable) break;
      for (const { body } of this.toys) Composite.remove(this.world, body);
      Engine.clear(this.engine);
    }
  }

  /** 인형을 떨어뜨려 쌓는다. vary가 참이면 자리, 각도, 크기를 조금씩 바꾼다. */
  loadPile(vary) {
    const jitter = (span) => (2 * Math.random() - 1) * span;
    // 맨 위 두 개는 배치 순서와 관계없이 넓은 범위에 떨어뜨린다.
    const topX = [360 + Math.random() * 240, 710 + Math.random() * 340];
    const middleShift = jitter(47);
    const mirror = Math.random() < 0.5;
    this.toys = SPAWN_SLOTS.map(([x, y, angle, scale], i) => {
      const id = Number(this.rack[i]);
      const type = TOYS[id];
      const bottomRow = i < 7;
      const topRow = i >= 13;
      if (vary) {
        x = topRow ? topX[i - 13] : x + jitter(bottomRow ? 10 : 22);
        if (!bottomRow && !topRow) x += middleShift;
        if (mirror) {
          x = 1400 - x;
          angle = -angle;
        }
        y -= Math.random() * (bottomRow ? 12 : 32);
        angle += jitter(bottomRow ? 0.32 : 0.62);
        scale *= 0.94 + jitter(0.055);
      } else scale *= 0.94;
      const w = type.w * scale;
      const h = type.h * scale;
      const size = type.size * scale * 1.105;
      const body = Bodies.rectangle(x, y, w, h, {
        angle,
        collisionFilter: { category: 2 },
        chamfer: { radius: Math.min(w, h) * 0.4 },
        friction: 0.78,
        frictionStatic: 1.25,
        frictionAir: 0.024,
        restitution: 0.17,
      });
      Body.setMass(body, type.mass * scale);
      Composite.add(this.world, body);
      return {
        id,
        w,
        h,
        size,
        body,
        cloth: new Stuffing(),
        bounce: 0,
        offset: (h / size) * 50 - 44,
      };
    });
    // 최소 1.5초, 최대 3초 동안 가라앉힌다.
    for (let i = 0; i < 360; i++) {
      Engine.update(this.engine, 1000 / 120);
      const settled = () =>
        this.toys.every(({ body }) => body.speed < 0.2 && Math.abs(body.angularVelocity) < 0.01);
      if (i >= 179 && settled()) break;
    }
  }

  /** 차례 사이에 더미가 조금씩 밀리지 않도록 남은 움직임을 없앤다. */
  freezeToys() {
    for (const toy of this.toys) {
      Body.setVelocity(toy.body, { x: 0, y: 0 });
      Body.setAngularVelocity(toy.body, 0);
      toy.bounce = 0;
    }
  }

  /** x 위치에서 가장 높은 인형 윗면의 y. 인형이 없으면 바닥이다. */
  surfaceAt(x) {
    return Math.min(
      CABINET.floor,
      ...this.toys.map(({ body: { bounds } }) =>
        x > bounds.min.x && x < bounds.max.x ? bounds.min.y : CABINET.floor,
      ),
    );
  }

  /** 자동 플레이가 노릴 위치를 정한다. 난이도에 따른 조준 오차가 섞인다. */
  planCpu(level) {
    // 다른 인형에 덮이지 않은 것만 후보로 삼는다.
    const exposed = this.toys.filter(
      ({ body }) => this.surfaceAt(body.position.x) >= body.bounds.min.y - 12,
    );
    const candidates = exposed.length ? exposed : this.toys;
    // 배출구에 가깝고 가벼운 인형을 앞에 두고, 앞쪽이 더 자주 뽑히게 고른다.
    candidates.sort(
      (a, b) => a.body.position.x - b.body.position.x + 240 * (a.body.mass - b.body.mass),
    );
    const choice = candidates[Math.floor(Math.random() ** 1.7 * candidates.length)];
    const error = (Math.random() * 2 - 1) * LEVELS[level].aimError;
    return { x: choice.body.position.x + error };
  }

  /** 집게가 갈 목표 x를 정한다. 실제 이동은 moveCarriage가 한다. */
  aimAt(x) {
    this.target = this.clampToRail(x);
  }

  /** 옆으로 움직이던 집게를 지금 자리에 바로 세운다. */
  stop() {
    this.aimAt(this.x);
    this.vx = 0;
  }

  /** 레버를 기울인 방향과 세기만큼 목표를 조금 옮긴다. */
  nudge(speed) {
    this.aimAt(this.target + speed * 2.6);
  }

  /** 인형을 뒤쪽 집게발보다 앞에 그려야 하는지 알려 준다. */
  inFront(toy) {
    if (this.phase === 'idle') return false;
    // 옆에 닿기 전부터 뒤쪽 집게발이 인형 얼굴을 가리지 않게 한다.
    const underClaw =
      Math.abs(this.x - toy.body.position.x) < toy.w * 0.55 && this.y + 190 > toy.body.bounds.min.y;
    return underClaw || this.contact === toy || this.brushed?.has(toy);
  }

  /** 집게가 움직일 수 있는 범위로 x를 제한한다. 오른쪽 유리(x=1152)에는 벌린 발이 들어갈 자리를 남긴다. */
  clampToRail(x) {
    return clamp(x, 294, 1035);
  }

  /** 현재 위치에서 집게를 내리기 시작한다. 이번 시도의 접촉 기록도 비운다. */
  start(level) {
    this.brushed = new Set();
    this.settleAfter = Infinity;
    this.pileSettled = false;
    this.contact = this.grip = null;
    this.config = LEVELS[level];
    this.slipped = false;
    this.target = this.x;
    this.vx = 0;
    this.roll = 0;
    // 두 발은 각자 내려가고 각자 닿는다. pads는 발 안쪽의 접촉 지점이다.
    this.arms = [-1, 1].map((side) => ({
      side,
      angle: OPEN_ANGLE,
      travel: HOME_Y,
      hits: new Map(),
      pads: [
        [35, 130, 7],
        [28, 118, 8],
        [23, 104, 10],
        [23, 92, 10],
      ].map(([x, y, r]) => ({ dx: 81 - x, dy: y - 48, body: Bodies.circle(0, 0, r) })),
    }));
    this.stopper = Bodies.circle(this.x, 0, 15);
    this.beginPhase('descend');
  }

  /** 단계를 바꾸고, 움직임 계산의 기준이 되는 시작 시각과 위치를 기록한다. */
  beginPhase(phase) {
    this.phase = phase;
    this.time = 0;
    this.startX = this.x;
    this.startY = this.y;
    this.startRoll = this.roll;
  }

  /**
   * 집게발 하나가 어떤 인형에 얼마나 깊이 닿았는지 재고, 닿은 인형을 살짝 민다.
   * 화면의 집게발과 같은 어깨 축으로 계산해야 보이는 모습과 접촉이 어긋나지 않는다.
   */
  probeContacts(arm) {
    const bend = ((arm.angle - OPEN_ANGLE) * Math.PI) / 180;
    const cosBend = Math.cos(bend);
    const sinBend = Math.sin(bend);
    const cosRoll = Math.cos(this.roll);
    const sinRoll = Math.sin(this.roll);
    arm.hits.clear();
    for (const pad of arm.pads) {
      const u = arm.side * CLAW_SCALE * (19 + pad.dx * cosBend + pad.dy * sinBend);
      const v = CLAW_SCALE * (pad.dy * cosBend - pad.dx * sinBend);
      const x = this.x + u * cosRoll - v * sinRoll;
      const y = this.y + SHOULDER_Y + u * sinRoll + v * cosRoll;
      Body.setPosition(pad.body, { x, y });
      for (const toy of this.toys) {
        const { body } = toy;
        // 멀리 있는 인형은 충돌 계산에서 빼 부담을 줄인다.
        if (Math.abs(body.position.x - x) > 115 || Math.abs(body.position.y - y) > 115) continue;
        const hit = Query.collides(pad.body, [body])[0];
        // 한 발의 여러 지점이 같은 인형에 닿으면 가장 깊은 접촉만 남긴다.
        if (!hit || hit.depth <= (arm.hits.get(toy)?.depth || 0)) continue;
        const normal = Vector.mult(hit.normal, hit.bodyA === body ? 1 : -1);
        arm.hits.set(toy, { normal, x, y, depth: hit.depth });
      }
    }
    for (const [toy, { normal, x, y, depth }] of arm.hits) {
      this.brushed.add(toy);
      const force = Math.min(0.00076, depth * 0.0001);
      Body.applyForce(toy.body, { x, y }, Vector.mult(normal, force));
    }
  }

  /** 하강 단계. 무언가에 충분히 닿거나 바닥 가까이 가면 오므리기로 넘어간다. */
  descend(dt) {
    // 두 발은 따로 멈출 수 있다. 비스듬히 닿은 발은 닿은 면을 따라 접힌다.
    for (const arm of this.arms) {
      this.probeContacts(arm);
      let resistance = 0;
      let torque = 0;
      for (const { depth, normal } of arm.hits.values()) {
        resistance = Math.max(resistance, depth * Math.max(0, normal.y));
        torque -= arm.side * normal.x * depth;
      }
      arm.angle = clamp(
        arm.angle + dt * clamp(torque * 7 + (10 - arm.angle) * 9, -55, 55),
        4,
        OPEN_ANGLE,
      );
      arm.travel += dt * 298 * clamp(1 - resistance / 13, 0, 1);
    }
    const [left, right] = this.arms;
    this.roll = clamp(Math.atan2(right.travel - left.travel, 144), -0.32, 0.32);
    this.y = (left.travel + right.travel) / 2;
    Body.setPosition(this.stopper, { x: this.x, y: this.y + 77 });
    const bodies = this.toys.map((toy) => toy.body);
    const blocked = Query.collides(this.stopper, bodies).length;
    const canGoLower =
      !blocked &&
      this.y < CABINET.floor - 174 &&
      Math.abs(right.travel - left.travel) < 48 &&
      Math.max(left.travel, right.travel) > HOME_Y + this.time * 298 - 24;
    if (!canGoLower) this.beginPhase('close');
  }

  /** 오므리기 단계. 0.46초 동안 발을 모은 뒤 잡혔는지 판정하고 들어 올린다. */
  close(dt) {
    for (const arm of this.arms) {
      this.probeContacts(arm);
      let pressure = 0;
      for (const [toy, hit] of arm.hits) {
        // 안쪽으로 미는 접촉만 잡는 힘으로 친다.
        if (hit.normal.x * arm.side >= -0.12) continue;
        pressure = Math.max(pressure, hit.depth);
        if (!this.contact) this.contact = toy;
      }
      arm.angle = clamp(arm.angle - dt * 76 * clamp(1 - pressure / 13, -0.6, 1), -10, OPEN_ANGLE);
    }
    if (this.time < 0.46) return;
    this.tryGrip();
    this.beginPhase('lift');
  }

  /**
   * 두 발이 같은 인형을 양쪽에서 충분히 누르고 있으면 닿은 두 지점에 고정한다.
   * 가까운 인형을 찾아 붙여 주는 보정은 하지 않는다.
   */
  tryGrip() {
    const [left, right] = this.arms;
    for (const [toy, leftHit] of left.hits) {
      const rightHit = right.hits.get(toy);
      if (!rightHit || leftHit.normal.x <= 0.2 || rightHit.normal.x >= -0.2) continue;
      const pressure = Math.min(
        leftHit.depth * leftHit.normal.x,
        -rightHit.depth * rightHit.normal.x,
      );
      // 스치기만 한 접촉은 잡은 것으로 보지 않는다.
      if (pressure < 3.5) continue;
      const { body } = toy;
      const hits = [leftHit, rightHit];
      const anchors = hits.map(({ x, y }) => ({ x: x - this.x, y: y - this.y - SHOULDER_Y }));
      const joints = hits.map(({ x, y }) =>
        Constraint.create({
          pointA: { x, y },
          bodyB: body,
          pointB: Vector.sub({ x, y }, body.position),
          length: 0,
          stiffness: 0.052,
          damping: 0.12,
        }),
      );
      Composite.add(this.world, joints);
      this.contact = toy;
      // 무게중심에서 벗어나 잡을수록 인형이 돌아가며 빠지기 쉽다.
      const lever = Math.abs((leftHit.x + rightHit.x) / 2 - body.position.x);
      const torque = (body.mass * lever) / Math.max(20, rightHit.x - leftHit.x);
      this.grip = { toy, anchors, joints, slide: 0, pressure, torque, roll: this.roll };
      return;
    }
  }

  /** 잡고 있던 인형을 놓는다. 잡은 것이 없으면 아무 일도 없다. */
  removeGrip() {
    if (this.grip) Composite.remove(this.world, this.grip.joints);
    this.grip = null;
  }

  /** 잡은 인형을 집게와 함께 옮긴다. 버티는 힘보다 무게가 크면 조금씩 미끄러지다가 떨어진다. */
  carryToy(dt) {
    const { grip } = this;
    if (!grip) return;
    const rotation = this.roll - grip.roll;
    let demand = 0;
    for (const [i, joint] of grip.joints.entries()) {
      const reaction = Vector.sub(Constraint.pointBWorld(joint), joint.pointA);
      const anchor = Vector.rotate(grip.anchors[i], rotation);
      joint.pointA.x = this.x + anchor.x;
      joint.pointA.y = this.y + SHOULDER_Y + anchor.y + grip.slide;
      demand = Math.max(demand, Vector.magnitude(reaction));
    }
    // 두 발 가운데 약하게 누르는 쪽이 잡는 힘을 정한다.
    const pressure = Math.min(
      ...this.arms.map((arm) => {
        const hit = arm.hits.get(grip.toy);
        return hit ? hit.depth * Math.max(0, -arm.side * hit.normal.x) : 0;
      }),
    );
    grip.pressure += (pressure - grip.pressure) * dt * 22;
    // 들어 올리는 동안에는 더미가 받치던 무게가 집게로 옮겨 온다.
    const pickup = this.phase === 'lift' ? Math.sin((Math.PI * this.time) / 0.93) : 0;
    const excess =
      demand +
      grip.torque * (4.5 + pickup * 5) +
      pickup * grip.toy.body.mass * 0.52 -
      this.config.squeeze * clamp(grip.pressure / 11, 0, 1);
    grip.slide += (dt * Math.max(0, excess) * 14) / this.config.friction;
    if (grip.slide > 12 || grip.pressure < 0.35) {
      this.removeGrip();
      this.slipped = true;
    }
  }

  /** 인형끼리 눌린 곳과 집게발이 누른 곳을 천 변형에 반영한다. 겉모습만 바꾸며 충돌에는 영향이 없다. */
  deformToys(dt) {
    for (const toy of this.toys) toy.cloth.prepare(toy);
    // 얹힌 인형은 자기 아랫면과 아래 인형의 윗면을 함께 누른다.
    for (const pair of this.engine.pairs.list) {
      if (!pair.isActive) continue;
      const { normal, supports } = pair.collision;
      const first = supports[0];
      const second = supports[1] && pair.contactCount > 1 ? supports[1] : first;
      if (!first) continue;
      const x = (first.x + second.x) / 2;
      const y = (first.y + second.y) / 2;
      for (const sign of [1, -1]) {
        const pressedBody = sign === 1 ? pair.bodyA : pair.bodyB;
        const toy = this.toys.find((toy) => toy.body === pressedBody);
        if (!toy) continue;
        const weight = sign === 1 ? pair.bodyB : pair.bodyA;
        const load = weight.isStatic ? toy.body.mass : weight.mass;
        const pressure = 0.007 + 0.009 * load * Math.abs(normal.y) + toy.bounce * 0.7;
        toy.cloth.press(x, y, normal.x * sign * pressure, normal.y * sign * pressure, 0.24);
      }
    }
    for (const arm of this.arms) {
      for (const [toy, { x, y, normal, depth }] of arm.hits) {
        const pressure = Math.min(0.075, depth * 0.006);
        toy.cloth.press(x, y, normal.x * pressure, normal.y * pressure, 0.23);
      }
    }
    for (const toy of this.toys) {
      toy.cloth.integrate(dt);
      toy.bounce *= Math.exp(-dt * 12);
    }
  }

  /** 한 단계(보통 1/120초)를 진행한다. index.js의 프레임 루프가 부르는 유일한 진입점이다. */
  tick(dt) {
    this.time += dt;
    if (this.phase === 'idle') this.moveCarriage(dt);
    else if (this.phase === 'descend') this.descend(dt);
    else if (this.phase === 'close') this.close(dt);
    else if (this.phase === 'lift') this.lift(dt);
    else if (this.phase === 'transport') this.transport(dt);
    else if (this.phase === 'release') this.release();
    else if (this.phase === 'return') this.returnHome();

    if (this.phase !== 'idle') this.moveFingers(dt);
    // 집게가 아무것도 건드리지 않은 동안에는 더미가 그대로이므로 물리 계산을 건너뛴다.
    if (this.phase === 'idle' || (this.phase === 'descend' && !this.brushed.size)) return;
    if (!this.pileSettled) this.advancePile(dt);
  }

  /** 조준 중인 집게를 목표 위치로 가속하고 감속하며 옮긴다. */
  moveCarriage(dt) {
    const distance = this.target - this.x;
    const speed = clamp(distance * 11, -470, 470);
    this.vx += clamp(speed - this.vx, -dt * 3400, dt * 3400);
    if (Math.abs(distance) < 1 && Math.abs(this.vx) < 15) {
      this.x = this.target;
      this.vx = 0;
    } else this.x = this.clampToRail(this.x + dt * this.vx);
  }

  /** 들어 올리기 단계. 기울어진 집게를 바로 세우며 위로 올린다. */
  lift(dt) {
    const progress = Math.min(1, this.time / 0.93);
    this.y = this.startY + (HOME_Y - this.startY) * smooth(progress);
    this.roll = this.startRoll * (1 - smooth(Math.min(1, progress * 1.8)));
    this.carryToy(dt);
    if (progress < 1) return;
    this.transportSeconds = 0.82 + Math.abs(this.x - CABINET.releaseX) / 810;
    if (!this.grip) this.settleAfter = this.engine.timing.timestamp + RETURN_SECONDS * 1000;
    this.beginPhase('transport');
  }

  /** 배출구까지 옮기는 단계. */
  transport(dt) {
    const progress = Math.min(1, this.time / this.transportSeconds);
    // 귀나 발은 충돌 모양보다 튀어나와 있어, 더미 위를 지날 때 집게를 더 끌어 올린다.
    const nearestEnd = Math.min(this.time / 0.3, (this.transportSeconds - this.time) / 0.2);
    this.y = HOME_Y - 28 * smooth(clamp(nearestEnd, 0, 1));
    this.x = this.startX + (CABINET.releaseX - this.startX) * smooth(progress);
    this.carryToy(dt);
    if (this.slipped && this.settleAfter === Infinity)
      this.settleAfter = this.engine.timing.timestamp + (RELEASE_SECONDS + RETURN_SECONDS) * 1000;
    if (progress === 1) this.beginPhase('release');
  }

  /** 배출구 위에서 집게를 벌려 인형을 떨어뜨리는 단계. */
  release() {
    this.y = this.startY + (HOME_Y - this.startY) * smooth(Math.min(1, this.time / 0.25));
    if (this.time > 0.11) this.removeGrip();
    if (this.time > RELEASE_SECONDS) this.beginPhase('return');
  }

  /** 처음 자리로 돌아가는 단계. 도착해도 인형이 아직 구르면 멈출 때까지 기다린다. */
  returnHome() {
    const progress = Math.min(1, this.time / RETURN_SECONDS);
    this.x = this.startX + (CABINET.homeX - this.startX) * smooth(progress);
    if (progress === 1 && this.toys.every(isCalm)) {
      this.target = this.x;
      this.beginPhase('idle');
      this.freezeToys();
    }
  }

  /** 하강과 오므리기를 뺀 단계의 발 각도를 정하고, 화면에 쓸 평균 각도를 갱신한다. */
  moveFingers(dt) {
    for (const arm of this.arms) {
      // 인형을 놓쳤더라도 배출구에 닿을 때까지는 빈 집게를 오므린 채 간다.
      if (this.phase === 'release' || this.phase === 'return')
        arm.angle = Math.min(OPEN_ANGLE, arm.angle + dt * 90);
      else if (this.phase === 'transport' && !this.grip)
        arm.angle = Math.max(-10, arm.angle - dt * 65);
    }
    this.angle = (this.arms[0].angle + this.arms[1].angle) / 2;
  }

  /** 인형 더미의 물리와 천 변형을 진행하고, 배출구로 떨어진 인형을 거둔다. */
  advancePile(dt) {
    // 충분히 가라앉은 뒤에는 멈춰 두어 불필요한 계산과 잔떨림을 막는다.
    if (this.engine.timing.timestamp >= this.settleAfter && this.toys.every(isCalm)) {
      this.pileSettled = true;
      this.freezeToys();
      return;
    }
    // 하강과 오므리기는 자기 단계에서 이미 접촉을 쟀다. 두 번 재면 미는 힘이 겹친다.
    if (this.phase !== 'descend' && this.phase !== 'close') {
      for (const arm of this.arms) this.probeContacts(arm);
    }
    Engine.update(this.engine, 1000 * dt);
    this.deformToys(dt);
    this.collectPrizes();
  }

  /** 배출구에 떨어진 인형의 소리를 내고, 바닥까지 내려간 인형을 더미에서 빼 획득으로 알린다. */
  collectPrizes() {
    // 도는 중에 목록에서 빼므로 복사본을 돈다.
    for (const toy of [...this.toys]) {
      const { body } = toy;
      if (!toy.landed && body.position.x < 235 && body.position.y > 586) {
        toy.landed = true;
        this.sound('land');
      }
      if (body.position.x < 241 && body.position.y > 700) {
        if (this.grip?.toy === toy) this.removeGrip();
        Composite.remove(this.world, body);
        this.toys.splice(this.toys.indexOf(toy), 1);
        this.award(toy);
      }
    }
  }
}
