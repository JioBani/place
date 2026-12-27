// 카드 게임의 화면 뼈대. 버튼 동작은 index.js·partner.js·editor.js에서 연결한다.
import {deckNames} from './deck.js';

export const gameName = '커플 질문 카드';

/** 카드 폴더를 기준으로 파일 주소를 만든다. */
export const asset = path => new URL(path,import.meta.url).href;

/** 장식용 그림을 만든다. 만드는 즉시 읽기 시작한다. */
export function image(path) {
  const img = new Image();
  img.alt = '';
  img.src = asset(path);
  return img;
}

// 여러 곳에 쓰는 버튼과 아이콘 조각
const icon = path => `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${path}"/></svg>`;
const close = '<button class="close" aria-label="닫기">×</button>';
const pencil = icon('M5 15 16 4q1-1 2 0l2 2q1 1 0 2L9 19l-5 1Zm9-9 4 4');

/** 게임을 열 때 한 번 넣는 전체 HTML. 묶음 선택(#sets), 카드 탁자(#play), 상대 창, 편집 창 순서다. */
export const view = () => `
<main>
  <header>
    <button id="back" aria-label="게임 선택으로 돌아가기">${icon('M21 12H4m7-7-7 7 7 7')}</button>
    <h1>
      <span id="deckName">${gameName}</span>
      <button id="choose" aria-label="다른 카드 묶음 고르기" hidden>${icon('m6 9 6 6 6-6')}</button>
    </h1>
    <button id="mute" aria-label="음소거" aria-pressed="false">
      ${icon('M3 9h4l5-5v16l-5-5H3ZM16 8q4 4 0 8m3-11q7 7 0 14')}
      ${icon('M3 9h4l5-5v16l-5-5H3ZM16 10l5 5m0-5-5 5')}
    </button>
  </header>
  <section>
    <div id="sets" role="group" aria-label="카드 묶음 선택">
      <div id="decks">
        ${Object.entries(deckNames).map(([id,label]) => `<div class="set">
          <span class="preview" aria-hidden="true"></span>
          <div class="tag">
            <button data-deck="${id}">${label}</button>
            <button data-edit="${id}" aria-label="${label} 카드 보기·편집" aria-haspopup="dialog">${pencil}카드 보기·편집</button>
          </div>
        </div>`).join('')}
      </div>
    </div>
    <div id="play" hidden>
      <button id="players" class="place" aria-label="상대 선택" aria-haspopup="dialog" disabled>
        <b id="opponent"></b><span id="change">${icon('m6 9 6 6 6-6')}</span>
      </button>
      <div id="table">
        <div id="stack" aria-hidden="true"></div>
        <button class="card" aria-label="맨 위 카드 뒤집기" disabled>
          <span class="lift"><span class="flip">
            <span class="back"></span>
            <span class="front"><em></em><strong></strong></span>
          </span></span>
        </button>
      </div>
      <div id="actions">
        <span id="instruction" aria-live="polite"></span>
        <button id="next" class="primary" hidden>다음 카드</button>
      </div>
      <span class="place">나</span>
    </div>
    <div id="message" role="status"></div>
  </section>
</main>
<dialog id="people" aria-label="상대 선택">
  <h2>마주 앉을 사람${close}</h2>
  <p id="peopleNote" role="status"></p>
  <div id="choices"></div>
  <template id="manual">
    <form id="custom"><input aria-label="이름" placeholder="이름 직접 입력" maxlength="18"></form>
  </template>
  <button id="confirm" class="primary">확인</button>
</dialog>
<dialog id="editor" aria-labelledby="title">
  <h2><span id="title"></span>${close}</h2>
  <div id="list"></div>
  <div class="tools"><button id="add">＋ 카드 추가</button><span id="count"></span><button id="restore">기본 카드 복원</button></div>
  <button id="save" class="primary">저장</button>
</dialog>`;
