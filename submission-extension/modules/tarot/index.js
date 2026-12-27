import { choosePartner } from './partner.js';
import { view } from './view.js';
import { startBoard } from './board.js';

/** 셸의 한 세션에 타로 화면, 상대 선택, 카드 진행을 연결한다. */
export function mount(root, ctx) {
  const host = document.createElement('div');
  const shadow = host.attachShadow({ mode: 'open' });
  shadow.innerHTML = view;
  const { signal } = ctx;
  ['board.css', 'slot.css'].forEach((file) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = new URL(file, import.meta.url);
    shadow.append(link);
  });
  root.append(host);
  ctx.tutorial('tarot', shadow.querySelector('header'), signal);
  const picker = choosePartner(shadow, ctx, signal);
  const board = startBoard(shadow, {
    signal,
    back: ctx.back,
    ...picker,
    send: ctx.send,
    getSelfAvatar: ctx.getSelfAvatar,
    setInProgress: ctx.setInProgress
  });
  /** 셸이 알려 주는 가림 상태에 맞춰 화면 효과와 게임 진행을 동시에 멈춘다. */
  const syncVisibility = () => {
    const hidden = ctx.covered();
    host.toggleAttribute('data-paused', hidden);
    picker.setPaused(hidden);
    board.setPaused(hidden);
  };
  ctx.onCoverChange(syncVisibility);
  syncVisibility();
}
