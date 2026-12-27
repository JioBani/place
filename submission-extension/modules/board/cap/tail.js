// 병뚜껑 꼬리(금속 띠)의 물리. 화면은 전혀 모르고 좌표와 상태만 계산한다.
// 한 번의 타격: strike(힘) → 접힌 자국과 찢어짐 누적 → step(초)을 반복해 흔들림이 잦아든다.
// 찢어짐이 1에 닿으면 띠가 뚜껑에서 떨어져 날아가고 broken이 true가 된다.

/** 탁자 위 좌표계의 크기. pad는 띠가 날아갈 때 위아래로 더 그리는 여백이다. */
export const world = {width: 900, height: 470, pad: 235};
/** 띠가 뚜껑에 붙어 있는 점. */
export const rivet = {x: 344, y: world.height/2};
/** 띠를 곧게 폈을 때의 길이. 그리기(art/foil.js)도 같은 값을 쓴다. */
export const stripLength = 448;

// 손으로 비튼 띠의 처음 모양. 관절마다 꺾인 각도(라디안)이며 앞쪽이 뚜껑, 뒤쪽이 끝이다.
// 값을 바꾸면 새 병뚜껑의 꼬리 모양이 달라진다. 개수를 바꾸면 관절 수도 함께 바뀐다.
const initialAngles = [.08,-.44,-.29,-.11,-.17,-.09,.075,-.035,.06,-.21,-.16,-.11,-.30,-.055];
const jointCount = initialAngles.length;
const jointLength = stripLength/jointCount;

// 공중에 뜬 높이를 화면의 위쪽 이동량으로 바꾸는 비율.
const liftScale = .42;

/** x를 min~max 범위 안으로 제한한다. */
const clamp = (x, min, max) => Math.max(min, Math.min(max, x));

/** 꼭짓점들의 평균 위치. 떨어진 띠는 이 점을 중심으로 돈다. */
function centerOf(line) {
  const n = line.length;
  return line.reduce((sum, p) => ({x: sum.x+p.x/n, y: sum.y+p.y/n}), {x: 0, y: 0});
}

