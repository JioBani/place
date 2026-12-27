// 장소마다 버튼 목록과 열린 도움말을 관리해 다른 게임의 창이 남지 않게 한다.
export function createTutorial(module, signal, setOpen) {
  let open = null;
  const buttons = new Map();

  // signal은 장소 전체, lifetime은 하위 게임의 수명이다. 같은 게임과 컨테이너에는 버튼 하나만 둔다.
  function tutorial(id, container, lifetime = signal) {
    if (lifetime.aborted || signal.aborted) return null;
    const previous = buttons.get(id);
    if (previous?.parentNode === container) return previous;
    previous?.remove();
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'tutorial-help';
    button.dataset.tutorial = id;
    button.setAttribute('aria-label','도움말');
    button.setAttribute('aria-haspopup','dialog');
    button.style.cssText = 'display:grid;place-items:center;width:44px;height:44px;min-width:44px;padding:0;border:0;background:transparent;cursor:pointer;touch-action:manipulation;flex:none';
    button.innerHTML = '<span style="display:grid;place-items:center;box-sizing:border-box;width:36px;height:36px;border:1px solid #ffffff38;border-radius:50%;background:#201e30;color:white;font:bold 20px/1 sans-serif;box-shadow:0 2px 6px #100a2240;pointer-events:none">?</span>';
    buttons.set(id,button);
    container.append(button);
    // 하위 게임을 나가면 그 버튼으로 연 창만 닫아 다음 게임의 도움말을 보호한다.
    lifetime.addEventListener('abort',() => {
      if (buttons.get(id) === button) buttons.delete(id);
      button.remove();
      if (open?.button === button) open.close();
    },{once:true,signal:lifetime===signal ? undefined : signal});
    // 도움말 터치가 게임 조작으로 전달되거나 같은 창을 두 번 열지 않게 한다.
    button.onclick = event => {
      event.stopPropagation();
      if (open || !button.isConnected) return;
      const base = new URL('./modules/'+module+'/tutorial/'+id+'/',import.meta.url);
      open = showGuide(button,base,() => { open = null; setOpen(false); });
      setOpen(true);
    };
    return button;
  }
  // 장소 전체가 종료되면 하위 게임의 종료 신호가 오지 않아도 남은 버튼을 정리한다.
  signal.addEventListener('abort',() => {
    for (const button of buttons.values()) button.remove();
    buttons.clear();
    open?.close();
  },{once:true});
  return tutorial;
}

