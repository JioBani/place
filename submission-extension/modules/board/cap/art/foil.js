// 병뚜껑 꼬리의 금속 띠를 캔버스에 그린다. 움직임은 tail.js가 정하고 여기서는 모양과 색만 다룬다.
// 띠 위의 위치는 (s, u)로 나타낸다. s는 뚜껑에서 끝까지의 길이 0~448, u는 폭 방향 -1(위)~1(아래)이다.
// surface()가 (s, u)를 휘어진 띠 위의 화면 좌표로 바꾸므로, 아래 그리기 함수들은 곧은 띠를 그리듯 쓴다.
import {stripLength} from '../tail.js';

// 처음부터 있는 주름. [위치 s, 비스듬한 정도, 은색 속살이 드러나는 정도 0~1]
const wrinkles = [
  [23, 6,.40], [45, 8,.80], [84,15,.13], [110, 7,.21], [131, 8,.73],
  [163,12,.24], [189, 6,.56], [234,16,.88], [254, 5,.11], [278, 9,.29],
  [312,12,.67], [339, 6,.08], [356, 7,.36], [384,10,.42], [422, 8,.09],
  [436, 3,.95]
];

// 띠의 폭. [위치 s, 중심에서 위쪽 가장자리까지, 아래쪽 가장자리까지]
// 눌린 자리에서 폭이 갑자기 바뀌어 손으로 뜯은 띠처럼 보인다.
const profile = [
  [0,16,16], [9,15,16], [18,13,9], [25,9,7], [33,11,5], [35,8,5],
  [43,7,9], [55,11,8], [60,9,7], [69,9,9], [76,9,8], [91,5,6],
  [99,6,6], [102,8,8], [111,7,10], [116,11,10], [122,9,11],
  [132,6,6], [139,9,5], [146,6,7], [153,6,8], [164,8,9],
  [172,11,9], [179,8,8], [187,5,7], [193,8,7], [202,7,9],
  [216,6,10], [223,7,8], [231,5,5], [240,7,5], [250,10,6],
  [255,7,9], [261,10,11], [272,9,10], [279,6,7], [288,9,5],
  [296,7,6], [303,8,9], [319,7,10], [324,10,7], [330,7,8],
  [339,5,5], [347,6,4], [356,7,7], [361,9,6], [366,7,10],
  [379,6,8], [390,8,5], [398,6,5], [411,5,8], [416,7,9],
  [422,7,7], [429,9,7], [436,6,5], [440,5,7], [448,9,5]
];

// 위 표를 s 한 칸마다의 폭으로 미리 풀어 둔다. [0]은 위쪽, [1]은 아래쪽 가장자리다.
const edges = [new Float32Array(stripLength+1), new Float32Array(stripLength+1)];
for (let i=1; i<profile.length; i++) {
  const [a,top,bottom] = profile[i-1], [b,nextTop,nextBottom] = profile[i];
  for (let s=a; s<=b; s++) {
    const t = (s-a)/(b-a);
    edges[0][s] = top+t*(nextTop-top);
    edges[1][s] = bottom+t*(nextBottom-bottom);
  }
}

/**
 * 꼬리 전체를 그린다. 순서대로 덧칠하므로 아래로 갈수록 위에 보인다.
 * @param line 관절 점 목록(tail.points())
 * @param detached 뚜껑에서 떨어졌는지
 * @param lift 탁자에서 뜬 높이. 그림자가 멀어지고 흐려진다.
 * @param wear 손상 상태 {tear 찢어짐 0~1, twist 비틀림, creases 접힌 자국}
 */
export function drawFoil(ctx, line, detached, lift = 0, wear = {}) {
  const {tear = 0, twist = 0, creases:marks = []} = wear;
  const point = surface(line,twist,marks);
  const cuts = neckCuts(detached ? 1 : Math.min(.995,tear), detached);
  const outline = stripOutline(point,cuts);
  ctx.save();
  paintShadow(ctx,outline,detached,lift);
  // 이후의 그림은 모두 띠 모양 안에만 보이게 한다.
  ctx.clip(outline);
  // 아래 함수들은 투명도를 잠시 바꾼 뒤 이 값으로 되돌린다.
  const opacity = ctx.globalAlpha;
  paintFacets(ctx,point,twist,opacity);
  paintNeckFold(ctx,point);
  if (cuts.split>0) paintTear(ctx,point,cuts,opacity);
  paintDents(ctx,point,marks,opacity);
  ctx.globalAlpha = opacity;
  paintTip(ctx,point);
  ctx.restore();
}

