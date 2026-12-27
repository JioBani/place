// 두더지 잡기의 캔버스 그림. 구멍·두더지·망치와 타격 효과를 그린다.
// index.js가 프레임마다 draw(round, playing)을 부른다. 점수와 판정은 바꾸지 않고 game.js의 상태만 읽는다.
import { board, contactSeconds, hitSeconds, holes, swingSeconds } from './game.js';

// 게임판 좌표계에서의 그림 크기.
const moleWidth = 236;
const moleHeight = 232;
const malletWidth = 385;
const malletHeight = 213;
// 두더지가 완전히 숨을 때까지 내려가는 거리.
const moleTravel = 185;

/** 값을 최소·최대 사이로 제한한다. */
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

/** (x, y)가 중심인 타원을 칠한다. */
function fillEllipse(context, x, y, radiusX, radiusY, color) {
  context.beginPath();
  context.ellipse(x, y, radiusX, radiusY, 0, 0, 2 * Math.PI);
  context.fillStyle = color;
  context.fill();
}

/** 구멍 그림을 만든다. 프레임마다 다섯 번 쓰므로 한 번만 그려 두고 복사한다. */
function createHoleImage() {
  const image = document.createElement('canvas');
  const context = image.getContext('2d');
  image.width = 640;
  image.height = 440;
  context.scale(2, 2);
  context.translate(160, 110);
  fillEllipse(context, 0, 4, 110, 68, '#9bd4a1');
  fillEllipse(context, 0, 1, 110, 68, '#1c2030');
  fillEllipse(context, 0, 1, 106, 64, '#3a625f');
  context.beginPath();
  context.ellipse(0, 1, 106, 64, 0, 0, Math.PI * 2);
  context.clip();
  fillEllipse(context, -3, 27, 108, 65, '#1c2030');
  return image;
}

/** SVG를 화면 해상도에 맞는 비트맵으로 바꾼다. 프레임마다 SVG를 다시 해석하면 느리기 때문이다. */
function createSprite(image, width, height, density) {
  const sprite = document.createElement('canvas');
  sprite.width = width * density;
  sprite.height = height * density;
  sprite.getContext('2d').drawImage(image, 0, 0, sprite.width, sprite.height);
  return sprite;
}

/** 망치가 맞은 자리에서 퍼지는 선과 '+10'을 그린다. */
function drawHitEffect(context, age) {
  context.globalAlpha = Math.min(1, (hitSeconds - age) * 6);
  context.strokeStyle = '#fff19b';
  context.lineWidth = 7;
  for (let i = 0; i < 5; i++) {
    const angle = 0.2 + i * 0.68;
    const radius = 81 + age * 125;
    context.beginPath();
    context.moveTo(Math.cos(angle) * radius, -39 - Math.sin(angle) * radius * 0.71);
    context.lineTo(Math.cos(angle) * (radius + 17), -39 - Math.sin(angle) * (radius + 17) * 0.71);
    context.stroke();
  }
  context.textAlign = 'center';
  context.font = '900 38px Arial';
  context.fillStyle = '#ffe990';
  context.strokeStyle = '#422217';
  context.lineWidth = 6;
  context.strokeText('+10', 0, -53 - age * 100);
  context.fillText('+10', 0, -53 - age * 100);
  context.globalAlpha = 1;
}

/**
 * 망치의 위치(x, y), 기울기(angle), 크기(size), 손잡이 끝(handleX, handleY)을 정한다.
 * 칠 사람이 없거나 칠 수 있는 자리에 포인터가 없으면 parked, 곧 앞쪽에 내려놓은 자세다.
 */
