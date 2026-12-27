import {createTutorial} from './tutorial.js';

// covered()는 도움말이 열렸거나 탭이 숨겨졌거나 사이트 팝업에 가려져 게임을 멈춰야 한다는 뜻이다.
// 원인이 겹쳐도 onCoverChange는 정지 여부가 바뀔 때만 알린다.
export function gameContext(module, signal, siteCovered = () => false, siteEvents) {
  let guideOpen = false;
  // 새로 들어온 게임도 다음 알림을 기다리지 않고 현재 정지 여부를 확인할 수 있다.
  const covered = () => guideOpen || document.hidden || siteCovered();
  const events = new EventTarget();
  let last = covered();
  // 도움말을 닫아도 다른 가림 사유가 남아 있으면 재개를 알리지 않는다.
  function update() {
    const next = covered();
    if (signal.aborted || last === next) return;
    last = next;
    events.dispatchEvent(new Event('change'));
  }
  siteEvents?.addEventListener('change',update,{signal});
  document.addEventListener('visibilitychange',update,{signal});
  return {
    tutorial: createTutorial(module,signal,value => {
      guideOpen = value;
      update();
    }),
    covered,
    // 하위 게임이 먼저 끝날 수 있어 장소 전체의 종료와 별개로 구독을 해제할 수 있게 한다.
    onCoverChange(listener) {
      // 구독자가 마지막으로 통지된 값 대신 현재 정지 여부를 받게 한다.
      const notify = () => listener(covered());
      events.addEventListener('change',notify,{signal});
      return () => events.removeEventListener('change',notify);
    }
  };
}
