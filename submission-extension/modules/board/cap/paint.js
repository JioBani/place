// 캔버스 두 장을 그린다. 탁자는 처음 한 번만, 꼬리는 움직일 때마다 다시 그린다.
// 꼬리의 금속 질감은 art/foil.js가 맡고, 여기서는 그릴 영역과 타격 반짝임을 맡는다.
import {world} from './tail.js';
import {drawFoil} from './art/foil.js';

/** 파란 탁자를 한 번 그린다. 난수의 시작값이 고정이라 매번 같은 무늬가 나온다. */
export function paintTable(canvas) {
  const c = canvas.getContext('2d');
  const size = canvas.width = canvas.height = 1500;
  let seed = 8738;
  /** 순서가 늘 같은 0~1 난수. */
  const random = () => (seed = seed*16807%2147483647)/2147483647;
  // 난수를 이어서 쓰므로 아래 순서를 바꾸면 무늬도 바뀐다.
  paintBase(c, size);
  paintScratches(c, size, random);
  paintGrain(c, size, random);
  paintWetRing(c, random);
  paintDroplets(c, random);
}

/** 가운데가 밝은 바탕색. */
function paintBase(c, size) {
  const base = c.createRadialGradient(500,520,40, 780,830,1180);
  base.addColorStop(0, '#3682a1');
  base.addColorStop(.56, '#1b587b');
  base.addColorStop(1, '#10334e');
  c.fillStyle = base;
  c.fillRect(0, 0, size, size);
}

/** 오래 쓴 탁자의 가는 긁힘. 네 개 중 하나는 어두운 선이다. */
function paintScratches(c, size, random) {
  for (let i = 0; i<2300; i++) {
    const x = random()*size, y = random()*size, length = 12+random()**6*155;
    const angle = random()*Math.PI;
    c.beginPath();
    c.moveTo(x, y);
    c.quadraticCurveTo(
      x+length*.4*Math.cos(angle), y+length*.4*Math.sin(angle)+random()*8,
      x+length*Math.cos(angle), y+length*Math.sin(angle));
    c.strokeStyle = i%4 ? '#cbfdff15' : '#06273928';
    c.lineWidth = .3+random()**3*1.4;
    c.stroke();
  }
}

/** 픽셀 밝기를 조금씩 흔들어 표면이 매끈한 단색으로 보이지 않게 한다. */
function paintGrain(c, size, random) {
  const pixels = c.getImageData(0, 0, size, size);
  for (let i = 0; i<pixels.data.length; i += 4) {
    const amount = (random()+random()-1)*16;
    for (let k = i; k<i+3; k++) pixels.data[k] += amount;
  }
  c.putImageData(pixels, 0, 0);
}

/** 잔을 들어낸 자리에 남은 둥근 물자국. */
function paintWetRing(c, random) {
  c.save();
  c.translate(1420, 282);
  c.scale(1, .84);
  for (let i = 0; i<95; i++) {
    const angle = random()*Math.PI*2;
    c.beginPath();
    c.arc(0, 0, 210+8*Math.sin(angle*7)+random()*10, angle, angle+random()*.44);
    c.strokeStyle = i%4 ? '#021f3522' : '#d0f7ff29';
    c.lineWidth = 1+random()**2*9;
    c.stroke();
  }
  c.restore();
}

/** 오른쪽 위 물자국 주변과 왼쪽 아래 잔 근처에 맺힌 물방울. */
function paintDroplets(c, random) {
  for (let i = 0; i<105; i++) {
    const x = i%3 ? 1280+(random()-.5)*440 : 107+random()*245;
    const y = i%3 ? 295+(random()-.5)*495 : 995+(random()-.5)*266;
    const r = 1.2+random()**4*15;
    c.save();
    c.translate(x, y);
    c.rotate(random()*.8-.4);
    c.scale(1, .68+random()*.32);
    const drop = c.createRadialGradient(-.15*r,-.19*r,.2*r, 0,0,r);
    drop.addColorStop(0, '#07162255');
    drop.addColorStop(.63, '#0c395d55');
    drop.addColorStop(.9, '#b8e5f544');
    drop.addColorStop(1, '#08192988');
    c.shadowColor = '#001e35aa';
    c.shadowBlur = r*.45;
    c.shadowOffsetY = r*.22;
    c.beginPath();
    c.arc(0, 0, r, 0, Math.PI*2);
    c.fillStyle = drop;
    c.fill();
    // 물방울 왼쪽 위의 작은 빛 반사.
    c.shadowColor = 'transparent';
    c.fillStyle = '#f4ffffc4';
    c.beginPath();
    c.ellipse(-r*.39, -r*.45, r*.22, r*.12, -.6, 0, Math.PI*2);
    c.fill();
    c.restore();
  }
}

