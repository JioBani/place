/** 상대 선택 화면을 관리하고 질문을 시작할 때 확정된 상대를 돌려준다. */
export function choosePartner(shadow, ctx, signal) {
  const partnerSelect = shadow.querySelector('#partner');
  const manual = shadow.querySelector('#manual');
  const submit = shadow.querySelector('form button');
  const reload = shadow.querySelector('#refresh');
  const notice = shadow.querySelector('#partner-notice');
  let candidates = [];
  let revision = 0,
    timer;
  let paused = false,
    pollPending = false;
  let picked = false;

  /** 직접 입력한 이름 또는 선택한 후보를 읽는다. */
  function current() {
    if (!manual.hidden) {
      const name = manual.value.trim();
      return name ? { name } : null;
    }
    return candidates[partnerSelect.value];
  }
  /** 안내할 내용이 없으면 상대 선택 안내 영역을 숨긴다. */
  function message(text) {
    notice.textContent = text;
    notice.hidden = !text;
  }
  /** 조회와 진행 중에는 상대 변경 및 제출을 막는다. */
  function lock(locked) {
    partnerSelect.disabled = manual.disabled = reload.disabled = locked;
    submit.disabled = locked || !current();
  }
  partnerSelect.onchange = manual.oninput = () => {
    picked = true;
    message('');
    lock(false);
  };
  reload.onclick = () => refresh(true);
  signal.addEventListener('abort', () => clearTimeout(timer), { once: true });

  /** 조회 실패와 후보 0명을 구분하고, 목록에 남아 있는 수동 선택만 유지한다. */
  function display(list, previous) {
    candidates = list ?? [];
    reload.hidden = !!list;
    partnerSelect.hidden = list?.length === 0;
    manual.hidden = !partnerSelect.hidden;
    if (manual.hidden || !previous) manual.value = '';
    partnerSelect.replaceChildren();
    if (!list) {
      picked = false;
      partnerSelect.add(new Option('불러오기 실패', ''));
      message('대화 상대를 불러오지 못했어요.');
      return;
    }
    const kept = list.findIndex((c) => c.id === previous?.id);
    if (kept < 0) picked = false;
    if (!list.length) return;
    const prompt = new Option('상대 선택', '');
    prompt.disabled = true;
    partnerSelect.add(prompt);
    list.forEach(({ name }, i) => partnerSelect.add(new Option(name, String(i))));
    const selected = picked ? kept : list.findIndex((c) => c.selected);
    partnerSelect.value = selected < 0 ? '' : String(selected);
  }

  // 늦은 조회 응답이 제출 직전 확인 결과를 덮지 않도록 요청 번호를 비교한다.
  /** 조회 실패는 null, 취소되거나 오래된 응답은 undefined로 구분한다. */
  async function readList() {
    clearTimeout(timer);
    pollPending = false;
    const request = ++revision;
    const list = await ctx.getCharacters().catch(() => null);
    if (!signal.aborted && request === revision) return list;
  }
  /** 질문을 쓰는 동안에만 다음 조회를 예약한다. */
  function schedulePoll() {
    pollPending = true;
    if (!paused) timer = setTimeout(poll, 750);
  }
  /** 가려졌을 때 중단한 조회만 복귀 시 다시 시작한다. */
  function setPaused(hidden) {
    if (hidden === paused) return;
    paused = hidden;
    if (paused) clearTimeout(timer);
    else if (pollPending) poll();
  }
  /** 표시할 이름이나 순서, 자동 선택이 달라졌을 때만 목록을 다시 그린다. */
  async function poll() {
    if (paused || signal.aborted) return;
    const list = await readList();
    if (list === undefined) return;
    // 일시적인 실패는 후보가 없는 상황과 다르므로 입력 중인 이름과 선택을 유지한다.
    if (list) {
      const unchanged =
        list.length === candidates.length &&
        list.every(({ id, name, selected }, i) => {
          const old = candidates[i];
          return id === old.id && name === old.name && selected === old.selected;
        });
      if (unchanged) candidates = list;
      else {
        update(list, current());
        lock(false);
      }
    }
    schedulePoll();
  }
  /** 목록 갱신 후에도 같은 상대인지 확인하고 변경 시 안내한다. */
  function update(list, previous, submitting = false) {
    display(list, previous);
    const next = current();
    const same = previous && next && previous.id === next.id && previous.name === next.name;
    if (list && previous && !same) {
      message(
        submitting ? '상대가 바뀌었어요. 확인하고 다시 질문해 주세요.' : '함께 볼 상대를 확인해 주세요.'
      );
    }
    return same ? next : null;
  }
  /** 입장하거나 새로고침할 때 후보를 갱신한다. 실패하면 직접 재조회할 수 있다. */
  async function refresh(keepChoice = false) {
    lock(true);
    message('');
    const list = await readList();
    if (list === undefined) return;
    update(list, keepChoice ? current() : null);
    lock(false);
    if (list) schedulePoll();
  }
  /** 질문 직전에 상대를 확정하고 진행 중에는 선택을 잠근다. */
  async function confirmPartner() {
    const previous = current();
    lock(true);
    message('');
    const list = await readList();
    if (list === undefined) return;
    const confirmed = update(list, previous, true);
    lock(!!confirmed);
    if (list && !confirmed) schedulePoll();
    return confirmed;
  }
  return { refresh, confirmPartner, setPaused };
}