function getMalletPose(round, playing) {
  const swingAge = round.swing ? round.elapsed - round.swing.start : Infinity;
  const swinging = round.cooldown > 0;
  const target = swinging ? round.swing : round.mallet;
  const parked = !playing || (!round.isRival && !round.mallet.visible && !swinging);
  // 0은 든 상태, 1은 머리에 닿은 순간. 빠르게 내려치고 천천히 들어 올린다.
  const impact = !swinging
    ? 0
    : swingAge < contactSeconds
      ? (swingAge / contactSeconds) ** 2
      : (round.cooldown / (swingSeconds - contactSeconds)) ** 2;
  const angle = parked ? 0.19 : 0.5 + (0.24 * (target.x - 600)) / 600 - 0.38 * impact;
  // 아래쪽일수록 가까워 보이도록 크게 그린다.
  const size = parked ? 0.66 : 0.75 + 0.00027 * (target.y - 400) - 0.09 * impact;
  // 경기 중 위치(480)는 예전 키 글자를 피하던 자리다. 지금 화면과 도움말 3장 그림에 맞춰 그대로 둔다.
  const x = parked ? (playing ? 480 : 570) : target.x + 68 * (1 - impact);
  const y = parked ? 551 : Math.max(199 - 24 * impact, target.y - 112 + 76 * impact);
  return {
    x,
    y,
    angle,
    size,
    parked,
    target,
    handleX: x + size * 268 * Math.cos(angle + 0.295),
    handleY: y + size * 268 * Math.sin(angle + 0.295),
  };
}

/** 손잡이 끝에서 기기 앞쪽까지 이어지는 줄을 그린다. */
function drawCable(context, { handleX, handleY, parked }) {
  fillEllipse(context, 820, 630, 14, 9, '#1e1f2e');
  context.beginPath();
  context.moveTo(handleX, handleY);
  // 망치가 오른쪽으로 갈수록 줄을 바깥으로 휘어 망치와 겹치지 않게 한다.
  const rightness = clamp((handleX - 814) / 205, 0, 1);
  context.bezierCurveTo(
    handleX + 56,
    handleY + 86,
    844 + 218 * rightness,
    parked ? 680 : 565 + 76 * rightness,
    820,
    630,
  );
  context.lineWidth = 10;
  context.strokeStyle = '#211e31';
  context.stroke();
  context.lineWidth = 4;
  context.strokeStyle = '#454354';
  context.stroke();
}

/** 망치 그림자. 내려놓았을 때는 판에 붙은 모양, 들었을 때는 칠 자리에 떨어진 모양이다. */
function drawMalletShadow(context, { x, y, angle, size, parked, target }) {
  if (!parked) {
    fillEllipse(context, target.x + 9, target.y + 6, 53, 24, '#19303d60');
    return;
  }
  context.save();
  context.translate(x, y + 11);
  context.rotate(angle + 0.21);
  context.fillStyle = '#25444b80';
  context.fillRect(42, 8, 240 * size, 45 * size);
  fillEllipse(context, 0, 24, 72 * size, 88 * size, '#213445b5');
  context.restore();
}

/** 마우스 포인터 대신 실제로 칠 위치를 보여 주는 조준점을 그린다. */
function drawAimPoint(context, { x, y }) {
  context.beginPath();
  context.arc(x, y, 16, 0, Math.PI * 2);
  context.lineWidth = 4;
  context.strokeStyle = '#fff6db';
  context.stroke();
  fillEllipse(context, x, y, 4, 4, '#ffd173');
}

/**
 * 캔버스에 그리는 draw(round, playing) 함수를 만든다. 다 쓰면 draw.dispose()로 비트맵을 비운다.
 * portrait는 망치 손잡이를 따라다니는 프로필 사진 요소다.
 */
