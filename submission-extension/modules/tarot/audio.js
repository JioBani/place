/** 판에 필요한 효과음을 준비하고 이탈 시 재생과 예약을 모두 취소한다. */
export function createSound(mute, signal) {
  const levels = { shuffle: 0.14, brush1: 0.105, brush2: 0.105, flip2: 0.115 };
  const samples = new Map();
  for (const [id, volume] of Object.entries(levels)) {
    const clip = new Audio(new URL('./assets/audio/' + id + '.ogg', import.meta.url));
    clip.volume = volume;
    samples.set(id, clip);
  }
  let active,
    timer,
    delayed,
    deadline,
    remaining,
    paused = false;
  /** 이전 효과음과 새 효과음이 겹치지 않도록 예약까지 지운다. */
  function stop() {
    clearTimeout(timer);
    active?.pause();
    active = delayed = null;
  }
  signal.addEventListener('abort', stop, { once: true });
  mute.onclick = () => {
    mute.ariaPressed = String(mute.ariaPressed !== 'true');
    stop();
  };
  /** 연출에 맞춰 효과음을 즉시 또는 지정한 초 뒤에 재생한다. */
  function sound(id, delay = 0) {
    if (signal.aborted || mute.ariaPressed === 'true') return;
    stop();
    /** 이전 재생 위치와 관계없이 효과음을 처음부터 재생한다. */
    function play() {
      delayed = null;
      active = samples.get(id);
      active.currentTime = 0;
      active.play().catch((error) => {
        if (error.name !== 'AbortError') console.warn('타로 효과음 재생 실패', error.name);
      });
    }
    if (delay || paused) {
      delayed = play;
      remaining = delay * 1000;
      if (!paused) schedule();
    } else play();
  }
  /** 화면이 다시 보이면 예약 시점까지 남은 시간만 기다린다. */
  function schedule() {
    deadline = performance.now() + remaining;
    timer = setTimeout(delayed, remaining);
  }
  /** 재생 중인 소리와 아직 시작하지 않은 예약을 구분해 멈추거나 이어 간다. */
  sound.setPaused = (hidden) => {
    paused = hidden;
    if (hidden) {
      clearTimeout(timer);
      if (delayed) remaining = Math.max(0, deadline - performance.now());
      active?.pause();
    } else if (delayed) schedule();
    else if (active && !active.ended) active.play().catch(() => {});
  };
  return sound;
}
