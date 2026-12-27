/**
 * 인형 천이 눌리고 되돌아오는 겉모습을 계산하고 그린다.
 * machine.js가 눌린 위치와 세기를 알려 주고, index.js가 renderFabric으로 화면에 그린다.
 * 인형 그림을 24×24칸 격자로 나눠 격자점마다 밀린 거리와 명암을 저장한다.
 */
const CELLS = 24;
const POINTS_PER_ROW = CELLS + 1;
const POINT_COUNT = POINTS_PER_ROW * POINTS_PER_ROW;
/** 격자점마다 숫자 하나씩 담는 배열을 만든다. */
const createField = () => new Float32Array(POINT_COUNT);

/** 인형 하나의 천 상태. 눌릴 때는 빠르게 따라가고, 놓이면 출렁임 없이 천천히 펴진다. */
export class Stuffing {
  // 지금 보이는 변형: 가로·세로로 밀린 거리와 명암.
  x = createField();
  y = createField();
  shade = createField();
  // 이번 단계에 받은 힘이 만드는 목표 변형.
  targetX = createField();
  targetY = createField();
  targetShade = createField();

  /** 한 단계의 시작. 인형의 현재 위치와 각도를 기억하고 지난 힘을 지운다. */
  prepare(toy) {
    const { body } = toy;
    this.cos = Math.cos(body.angle);
    this.sin = Math.sin(body.angle);
    this.centerX = body.position.x;
    this.centerY = body.position.y;
    this.size = toy.size;
    this.offset = toy.offset / 100;
    this.targetX.fill(0);
    this.targetY.fill(0);
    this.targetShade.fill(0);
  }

  /**
   * 기계 좌표 (worldX, worldY)를 (forceX, forceY) 방향으로 눌렀을 때의 목표 변형을 더한다.
   * 인형 기준 좌표로 바꿔 계산하므로 인형이 굴러도 눌린 자국이 천을 따라 움직인다.
   */
  press(worldX, worldY, forceX, forceY, radius) {
    const { cos, sin, size, centerX, centerY } = this;
    const u = 0.5 + ((worldX - centerX) * cos + (worldY - centerY) * sin) / size;
    const v = 0.5 - this.offset + ((worldY - centerY) * cos - (worldX - centerX) * sin) / size;
    const localX = forceX * cos + forceY * sin;
    const localY = forceY * cos - forceX * sin;
    const load = Math.hypot(localX, localY);
    if (load < 0.001) return;
    const nx = localX / load;
    const ny = localY / load;
    // 힘 방향으로 더 넓게 눌리고, 집게 끝이 만든 작은 홈 위아래로 주름 두 줄이 벌어진다.
    const reach = radius * 0.77;
    const span = radius * 0.32;
    const depth = Math.min(0.087, load * 0.96);
    for (let row = 0, k = 0; row <= CELLS; row++)
      for (let col = 0; col <= CELLS; col++, k++) {
        const x = col / CELLS - u;
        const y = row / CELLS - v;
        const along = (x * nx + y * ny) / reach;
        const cross = (y * nx - x * ny) / span;
        const distance = along * along + cross * cross;
        if (distance > 7) continue;
        const dent = depth * Math.exp(-distance);
        const tuck = 0.25 * cross * dent;
        this.targetX[k] += nx * dent - ny * tuck;
        this.targetY[k] += ny * dent + nx * tuck;
        // 약하게 눌린 곳에는 주름 명암을 넣지 않는다.
        if (load < 0.026) continue;
        const seam = Math.abs(cross) - (0.75 + 0.75 * along);
        const fade = Math.exp(-2.6 * along * along);
        const valley = Math.exp(-6 * seam * seam);
        const lip = Math.exp(-5 * (seam - 0.56) ** 2);
        this.targetShade[k] +=
          depth * (fade * (1.5 * lip - 2.7 * valley) - 2 * Math.exp(-distance * 1.7));
      }
  }

  /** 현재 변형을 목표 쪽으로 조금 옮긴다. */
  integrate(dt) {
    const { x, y, shade, targetX, targetY, targetShade } = this;
    const pressAmount = 1 - Math.exp(-dt / 0.043);
    const recoverAmount = 1 - Math.exp(-dt / 0.24);
    for (let k = 0; k < POINT_COUNT; k++) {
      // 목표로 곧장 다가가기만 하고 용수철 힘은 쓰지 않는다.
      // 그래야 집게가 놓은 뒤 더미가 흔들리거나 되튀지 않는다.
      const deeper = targetX[k] * targetX[k] + targetY[k] * targetY[k] > x[k] * x[k] + y[k] * y[k];
      const amount = deeper ? pressAmount : recoverAmount;
      x[k] += (targetX[k] - x[k]) * amount;
      y[k] += (targetY[k] - y[k]) * amount;
      shade[k] += (targetShade[k] - shade[k]) * amount;
    }
  }
}