// 타격 반짝임이 보이는 시간(초).
const glintTime = .22;
// 튀는 빛줄기의 방향(라디안), 뻗는 거리, 금색 여부(아니면 은색).
const sparks = [
  [-1.07,39,true], [-.42,53,false], [.23,45,true],
  [.88,34,false], [2.63,30,true], [3.72,35,false]
];

/** 손가락이 닿은 자리의 번쩍임과 튀는 빛줄기. */
function paintGlint(c, impact, pivot, recoil) {
  const t = impact.age/glintTime;
  const spread = 1-(1-t)**3;
  const size = .82+.28*impact.force;
  // 캔버스가 뚜껑과 함께 돌고 있으므로 반대로 돌려 타격 지점을 탁자 위에 고정한다.
  c.translate(pivot.x, pivot.y);
  c.rotate(-recoil);
  c.translate(impact.x-pivot.x, impact.y-pivot.y);
  c.scale(size, size*impact.sign);
  c.globalAlpha = Math.max(0, 1-3*t);
  const shine = c.createRadialGradient(0,0,1, 0,0,19);
  shine.addColorStop(0, '#fffbe7');
  shine.addColorStop(.34, '#fff6bfa8');
  shine.addColorStop(1, '#ffd87500');
  c.fillStyle = shine;
  c.fillRect(-19, -19, 38, 38);
  c.globalAlpha = 1-t*t;
  for (const [angle, reach, gold] of sparks) {
    const end = reach*(.55+.55*spread);
    const start = end-(reach*.39)*(1-t);
    c.save();
    c.rotate(angle);
    c.fillStyle = gold ? '#ffd17a' : '#fffce3';
    c.beginPath();
    c.moveTo(0, -start);
    c.quadraticCurveTo(5, -end-4, 0, -end);
    c.quadraticCurveTo(-5, -end-2, 0, -start);
    c.fill();
    c.restore();
  }
}

/**
 * 꼬리를 그리는 함수를 만들어 돌려준다. 평소에는 꼬리 주변만 작은 캔버스로 그려 GPU 부담을 줄인다.
 * 꼬리·그림자·반짝임이 가장자리에 가까워지면 전체 크기로 넓히고 다음 판까지 유지한다.
 * @param pivot 뚜껑이 도는 중심(탁자 좌표)
 */
export function createStripRenderer(canvas, pivot) {
  const c = canvas.getContext('2d');
  const scale = 2;    // 좌표 1칸을 픽셀 2개로 그려 선명하게 한다.
  const margin = 96;  // 반짝임과 띠의 폭이 잘리지 않는 최소 여백.
  let left, pad;      // 지금 캔버스의 왼쪽 시작 좌표와 위아래 여백.

  /** 캔버스 크기와 화면 위치를 함께 바꿔, 넓혀도 꼬리가 제자리에 보이게 한다. */
  function resize(newLeft, newPad) {
    left = newLeft;
    pad = newPad;
    canvas.width = (world.width-left)*scale;
    canvas.height = (world.height+2*pad)*scale;
    canvas.style.left = 100*left/world.width+'%';
    canvas.style.width = 100*(world.width-left)/world.width+'%';
    canvas.style.top = -100*pad/world.height+'%';
    c.setTransform(scale, 0, 0, scale, -left*scale, pad*scale);
  }

  /** 꼬리의 지금 모양을 한 번 그린다. */
  return tail => {
    const line = tail.points();
    const flashing = tail.impact && tail.impact.age<glintTime;
    // 처음이거나, 넓힌 채 끝난 뒤 새 판의 꼬리(아직 맞지 않음)가 오면 작은 크기로 돌아간다.
    if (left===undefined || (left===0 && !tail.impact)) resize(world.width/4, world.height/5);
    // 날아가는 동안에는 그림자가 아래로 더 내려가므로 lift만큼 일찍 넓힌다.
    const nearEdge = p => p.x<left+margin || p.y<margin-pad || p.y>world.height+pad-margin-2*tail.lift;
    if (left && (line.some(nearEdge) || (flashing && nearEdge(tail.impact)))) resize(0, world.pad);
    c.clearRect(left, -pad, world.width-left, world.height+2*pad);
    c.save();
    drawFoil(c, line, tail.broken, tail.lift, tail.wear);
    c.restore();
    if (flashing) {
      c.save();
      paintGlint(c, tail.impact, pivot, tail.recoil);
      c.restore();
    }
  };
}
