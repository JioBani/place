// 말판 세 가지의 기본 문구와 저장 규칙.
// 기본 문구를 바꿀 때는 아래 drinkingSpaces, someSpaces, coupleSpaces만 고치면 된다.
//
// 칸 하나는 {type, text, n}이다.
//   type  start 출발 · goal 도착 · ask 질문 · act 행동 · drink 술 · forward 앞으로 · back 뒤로
//   text  칸에 보이는 문구
//   n     forward·back이 움직이는 칸 수. 다른 칸은 0이다.

// 술자리 말판은 20칸 전체를 순서대로 적는다. 다른 두 판도 이 배열의 이동 칸 배치를 함께 쓴다.
const drinkingSpaces = [
  ['start','출발'],['ask','상대와 어울리는 술 골라 주기'],['drink','원하는 만큼만 마시기'],
  ['act','상대 앞접시에 안주 덜어 주기'],['forward','앞으로',2],['drink','눈 맞추며 한 모금'],
  ['act','잔 든 상대 모습 칭찬하기'],['ask','오늘 제일 설렌 순간 말해 주기'],['back','뒤로',2],
  ['drink','원하는 사람에게 술 한잔 부탁하기'],['act','잔 너머로 윙크하기'],['forward','앞으로',3],
  ['ask','내 주사 알려 주기'],['drink','술 반 잔'],['act','물 한 잔 따라 건네기'],
  ['back','뒤로',3],['ask','술김에 하고 싶은 말 꺼내기'],['drink','상대 이름 부르고 한 모금'],
  ['act','잔 내려놓고 손 내밀기'],['goal','도착']
].map(([type,text,n=0])=>({type,text,n}));

// 도착 칸의 번호. 출발이 0번이므로 말이 움직일 수 있는 가장 큰 번호이기도 하다.
export const goalIndex = drinkingSpaces.length-1;

/** 밟으면 말이 한 번 더 움직이는 칸인지 알려 준다. */
export const isMove = type => type==='back'||type==='forward';

/**
 * [질문, 행동] 짝 일곱 개로 술이 없는 말판을 만든다.
 * 출발·도착·이동 칸은 술자리 말판과 같은 자리에 두고, 남은 14칸을 질문과 행동으로 번갈아 채운다.
 */
function fillTasks(pairs) {
  const tasks=pairs.flatMap(([ask,act])=>[{type:'ask',text:ask,n:0},{type:'act',text:act,n:0}]);
  return drinkingSpaces.map((space,i)=>i===0 || i===goalIndex || isMove(space.type) ? space : tasks.shift());
}

const someSpaces = fillTasks([
  ['상대 이상형 맞혀 보기','손바닥 맞대고 크기 재기'],
  ['해 보고 싶은 데이트 말해 주기','상대 눈에 뭐가 비치는지 말하기'],
  ['불리면 설레는 호칭 말해 주기','처음 눈에 띈 매력 하나 말하기'],
  ['상대 연락 기다렸던 날 말해 주기','상대 소매 살짝 잡아 보기'],
  ['만나기 전 얼마나 떨렸는지 말하기','상대 어깨에 5초 동안 기대기'],
  ['혼자 설렜던 상대 말 들려주기','집까지 데려다줘도 될지 묻기'],
  ['오늘이 데이트 같은지 말해 주기','또 보고 싶다고 말하기']
]);
const coupleSpaces = fillTasks([
  ['상대에게 처음 반한 순간 말하기','둘만 있을 때 쓰는 애칭 부르기'],
  ['은근 좋은 상대 장난 말하기','몰래 챙겨 준 일 털어놓기'],
  ['친구한테 한 상대 자랑 들려주기','상대 옷매무새 만져 주기'],
  ['보고 싶어서 댄 핑계 털어놓기','깍지 끼고 엄지로 장난치기'],
  ['지금 듣고 싶은 말 알려 주기','두 손으로 상대 볼 감싸기'],
  ['상대 어떤 모습에 약한지 말하기','눈을 보며 사랑한다고 하기'],
  ['말로 고백할지 안아 줄지 고르기','손등에 입 맞추기']
]);

// 편집 화면에서 고를 수 있는 칸 종류. 술 칸은 술자리 말판에만 있다.
const kinds = {ask:'질문',act:'행동',back:'뒤로',forward:'앞으로'};
const drinkingKinds = {ask:'질문',act:'행동',drink:'술',back:'뒤로',forward:'앞으로'};

// key는 사용자가 고친 말판을 저장하는 이름이다. 바꾸면 이미 저장한 말판을 읽지 못한다.
export const versions = {
  some:{name:'알아가는 사이',defaults:someSpaces,kinds,key:'lounge3.spaces.some.v1'},
  couple:{name:'가까워진 사이',defaults:coupleSpaces,kinds,key:'lounge3.spaces.couple.v1'},
  drink:{name:'술자리',defaults:drinkingSpaces,kinds:drinkingKinds,key:'lounge3.spaces.v1'}
};

/** 칸 종류별 최대 글자 수. 이동 칸은 문구 뒤에 '3칸'이 붙어 더 짧다. */
export const textLimit = type => isMove(type)?12:18;

/** 저장된 칸 하나가 지금 규칙으로도 쓸 수 있는지 확인한다. */
function isValidSpace(space,kinds) {
  return space && Object.hasOwn(kinds,space.type) &&
    typeof space.text==='string' && space.text.trim() && space.text.length<=textLimit(space.type) &&
    Number.isInteger(space.n) && (isMove(space.type) ? space.n>=1 && space.n<=6 : space.n===0);
}

/**
 * 저장된 말판을 읽는다. 저장값이 없거나 한 칸이라도 규칙에 맞지 않으면 기본 말판을 돌려준다.
 * 출발과 도착은 고칠 수 없으므로 저장하지 않고 여기서 다시 붙인다.
 */
export function loadSpaces({key,kinds,defaults}) {
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (Array.isArray(saved) && saved.length===goalIndex-1 && saved.every(space=>isValidSpace(space,kinds))) {
      return [defaults[0],...saved,defaults[goalIndex]];
    }
  } catch { /* 저장소를 쓸 수 없는 브라우저에서도 기본 말판으로 진행한다. */ }
  return defaults.slice();
}

/** 출발과 도착을 뺀 18칸을 저장한다. 저장소가 막혀 있으면 오류를 그대로 던진다. */
export function saveSpaces({key},spaces) {
  localStorage.setItem(key,JSON.stringify(spaces.slice(1,goalIndex)));
}