/**
 * 안경 고양이의 안경 부분을 1, 바깥 볼을 0으로 둔 가중치를 만든다.
 * 두 안경알과 다리가 함께 움직여야 안경이 천처럼 휘지 않는다.
 * 위치 값은 한 칸이 512px인 고양이 그림에서 잰 것이다.
 */
function createGlassesMask(size) {
  const weights = new Float32Array(size * size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const dx = Math.max(0, Math.abs((x * 512) / size - 279) - 58);
      const distance = Math.hypot(dx, (y * 512) / size - 215);
      const t = Math.max(0, Math.min(1, (distance - 49) / 40));
      weights[y * size + x] = 1 - t * t * (3 - 2 * t);
    }
  return weights;
}

/**
 * 눌린 모양대로 인형 그림을 canvas에 다시 그린다.
 * 픽셀마다 원본의 어느 위치를 가져올지 계산하므로 조각 사이에 이음새가 생기지 않는다.
 * 모든 인형의 크기가 같고 putImageData가 바로 복사하므로 scratch 하나를 함께 쓴다.
 */
export function renderFabric(canvas, source, cloth, hasGlasses, scratch = {}) {
  const size = canvas.width;
  const context = canvas.getContext('2d');
  if (scratch.image?.width !== size) {
    scratch.image = context.createImageData(size, size);
    scratch.pixels = new Uint32Array(scratch.image.data.buffer);
    scratch.glassesMask = null;
  }
  const { image, pixels } = scratch;
  const glassesMask = hasGlasses ? (scratch.glassesMask ??= createGlassesMask(size)) : null;
  const nose = Math.round(0.42 * CELLS) * POINTS_PER_ROW + Math.round(0.54 * CELLS);
  // 계산한 변형 가운데 겉으로 보이는 비율. 잡는 힘에는 영향이 없다.
  const visibleDepth = 0.085;
  const glassesX = visibleDepth * cloth.x[nose];
  const glassesY = visibleDepth * cloth.y[nose];
  const { x, y, shade } = cloth;
  for (let py = 0, k = 0; py < size; py++) {
    const row = (py * CELLS) / size;
    const rowIndex = Math.floor(row);
    const b = row - rowIndex;
    for (let px = 0; px < size; px++, k++) {
      const col = (px * CELLS) / size;
      const colIndex = Math.floor(col);
      const a = col - colIndex;
      // 픽셀을 둘러싼 네 격자점(왼쪽 위 t, 오른쪽, 아래, 대각선)의 값을 거리 비율로 섞는다.
      const t = rowIndex * POINTS_PER_ROW + colIndex;
      const below = t + POINTS_PER_ROW;
      const p = (1 - a) * (1 - b);
      const q = a * (1 - b);
      const r = (1 - a) * b;
      const s = a * b;
      let sourceX =
        px - size * visibleDepth * (p * x[t] + q * x[t + 1] + r * x[below] + s * x[below + 1]);
      let sourceY =
        py - size * visibleDepth * (p * y[t] + q * y[t + 1] + r * y[below] + s * y[below + 1]);
      if (glassesMask) {
        sourceX += glassesMask[k] * (px - size * glassesX - sourceX);
        sourceY += glassesMask[k] * (py - size * glassesY - sourceY);
      }
      if (sourceX < 0 || sourceY < 0 || sourceX >= size - 1 || sourceY >= size - 1) {
        pixels[k] = 0;
        continue;
      }
      const left = sourceX | 0;
      const top = sourceY | 0;
      const l = top * size + left;
      const mixX = ((sourceX - left) * 256) | 0;
      const mixY = ((sourceY - top) * 256) | 0;
      const pixel = mixPixels(
        mixPixels(source[l], source[l + 1], mixX),
        mixPixels(source[l + size], source[l + size + 1], mixX),
        mixY,
      );
      const light =
        visibleDepth *
        (p * shade[t] + q * shade[t + 1] + r * shade[below] + s * shade[below + 1]) *
        (1 - (glassesMask?.[k] || 0));
      if (Math.abs(light) < 0.004) {
        pixels[k] = pixel;
        continue;
      }
      const gain = 1 + Math.max(-0.36, light);
      const channel = (shift) => Math.min(255, ((pixel >>> shift) & 255) * gain);
      pixels[k] = (pixel & 0xff000000) | (channel(16) << 16) | (channel(8) << 8) | channel(0);
    }
  }
  context.putImageData(image, 0, 0);
}

/**
 * 두 픽셀을 t/256 비율로 섞는다. 움직일 때 털 가장자리가 거칠어 보이지 않게 한다.
 * 색 네 개를 두 개씩 묶어 한 번에 계산한다. 픽셀마다 세 번 불리므로 속도를 위해서다.
 */
function mixPixels(a, b, t) {
  const mask = 0xff00ff;
  return (
    ((((a & mask) * (256 - t) + (b & mask) * t) >>> 8) & mask) |
    ((((a >>> 8) & mask) * (256 - t) + ((b >>> 8) & mask) * t) & 0xff00ff00)
  );
}
