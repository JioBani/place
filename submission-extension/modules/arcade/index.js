/**
 * 게임센터 방. 다섯 게임기를 보여 주고, 고른 게임을 불러와 열고 닫는다.
 * 셸(panel.js)이 mount를 부른다. 게임기 목록과 위치는 machines.js에 있다.
 *
 * 게임 모듈과의 약속 (셸이 방에 주는 ctx와 이름이 같아도 게임 하나에만 해당한다)
 * - mount(host, ctx): 열린 shadow root와 스타일시트 link 하나를 바로 만들고,
 *   정리할 것이 있으면 정리 함수를 돌려준다.
 * - 나가기 버튼의 id는 back이어야 한다. 방의 터치 처리가 이 id로 버튼을 찾는다.
 * - prepare(host): 선택 사항. 그림을 미리 여는 등 화면에 보이기 전에 끝낼 일을 Promise로 돌려준다.
 * - ctx.signal: 게임을 나가면 abort된다. 이벤트는 이 signal로 등록하고, 늦게 끝난 조회는 버린다.
 * - ctx.paused(): 불러오는 중, 셸이 가린 동안, 화면이 숨은 동안, 나가기 확인 중이면 true다.
 *   게임을 나간 뒤에도 true이므로 이 값을 보는 조건에는 signal.aborted를 함께 쓰지 않는다.
 * - ctx.onPauseChange(fn): 현재 값을 바로 한 번 알려 주고 바뀔 때마다 부른다.
 *   해제 함수를 돌려주며, 게임을 나가면 저절로 해제된다.
 * - ctx.setInProgress(true): 이 상태에서 ctx.back()을 부르면 나가기 전에 확인창을 띄운다.
 * - ctx.send(text): 결과를 한 번 보내고 답변이 끝날 때까지 기다린다.
 */
import { machines } from './machines.js';

