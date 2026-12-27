export const view = String.raw`<main>
  <header>
    <button id="back" aria-label="장소 선택으로 돌아가기">
      <svg viewBox="0 0 24 24"><path d="M21 12H4m7-7-7 7 7 7"/></svg>
    </button>
    <h1>커플 타로</h1>
    <select id="partner" aria-label="함께 볼 상대"></select>
    <input id="manual" hidden placeholder="상대 이름" aria-label="상대 이름" autocomplete="off" enterkeyhint="next">
    <button id="refresh" hidden>다시 불러오기</button>
    <button id="mute" aria-label="음소거" aria-pressed="false">
      <svg viewBox="0 0 24 24"><path d="M3 9h4l5-5v16l-5-5H3z"/>
        <path class="waves" d="M16 8q4 4 0 8M19 5q7 7 0 14"/>
        <path class="silent" d="m16 10 5 5m0-5-5 5"/>
      </svg>
    </button>
  </header>
  <div id="partner-notice" role="alert" hidden></div>
  <section id="room" aria-label="커플 타로">
    <div id="stage">
      <div class="rays" aria-hidden="true"></div>
      <div id="sky" aria-hidden="true"></div>
      <svg class="thread" viewBox="0 0 1000 666.6667" aria-hidden="true"></svg>
      <div class="fan" role="group" aria-label="펼친 타로 카드"></div>
      <div class="reading">
      <h2><span>우리 둘의 타로</span></h2>
      <div class="spread">
        <button data-position="나" data-by="me"></button>
        <button data-position="상대" data-by="partner"></button>
        <button data-position="관계" data-by="middle"></button>
        <svg class="constellation" viewBox="0 0 553 36" preserveAspectRatio="none" aria-hidden="true">
          <defs><path id="gem" d="M0-10 2-2 9 0 2 2 0 10 -2 2 -9 0 -2-2Z"/></defs>
          <path class="link" pathLength="1" d="M84 12 140 23 184 14 228 27 276 12 331 22 382 13 418 24 469 12"/>
          <g class="stars">
            <circle cx="140" cy="23" r="2.4"/><circle cx="184" cy="14" r="2"/>
            <circle cx="228" cy="27" r="2"/><circle cx="331" cy="22" r="2.4"/>
            <circle cx="382" cy="13" r="2"/><circle cx="418" cy="24" r="2.4"/>
            <use href="#gem" x="84" y="12"/><use href="#gem" x="276" y="12"/>
            <use href="#gem" x="469" y="12"/>
          </g>
        </svg>
      </div>

      <form>
        <input id="question" aria-label="타로 질문" required pattern=".*\S.*" title="질문을 입력해 주세요" autocomplete="off" placeholder="다음 봄에도 우린 함께일까?">
        <button type="submit" disabled>질문 보내기</button>
      </form>
      <div class="actions" hidden>
        <p role="status"></p>
        <button id="retry" hidden>결과 보내기</button>
        <button id="again" hidden>새 질문하기</button>
      </div>
      </div>
      <div id="viewer" tabindex="-1" role="dialog" aria-modal="true" aria-labelledby="caption" hidden>
        <div class="medallion" aria-hidden="true"></div>
        <div class="tile"><img alt=""></div>
        <div id="caption"></div>
        <button id="continue">돌아가기</button>
      </div>
    </div>
  </section>
<dialog id="leave" aria-labelledby="leave-title">
    <h2 id="leave-title">타로를 그만 볼까요?</h2>
    <p></p>
    <div><button id="stay">계속하기</button><button id="exit">나가기</button></div>
  </dialog>
</main>`;
