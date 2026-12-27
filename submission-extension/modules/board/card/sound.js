import {asset} from './view.js';

// rate는 재생 속도(1이 원음), volume은 0~1 사이의 소리 크기다.
const sounds = {
  flip: {file:'audio/Card_Swipe_01.wav', rate:.86, volume:.15},
  next: {file:'audio/Card_Swipe_03.wav', rate:.92, volume:.12}
};

/**
 * 카드 효과음을 준비하고 재생 함수를 돌려준다.
 * @param {AbortSignal} signal 게임이 끝나면 중단되는 신호
 * @param {() => boolean} isSilent 음소거했거나 화면이 가려졌으면 true
 */
export function createSound(signal, isSilent) {
  let context;
  const decoded = {};
  // 파일은 미리 받아 두고, 소리로 푸는 일은 처음 재생할 때 한다.
  const files = {};
  for (const name in sounds) {
    files[name] = fetch(asset(sounds[name].file), {signal})
      .then(response => response.ok ? response.arrayBuffer() : null)
      .catch(() => null);
  }

  /** 효과음을 한 번 낸다. name은 sounds의 키인 flip 또는 next다. */
  async function play(name) {
    if (signal.aborted || isSilent()) return;
    try {
      // 브라우저는 사용자가 누른 뒤에만 소리를 허용하므로 첫 재생 때 만든다.
      const current = context ??= new AudioContext();
      if (current.state === 'suspended') await current.resume();
      const file = await files[name];
      // 기다리는 사이 음소거하거나 게임을 나갔다면 재생하지 않는다.
      if (!file || isSilent() || current !== context) return;
      const buffer = decoded[name] ?? await current.decodeAudioData(file.slice(0));
      if (current !== context || isSilent()) return;
      decoded[name] = buffer;

      const source = current.createBufferSource(), gain = current.createGain();
      source.buffer = buffer;
      source.playbackRate.value = sounds[name].rate;
      gain.gain.value = sounds[name].volume;
      source.connect(gain).connect(current.destination);
      source.start();
    } catch { /* 효과음 재생이 제한되어도 카드 진행은 유지한다. */ }
  }

  /** 소리를 끊고 장치를 닫는다. 다시 play를 부르면 새로 연다. */
  function stop() {
    context?.close().catch(() => {});
    context = null;
    for (const name in decoded) delete decoded[name];
  }

  return {
    play,
    stop,
    pause: () => context?.suspend().catch(() => {}),
    resume: () => context?.resume().catch(() => {})
  };
}