export function createRenderer(canvas, portrait, moleImage, malletImage) {
  const context = canvas.getContext('2d');
  const holeImage = createHoleImage();
  let moleSprite,
    malletSprite,
    spriteDensity = 0;
  // 마지막으로 그린 장면. 달라진 것이 없으면 다시 그리지 않는다.
  let drawn = {};
  const drawnLifts = [];

  /** 구멍 하나와 그 안의 두더지, 타격 효과를 그린다. */
  function drawHole({ lift, state, age }, { x, y, scale }) {
    context.save();
    context.translate(x, y);
    context.scale(scale, scale);
    context.drawImage(holeImage, -160, -110, 320, 220);
    if (lift > 0) {
      context.save();
      // 구멍 앞 테두리 아래는 잘라 두더지가 구멍 속에서 나오는 것처럼 보이게 한다.
      context.beginPath();
      context.moveTo(-117, -150);
      context.lineTo(117, -150);
      context.ellipse(0, 3, 106, 62, 0, 0, Math.PI);
      context.closePath();
      context.clip();
      context.drawImage(moleSprite, -118, -128 + moleTravel * (1 - lift), moleWidth, moleHeight);
      context.restore();
    }
    if (state === 'hit' && age >= contactSeconds) drawHitEffect(context, age);
    context.restore();
  }

  /** 지난번에 그린 장면과 눈에 띄는 차이가 없는지 확인한다. 멈춘 화면을 계속 그리는 부담을 줄인다. */
  function isUnchanged(round, playing, animating, scale) {
    const { x, y, visible } = round.mallet;
    return (
      !animating &&
      !drawn.animating &&
      round === drawn.round &&
      playing === drawn.playing &&
      canvas.width === drawn.width &&
      visible === drawn.visible &&
      x === drawn.x &&
      y === drawn.y &&
      round.moles.every(({ lift }, i) => Math.abs(lift - drawnLifts[i]) * moleTravel * scale < 0.2)
    );
  }

  /** 캔버스 해상도가 바뀌었을 때만 두더지와 망치 비트맵을 새로 만든다. */
  function updateSprites(scale) {
    const density = Math.ceil(scale * 1.07);
    if (spriteDensity === density) return;
    spriteDensity = density;
    moleSprite = createSprite(moleImage, moleWidth, moleHeight, density);
    malletSprite = createSprite(malletImage, malletWidth, malletHeight, density);
  }

  /** 프로필 사진을 손잡이 위로 옮긴다. 화면 폭이 바뀌어도 맞도록 게임판 폭 기준 단위(cqw)를 쓴다. */
  function movePortrait({ x, y, handleX, handleY }) {
    const gripX = Math.min(1152, x + 0.72 * (handleX - x));
    const gripY = Math.min(604, y + 0.72 * (handleY - y));
    portrait.style.transform = `translate(${gripX / 12}cqw,${gripY / 12}cqw)`;
  }

  /** 현재 상태를 그린다. playing이 false면 대기 화면처럼 망치를 내려놓는다. */
  function draw(round, playing) {
    // 그림을 아직 못 읽었거나 캔버스가 숨겨져 있으면 그릴 수 없다. 읽힌 뒤 index.js가 다시 부른다.
    if (!moleImage.naturalWidth || !malletImage.naturalWidth || !canvas.width) return;
    const scale = canvas.width / board.width;
    const animating = round.cooldown > 0 || round.moles.some((mole) => mole.state === 'hit');
    if (isUnchanged(round, playing, animating, scale)) return;
    const { x, y, visible } = round.mallet;
    drawn = { round, playing, animating, width: canvas.width, x, y, visible };
    round.moles.forEach(({ lift }, i) => (drawnLifts[i] = lift));

    updateSprites(scale);
    context.setTransform(scale, 0, 0, scale, 0, 0);
    context.clearRect(0, 0, board.width, board.height);
    round.moles.forEach((mole, i) => drawHole(mole, holes[i]));

    const pose = getMalletPose(round, playing);
    if (portrait.hidden === playing) portrait.hidden = !playing;
    if (playing) movePortrait(pose);
    context.save();
    drawCable(context, pose);
    drawMalletShadow(context, pose);
    if (!round.isRival && visible) drawAimPoint(context, round.mallet);
    context.translate(pose.x, pose.y);
    context.rotate(pose.angle);
    context.scale(pose.size, pose.size);
    context.drawImage(malletSprite, -85, -115, malletWidth, malletHeight);
    context.restore();
  }

  // 게임을 나갈 때 큰 비트맵의 메모리를 바로 돌려준다.
  draw.dispose = () => {
    for (const surface of [canvas, holeImage, moleSprite, malletSprite]) {
      if (surface) surface.width = 0;
    }
  };
  return draw;
}
