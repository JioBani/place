// 참가자 고르기. 아래쪽 버튼과 참가자 줄, 고르기 창, 프로필 그림을 맡는다.
// 제타 대화의 참가자를 보여 주고, 참가자가 한 명도 없을 때만 이름을 직접 적게 한다.
//
// 참가자 하나의 모양
//   {id, name, avatar, selected}  대화에서 가져온 사람. selected는 최근 대화에서 가장 많이 말한 상대라는 표시다. 같으면 가장 최근에 말한 사람이다.
//   {name, manual: true}          직접 적은 사람
//   checked는 이 창에서 고른 상태이며 두 경우 모두 여기서 붙인다.
import {isProfileImage} from '../shared.js';

/** 아래쪽 버튼과 고르기 창. index.js의 화면 뼈대에 끼워 넣는다. */
export const participantsMarkup = `<footer>
        <div id="seats" aria-label="참가 순서" hidden></div>
        <button id="choose"><svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="4"/><path d="M2 20a7 7 0 0 1 14 0m0-10h6m-3-3v6"/></svg>참가자 선택</button>
        <button id="start" class="primary" hidden disabled>시작하기</button>
      </footer>
      <dialog aria-label="참가자 선택">
        <h2>누구랑 할까요?</h2>
        <p hidden>참가자가 바뀌었어요. 다시 골라 주세요.</p>
        <div id="list"></div>
        <form><input placeholder="상대 이름" aria-label="상대 이름" maxlength="18"><button disabled>추가</button></form>
        <button id="done" class="primary">선택 완료</button>
      </dialog>`;

/** 이름 첫 글자 위에 사진을 덮는다. 사진을 못 읽으면 글자가 그대로 남는다. */
function showPhoto(badge, url, signal, onShown) {
  const img = new Image();
  img.referrerPolicy = 'no-referrer';
  img.alt = '';
  img.onload = () => {
    if (signal.aborted) return;
    badge.append(img);
    onShown?.();
  };
  img.src = url;
}

/** 다시 가져온 목록에서 같은 사람을 알아보는 값. 직접 적은 사람은 id가 없다. */
const identity = person => person.id??person.name;

/**
 * 참가자 고르기를 화면에 연결한다.
 * @param $ 게임 화면에서 요소를 찾는 함수
 * @param isRoundOver 결과 화면인지
 * @param clearTable 결과 화면을 치우고 새 병뚜껑을 놓는다.
 * @param startRound 고른 참가자로 판을 시작한다.
 */
