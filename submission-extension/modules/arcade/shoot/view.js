// 과녁 사격의 마크업. index.js가 게임을 붙일 때 한 번 넣고, 이후에는 id로 찾아 내용만 바꾼다.
//   #stage    기기 전체(3:2)
//   #play     기기 위의 요소. 팝업이 열리면 누를 수 없게 잠근다.
//   #field    과녁과 레일. 내용은 index.js가 만든다.
//   #insert   동전 투입구, #token 들어가는 동전, #back 게임센터로 돌아가기
//   #aim      조준과 발사를 받는 영역, #sight 조준점
//   #veil     팝업. #deck 사수 선택 버튼, #entries 상대 목록·이름 입력·결과, #delivery 전송 안내
// ap- 클래스는 게임센터 공통 선택창(../picker.css)의 모양이다. #back은 게임센터가 id로 찾으므로 바꾸지 않는다.
export const view=`
<main>
  <header>
    <h1>과녁 사격</h1>
    <button id="mute" aria-label="음소거" aria-pressed="false"><svg viewBox="0 0 24 24"><path d="M3 9h4l5-5v16l-5-5H3z"/><path class="wave" d="M16 8q4 4 0 8M19 5q7 7 0 14"/><path class="silent" d="m16 10 5 5m0-5-5 5"/></svg></button>
  </header>
  <section id="room">
   <div id="stage" tabindex="-1" aria-label="과녁 사격">
    <img class="art" alt="" src="${new URL('./cabinet.png',import.meta.url)}">
    <img class="art" alt="" src="${new URL('./booth.svg',import.meta.url)}">
    <div id="play">
      <div id="field" aria-hidden="true"></div>
      <div id="hud"><strong>과녁 사격</strong></div>
      <div id="display">
        <div id="ammo" aria-label="남은 탄"></div>
        <div id="score">점수 <b>0</b></div>
      </div>
      <div id="awards"></div>
      <div id="chute"><div id="prize"></div></div>
      <img class="art" id="gun" alt="" src="${new URL('./gun.svg',import.meta.url)}">
      <img class="art" id="mount" alt="" src="${new URL('./rest.svg',import.meta.url)}">
      <div id="flight" aria-hidden="true"><i id="cork" hidden></i></div>
      <div id="status" role="status" aria-label="현재 사수" hidden></div>
      <button id="insert" aria-label="동전 넣기">
        <span>동전 넣기<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3h8v9h5l-9 10-9-10h5z"/></svg></span>
        <svg class="reader" viewBox="0 0 88 94" aria-hidden="true">
          <rect x="2" y="2" width="84" height="90" rx="7" fill="#402538" stroke="#221a32" stroke-width="3"/>
          <rect x="6" y="5" width="76" height="44" rx="6" fill="#df6833" stroke="#853636" stroke-width="3"/>
          <path d="M12 9H76V42H12Z" fill="#ffb943" stroke="#ffdc79" stroke-width="3"/>
          <path d="M11 13H76M15 40H73" stroke="#fff2a8" stroke-width="3"/>
          <path d="M15 27H73" stroke="#361e32" stroke-width="12"/>
          <path d="M16 25H72" stroke="#160f22" stroke-width="7"/>
          <path d="m26 64 18-10 18 10v7L44 62 26 71Zm0 15 18-9 18 9v7L44 78 26 86Z" fill="#ffcb67" stroke="#271b2f"/>
        </svg>
        <i class="feed" aria-hidden="true"><i id="token" hidden>★</i></i>
      </button>
      <div id="aim" hidden><div id="sight"></div></div>
      <button id="back" aria-label="게임센터로 돌아가기">
        <span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12 12 3v5h9v8h-9v5z"/></svg>게임센터</span>
      </button>
    </div>
    <div id="veil" hidden><section class="ap-panel" role="dialog" aria-modal="true" aria-labelledby="title">
      <h2 id="title" class="ap-title" tabindex="-1"></h2>
      <div id="deck" class="ap-row" hidden>
        <button id="me" class="key ap-self" aria-describedby="notice"></button>
        <button id="them" class="key ap-other" aria-describedby="notice"></button>
        <button id="change" class="key ap-more" aria-controls="entries" hidden>더보기</button>
      </div>
      <p id="notice" class="ap-notice" hidden></p>
      <div id="entries" role="group" aria-labelledby="title"></div><p id="copy"></p>
      <p id="delivery" role="status" tabindex="-1"></p>
      <div id="actions" class="ap-actions">
        <button class="key" id="quit" hidden>게임센터로</button>
        <button class="key" id="retry" hidden>다시 보내기</button>
        <button class="key" id="ok"></button>
      </div>
    </section></div>
   </div>
  </section>
</main>`;
