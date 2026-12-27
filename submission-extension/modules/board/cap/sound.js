// 타격음과 낙하음. 둘 다 녹음 파일이며 출처는 보드 출처 문서에 적혀 있다.

/**
 * 효과음 두 개와 켜기·끄기 버튼을 연결한다.
 * @param button 머리글의 효과음 버튼. aria-pressed가 켜짐 상태를 겸한다.
 */
export function createSounds(button) {
  /** audio/ 폴더의 녹음 하나를 준비한다. */
  const load = file => new Audio(new URL('audio/'+file, import.meta.url).href);
  const clips = {flick: load('flick.wav'), drop: load('drop.wav')};
  let interrupted; // 화면이 가려져 도중에 멈춘 소리

  /** 두 소리를 모두 멈춘다. */
  function stop() {
    for (const clip of Object.values(clips)) clip.pause();
  }

  button.onclick = () => {
    const wasOn = button.ariaPressed==='true';
    button.ariaPressed = String(!wasOn);
    if (wasOn) stop();
  };

  return {
    stop,
    /** 처음부터 재생한다. name은 'flick'(타격) 또는 'drop'(낙하), volume은 0~1이다. */
    play(name, volume = 1) {
      if (button.ariaPressed==='false') return;
      const clip = clips[name];
      clip.currentTime = 0;
      clip.volume = volume;
      // 브라우저가 재생을 막아도 게임은 소리 없이 계속한다.
      clip.play().catch(() => {});
    },
    /** 나던 소리를 기억해 두고 멈춘다. */
    pause() {
      interrupted = Object.values(clips).find(clip => !clip.paused);
      interrupted?.pause();
    },
    /** pause()로 멈춘 소리가 있으면 이어서 낸다. */
    resume() {
      interrupted?.play().catch(() => {});
      interrupted = null;
    }
  };
}
