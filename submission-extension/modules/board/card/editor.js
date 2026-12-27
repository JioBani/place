import {defaultDecks,deckNames,maxTextLength,saveDeck} from './deck.js';

/**
 * 카드 보기·편집 창을 연다.
 * @param $ 카드 화면에서 요소를 찾는 함수
 * @param id 편집할 묶음(flirt 또는 couple)
 * @param deck 지금 쓰는 카드 배열
 * @param onSave 저장을 누르면 (새 카드 배열, 안내 문구)로 불린다. 저장에 성공하면 안내는 비어 있다
 */
export function openEditor($,id,deck,onSave) {
  const dialog = $('#editor'), list = $('#list'), saveButton = $('#save');
  $('#title').textContent = deckNames[id]+' 카드 편집';

  /** 장수를 고쳐 쓰고, 카드가 없거나 빈 문구가 있으면 저장을 막는다. */
  function refresh() {
    const hasBlank = [...list.querySelectorAll('textarea')].some(input => !input.value.trim());
    saveButton.disabled = !list.children.length || hasBlank;
    $('#count').textContent = list.children.length+'장';
  }

  /** 카드 한 장을 고칠 줄을 목록 끝에 붙이고 입력칸을 돌려준다. */
  function addRow({kind = '질문',text = ''}) {
    const row = document.createElement('div');
    row.innerHTML = `<button class="kind"></button>
      <textarea rows="1" aria-label="카드 내용, 최대 ${maxTextLength}자" placeholder="카드에 적을 말 (${maxTextLength}자)" maxlength="${maxTextLength}"></textarea>
      <button class="delete" aria-label="카드 삭제">×</button>`;
    const kindButton = row.querySelector('.kind'), input = row.querySelector('textarea');
    // 종류 버튼은 누를 때마다 질문과 행동을 오간다. 저장할 때 이 글자를 종류로 읽는다.
    function setKind(value) {
      kindButton.textContent = value;
      kindButton.dataset.kind = value;
      kindButton.title = (value === '질문' ? '행동' : '질문')+' 카드로 바꾸기';
      kindButton.ariaLabel = value+' · '+kindButton.title;
    }
    setKind(kind);
    kindButton.onclick = () => setKind(kindButton.textContent === '질문' ? '행동' : '질문');
    input.value = text;
    input.oninput = () => {
      refresh();
      // 줄이 늘어나도 입력하던 칸이 목록 밖으로 밀리지 않게 한다.
      input.scrollIntoView({block:'nearest'});
    };
    row.querySelector('.delete').onclick = () => { row.remove(); refresh(); };
    list.append(row);
    return input;
  }

  /** 목록을 주어진 카드로 처음부터 다시 채운다. */
  function fill(cards) {
    list.replaceChildren();
    for (const card of cards) addRow(card);
    list.scrollTop = 0;
    refresh();
  }

  /** 화면의 줄을 카드 배열로 모아 저장하고 창을 닫는다. */
  function save() {
    const edited = [...list.children].map(row => ({
      kind:row.querySelector('.kind').textContent,
      text:row.querySelector('textarea').value.replace(/\n+/g,' ').trim()
    }));
    onSave(edited,saveDeck(id,edited) ? '' : '저장할 수 없어 이번 판에만 적용돼요.');
    dialog.close();
  }

  $('#add').onclick = () => { addRow({}).focus(); refresh(); };
  // 복원은 목록만 바꾼다. 저장을 눌러야 실제 묶음에 적용된다.
  $('#restore').onclick = () => fill(defaultDecks[id]);
  saveButton.onclick = save;
  fill(deck);
  dialog.showModal();
}
