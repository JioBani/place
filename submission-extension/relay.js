// 제타 최상위 프레임에서 보낸 요청만 같은 탭의 지정된 채팅 문서로 전달한다.
// identify는 채팅 문서 자신의 ID만 반환한다. 전송과 조회는 발신 탭과 대상 문서 ID를 함께 지정한다.
chrome.runtime.onMessage.addListener((request, sender, reply) => {
  if (sender.id !== chrome.runtime.id || !sender.tab) return;
  if (request.type === 'identify' && sender.origin === 'https://frame.pingpong.ai') {
    reply(sender.documentId);
    return;
  }
  // 채팅에서 받은 식별자를 신뢰하지 않고 브라우저가 알려 준 문서 ID로 같은 탭에 확인한다.
  if (request.type==='confirmSend' && sender.origin==='https://frame.pingpong.ai') {
    chrome.tabs.sendMessage(sender.tab.id, {
      type:'confirmSend', documentId:sender.documentId, token:request.token
    }, {frameId:0}).then(reply,()=>reply(false));
    return true;
  }
  if (sender.frameId !== 0 || sender.origin !== 'https://zeta-ai.io' ||
      request.type !== 'chat' || !request.documentId) return;
  chrome.tabs.sendMessage(sender.tab.id, request, {documentId:request.documentId})
    .then(reply, () => reply({error:'대화창 연결이 바뀌었어요.'}));
  return true;
});