export function createParticipants({$, ctx, helpButton, isRoundOver, clearTable, startRound}) {
  const {signal} = ctx;
  const dialog = $('dialog'), list = $('#list'), doneButton = $('#done');
  const nameForm = $('form'), nameInput = $('input'), addButton = $('form button');
  const seats = $('#seats'), chooseButton = $('#choose'), startButton = $('#start');

  const me = {name: '나'};
  // 내 얼굴은 참가자 줄과 위쪽 제목에 하나씩 둔다. 계속 같은 것을 써서 사진이 깜박이지 않게 한다.
  const mySeatBadge = badge(me), myTitleBadge = badge(me);
  const seatViews = new WeakMap(), titleBadges = new WeakMap();
  let candidates = [];

  /** 지금 고른 상대들. 창에 나온 순서가 곧 치는 순서다. */
  const chosen = () => candidates.filter(person => person.checked);

  // ── 프로필 표시 ──────────────────────────────────────────

  /** 이름 첫 글자가 든 동그란 표시를 만들고, 보여 줄 사진이 있으면 얹는다. */
  function badge(person) {
    const el = document.createElement('span');
    el.className = 'avatar';
    el.textContent = Array.from(person.name)[0];
    el.title = person.name;
    if (person.manual) {
      showPhoto(el, new URL('../art/default.svg', import.meta.url).href, signal);
    } else if (isProfileImage(person.avatar)) {
      showPhoto(el, person.avatar, signal);
    }
    return el;
  }

  /** 내 프로필 사진을 한 번만 가져와 두 표시에 얹는다. 제목 쪽 사진이 뜨면 onShown을 부른다. */
  async function loadMyPhoto(onShown) {
    const url = await ctx.getSelfAvatar(); // 허용되지 않은 주소나 실패는 보드가 null로 바꿔 준다.
    if (signal.aborted || !url) return;
    showPhoto(mySeatBadge, url, signal);
    showPhoto(myTitleBadge, url, signal, onShown);
  }

  /** 참가자 줄의 한 칸. 처음 한 번만 만들고 다시 쓴다. */
  function seatOf(person) {
    let seat = seatViews.get(person);
    if (!seat) {
      seat = document.createElement('div');
      const name = document.createElement('span');
      name.textContent = person.name;
      seat.append(person===me ? mySeatBadge : badge(person), name);
      seatViews.set(person, seat);
      // 제목에 쓸 얼굴도 미리 만들어 차례가 왔을 때 사진이 늦게 뜨지 않게 한다.
      titleBadges.set(person, person===me ? myTitleBadge : badge(person));
    }
    return seat;
  }

  /** 참가자 줄을 채우고 active번째 사람을 강조한다. 고르는 중에는 강조하지 않는다. */
  function showSeats(people, active = -1) {
    seats.hidden = false;
    seats.replaceChildren(...people.map((person, i) => {
      const seat = seatOf(person);
      seat.classList.toggle('active', i===active);
      return seat;
    }));
    // 사람이 많아 줄이 넘치면 지금 차례가 보이도록 옮긴다.
    $('#seats .active')?.scrollIntoView({block: 'nearest', inline: 'nearest'});
  }

  // ── 고르기 창 ───────────────────────────────────────────

  /** 고른 사람에 맞춰 참가자 줄과 버튼을 바꾼다. 아무도 없으면 시작 버튼을 숨긴다. */
  function showChosen() {
    const selected = chosen(), empty = !selected.length;
    startButton.disabled = startButton.hidden = empty;
    chooseButton.classList.toggle('primary', empty);
    updateDoneButton();
    if (empty) {
      seats.hidden = true;
      seats.replaceChildren();
    } else {
      showSeats([me, ...selected]);
    }
  }

  /** 고르거나 적은 사람이 있으면 '선택 완료', 없으면 '닫기'. */
  function updateDoneButton() {
    const typed = nameForm.isConnected && nameInput.value.trim();
    doneButton.textContent = typed || chosen().length ? '선택 완료' : '닫기';
  }

  /** 창에 한 사람을 넣는다. 누를 때마다 고르기와 빼기가 바뀐다. */
  function addToList(person) {
    const button = document.createElement('button');
    button.append(badge(person), person.name);
    button.ariaPressed = String(person.checked);
    button.onclick = () => {
      person.checked = !person.checked;
      button.ariaPressed = String(person.checked);
      showChosen();
    };
    list.append(button);
    return button;
  }

  /** 적은 이름을 목록에 넣고 고른다. 이미 있는 이름이면 그 사람을 고른다. */
  function addTypedName() {
    const name = nameInput.value.trim();
    if (!name || !nameForm.isConnected || !dialog.open) return;
    const existing = candidates.findIndex(person => person.name===name);
    let button = list.children[existing];
    if (existing<0) {
      const person = {name, manual: true, checked: false};
      candidates.push(person);
      button = addToList(person);
    }
    if (button.ariaPressed==='false') button.click();
    button.scrollIntoView({block: 'nearest'});
    nameInput.value = '';
    nameInput.oninput(); // 값을 코드로 바꾸면 input 이벤트가 나지 않아 버튼 상태를 직접 맞춘다.
  }

  /** 새로 가져온 참가자에 앞서 고른 상태를 옮긴다. 같은 이름은 '단비 (2)'처럼 구분한다. */
  function keepChosen(people) {
    const previous = new Set(chosen().filter(person => !person.manual).map(identity));
    const counts = new Map();
    return people.map(person => {
      const count = (counts.get(person.name)||0)+1;
      counts.set(person.name, count);
      return {
        ...person,
        name: count>1 ? person.name+' ('+count+')' : person.name,
        checked: previous.has(identity(person))
      };
    });
  }

  /**
   * 참가자를 다시 확인한다. 창을 열 때와 판을 시작할 때마다 부른다.
   * 그사이 나간 사람이 있으면 다른 사람으로 몰래 바꾸지 않고 창을 열어 다시 고르게 한다.
   * @param intent 'choose' 창 열기, 'start' 판 시작, 없으면 화면만 채운다(처음 한 번).
   */
  async function refresh(intent) {
    if (isRoundOver()) ctx.clearDelivery(); // 지난 판의 전송 안내를 지운다.
    // 확인하는 동안 다시 누르거나 도움말을 열어 순서가 꼬이지 않게 한다.
    if (intent) helpButton.disabled = true;
    chooseButton.disabled = startButton.disabled = true;
    nameForm.remove();
    let people; // 가져오지 못하면 undefined, 대화에 참가자가 없으면 빈 배열
    try { people = await ctx.getCharacters(); } catch { /* 아래에서 안내한다. */ }
    if (signal.aborted) return;
    helpButton.disabled = false;
    chooseButton.disabled = false;

    const before = chosen().length;
    const manual = people?.length===0;
    candidates = manual ? candidates.filter(person => person.manual) : keepChosen(people??[]);
    const kept = chosen().length;
    if (people?.length && !kept) {
      const first = candidates.find(person => person.selected)||candidates[0];
      first.checked = true;
    }
    fillList(manual);

    if (intent==='start' && kept && kept===before) {
      startRound();
      return;
    }
    if (isRoundOver()) {
      clearTable();
      startButton.textContent = '시작하기';
    }
    showChosen();
    if (!people) {
      $('#help').textContent = '참가자 목록을 불러오지 못했어요. 다시 골라 주세요.';
      return;
    }
    $('#help').textContent = '';
    $('dialog p').hidden = intent!=='start';
    if (intent) openDialog(manual);
  }

  /** 창의 목록을 다시 채운다. 이름 적는 칸은 대화에 참가자가 없을 때만 붙인다. */
  function fillList(manual) {
    list.replaceChildren();
    candidates.forEach(addToList);
    if (manual) {
      doneButton.before(nameForm);
    } else {
      nameInput.value = '';
      addButton.disabled = true;
    }
  }

  /** 고르기 창을 연다. 창 뒤의 버튼은 눌리지 않으므로 도움말 버튼을 창 안으로 옮긴다. */
  function openDialog(manual) {
    dialog.append(helpButton);
    dialog.showModal();
    if (manual) nameInput.focus();
  }

  dialog.addEventListener('close', () => {
    // close 이벤트는 늦게 온다. 그사이 창을 다시 열었다면 도움말 버튼을 창에 그대로 둔다.
    if (!dialog.open) $('header').append(helpButton);
  }, {signal});
  chooseButton.onclick = () => refresh('choose');
  startButton.onclick = () => refresh('start');
  doneButton.onclick = () => {
    addTypedName(); // '추가'를 누르지 않고 끝내도 적어 둔 이름을 넣는다.
    dialog.close();
  };
  nameInput.oninput = () => {
    addButton.disabled = !nameInput.value.trim();
    updateDoneButton();
  };
  nameForm.onsubmit = event => {
    event.preventDefault();
    addTypedName();
  };

  return {
    me, chosen, refresh, showSeats, loadMyPhoto,
    /** 위쪽 제목 옆에 놓을 얼굴. showSeats()를 먼저 불러야 한다. */
    portraitOf: person => titleBadges.get(person),
    /** 고르기 창이 떠 있는지. 떠 있는 동안 게임은 키보드 입력을 받지 않는다. */
    isOpen: () => dialog.open,
    /** 게임을 나갈 때 창도 함께 닫는다. */
    close: () => dialog.close(),
    /** 판이 진행되는 동안 아래쪽 버튼을 치운다. */
    hideButtons() {
      chooseButton.hidden = startButton.hidden = true;
      startButton.disabled = false; // 다음에 '한 판 더'로 보일 때 바로 눌리게 한다.
    },
    /** 결과 화면에서 참가자 줄 대신 '참가자 선택'과 '한 판 더'를 보여 준다. */
    showReplay() {
      seats.hidden = true;
      chooseButton.hidden = startButton.hidden = false;
      startButton.textContent = '한 판 더';
    }
  };
}
