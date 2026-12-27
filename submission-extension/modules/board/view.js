// 게임 목록, 전송 안내줄, 나가기 확인창의 HTML.
// data-game은 index.js의 games에 적힌 이름이다. 목록 그림은 미리 읽은 것을 index.js가 넣는다.

export const menuView = `
    <main>
      <header><button id="back" aria-label="장소 선택으로 돌아가기"><svg viewBox="0 0 24 24"><path d="M21 12H4m7-7-7 7 7 7"/></svg></button>보드게임</header>
      <section>
        <nav aria-label="게임 선택">
          <button data-game="marble"><span class="pieces"></span><b>두근두근 마블</b><small>너는 나 어떻게 생각해?</small></button>
          <button data-game="cap"><span class="cap"></span><b>병뚜껑 꼬리치기</b><small>제발 내 차례만 넘겨 줘!</small></button>
          <button data-game="card"><span class="cards"></span><b>커플 질문 카드</b></button>
        </nav>
        <p role="status"></p>
      </section>
    </main>
    <div id="stage" hidden></div>
    <footer id="delivery" hidden>
      <span id="deliveryText" role="status" aria-live="polite"></span>
      <button id="retrySend" hidden>다시 보내기</button>
      <button id="continueSend" hidden>계속하기</button>
    </footer>
    <dialog aria-labelledby="leaveTitle" aria-describedby="leaveNote">
      <svg aria-hidden="true" viewBox="0 0 128 72" width="112" height="63">
        <g stroke="currentColor" stroke-width="3" stroke-linejoin="round">
          <g transform="rotate(14 89 34)">
            <rect x="71" y="8" width="38" height="52" rx="6" fill="#fff7df"/>
            <path fill="#d9564d" stroke="none" d="M90 46 79 34c-6-8 5-16 11-8 6-8 17 0 11 8Z"/>
          </g>
          <g transform="rotate(-15 38 37)">
            <rect x="15" y="16" width="44" height="44" rx="9" fill="#ffc066"/>
            <g fill="currentColor" stroke="none">
              <circle cx="27" cy="28" r="4"/><circle cx="47" cy="28" r="4"/>
              <circle cx="37" cy="38" r="4"/><circle cx="27" cy="48" r="4"/><circle cx="47" cy="48" r="4"/>
            </g>
          </g>
          <path d="M44 45v9a22 11 0 0 0 44 0v-9" fill="#238161"/>
          <path d="M52 53v9m9-7v9m10-9v9m9-11v9" stroke-width="2"/>
          <ellipse cx="66" cy="45" rx="22" ry="11" fill="#42ac81"/>
          <path d="m66 38 4 4 9 1-7 4 2 4-8-2-8 2 2-4-7-4 9-1Z" fill="#fff2c1" stroke="none"/>
        </g>
      </svg>
      <h2 id="leaveTitle">이번 판을 그만할까요?</h2>
      <p id="leaveNote">지금 나가면 이어서 할 수 없어요.</p>
      <div class="actions">
        <button id="stay">계속하기</button>
        <button id="leave">나가기</button>
      </div>
    </dialog>`;
