// 결과를 대화창에 보내고, 화면 아래 안내줄(#delivery)에 상태를 보여 준다.
//
// 상태(bar.dataset.state)
//   idle      보낼 것이 없음. 언제 전송되는지 안내한다.
//   queued    보내기 전. 나가기 확인창이 열려 있으면 닫힐 때까지 여기서 기다린다.
//   sending   보내고 상대의 답을 기다리는 중
//   sent      전송 완료 → 다음 차례로
//   not-sent  보내지 못한 것이 확실함 → '다시 보내기'
//   unknown   보냈는지 알 수 없음. 중복 전송을 막으려고 다시 보내지 않는다 → '계속하기'
//   continued '계속하기'를 누름 → 다음 차례로

// 게임별 전송 안내. 이름은 index.js의 games와 같다.
const notices = {
  marble:'차례가 끝나면 결과가 제타 대화창에 자동 전송돼요.',
  cap:'한 판이 끝나면 승패가 제타 대화창에 한 번 전송돼요.',
  card:'카드를 뒤집으면 문구가 제타 대화창에 자동 전송돼요.'
};

/**
 * 게임 하나의 전송을 맡는다. 게임을 열 때마다 새로 만든다.
 * signal은 게임이 닫힐 때, shellCtx.signal은 보드게임 장소를 떠날 때 취소된다.
 */
export function createDelivery(bar,shellCtx,signal,leaveDialog,game) {
  const label=bar.querySelector('#deliveryText');
  const retryButton=bar.querySelector('#retrySend');
  const continueButton=bar.querySelector('#continueSend');
  // 처리 중인 결과 하나. resolve를 부르면 기다리던 게임이 다음으로 넘어간다.
  let pending;

  /** 게임이나 장소가 닫혔는지 알려 준다. 닫힌 뒤에는 화면도 상태도 바꾸지 않는다. */
  const isClosed=()=>signal.aborted || shellCtx.signal.aborted;

  /** 상태를 바꾸고 그 상태에 맞는 글과 버튼을 보여 준다. 색은 menu.css가 data-state로 정한다. */
  function show(state,message='') {
    bar.dataset.state=state;
    label.removeAttribute('title');
    label.textContent=message;
    retryButton.hidden=state!=='not-sent';
    continueButton.hidden=state!=='unknown';
  }

  /** 지난 결과를 지우고 처음 안내로 돌아간다. 보내는 중이면 그대로 둔다. */
  function clearDelivery() {
    if(!pending && !signal.aborted) show('idle',notices[game]);
  }

  /** 게임이 보낼 결과를 받는다. 결과 하나에 한 번만 부르며, 재시도는 이 파일이 맡는다. */
  function send(text) {
    signal.throwIfAborted();
    shellCtx.signal.throwIfAborted();
    if(pending) return Promise.reject(Object.assign(new Error('진행 중인 전송이 있어요.'),{delivery:'not-sent'}));
    return new Promise((resolve,reject)=>{
      pending={text,resolve,reject};
      show('queued','전송 대기 중');
      resume();
    });
  }

  /**
   * 멈춰 있던 단계를 이어 간다. 나가기 확인창이 열려 있으면 아무것도 하지 않는다.
   * 확인창이 닫힐 때 index.js가 다시 부르므로 나가기를 고민하는 동안에는 전송도 진행도 되지 않는다.
   */
  function resume() {
    if(!pending || leaveDialog.open || isClosed())return;
    const {state}=bar.dataset;
    if(state==='sent') finish();
    else if(state==='queued') attempt();
  }

  /** 실제로 한 번 보낸다. 셸은 실패가 확실하면 delivery: 'not-sent'인 오류를 던진다. */
  async function attempt() {
    show('sending','전송 중 · 답을 기다려요.');
    try {
      await shellCtx.send(pending.text);
    } catch(error) {
      if(isClosed())return;
      if(error?.delivery==='not-sent') {
        show('not-sent','전송 실패 · 대화 입력창을 확인해 주세요.');
        label.title=error.message;
      } else {
        show('unknown','전송 확인 안 됨 · 대화를 확인해 주세요.');
      }
      return;
    }
    if(isClosed())return;
    show('sent','전송 완료');
    resume();
  }

  /** 기다리던 게임을 다음으로 넘긴다. */
  function finish() {
    const {resolve}=pending;
    // resolve를 받은 게임이 곧바로 새 결과를 보낼 수 있게 먼저 비운다.
    pending=null;
    resolve();
  }

  retryButton.addEventListener('click',()=>{
    if(!leaveDialog.open && bar.dataset.state==='not-sent') attempt();
  },{signal});
  continueButton.addEventListener('click',()=>{
    if(!leaveDialog.open && bar.dataset.state==='unknown') {
      show('continued','다시 보내지 않고 계속해요.');
      finish();
    }
  },{signal});
  // 게임이 닫히면 send를 기다리던 코드도 끝낸다. 게임은 signal.aborted를 보고 조용히 멈춘다.
  signal.addEventListener('abort',()=>{
    pending?.reject(signal.reason);
    pending=null;
  },{once:true});

  clearDelivery();
  return {send,resume,clearDelivery};
}
