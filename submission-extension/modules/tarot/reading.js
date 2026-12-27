const names = [
  '바보',
  '마법사',
  '여사제',
  '여황제',
  '황제',
  '교황',
  '연인',
  '전차',
  '힘',
  '은둔자',
  '운명의 수레바퀴',
  '정의',
  '매달린 사람',
  '죽음',
  '절제',
  '악마',
  '탑',
  '별',
  '달',
  '태양',
  '심판',
  '세계'
];
/** 이름이나 카드 이름의 마지막 한글 받침에 맞춰 조사를 붙인다. */
function withParticle(word, closed, open) {
  const tail = word.trimEnd().normalize('NFC').at(-1);
  const offset = tail.charCodeAt(0) - 0xac00;
  return word + (offset >= 0 && offset < 11172 && offset % 28 ? closed : open);
}
/** 질문을 보낼 때와 도움말 예문을 만들 때 같은 장면과 대사를 사용한다. */
function questionText(partner, question) {
  return `*${withParticle(partner, '과', '와')} 타로 카페에 들어갔다.*

*이 가게의 커플 타로는 질문을 하나 정하고, 두 사람이 각자 카드를 한 장씩 고른 뒤, 두 카드 사이에 있는 카드를 관계 카드로 뽑는 방식이었다.*

"커플 타로 보시게요? 원하시는 질문을 해 보세요."

*점술가가 테이블 건너편에서 말했다.*

"${question}"

*점술가가 듣고는 살짝 웃으며 카드를 섞기 시작했다.*`;
}
/** 세 칸을 모두 공개하면 뒤집은 순서와 관계없이 나, 상대, 관계 순으로 결과를 적는다. */
function resultText(partner, [me, other, bond]) {
  return `*내 카드부터 뒤집었다. ${me.name}, ${me.side}방향. ${partner}의 카드는 ${other.name}, ${other.side}방향. 마지막으로 관계 카드를 뒤집자 ${withParticle(bond.name, '이', '가')} 나왔다. ${bond.side}방향이다.*`;
}
/** 각 카드의 방향을 정한 뒤 뒤쪽부터 한 장씩 교환해 중복 없이 섞는다. */
function deal() {
  const deck = names.map((name, id) => ({ id, name, side: Math.random() < 0.5 ? '역' : '정' }));
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}
/** 두 장 사이에 관계 카드가 들어가도록 내 카드와 바로 옆 카드를 제외한다. */
function partnerChoices(me) {
  return names.map((_, i) => i).filter((i) => Math.abs(i - me) > 1);
}
/** 가운데가 두 장 사이에 걸리면 양쪽 모두 추첨 후보가 된다. */
function middleChoices(me, partner) {
  const mid = (me + partner) / 2;
  return Number.isInteger(mid) ? [mid] : [Math.floor(mid), Math.ceil(mid)];
}
/** 내 선택 직후 세 자리를 확정한다. 이후 커서 연출은 추첨 결과를 바꾸지 않는다. */
function draw(deck, me) {
  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  const partner = pick(partnerChoices(me));
  const center = middleChoices(me, partner);
  const selected = [me, partner, pick(center)];
  const cards = selected.map((i, n) => ({ ...deck[i], position: ['나', '상대', '관계'][n] }));
  return { partner, center, selected, cards };
}

export const TarotReading = { names, withParticle, questionText, resultText, deal, partnerChoices, draw };