let currentGuide;
// 게임이 window에 등록한 키 처리기보다 먼저 도움말 입력을 받는다.
for (const type of ['keydown','keyup','keypress']) {
  window.addEventListener(type,event => {
    if (!currentGuide) return;
    event.stopImmediatePropagation();
    if (event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return;
    if (!['ArrowRight','ArrowLeft','Escape'].includes(event.key)) return;
    event.preventDefault();
    if (type === 'keydown' && !event.repeat) currentGuide.key(event.key);
  },true);
}

// 창을 열 때 새 요소를 만들어 직전 도움말의 장 번호나 오류 표시를 물려받지 않는다.
function createGuideDialog() {
  const dialog = document.createElement('dialog');
  dialog.id = 'tutorial';
  dialog.setAttribute('aria-labelledby','tutorial-title');
  dialog.innerHTML = `
    <header><strong id="tutorial-title">도움말</strong><small>대화 전송 켜짐</small>
      <button id="tutorial-close" aria-label="도움말 닫기" autofocus>×</button></header>
    <section aria-live="polite">
      <figure hidden><img alt=""><i hidden></i></figure>
      <div role="status" hidden>그림을 불러오지 못했어요.</div>
      <h2>불러오는 중…</h2><p></p>
      <aside hidden><b>제타 대화창에 보낼 메시지 예시</b><div></div></aside>
    </section>
    <footer><button id="tutorial-prev" disabled>이전</button><output></output>
      <button id="tutorial-next" disabled>다음</button></footer>`;
  return dialog;
}

// 표시 중인 장을 유지한 채 다음 그림과 선택 사항인 채팅 예문을 함께 준비한다.
function createSlideImages(slide, base) {
  const img = new Image();
  img.alt = slide.title;
  img.draggable = false;
  img.src = new URL(slide.image,base).href;
  const chat = slide.example && slide.exampleImage ? new Image() : null;
  if (chat) {
    chat.alt = slide.example;
    chat.draggable = false;
    chat.src = new URL(slide.exampleImage,base).href;
  }
  return {img, chat};
}

// 그림에서 시작한 가로 동작만 장 넘김으로 처리해 본문 스크롤과 구분한다.
function bindSwipe(figure, move) {
  let start;
  // 손가락이 그림 밖으로 이동해도 같은 포인터의 끝 위치를 받을 수 있게 한다.
  figure.onpointerdown = e => {
    if (!e.isPrimary || e.button) return;
    figure.setPointerCapture(e.pointerId);
    start = e.clientX;
  };
  // 짧은 탭이나 미세한 흔들림으로 장이 넘어가지 않도록 거리를 확인한다.
  figure.onpointerup = e => {
    if (!figure.hasPointerCapture(e.pointerId)) return;
    const delta = start-e.clientX;
    if (Math.abs(delta)>40) move(Math.sign(delta));
  };
}

// 한 창의 로딩, 장 전환과 닫기를 같은 수명으로 묶어 닫힌 뒤 도착한 결과를 무시한다.
function showGuide(button, base, resume) {
  const dialog = createGuideDialog();
  // 게임 화면에 같은 태그가 있어도 열린 도움말 안에서만 찾는다.
  const find = selector => dialog.querySelector(selector);
  const prev = find('#tutorial-prev'), next = find('#tutorial-next');
  const figure = find('figure'), focus = find('i'), example = find('aside');
  let slides = [], index = -1, pendingIndex = null;
  // 게임 입력은 즉시 막고, 빨리 열리는 경우 로딩 화면이 깜빡이지 않도록 표시를 늦춘다.
  dialog.style.opacity = '0';
  const loading = setTimeout(reveal,250);
  // 첫 장이 준비되면 지연 표시 예약을 취소해 로딩 화면이 다시 나타나지 않게 한다.
  function reveal() {
    clearTimeout(loading);
    dialog.style.opacity = '';
  }
  const section = find('section');
  // 예문 크기는 유지한다. 게임 화면을 최대 28% 줄여 예문 전체가 보일 때만 축소한다.
  function fitExample() {
    figure.style.maxWidth = '';
    if (example.hidden || figure.hidden || slides[index]?.keepSize) return;
    const overflow = section.scrollHeight - section.clientHeight;
    if (overflow <= 0) return;
    const {width,height} = figure.getBoundingClientRect();
    const shrink = (overflow+2)/height;
    if (shrink <= 0.28) figure.style.maxWidth = width*(1-shrink)+'px';
  }
  window.addEventListener('resize',fitExample);
  // 닫기 버튼과 종료 이벤트가 겹쳐도 이 창을 연 게임만 한 번 재개한다.
  function close() {
    if (currentGuide !== guide) return;
    clearTimeout(loading);
    window.removeEventListener('resize',fitExample);
    currentGuide = null;
    dialog.close();
    dialog.remove();
    resume();
  }
  const guide = currentGuide = {button, close,
    // 키보드로도 버튼과 같은 경계 및 중복 입력 검사를 거친다.
    key(key) {
      if (key === 'Escape') close();
      else render(index + (key === 'ArrowRight' ? 1 : -1));
    }
  };
  // 버튼과 키, 스와이프가 한꺼번에 들어와도 현재 장과 준비 중인 장을 다시 읽지 않는다.
  async function render(n) {
    if (!slides[n] || n === pendingIndex || n === index) return;
    pendingIndex = n;
    const slide = slides[n];
    const {img, chat} = createSlideImages(slide, base);
    const [decoded, chatReady] = await Promise.all([
      img.decode().then(()=>true,()=>false),
      chat && chat.decode().then(()=>true,()=>false)
    ]);
    // 한 장을 다 준비한 뒤 교체한다. 늦게 끝난 이미지 디코딩이 새 장을 덮지 않게 한다.
    if (!dialog.open || pendingIndex !== n) return;
    pendingIndex = null;
    index = n;
    if (decoded) {
      find('img').replaceWith(img);
      figure.style.setProperty('--ratio',img.naturalWidth / img.naturalHeight);
    }
    figure.hidden = !decoded;
    find('[role=status]').hidden = decoded;
    focus.hidden = !slide.focus;
    if (slide.focus) {
      const [left,top,width,height] = slide.focus.map(value => value+'%');
      Object.assign(focus.style,{left,top,width,height});
    }
    find('h2').textContent = slide.title;
    find('p').textContent = slide.text;
    example.hidden = !slide.example;
    find('aside div').replaceChildren(chatReady ? chat : slide.example || '');
    find('output').textContent = (n+1)+' / '+slides.length;
    prev.disabled = !n;
    next.disabled = false;
    next.textContent = n === slides.length-1 ? '닫기' : '다음';
    section.scrollTop = 0;
    fitExample();
    reveal();
  }
  // 이전 장도 새 그림이 준비될 때까지 현재 장을 유지한다.
  prev.onclick = () => render(index-1);
  // 마지막 장에서는 같은 버튼으로 게임에 돌아간다.
  next.onclick = () => index === slides.length-1 ? close() : render(index+1);
  find('#tutorial-close').onclick = close;
  dialog.onclose = close;
  bindSwipe(figure, direction => render(index + direction));
  document.body.append(dialog);
  dialog.showModal();
  // 도움말을 열 때만 자료를 읽고, 로드 전에 닫았으면 화면을 다시 만들지 않는다.
  import(new URL('index.js',base).href).then(({default:data}) => {
    if (!dialog.open) return;
    if (!data.slides.length) throw Error();
    find('strong').textContent = data.title;
    slides = data.slides;
    return render(0);
  }).catch(() => {
    if (!dialog.open) return;
    find('h2').textContent = '도움말을 불러오지 못했어요.';
    reveal();
  });
  return guide;
}
