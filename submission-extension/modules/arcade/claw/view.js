/**
 * 인형뽑기 화면의 HTML. index.js가 shadow root에 넣고 id로 요소를 찾아 쓴다.
 * 글자와 구조만 두며, 동작은 index.js, 모양은 style.css에 있다.
 */
const base = new URL('./assets/', import.meta.url);
export const view = `<main>
  <header>
    <h1>인형뽑기</h1>
    <button id="settings" type="button" aria-label="난이도 설정" title="난이도 설정" aria-haspopup="dialog">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 2h4l.6 2.6 2 .9L19 4.2l2.8 3-1.5 2.2.7 1.7 2 .6v3l-2.6.5-.9 1.8.9 2.4-3 2.2-2.2-1.6-1.6.5-.6 2H9.5L9 20l-1.8-.9-2.4 1-2.4-3 1.5-2.2-.6-1.8-2.2-.7V9.2l2.7-.5 1-1.8-.7-2 3-2L9 4.3Z"/><circle cx="12" cy="12" r="3.7"/></svg>
    </button>
    <button id="mute" aria-label="음소거" aria-pressed="false"><svg viewBox="0 0 24 24"><path d="M3 9h4l5-5v16l-5-5H3z"/><path class="wave" d="M16 8q4 4 0 8M19 5q7 7 0 14"/><path class="silent" d="m16 10 5 5m0-5-5 5"/></svg></button>
  </header>
  <section id="room" aria-label="인형뽑기">
    <div id="stage" tabindex="-1" aria-label="인형뽑기">
      <img class="art" alt="" src="${base}cabinet.svg">
      <div id="window"><img class="art" alt="" src="${base}glass.svg"></div>
      <div id="chute"><img class="art" alt="" src="${base}chute.svg"></div>
      <div id="mouth"><img class="art" alt="" src="${base}mouth.svg"></div>
      <div id="pit"><div id="toys"></div></div>
      <div id="guide"></div>
      <div id="rig">
        <div id="rope"><img class="art" alt="" src="${base}coil.svg"></div>
        <div id="motor"><img class="art" alt="" src="${base}motor.svg"><i></i></div>
        <svg id="claw" viewBox="0 0 200 160" aria-hidden="true">
          <defs><image id="jaw" href="${base}jaw.svg" width="200" height="160"/></defs>
          <g class="left"><use href="#jaw"/></g>
          <g transform="translate(200 0) scale(-1 1)"><g class="left"><use href="#jaw"/></g></g>
          <image href="${base}head.svg" width="200" height="160"/>
        </svg>
      </div>
      <div id="hud">
        <div id="coins" class="player" role="status">남은 횟수 <b></b>회</div>
        <button id="back" type="button" aria-label="게임센터로 돌아가기">
          <span><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M21 12H4m7-7-7 7 7 7"/></svg>게임센터</span>
        </button>
        <button id="insertCoin" type="button">
          <span>동전 넣기</span>
          <svg viewBox="0 0 118 78" aria-hidden="true">
            <g stroke="#241f32" stroke-width="3.5">
              <rect x="53" y="6" width="60" height="68" rx="8" fill="#63748e"/>
              <rect x="51" y="3" width="60" height="67" rx="8" fill="#bbc9cf"/>
              <path d="M57 41V11h46" stroke="#fff3d8"/>
              <path d="M59 64h46V35" stroke="#8293a5"/>
              <rect x="72" y="9" width="18" height="55" rx="8" fill="#252234"/>
              <path d="M77 16v39" stroke="#0e0d19" stroke-width="5"/>
            </g>
            <g fill="#4c5164"><circle cx="62" cy="15" r="3"/><circle cx="100" cy="58" r="3"/></g>
            <g class="feed" fill="#ffdf70" stroke="#502438" stroke-width="2.6">
              <path d="M3 21h12l11 16-11 16H3l11-16zM22 21h12l11 16-11 16H22l11-16z"/>
            </g>
            <g id="token" stroke="#422c36" stroke-width="3.5">
              <circle cx="24" cy="37" r="21" fill="#ce762d"/>
              <circle cx="26" cy="35" r="20" fill="#ffcd53"/>
              <path d="M12 32Q15 20 28 20" stroke="#fff9c0"/>
              <path d="M26 24l3 7 8 1-6 5 2 8-7-4-7 4 2-8-6-5 8-1z" fill="#aa5129" stroke="none"/>
            </g>
          </svg>
        </button>
      </div>
      <div id="deck">
        <div id="hint" class="lever">
          <div id="shaft"><img class="art" alt="" draggable="false" src="${base}lever.svg"><div id="badge"></div></div>
        </div>
        <button id="drop">집게 내리기</button>
      </div>
      <div id="players" class="arc-picker" hidden>
        <section class="ap-panel" role="dialog" aria-modal="true" aria-labelledby="playerTitle">
          <h2 class="ap-title" id="playerTitle">누가 플레이할까요?</h2>
          <div id="choices" class="ap-row" role="group" aria-labelledby="playerTitle" aria-describedby="chatNotice"></div>
          <div id="otherPlayers" class="ap-list" role="group" aria-labelledby="playerTitle" hidden></div>
          <div id="manual" hidden></div>
          <p class="ap-notice" id="chatNotice"></p>
          <div class="ap-actions"><button id="refund">동전 반환</button><button id="fold" hidden>목록 접기</button></div>
        </section>
      </div>
      <div id="veil" hidden><section role="dialog" aria-modal="true" aria-labelledby="title">
        <h2 id="title"></h2><div id="shelf"></div><p id="copy"></p>
        <p id="receipt" hidden></p>
        <fieldset hidden><legend>난이도</legend>
          <label><input type="radio" name="level" value="easy" checked>쉬움</label>
          <label><input type="radio" name="level" value="normal">보통</label>
          <label><input type="radio" name="level" value="hard">어려움</label>
        </fieldset><button id="ok"></button>
        <div id="deliveryActions" hidden>
          <button id="retry">다시 전송</button>
          <button id="continue">계속하기</button>
          <button id="abandon">그만하기</button>
        </div>
      </section></div>
    </div>
  </section>
</main>`;
