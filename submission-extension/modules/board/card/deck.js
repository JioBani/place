// 카드 묶음의 이름·기본 문구와 저장. 문구를 바꾸려면 아래 defaultDecks만 고치면 된다.

// 묶음의 내부 이름과 화면 이름. 내부 이름은 저장 키에도 쓰이므로 바꾸면 저장한 카드를 읽지 못한다.
export const deckNames = {flirt:'알아가는 사이',couple:'가까워진 사이'};
export const maxTextLength = 48;     // 카드 한 장에 적을 수 있는 글자 수

/** 문구 목록 두 개를 카드 배열로 합친다. 앞은 질문, 뒤는 행동 카드가 된다. */
const cards = (questions,actions) => [
  ...questions.map(text => ({kind:'질문',text})),
  ...actions.map(text => ({kind:'행동',text}))
];

// 문구는 카드를 뽑은 사람이 답하거나 행동하는 말로 쓴다.
export const defaultDecks = {
  flirt: cards([
    '휴대폰에 상대 이름이 뭐라고 저장되어 있는지 말해 주기',
    '상대 첫인상 말해 주기',
    '친구한테 오늘 누구 만난다고 했는지 말해 주기',
    '오늘 상대가 눈치채 줬으면 했던 것 말해 주기',
    '둘 중에 누가 먼저 손을 잡을 것 같은지 골라 주기',
    '상대한테 답장 일부러 늦게 보낸 적 있는지 털어놓기',
    '누가 우리 보고 잘 어울린다고 하면 뭐라고 할지 말해 주기',
    '상대가 소개팅 나간다고 하면 말릴지 말해 주기',
    '상대가 밤 열 시에 잠깐 보자고 하면 나갈지 말해 주기',
    '상대한테 제일 먼저 물어보고 싶었던 것 말해 주기'
  ],[
    '서로 손을 5초 동안 잡기',
    '상대 주머니에 같이 손 넣어 보기',
    '귓속말로 하고 싶은 말 하나 하기',
    '상대 앞머리 살짝 정리해 주기',
    '눈만 보고 상대가 무슨 생각 중인지 말해 보기',
    '서로 손바닥에 두 글자씩 써서 맞혀 보기',
    '오늘 고생한 상대 어깨 주물러 주기',
    '상대가 제일 좋아하는 표정 지어 주기'
  ]),
  couple: cards([
    '비 와서 하루 종일 집에만 있으면 상대랑 뭐 하고 싶은지 말하기',
    '다 같이 있을 때 상대한테만 몰래 보내는 신호 알려 주기',
    '상대가 어떤 목소리로 내 이름을 불러 줄 때 제일 좋은지 말해 주기',
    '둘이 찍은 사진 중에 혼자서 자꾸 꺼내 보는 사진 알려 주기',
    '질투 나서 괜히 상대 옆에 가 앉은 적 있는지 털어놓기',
    '상대가 별생각 없이 한 행동에 괜히 설렌 적 있는지 말해 주기',
    '같이 살면 아침에 상대를 어떻게 깨워 줄지 말해 주기',
    '우리 처음 손잡던 날, 그다음엔 뭐 하고 싶었는지 말해 주기',
    '상대가 토라진 척하면 어떻게 풀어 줄지 말해 주기',
    '상대 몰래 제일 오래 쳐다본 순간 털어놓기'
  ],[
    '처음 고백할 때 차마 못 했던 말, 지금 해 주기',
    '상대 손목에 입술 대고 맥박 재 보기',
    '상대랑 코와 코가 닿게 하기',
    '상대가 귀여웠던 순간 두 가지 말하기',
    '상대가 잠든 줄 알고 한마디만 해 보기',
    '더 안기고 싶은 쪽이 먼저 팔 벌리기',
    '이마를 맞대고 셋까지 천천히 세기',
    '지금 제일 하고 싶은 말, 입 모양으로만 전하기'
  ])
};

// v1은 저장 형식의 버전이다. 키를 바꾸면 사용자가 저장한 카드를 잃는다.
const storageKey = id => 'board.card.v1.'+id;

/** 편집한 묶음을 이 브라우저에 저장한다. 저장소를 쓸 수 없으면 false를 돌려준다. */
export function saveDeck(id,deck) {
  try {
    localStorage.setItem(storageKey(id),JSON.stringify(deck));
    return true;
  } catch {
    return false;
  }
}

/** 저장한 묶음을 읽는다. 저장한 적이 없거나 내용이 잘못됐으면 기본 카드를 쓴다. */
export function loadDeck(id) {
  try {
    const deck = JSON.parse(localStorage.getItem(storageKey(id)));
    // 종류와 문구가 편집 창에서 저장할 수 있는 값인지 본다.
    const valid = card => ['행동','질문'].includes(card?.kind) &&
      typeof card.text === 'string' && card.text.trim() && card.text.length <= maxTextLength;
    if (Array.isArray(deck) && deck.length && deck.every(valid)) return deck;
  } catch { /* 저장소 없이도 기본 카드로 진행한다. */ }
  return defaultDecks[id];
}
