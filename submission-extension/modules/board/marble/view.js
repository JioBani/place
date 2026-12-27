// 두근두근 마블의 HTML. id와 class는 index.js·editor.js·partner.js와 style.css가 함께 쓴다.
//
// 구역: header 상단 버튼 · #sets 말판 선택 · .room 게임(.players 자리, .field 길과 말, .dock 안내와 주사위)
//       #people 상대 선택창 · #editor 말판 편집 · #confirmReset 초기화 확인 · #victory 승리
// data-art는 index.js가 그림 주소로 바꾼다. 경로는 board 폴더를 기준으로 적는다.
import {versions} from './spaces.js';

/** 24×24 선 그림을 만든다. */
const icon = path=>`<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${path}"/></svg>`;
const pencil=icon('M5 15 16 4q1-1 2 0l2 2q1 1 0 2L9 19l-5 1Zm9-9 4 4');
// 말판 선택 화면에서 말판 아래에 보이는 한마디.
const teasers={
  some:'내 연락을 기다린 적 있어?',
  couple:'나한테 처음 반한 순간은 언제야?',
  drink:'내가 대신 마셔 줄게!'
};

export const view = `<main class="choosing">
  <header>
    <button id="back" aria-label="게임 선택으로 돌아가기">
      <svg viewBox="0 0 24 24"><path d="M21 12H4m7-7-7 7 7 7"/></svg>
    </button>
    <h1>
      <span id="boardName">두근두근 마블</span>
      <button id="choose" aria-label="다른 말판 고르기" hidden>${icon('m6 9 6 6 6-6')}</button>
    </h1>
    <button id="edit" aria-pressed="false" hidden>말판 편집</button>
    <button id="mute" aria-label="음소거" aria-pressed="false">
      <svg viewBox="0 0 24 24"><path d="M3 9h4l5-5v16l-5-5H3z"/>
        <path class="waves" d="M16 8q4 4 0 8M19 5q7 7 0 14"/>
        <path class="silent" d="m16 10 5 5m0-5-5 5"/>
      </svg>
    </button>
  </header>
  <section id="sets" aria-label="말판 선택">
    <img data-art="card/walnut.svg" alt="">
    <div id="boards">
      ${Object.entries(versions).map(([id,{name}])=>`<div class="set">
        <img class="preview" data-art="art/board-${id}.svg" alt="">
        <p id="tease-${id}">${teasers[id]}</p>
        <div class="tag">
          <button data-version="${id}" aria-label="${name} 말판 선택" aria-describedby="tease-${id}"><b>${name}</b></button>
          <button data-edit="${id}" aria-label="${name} 말판 보기·편집">${pencil}보기·편집</button>
        </div>
      </div>`).join('')}
    </div>
  </section>
  <section class="room" hidden>
    <div class="players">
      <div class="seat active"><span class="self">나</span><img data-art="art/teal.svg" alt="토끼"></div>
      <button class="seat" id="partner" aria-haspopup="dialog" disabled>
        <img data-art="art/amber.svg" alt="고양이"><img class="portrait" hidden alt="" referrerpolicy="no-referrer">
        <span>찾는 중</span><svg viewBox="0 0 20 20"><path d="m5 8 5 5 5-5"/></svg>
      </button>
    </div>
    <div class="field">
      <svg class="path" viewBox="0 0 1000 680" aria-hidden="true">
        <defs>
          <path id="road" d="M40 568H810a114 114 0 0 0 0-228H190a114 114 0 0 1 0-228H960"/>
          <pattern id="hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(30)">
            <path stroke="currentColor" stroke-width="2" d="M1 0V7"/>
          </pattern>
          <g id="arrow" stroke="none" fill="currentColor">
            <path d="M0-8h38v-11l24 19-24 19V8H0Z"/>
          </g>
        </defs>
        <use class="ink" href="#road" stroke-width="140"/>
        <use class="cotton" href="#road" stroke-width="129"/>
        <g id="bands"></g>
        <g id="dividers"></g>
        <g class="direction">
          <use href="#arrow" transform="translate(60 454)"/>
          <path d="M140 454H185M615 454H666" stroke-width="2" stroke-dasharray="3 6"/>
          <use href="#arrow" transform="translate(684 454)"/>
          <use href="#arrow" transform="translate(940 226) rotate(180)"/>
          <path d="M865 226H744M436 226H334" stroke-width="2" stroke-dasharray="3 6"/>
          <use href="#arrow" transform="translate(315 226) rotate(180)"/>
        </g>
      </svg>
      <div class="print-legends" aria-hidden="true">
        <span id="drinkLegend"></span><span>질문</span><span>행동</span><span>앞으로</span><span>뒤로</span>
      </div>
      <div id="tiles"></div>
      <div class="pawn"><img data-art="art/teal.svg" alt="내 말"><span class="owner">나</span></div>
      <div class="pawn"><img data-art="art/amber.svg" alt="상대의 말"><img class="owner" hidden referrerpolicy="no-referrer" alt=""></div>
      <div id="throw" hidden><div class="cube"></div></div>
    </div>
    <div id="tip" hidden></div>
    <div class="dock">
      <div class="copy" aria-live="polite"><b></b><span></span></div>
      <button id="instead" hidden></button>
      <button id="go" hidden disabled><svg viewBox="0 0 28 28"><rect width="22" height="22" x="3" y="3" rx="5"/><path stroke-width="3.5" d="M9 9h.1M19 19h.1M9 19h.1M19 9h.1M14 14h.1"/></svg><span></span></button>
    </div>
    <div id="cursor" hidden><img referrerpolicy="no-referrer" alt=""></div>
    <dialog id="people" aria-labelledby="peopleTitle">
      <h2 id="peopleTitle">상대 고르기</h2>
      <div id="candidates"></div>
      <form id="custom" hidden>
        <input id="manual" maxlength="20" aria-label="상대 이름" placeholder="이름 직접 입력" autocomplete="off">
        <button disabled>선택</button>
      </form>
      <button id="dismiss">닫기</button>
    </dialog>
    <section id="editor" hidden aria-label="말판 편집">
      <div class="editTools">
        <strong id="editTitle" aria-live="polite"></strong>
        <button id="stop" hidden>복사 취소</button>
        <button id="clear">말판 초기화</button>
      </div>
      <form id="settings" hidden novalidate aria-labelledby="cellName">
        <div class="cellHeading">
          <label for="word" id="cellName"></label>
          <div id="distance" hidden>
            <button type="button" id="minus" aria-label="한 칸 줄이기">−</button>
            <output id="amount"></output>
            <button type="button" id="plus" aria-label="한 칸 늘리기">+</button>
          </div>
          <small id="count"></small>
        </div>
        <div id="types" role="radiogroup" aria-label="칸 유형"></div>
        <textarea id="word" rows="2" autocomplete="off" spellcheck="false" required aria-describedby="count" placeholder="문구 입력"></textarea>
        <div class="cellActions">
          <button type="button" id="restore">기본값</button>
          <button type="button" id="duplicate">복사</button>
        </div>
        <div class="actions"><button type="button" id="cancel">취소</button><button id="save">저장</button></div>
      </form>
    </section>
    <dialog id="confirmReset" aria-labelledby="clearTitle">
      <h2 id="clearTitle">말판을 초기화할까요?</h2>
      <p><b id="resetName"></b> 말판의 모든 칸을 처음대로 돌려요.</p>
      <div class="actions"><button id="keep">취소</button><button id="resetBoard">초기화</button></div>
    </dialog>
    <section id="victory" hidden aria-live="polite">
      <div class="toast"></div>
      <h2></h2>
    </section>
  </section>
</main>
`;