/** 새 병뚜껑의 꼬리 하나를 만든다. 판이 시작될 때마다 새로 부른다. */
export function createTail() {
  // rest는 흔들림이 멈추면 돌아갈 각도, angle은 지금 각도, speed는 각속도다.
  // lean은 타격마다 조금씩 휜 양, crease는 접힌 자국에서 꺾인 양이며 둘 다 되돌아오지 않는다.
  const joints = initialAngles.map(rest => ({rest, angle: rest, speed: 0, lean: 0, crease: 0}));
  // 병뚜껑마다 목의 두께가 다르다. 클수록 여러 번 버틴다.
  const strength = .86+.3*Math.random();
  // 그리기에 넘기는 손상 상태. tear는 0(멀쩡함)~1(끊어짐)이다.
  const wear = {tear: 0, twist: 0, creases: []};
  let twist = 0;                    // 타격이 쌓일수록 커지는 띠의 비틀림
  let flight = null, altitude = 0;  // 끊어진 뒤의 위치·속도와 탁자에서 뜬 높이
  let impact = null;                // 마지막 타격 지점. 반짝임을 그릴 때 쓴다.
  let recoil = 0, recoilSpeed = 0;  // 타격에 밀려 도는 뚜껑의 각도와 각속도

  /** 관절 각도를 차례로 이어 붙인 띠의 모양. 붙은 점이 (0,0)이다. */
  function shape() {
    const line = [{x: 0, y: 0}];
    let x = 0, y = 0;
    for (const joint of joints) {
      x += jointLength*Math.cos(joint.angle);
      y += jointLength*Math.sin(joint.angle);
      line.push({x, y});
    }
    return line;
  }

  /** 지금 화면에 그릴 띠의 꼭짓점(탁자 좌표). */
  function points() {
    const line = shape();
    if (!flight) return line.map(p => ({x: rivet.x+p.x, y: rivet.y+p.y}));
    // 탁자를 비스듬히 내려다보므로 세로가 70%로 눌려 보인다.
    // 눌림을 편 상태에서 회전한 다음 다시 눌러야 도는 동안 길이가 어색하게 변하지 않는다.
    const view = .7;
    const pivot = centerOf(line), cos = Math.cos(flight.spin), sin = Math.sin(flight.spin);
    return line.map(p => {
      const x = p.x-pivot.x, y = (p.y-pivot.y)/view;
      return {
        x: flight.x+x*cos-y*sin,
        y: flight.y-altitude*liftScale+view*(y*cos+x*sin)
      };
    });
  }

  /** 이번 타격에 접힐 관절 번호. 이미 많이 꺾였거나 손끝에 가까운 곳이 먼저 접힌다. */
  function weakestJoint(force, hit) {
    let weakest = 1, peak = -1;
    for (let i = 1; i<jointCount; i++) {
      const kink = Math.abs(initialAngles[i-1]-initialAngles[i]);
      const nearFinger = Math.exp(-Math.abs(i-hit)*.6);
      // 한 번 접힌 자리와 그 옆은 단단해져 같은 곳만 계속 접히지 않는다.
      const distance = Math.min(...wear.creases.map(crease => Math.abs(crease.s-i*jointLength)));
      const resistance = distance===0 ? 100 : distance<=jointLength ? 4 : 1;
      const stress = (kink+force*.36*nearFinger)/resistance;
      if (stress>peak) {
        peak = stress;
        weakest = i;
      }
    }
    return weakest;
  }

  /** 접힌 자국을 하나 남기고 목을 그만큼 더 찢는다. */
  function addCrease(force, hit) {
    const index = weakestJoint(force, hit);
    const before = joints[index-1], after = joints[index];
    const side = Math.sign(before.rest-after.rest)||1;
    const depth = .42+.58*force;
    // 목 바로 옆(1번)은 뚜껑에 붙들려 있어 덜 꺾인다.
    const angle = side*depth*(index===1 ? .32 : .47);
    before.crease = clamp(before.crease+angle, -.72, .72);
    after.crease = clamp(after.crease-angle, -.72, .72);
    wear.creases.push({s: index*jointLength, depth, side});
    // 난도를 정하는 식이다. 앞의 수는 약한 타격도 주는 손상, 뒤의 수는 힘에 비례하는 손상이다.
    wear.tear = Math.min(1, wear.tear+(.07+.17*force)/strength);
    twist += .16+.24*force;
  }

  /** 모든 관절을 때린 방향으로 밀고, 타격 뒤에도 남을 휨을 더한다. */
  function pushJoints(sign, force, hit) {
    for (const [i, joint] of joints.entries()) {
      const nearFinger = Math.exp(-Math.abs(i-hit)*.42);
      // 뚜껑 쪽은 자유로운 끝보다 덜 휜다. 한계가 있어 같은 방향으로 여러 번 맞아도 말려 버리지 않는다.
      const limit = .22+.1*i/(jointCount-1);
      const bend = sign*force*(.135+nearFinger*.15);
      joint.speed += sign*force*(5+nearFinger*10);
      joint.lean = clamp(joint.lean+bend, .12-limit, .12+limit);
      joint.rest = initialAngles[i]+joint.lean+joint.crease;
    }
  }

  /** 띠를 뚜껑에서 떼어 날려 보낸다. vx·vy는 탁자 위 속도, vz는 위로 뜨는 속도다. */
  function release(sign, force) {
    const center = centerOf(shape());
    flight = {
      x: rivet.x+center.x, y: rivet.y+center.y,
      spin: 0, rate: sign*(4.85+force*.65),
      vx: 105+force*45, vy: sign*54-center.y*2.65+32, vz: 360+force*80
    };
  }

  /**
   * 꼬리를 한 번 튕긴다. 나와 상대 모두 같은 계산을 쓴다.
   * @param power 게이지 값 1~100
   * @returns 실제로 준 힘(약 .1~1). 효과음 크기를 정할 때 쓴다.
   */
  function strike(power) {
    const hit = Math.floor(joints.length*.8); // 손가락이 닿는 관절. 끝에서 조금 안쪽이다.
    const line = shape();
    const sign = line.at(-1).y<0 ? 1 : -1;    // 꼬리가 휘어 있는 쪽의 반대로 튕긴다.
    const force = .09+.91*power/100;
    // 아래에서 띠가 접히거나 떨어지면 닿은 점이 달라지므로 먼저 기록한다.
    impact = {x: rivet.x+line[hit].x, y: rivet.y+line[hit].y, sign, force, age: 0};
    addCrease(force, hit);
    recoilSpeed = sign*force*1.3;
    pushJoints(sign, force, hit);
    if (wear.tear===1) release(sign, force);
    return force;
  }

  /** 밀려난 뚜껑을 용수철처럼 제자리로 되돌린다. 520은 되돌리는 힘, 12는 흔들림을 멈추는 힘이다. */
  function moveCap(dt) {
    recoilSpeed -= (520*recoil+12*recoilSpeed)*dt;
    recoil += recoilSpeed*dt;
    wear.twist = twist+recoil*9;
  }

  /** 관절의 흔들림을 옆 관절로 전하면서 각자의 rest 각도로 되돌린다. */
  function moveJoints(dt) {
    for (const [i, joint] of joints.entries()) {
      const bend = joint.angle-joint.rest;
      let torque = -340*bend-8*joint.speed;
      for (const next of [joints[i-1], joints[i+1]]) {
        if (next) torque += 720*(next.angle-next.rest-bend);
      }
      joint.speed += torque*dt;
    }
    // 속도를 모두 구한 뒤에 움직여야 옆 관절이 같은 순간의 각도를 본다.
    for (const joint of joints) joint.angle += joint.speed*dt;
  }

  /** 떨어진 띠를 날리고 탁자에 한 번 튕긴 뒤 미끄러져 멈추게 한다. 처음 닿은 순간에만 true. */
  function moveFlight(dt) {
    flight.vz -= 1450*dt;
    altitude += flight.vz*dt;
    // 처음 떨어질 때만 이만큼 빠르다. 작은 튕김에서는 낙하음을 다시 내지 않는다.
    const landed = altitude<=0 && flight.vz< -120;
    if (altitude<=0) {
      altitude = 0;
      flight.vz = landed ? -flight.vz*.19 : 0;
      if (flight.vz) {
        flight.vx *= .38;
        flight.vy *= .38;
        flight.rate *= .32;
      } else {
        const drag = Math.exp(-22*dt);
        flight.vx *= drag;
        flight.vy *= drag;
        flight.rate *= drag;
      }
    }
    flight.x += flight.vx*dt;
    flight.y += flight.vy*dt;
    flight.spin += flight.rate*dt;
    return landed;
  }

  /** 시간을 dt초만큼 진행한다. 떨어진 띠가 탁자에 처음 닿으면 true를 돌려준다. */
  function step(dt) {
    if (impact) impact.age += dt;
    moveCap(dt);
    moveJoints(dt);
    return flight ? moveFlight(dt) : false;
  }

  return {
    points, strike, step, wear,
    /** 마지막 타격의 위치·방향·힘과 지난 시간(age, 초). */
    get impact() { return impact; },
    /** 꼬리가 끊어졌는지. */
    get broken() { return !!flight; },
    /** 화면에서 띠가 떠 보이는 높이. 그림자 거리와 번짐에 쓴다. */
    get lift() { return altitude*liftScale; },
    /** 타격에 밀려 돌아간 뚜껑의 각도(라디안). */
    get recoil() { return recoil; }
  };
}
