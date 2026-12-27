/**
 * 펀치머신의 움직임과 채점 규칙.
 *
 * 화면과 입력을 모르는 계산만 둔다. index.js가 글러브를 그릴 때와 점수를 매길 때
 * 같은 gloveX()를 쓰므로 눈에 보이는 위치와 점수가 어긋나지 않는다.
 * 좌표는 기기 그림 기준(가로 1200, 세로 800)이고 시간은 ms다.
 */

/** 샌드백에서 글러브가 닿는 지점. */
export const bagCenter = { x: 600, y: 375 };

/** 조준하는 동안 글러브가 좌우로 움직이는 높이. */
export const gloveRestY = 548;

/** 화면 단계별 시간. */
export const timing = {
  /** 동전이 투입구로 들어가는 시간 */
  coin: 560,
  /** 선택부터 첫 타 조준까지. 백이 이미 내려와 있어 짧다. */
  firstReady: 160,
  /** 선택부터 둘째 타 이후 조준까지. 백이 내려와 흔들림이 멎는 시간을 포함한다. */
  nextReady: 540,
  /** 접힌 백이 내려오는 시간 */
  bagDrop: 360,
  /** 선택 직후 입력을 무시하는 시간. '나'를 더블클릭해도 두 번째 클릭으로 치지 않는다. */
  selectGuard: 310,
  /** 맞는 순간 화면을 멈춰 타격감을 주는 시간 */
  hitStop: 45,
  /** 맞은 순간부터 결과를 전송하기까지 */
  resultHold: 1020,
};

export const maxScore = 999;
const minScore = 250;

/** 글러브가 한쪽 끝에서 반대쪽 끝까지 가는 시간. 줄이면 어려워진다. */
const sweepMs = 1260;
/** 중앙에서 끝까지의 거리. */
const sweepRange = 120;
/** 중앙에서 이 거리 안이면 만점이다. */
const perfectRange = 15;
/** 자동 플레이가 중앙을 빗나가는 최대 시간. 늘리면 상대가 약해진다. */
const autoErrorMs = 500;

/** 값을 최솟값과 최댓값 사이로 맞춘다. */
export const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

/**
 * 조준을 시작한 지 elapsed(ms)가 지났을 때 글러브의 가로 위치.
 * 프레임마다 조금씩 더하지 않고 시간으로 바로 계산해, 화면이 끊겨도 위치가 밀리지 않는다.
 */
export function gloveX(elapsed) {
  return bagCenter.x - sweepRange * Math.cos((elapsed * Math.PI) / sweepMs);
}

/** 만점 구간인지 확인한다. 화면의 노란 표시를 강조할 때 쓴다. */
export const isAligned = (x) => Math.abs(x - bagCenter.x) <= perfectRange;

/**
 * elapsed(ms)에 친 한 타의 점수와 연출 값을 계산한다.
 * 직접 플레이와 자동 플레이가 모두 이 함수로 채점된다.
 */
export function scorePunch(elapsed) {
  const startX = gloveX(elapsed);
  const offset = startX - bagCenter.x;
  // 만점 구간의 가장자리가 0, 좌우 끝이 1이다.
  const error = clamp((Math.abs(offset) - perfectRange) / (sweepRange - perfectRange), 0, 1);
  const points = Math.round(maxScore - (maxScore - minScore) * error ** 1.33);
  // 점수가 높을수록 빨리 날아가고, 백이 빨리 접히고, 소리가 커진다.
  const impact = (points / maxScore) ** 2;
  return {
    points,
    startX,
    hitX: bagCenter.x + offset * 0.56,
    flightMs: 98 + (maxScore - points) * 0.078,
    foldMs: 320 - 152 * impact,
    volume: 0.135 + 0.115 * impact,
  };
}

/**
 * 자동 플레이가 칠 시각(조준 시작 후 ms)을 정한다.
 *
 * 점수를 직접 뽑지 않고 시각만 정해 scorePunch()에 넘긴다. 난수의 씨앗은 상대와
 * 판 번호로 만든다. 그래서 화면이 끊기거나 일시 정지해도 같은 판의 점수는 바뀌지 않는다.
 */
export function pickAutoPunchTime(identity, turnIndex) {
  let seed = Math.imul(turnIndex + 1, 0x9e3779b1);
  for (const char of identity) seed = Math.imul(seed ^ char.codePointAt(0), 16777619);

  /** 0 이상 1 미만의 다음 난수. */
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }

  // 글러브가 두 번째로 중앙을 지나는 때를 노린다. 난수 둘을 더하면 작은 오차가 더 자주 나온다.
  const secondCenterPass = 1.5 * sweepMs;
  return Math.round(secondCenterPass + (random() + random() - 1) * autoErrorMs);
}
