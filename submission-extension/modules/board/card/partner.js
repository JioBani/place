import {isProfileImage} from '../shared.js';
import {image} from './view.js';

/**
 * 맞은편에 앉을 상대를 찾고, 이름표와 선택 창을 관리한다.
 * 상대가 바뀔 때마다 onChange를 불러 카드 화면이 새 상대에 맞춰지게 한다.
 */
export function createPartnerPicker(shadow, ctx, onChange) {
  const $ = selector => shadow.querySelector(selector);
  const nameplate = $('#players'), dialog = $('#people');
  const choices = $('#choices'), confirm = $('#confirm'), note = $('#peopleNote');
  let partner;          // 지금 상대. 찾는 중이거나 없으면 null
  let lookupState;      // loading(찾는 중) → ready(찾음) 또는 error(조회 실패)
  let lookupId = 0;     // 늦게 도착한 이전 조회 결과를 버리기 위한 번호

  /** 상대를 정하고 이름표를 고쳐 쓴다. person이 null이면 현재 조회 상태를 적는다. */
  function setPartner(person) {
    partner = person;
    const label = $('#opponent');
    if (!person) {
      label.textContent = lookupState === 'loading' ? '찾는 중' :
        lookupState === 'error' ? '다시 찾기' : '이름 입력';
      nameplate.removeAttribute('title');
      return;
    }
    // 긴 이름은 앞부분만 줄어들고 끝 두 글자는 항상 보이게 나눠 넣는다.
    const letters = Array.from(person.name);
    label.replaceChildren();
    if (letters.length > 2) {
      const shrinkable = document.createElement('i');
      shrinkable.textContent = letters.slice(0,-2).join('');
      label.append(shrinkable, letters.slice(-2).join(''));
    } else label.textContent = person.name;
    nameplate.title = person.name;
  }

  /** 선택을 마치고 창을 닫은 뒤 카드 화면으로 돌아간다. */
  function choose(person) {
    setPartner(person);
    dialog.close();
    onChange();
  }

  /** 사진 대신 이름 끝 두 글자를 보여 주는 동그라미를 만든다. */
  function initials(person) {
    const badge = document.createElement('span');
    badge.className = 'initials';
    badge.ariaHidden = 'true';
    badge.dataset.name = Array.from(person.name).slice(-2).join('');
    return badge;
  }

  /** 상대 사진을 만든다. 제타 이미지가 아니거나 읽지 못하면 이름 글자로 대신한다. */
  function portrait(person) {
    if (!isProfileImage(person.avatar)) return initials(person);
    const photo = document.createElement('img');
    photo.alt = '';
    photo.referrerPolicy = 'no-referrer';
    photo.onerror = () => photo.replaceWith(initials(person));
    photo.src = person.avatar;
    return photo;
  }

  /** 조회에 실패했을 때 다시 찾기 버튼을 보여 준다. */
  function showRetry() {
    note.textContent = '상대 목록을 불러오지 못했어요.';
    confirm.hidden = false;
    confirm.textContent = '다시 찾기';
    confirm.disabled = false;
    confirm.onclick = findPartners;
  }

  /** 대화방에서 상대를 찾지 못했을 때 이름을 직접 적는 칸을 보여 준다. */
  function showNameForm() {
    const form = $('#manual').content.firstElementChild.cloneNode(true);
    form.prepend(image('../art/default.svg'));
    choices.append(form);
    const input = form.querySelector('input');
    input.value = partner?.name || '';
    input.oninput = () => { confirm.disabled = !input.value.trim(); };
    input.oninput();
    form.onsubmit = event => {
      event.preventDefault();
      const name = input.value.trim();
      if (name) choose({name,manual:true});
    };
    confirm.hidden = false;
    confirm.onclick = () => form.requestSubmit();
    input.focus();
  }

  /** 조회 결과에 맞는 선택 창 내용을 그린다. people이 null이면 조회 실패다. */
  function showChoices(people) {
    if (!people) return showRetry();
    note.textContent = '';
    if (!people.length) return showNameForm();
    for (const person of people) {
      const button = document.createElement('button');
      button.append(portrait(person), person.name);
      button.ariaCurrent = String(person === partner);
      button.onclick = () => choose(person);
      choices.append(button);
    }
  }

  /** 대화방의 상대를 다시 조회하고, 이전에 고른 상대가 남아 있으면 이어서 쓴다. */
  async function findPartners() {
    const id = ++lookupId, prior = partner;
    lookupState = 'loading';
    choices.replaceChildren();
    confirm.hidden = true;
    confirm.disabled = true;
    confirm.onclick = null;
    confirm.textContent = '확인';
    note.textContent = '함께할 사람을 찾고 있어요.';
    // 상대를 다시 정할 때까지 카드를 뒤집지 못하게 카드 화면도 함께 고친다.
    setPartner(null);
    onChange();

    let people;
    try { people = await ctx.getCharacters(); }
    catch { /* 조회 실패는 빈 목록과 구분한다. */ }
    // 기다리는 동안 게임을 나갔거나 다시 조회했다면 이 결과는 쓰지 않는다.
    if (ctx.signal.aborted || id !== lookupId) return;
    if (!Array.isArray(people)) people = null;
    lookupState = people ? 'ready' : 'error';

    // 선택한 상대가 여전히 등록되어 있어도 이름과 사진은 최신 항목을 사용한다.
    const retained = prior?.id != null && people?.find(person => person.id === prior.id);
    const typed = people?.length === 0 && prior?.manual ? prior : null;
    setPartner(retained || people?.find(person => person.selected) || people?.[0] || typed);
    onChange();
    if (dialog.open) showChoices(people);
    else if (!shadow.activeElement) (partner ? $('.card') : nameplate).focus({preventScroll:true});
  }

  nameplate.onclick = () => {
    findPartners();
    dialog.showModal();
  };

  return {
    /** 지금 상대. 아직 정해지지 않았으면 null이다. */
    get partner() { return partner; },
    /** 카드 묶음을 고른 직후 불러 상대를 정하기 시작한다. */
    start: findPartners,
    /** 묶음 선택으로 돌아갈 때 진행 중인 조회 결과를 버린다. */
    cancel() { lookupId++; },
    /** 카드를 뒤집은 뒤에는 상대를 바꾸지 못하게 이름표를 잠근다. */
    lock(locked) {
      nameplate.disabled = locked || lookupState === 'loading';
      nameplate.ariaLabel = (locked ? '함께하는 사람' : '상대 선택') + (partner ? ' · '+partner.name : '');
      $('#change').hidden = locked;
    },
    /** 상대가 없을 때 카드 아래에 적을 안내다. */
    hint() {
      if (lookupState === 'loading') return '';
      return lookupState === 'error' ? '맞은편 이름표를 눌러 다시 찾아 주세요.' : '맞은편 이름표에 이름을 적어 주세요.';
    }
  };
}