/**
 * 목의 위아래에서 파고드는 찢어진 자리. 가운데의 가는 다리는 끊어질 때까지 남는다.
 * 벌어진 틈으로는 실제 탁자가 비친다.
 * @param split 찢어진 정도 0~1
 */
function neckCuts(split, detached) {
  // 위쪽은 초반에, 아래쪽은 후반에 빨리 벌어진다.
  const topCut = 1-(1-split)**1.7, bottomCut = split**1.45;
  // 가장자리의 (s, u) 목록. split이 0이면 곧은 가장자리다.
  const upper = [[-9,-1],[-3,-1-.08*split],[1,-1+.88*topCut],[4,-1+.97*topCut],
    [8,-1+.89*topCut],[11,-1+.54*topCut],[15,-1+.66*topCut],
    [16+split*2,-1-.31*split],[24,-1]];
  const lower = [[-9,1],[-4,1+.13*split],[0,1-.29*bottomCut],[3,1-.86*bottomCut],
    [6,1-.97*bottomCut],[10,1-.58*bottomCut],[14,1-.62*bottomCut],
    [20,1-.19*bottomCut],[22,1]];
  // 떨어진 띠에서는 뚜껑 쪽에 남는 앞의 세 점을 뺀다.
  return {split, topCut, bottomCut, upper, lower, first: detached ? 3 : 0};
}

/** 띠의 바깥 윤곽. 위쪽 가장자리를 따라 끝까지 갔다가 아래쪽으로 돌아온다. */
function stripOutline(point, {upper,lower,first}) {
  const outline = new Path2D();
  for (let i=first; i<upper.length; i++) outline.lineTo(...point(...upper[i]));
  for (let s=26; s<stripLength; s+=2) outline.lineTo(...point(s,-1));
  // 끝은 자로 자른 듯하지 않게 조금 비스듬하다.
  outline.lineTo(...point(448,-.93));
  outline.lineTo(...point(445,.13));
  outline.lineTo(...point(444,.92));
  for (let s=444; s>22; s-=2) outline.lineTo(...point(s,1));
  for (let i=lower.length-1; i>=first; i--) outline.lineTo(...point(...lower[i]));
  outline.closePath();
  return outline;
}

/** 바탕색을 칠하며 탁자에 지는 그림자를 함께 그린다. 높이 뜰수록 멀고 흐리다. */
function paintShadow(ctx, outline, detached, lift) {
  // 그림자 값은 캔버스 배율을 따르지 않아 직접 곱한다.
  const {a,b} = ctx.getTransform();
  const scale = Math.hypot(a,b);
  ctx.shadowColor = `rgba(1,21,38,${.58/(1+.017*lift)})`;
  ctx.shadowOffsetX = (detached ? 1 + lift*.24 : 6)*scale;
  ctx.shadowOffsetY = (detached ? 2 + lift : 12)*scale;
  ctx.shadowBlur = (detached ? 2 + .25*lift : 7)*scale;
  ctx.fillStyle = '#082417';
  ctx.fill(outline);
  ctx.shadowColor = 'transparent';
}