/** 방을 root 안에 만들고 정리 함수를 돌려준다. */
export function mount(root, ctx) {
  const panel = root.attachShadow({ mode: 'open' });
  panel.innerHTML = `
    <main><header><button id="room-back" aria-label="장소 선택으로 돌아가기">←</button><h1>게임센터</h1></header>
    <section><div id="lobby">
      <img alt="" draggable="false" src="${new URL('./assets/room.png', import.meta.url)}">
    </div></section><p role="status"></p></main>
    <dialog aria-labelledby="question"><h2 id="question">게임센터로 돌아갈까요?</h2>
      <p>지금 나가면 진행 중인 게임이 끝나요.</p>
      <div><button id="stay">계속하기</button><button id="leave">나가기</button></div>
    </dialog>`;
  const style = document.createElement('link');
  style.rel = 'stylesheet';
  style.href = new URL('./room.css', import.meta.url);

  /** 방 화면 안에서 요소 하나를 찾는다. */
  const $ = (selector) => panel.querySelector(selector);
  const home = $('main');
  const lobby = $('#lobby');
  const roomBack = $('#room-back');
  const status = $('[role=status]');
  // 게임 중에 나가려 할 때 띄우는 확인창.
  const dialog = $('dialog');

  // ── 상태 ──
  let currentGame = null; // { host, session, button, active, dispose }
  let closed = false; // 방 자체가 닫혔는지
  let sending = false; // 결과를 보내고 답변을 기다리는 중인지

  // ── 방 화면 ──
  // 스타일과 그림이 준비되기 전의 흐트러진 화면을 보이지 않게 한다.
  home.hidden = true;
  const images = [...panel.querySelectorAll('#lobby img')];
  const styled = new Promise((resolve) => (style.onload = resolve));
  Promise.allSettled([styled, ...images.map((image) => image.decode())]).then(() => {
    if (!closed && !ctx.signal.aborted) home.hidden = false;
  });
  panel.prepend(style);

  $('#stay').onclick = () => dialog.close();
  $('#leave').onclick = returnHome;
  roomBack.onclick = () => ctx.back();

  // 확장 패널(iframe)에서는 터치 뒤 브라우저가 만드는 클릭의 좌표가 어긋날 수 있다.
  // 처음 누른 대상과 손가락을 뗀 위치가 같을 때만 직접 누른다. 모양대로 잘린 영역도 구분한다.
  panel.addEventListener(
    'touchend',
    (e) => {
      if (e.defaultPrevented) return;
      const target = e.composedPath()[0].closest?.('button,.region');
      // 게임 안의 터치는 게임이 처리한다. 돌아가기 버튼만 방이 함께 맡는다.
      if (e.target === currentGame?.host && target?.id !== 'back') return;
      e.preventDefault();
      if (!target || target.disabled || e.touches.length || e.changedTouches.length !== 1) return;
      const { clientX, clientY } = e.changedTouches[0];
      const released = target.getRootNode().elementFromPoint(clientX, clientY);
      if (target.contains(released)) target.click();
    },
    { passive: false },
  );

  // 방은 게임보다 먼저(capture) 키를 받아 로비와 확인창만 처리한다.
  // 게임 안의 Esc는 각 게임이 자기 창을 닫거나 ctx.back()을 부르는 데 쓴다.
  document.addEventListener(
    'keydown',
    (e) => {
      if (currentGame && e.key === 'Escape') e.preventDefault();
      if (dialog.open) {
        e.stopImmediatePropagation();
        if (e.key === 'Escape') {
          e.preventDefault();
          dialog.close();
        }
      } else if (!currentGame && e.key === 'Escape' && !e.repeat) ctx.back();
    },
    { capture: true, signal: ctx.signal },
  );

  // ── 게임 닫기 ──
  /** 열린 게임을 정리한다. 게임의 정리 함수가 실패해도 화면은 반드시 치운다. */
  function closeGame() {
    const game = currentGame;
    currentGame = null;
    if (!game) return;
    game.session.abort();
    try {
      game.dispose?.();
    } finally {
      game.host.remove();
      if (game.active) ctx.setInProgress(false);
      dialog.close();
    }
  }

  /** 게임을 닫고 로비로 돌아온다. 초점은 들어갈 때 누른 게임기 버튼으로 돌려준다. */
  function returnHome() {
    const { button } = currentGame;
    closeGame();
    home.hidden = false;
    home.inert = false;
    status.textContent = '';
    // 나온 게임의 결과를 아직 보내는 중이면 다른 게임을 열지 못하게 하고, 방에서 나가는 버튼만 남긴다.
    lobby.inert = sending;
    (sending ? roomBack : button).focus({ preventScroll: true });
  }

  // ── 게임 열기 ──
  /** 멈춰야 하는 여러 이유를 하나로 모아, 값이 바뀔 때만 게임에 알린다. */
  function createPauseMonitor(signal) {
    let covered = ctx.covered?.() ?? false;
    const paused = () =>
      signal.aborted || dialog.open || !home.hidden || document.hidden || covered;
    const listeners = new Set();
    let lastPaused = paused();

    /** 멈춤 여부를 다시 확인해 바뀌었으면 등록된 함수를 부른다. */
    function notify() {
      const value = paused();
      if (signal.aborted || lastPaused === value) return;
      lastPaused = value;
      for (const fn of listeners) fn(value);
    }

    /** 현재 값을 바로 알려 주고 이후 변화를 듣게 한다. */
    function onPauseChange(fn) {
      if (!signal.aborted) {
        listeners.add(fn);
        fn(paused());
      }
      return () => listeners.delete(fn);
    }

    dialog.addEventListener('close', notify, { signal });
    document.addEventListener('visibilitychange', notify, { signal });
    const unsubscribe = ctx.onCoverChange?.((value) => {
      covered = value;
      notify();
    });
    // 게임만 나가고 방은 남을 수 있으므로 셸 구독은 게임이 끝날 때 푼다.
    if (unsubscribe) signal.addEventListener('abort', unsubscribe, { once: true });
    signal.addEventListener('abort', () => listeners.clear(), { once: true });
    return { paused, notify, onPauseChange };
  }

  /** 게임 하나에 넘길 ctx를 만든다. 나간 게임이 셸을 부르지 못하게 모든 기능을 signal로 막는다. */
  function createGameContext(game, pauseMonitor) {
    const { signal } = game.session;
    return {
      signal,
      tutorial: (id, container) => ctx.tutorial?.(id, container, signal),
      // 셸이 본인 사진을 주지 않으면 항목 자체를 넣지 않는다. 게임은 있을 때만 부른다.
      ...(ctx.getSelfAvatar
        ? {
            async getSelfAvatar() {
              signal.throwIfAborted();
              const avatar = await ctx.getSelfAvatar();
              return signal.aborted ? null : avatar;
            },
          }
        : {}),
      /** 결과를 한 번 보낸다. 다른 결과를 기다리는 중이면 보내지 않고 not-sent로 알린다. */
      async send(text) {
        signal.throwIfAborted();
        if (sending)
          throw Object.assign(new Error('결과를 전송할 수 없어요.'), { delivery: 'not-sent' });
        sending = true;
        try {
          await ctx.send(text);
        } finally {
          sending = false;
          // 기다리는 사이 로비로 나왔다면 막아 두었던 게임기를 다시 누를 수 있게 한다.
          if (!closed && !currentGame) lobby.inert = false;
        }
      },
      paused: pauseMonitor.paused,
      onPauseChange: pauseMonitor.onPauseChange,
      getCharacters: async () => {
        signal.throwIfAborted();
        // 조회하는 사이 나갔는지는 결과를 화면에 쓰는 각 게임이 확인한다.
        return ctx.getCharacters();
      },
      /** 나갈 때 확인이 필요한지 기록하고 셸에도 알린다. */
      setInProgress(value) {
        if (signal.aborted) return;
        game.active = !!value;
        ctx.setInProgress(game.active);
      },
      /** 로비로 돌아간다. 진행 중이면 먼저 확인창을 띄운다. */
      back() {
        if (signal.aborted || dialog.open) return;
        if (game.active) {
          dialog.showModal();
          pauseMonitor.notify();
        } else returnHome();
      },
    };
  }

  /** 게임 스타일시트를 기다린다. 이미 열렸으면 기다리지 않고, 게임을 나가면 바로 끝낸다. */
  function waitForStylesheet(host, signal) {
    const sheet = host.shadowRoot?.querySelector('link[rel=stylesheet]');
    if (!sheet || sheet.sheet) return null;
    return new Promise((resolve, reject) => {
      sheet.addEventListener('load', resolve, { once: true, signal });
      sheet.addEventListener('error', reject, { once: true, signal });
      signal.addEventListener('abort', resolve, { once: true });
    });
  }

  /**
   * 로비를 감추고 게임을 보여 준다.
   * 두 프레임을 기다리는 이유는 CSS 배경 그림까지 자리를 잡은 뒤 보여 깜빡임을 없애기 위해서다.
   */
  function revealGame({ host, session: { signal } }, pauseMonitor) {
    let frameId = requestAnimationFrame(() => {
      if (signal.aborted) return;
      frameId = requestAnimationFrame(() => {
        if (signal.aborted) return;
        home.hidden = true;
        host.classList.remove('loading');
        // 로비가 사라져야 비로소 '멈춤'이 풀리므로 이때 게임에 알린다.
        pauseMonitor.notify();
      });
    });
    signal.addEventListener('abort', () => cancelAnimationFrame(frameId), { once: true });
  }

  /** 고른 게임을 불러와 연다. 실패하면 로비로 돌아와 안내한다. */
  async function enterGame(entry, button) {
    if (closed || currentGame || sending) return;
    const host = document.createElement('div');
    const session = new AbortController();
    const game = (currentGame = { host, session, button, active: false });
    const { signal } = session;
    const pauseMonitor = createPauseMonitor(signal);
    home.inert = true;
    try {
      const module = await import('./' + entry);
      if (signal.aborted) return;
      // 스타일과 그림을 불러오는 동안 게임을 로비 뒤에 놓아 크기 계산을 미리 끝낸다.
      host.className = 'game loading';
      panel.append(host);
      game.dispose = module.mount(host, createGameContext(game, pauseMonitor));
      await Promise.all([waitForStylesheet(host, signal), module.prepare?.(host)]);
      if (signal.aborted) return;
      revealGame(game, pauseMonitor);
    } catch {
      if (!signal.aborted) {
        returnHome();
        status.textContent = '게임을 불러오지 못했어요. 다시 선택해 주세요.';
      }
    }
  }

  // ── 게임기 배치 ──
  /** 게임기 그림 위에 누를 수 있는 영역과 이름 버튼을 놓는다. */
  function addMachine(machine) {
    const { id, entry, name, shape } = machine;
    const [x, y] = machine.label;
    const region = document.createElement('div');
    region.className = 'region';
    region.style.clipPath = shape;
    const button = document.createElement('button');
    button.id = 'game-' + id;
    button.textContent = name;
    button.style.left = 'clamp(12%, ' + x + '%, 88%)';
    button.className = y > 50 ? 'below' : 'above';
    region.onclick = button.onclick = () => {
      enterGame(entry, button);
    };
    lobby.append(region, button);
  }

  machines.forEach(addMachine);

  return () => {
    closed = true;
    closeGame();
  };
}
