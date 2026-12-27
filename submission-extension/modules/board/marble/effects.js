// 말판의 움직임과 효과음.
// 도움말이 열리거나 탭이 숨으면(가려짐) 모두 멈추고, 다시 보이면 남은 만큼 이어 간다.

const soundNames = ['roll','roll-alt','step','land','choice'];

/** 움직임·대기·효과음 도구를 만든다. 한 판의 화면이 열릴 때 한 번 부른다. */
export function createEffects({$,ctx,asset}) {
  const {signal}=ctx;
  const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
  const animations=new Set();
  const sounds=Object.fromEntries(soundNames.map(id=>[id,new Audio(asset('audio/'+id+'.wav'))]));
  const mute=$('#mute');

  /** 재생 중인 효과음을 모두 멈춘다. */
  function stopSounds() {
    for(const sound of Object.values(sounds)) sound.pause();
  }

  // 가려진 시간은 연출에서 뺀다. 이미 보낸 결과의 응답을 기다리는 시간은 delivery.js가 따로 관리한다.
  ctx.onCoverChange(covered=>{
    for(const motion of animations) covered ? motion.pause() : motion.play();
    if(covered) stopSounds();
  });

  /** 요소를 움직이고 끝날 때까지 기다린다. 게임이 닫혀 취소된 경우에는 조용히 끝난다. */
  async function animate(target,frames,options) {
    if(signal.aborted)return;
    const motion=target.animate(frames,options);
    animations.add(motion);
    // 가려진 상태에서 시작한 움직임은 첫 장면에서 멈춰 두고 onCoverChange가 이어 준다.
    if(ctx.covered())motion.pause();
    try { await motion.finished; }
    catch(error) { if(!signal.aborted)throw error; }
    finally { animations.delete(motion); }
  }

  /**
   * 화면이 보이는 시간만 세어 ms만큼 기다린다.
   * pause(0)은 '가려져 있으면 다시 보일 때까지 기다리기'로 쓴다.
   */
  function pause(ms) {
    if(signal.aborted)return;
    return new Promise(resolve=>{
      let timer, startedAt;
      /** 타이머와 알림을 모두 풀고 기다림을 끝낸다. 게임이 닫힐 때도 부른다. */
      function finish() {
        clearTimeout(timer);
        stopWatching();
        signal.removeEventListener('abort',finish);
        resolve();
      }
      /** 가려지면 남은 시간을 적어 두고, 다시 보이면 그만큼만 더 기다린다. */
      function onCover(covered) {
        if(!covered) {
          startedAt=performance.now();
          timer=setTimeout(finish,ms);
        } else if(timer!==undefined) {
          clearTimeout(timer);
          ms-=performance.now()-startedAt;
          timer=undefined;
        }
      }
      const stopWatching=ctx.onCoverChange(onCover);
      signal.addEventListener('abort',finish,{once:true});
      onCover(ctx.covered());
    });
  }

  /** 효과음을 처음부터 재생한다. 음소거했거나 화면이 가려졌으면 내지 않는다. */
  function play(id) {
    if(signal.aborted || ctx.covered() || mute.ariaPressed==='true') return;
    const sound=sounds[id];
    sound.currentTime=0;
    // 브라우저가 자동 재생을 막아도 게임은 계속한다.
    sound.play().catch(()=>{});
  }

  mute.onclick=()=>{
    const quiet=mute.ariaPressed!=='true';
    mute.ariaPressed=String(quiet);
    mute.ariaLabel=quiet?'효과음 켜기':'음소거';
    if(quiet) stopSounds();
    else play('choice');
  };

  /** 게임을 닫을 때 남은 움직임과 소리를 정리한다. */
  function stopAll() {
    for(const motion of animations)motion.cancel();
    stopSounds();
  }

  return {animate,pause,play,stopAll,reducedMotion};
}