/** 주름과 주름 사이의 납작한 면들을 초록 금속색으로 칠한다. */
function paintFacets(ctx, point, twist, opacity) {
  for (let i=0; i<=wrinkles.length; i++) {
    const first = i===0, last = i===wrinkles.length;
    const left = first ? -8 : wrinkles[i-1][0], right = last ? 456 : wrinkles[i][0];
    const mid = (left+right)/2;
    const face = new Path2D();
    for (const t of [1.3, .5, 0, -.3, -1.3]) {
      face.lineTo(...point(first ? -9 : wrinkleAt(i-1,t,twist)-.75,t));
    }
    for (const t of [-1.3, -.3, 0, .5, 1.3]) {
      face.lineTo(...point(last ? 459 : wrinkleAt(i,t,twist),t));
    }
    face.closePath();

    // 면마다 기울기를 조금씩 달리해 빛이 접힌 면을 따라 옮겨 다니게 한다.
    const roll = twist*(.45+mid/410);
    const tilt = Math.sin(i*2.33+roll);
    let start = point(mid+tilt*3,-1), end = point(mid-tilt*3,1);
    const light = (end[0]-start[0])*.46 + (end[1]-start[1])*.89;
    if (light<0) [start,end]=[end,start];
    const opacityAtAngle = opacity*Math.min(1, Math.abs(light)/7);
    const ridge = .31+.16*Math.sin(i*1.64+roll);
    ctx.globalAlpha = opacityAtAngle;
    ctx.fillStyle = gradient(ctx,start,end,[
      [0,'#204127'], [ridge*.35,'#0fa25d'],
      [ridge-.05,tilt>.1 ? '#7de49e' : '#099756'],
      [ridge,tilt>.1 ? '#d8fff1' : '#62cc92'],
      [ridge+.065,'#0b9853'], [ridge+.12,'#006635'],
      [.72,'#00331f'], [.94,'#102515'], [1,'#176240']
    ]);
    ctx.fill(face);
    // 주름 가까이를 어둡게 덧칠해 면끼리 겹쳐 접힌 깊이를 낸다.
    ctx.globalAlpha = opacity;
    ctx.fillStyle = gradient(ctx,point(left,-.48),point(right,.45),[
      [0,'#021808c9'], [.4,'#22571624'], [.8,'#20bc6a18'], [1,'#002609ba']
    ]);
    ctx.fill(face);
    // 주름은 다음 면의 가장자리를 덮어야 하므로 면을 칠한 직후에 그린다.
    if (!first) paintWrinkle(ctx,point,i-1,twist,opacity);
  }
}

/** 주름 하나. 어두운 골과, 칠이 벗겨져 드러난 은색 속살을 그린다. */
function paintWrinkle(ctx, point, i, twist, opacity) {
  const exposed = wrinkles[i][2];
  const lip = new Path2D();
  for (const t of [-1.09,-.42,0,.53,1.09]) lip.lineTo(...point(wrinkleAt(i,t,twist),t));
  stroke(ctx,lip,'#00140888',3.3);
  const reverse = new Path2D();
  const a = wrinkleAt(i,-1,twist), b = wrinkleAt(i,1,twist), c = wrinkleAt(i,0,twist);
  reverse.moveTo(...point(a,-1.1));
  reverse.lineTo(...point(c,0));
  reverse.lineTo(...point(b,1.1));
  reverse.lineTo(...point(b-exposed*4.1,1.1));
  reverse.lineTo(...point(c-exposed*3.35,0));
  reverse.closePath();
  ctx.fillStyle = gradient(ctx,point(a,-1),point(b,1),[
    [0,'#1e7c53'], [.32,'#efffff'], [.54,'#acd2ca'], [.83,'#68817a'], [1,'#172c26']
  ]);
  ctx.globalAlpha = opacity*(.35+.65*exposed);
  ctx.fill(reverse);
  ctx.globalAlpha = opacity;
  if (exposed>.33) {
    const nick = new Path2D();
    nick.moveTo(...point(a,-1.1));
    nick.lineTo(...point(c-.7,-.15));
    stroke(ctx,nick,'#ecffffd8',1.34);
  }
}

/** i번째 주름이 폭 위치 u에서 지나는 s. 비틀림에 따라 주름의 기울기가 달라진다. */
function wrinkleAt(i, u, twist) {
  const [at,slant] = wrinkles[i];
  const angle = twist*(.45+at/410);
  return at-slant*u*(.83+.17*Math.cos(angle)) + (1-Math.abs(u))*2.6*Math.cos(i*1.29+angle)
    + 3.5*Math.sin(angle)*Math.cos(i*1.7);
}

/** 목 부분의 넓은 첫 접힘과 그 아래로 보이는 은색 뒷면. */
function paintNeckFold(ctx, point) {
  const fold = new Path2D();
  fold.moveTo(...point(-5,-1.2));
  fold.lineTo(...point(11,-1.2));
  fold.quadraticCurveTo(...point(19,-.66),...point(20,.16));
  fold.lineTo(...point(6,.84));
  fold.lineTo(...point(-6,.85));
  fold.closePath();
  ctx.fillStyle = gradient(ctx,point(2,-1),point(16,.58),[
    [0,'#03502c'],[.3,'#008c49'],[.52,'#59cb82'],[.57,'#149645'],[.73,'#00733d'],[1,'#003823']
  ]);
  ctx.fill(fold);
  const back = new Path2D();
  back.moveTo(...point(-4,.59));
  back.quadraticCurveTo(...point(9,.71),...point(20,.12));
  back.lineTo(...point(4,1.08));
  back.lineTo(...point(-4,1.2));
  back.closePath();
  ctx.fillStyle = gradient(ctx,point(1,.6),point(18,.25),[
    [0,'#384431'],[.35,'#d1e4da'],[.63,'#f6fff9'],[1,'#688076']
  ]);
  ctx.fill(back);
}

/** 찢어진 단면의 밝은 금속과 뒤로 말린 조각. 떨어져 날아가는 동안에도 남는다. */
function paintTear(ctx, point, {upper,lower,first,topCut,bottomCut}, opacity) {
  for (const [side,edge] of [[-1,upper],[1,lower]]) {
    const opening = side<0 ? topCut : bottomCut;
    ctx.globalAlpha = opacity*Math.min(1,opening*2.55);
    const cut = new Path2D();
    for (let i=first; i<edge.length-1; i++) cut.lineTo(...point(...edge[i]));
    const flap = new Path2D(cut);
    flap.lineTo(...point(23,side*(.42-.51*opening)));
    flap.lineTo(...point(17,side*(.66-.54*opening)));
    flap.lineTo(...point(13,side*(.66-.57*opening)));
    flap.lineTo(...point(8,side*(.85-.8*opening)));
    flap.closePath();
    ctx.fillStyle = gradient(ctx,point(6,0),point(23,side*.51),[
      [0,'#384540'], [.24,'#b9c9b8'], [.44,'#fffcdc'],
      [.50,'#757869'], [.66,'#2a4537'], [1,'#093924']
    ]);
    ctx.fill(flap);
    stroke(ctx,cut,'#142a23b9',3.4);
    stroke(ctx,cut,gradient(ctx,point(0,0),point(18,side*.35),[
      [0,'#657367'], [.36,'#fafee8'], [.46,'#b8c0a8'],
      [.65,'#ffffff'], [1,'#798c76']
    ]),1.55+opening*1.4);
  }
  ctx.globalAlpha = opacity;
}

/** 타격마다 남은 접힌 자국. 왼쪽 위 빛을 받는 밝은 면과 눌린 어두운 면으로 나뉜다. */
function paintDents(ctx, point, marks, opacity) {
  for (const {s,depth,side} of marks) {
    const width = 5+depth*7;
    const skew = Math.sin(s*.28)*.28;
    const face = new Path2D();
    face.moveTo(...point(s-width,side));
    face.lineTo(...point(s-2,side*skew));
    face.lineTo(...point(s+width*.86,-side));
    face.lineTo(...point(s+width*.62,side*.7));
    face.lineTo(...point(s+1,side*1.2));
    face.closePath();
    ctx.globalAlpha = opacity*Math.min(.92,.32+.73*depth);
    ctx.fillStyle = gradient(ctx,point(s-width,side),point(s+width,side),[
      [0,'#c0e4b1'], [.28,'#f5ffff'], [.42,'#6e9f86'], [.55,'#0b1a14'],
      [.74,'#104a30'], [1,'#69b593']
    ]);
    ctx.fill(face);
    const ridge = new Path2D();
    ridge.moveTo(...point(s-width,side));
    ridge.lineTo(...point(s-2,side*skew));
    ridge.lineTo(...point(s+width*.86,-side));
    stroke(ctx,ridge,'#071e15c7',3.6);
    stroke(ctx,ridge,gradient(ctx,point(s-width,side),point(s+width,-side),[
      [0,'#68917a'],[.42,'#f8fff7'],[.56,'#c6e3db'],[1,'#498265']
    ]),1.3+depth);
  }
}

/** 잘린 띠 끝의 은색 단면. */
function paintTip(ctx, point) {
  const tip = new Path2D();
  tip.moveTo(...point(444,-.96));
  tip.quadraticCurveTo(...point(446,.18),...point(442,1.05));
  tip.lineTo(...point(449,.96));
  tip.lineTo(...point(450,-.88));
  ctx.fillStyle = gradient(ctx,point(446,-1),point(446,1),[
    [0,'#63847b'],[.23,'#f0fffe'],[.34,'#a7c6b2'],[.68,'#344027'],[1,'#8f938a']
  ]);
  ctx.fill(tip);
}

/**
 * 타격으로 접힌 자국마다 띠가 어긋난 양(bend)과 눌려 좁아진 양(crush)을 s별로 구한다.
 * 관절보다 훨씬 짧은 주름이라 물리 대신 그리기에서 표현한다.
 */
function dents(marks) {
  const bend = new Float32Array(stripLength+1), crush = new Float32Array(stripLength+1);
  for (const {s,depth,side} of marks) {
    const span = 12 + depth*12;
    const a = Math.max(18,Math.ceil(s-span)), b = Math.min(stripLength,Math.floor(s+span));
    for (let i=a; i<=b; i++) {
      const amount = depth * (1-Math.abs(i-s)/span);
      // 제곱을 써서 접힌 꼭대기만 짧고 뾰족하게 만든다. 넓은 휨은 물리가 맡는다.
      bend[i] += side * amount * amount * 4;
      crush[i] += amount * .46;
    }
  }
  return {bend,crush};
}

/**
 * 띠 위의 위치 (s, u)를 화면 좌표 [x, y]로 바꾸는 함수를 만든다.
 * 관절 점 사이는 3차 곡선(에르미트 보간)으로 이어 꺾인 선이 아니라 휜 금속으로 보이게 한다.
 */
function surface(line, twist, marks) {
  const {bend,crush} = dents(marks);
  const last = line.length - 1;
  const step = stripLength / last;
  // 관절마다 위치와, 양옆 관절에서 구한 진행 방향(dx, dy)을 준비한다.
  const knots = line.map((p, i) => {
    const a = line[Math.max(0, i-1)], b = line[Math.min(last, i+1)];
    const n = i === 0 || i === last ? 1 : 2;
    return {x:p.x, y:p.y, dx:(b.x-a.x)/n, dy:(b.y-a.y)/n};
  });
  return function point(s, u) {
    // 어느 두 관절 사이(a~b)의 어디쯤(f, 0~1)인지 찾아 곡선 위의 점과 방향을 구한다.
    const t = Math.max(0, Math.min(s / step, last));
    const i = Math.min(last-1, Math.floor(t)), f = t-i;
    const a = knots[i], b = knots[i+1];
    const v = 1-f, m = f*v, h = f*f*(3-2*f);
    const sx = b.x-a.x, sy = b.y-a.y;
    const x = a.x + sx*h + m*(a.dx*v - b.dx*f);
    const y = a.y + sy*h + m*(a.dy*v - b.dy*f);
    const dx = 6*m*sx+v*(1-3*f)*a.dx+f*(3*f-2)*b.dx;
    const dy = 6*m*sy+v*(1-3*f)*a.dy+f*(3*f-2)*b.dy;
    const inv = 1/Math.hypot(dx,dy);
    // 진행 방향에 수직으로 띠의 폭만큼 나간다. 비틀림과 눌린 자국이 폭과 위치를 바꾼다.
    const edge = edges[u<0 ? 0 : 1], k = Math.max(0,Math.min(s,stripLength));
    const r = edge[Math.floor(k)]*(1-k%1) + edge[Math.ceil(k)]*(k%1);
    const sample = Math.round(k);
    const roll = Math.sin(twist*(.5+k/350)) * Math.sin(s*.065) * Math.min(1,k/45);
    const shift = Math.max(-7,Math.min(7,bend[sample])) + roll*2;
    const width = r * (1-Math.min(.52,crush[sample])) * (1+roll*.2);
    const d = (shift+width*u)*inv, extra = (s-step*t)*inv;
    // 접힌 자리일수록 곡선 대신 관절 사이의 직선에 붙여 각진 모서리를 만든다.
    const corner = Math.min(.85,crush[sample]*2.5);
    return [x+(a.x+sx*f-x)*corner-dy*d+dx*extra,
            y+(a.y+sy*f-y)*corner+dx*d+dy*extra];
  };
}

/** from에서 to까지의 선형 그라데이션. stops는 [위치 0~1, 색] 목록이다. */
function gradient(ctx, from, to, stops) {
  const g = ctx.createLinearGradient(...from, ...to);
  for (const [at,color] of stops) g.addColorStop(at,color);
  return g;
}

/** 경로를 주어진 색과 굵기로 긋는다. */
function stroke(ctx, path, color, width) {
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.stroke(path);
}
