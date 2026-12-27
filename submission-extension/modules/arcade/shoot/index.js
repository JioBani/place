// 과녁 사격의 화면과 진행. 게임센터(../index.js)가 mount(root, ctx)로 붙이고, 돌려받은 함수로 정리한다.
// 과녁·명중·재장전 계산과 점수별 경품은 range.js, 마크업은 view.js, 모양은 style.css에 있다.
// ctx에 무엇이 들어 있는지는 ../index.js 맨 위에 적혀 있다.
import { particle, plainLine } from '../../shared.js';
import {
  ShootingRange,
  CABINET,
  SHOTS,
  MAX_SCORE,
  RECOIL_SECONDS,
  PRIZES,
  NO_PRIZE,
  prizeFor,
} from './range.js';
import { view } from './view.js';

const SELF = { name: '나', avatar: new URL('../assets/player.svg', import.meta.url).href };

const SOUNDS = [
  { id: 'coin', volume: 0.085, path: '../assets/coin.ogg' },
  { id: 'button', volume: 0.085, path: '../assets/audio/button.ogg' },
  { id: 'land', volume: 0.22, path: '../assets/audio/land.ogg' },
  { id: 'prize', volume: 0.046, path: '../assets/audio/prize.ogg' },
  { id: 'shot', volume: 0.095, path: './shot.ogg' },
  { id: 'hit', volume: 0.078, path: './hit.ogg' },
];

const MODAL_TITLES = {
  choose: '누가 플레이할까요?',
  change: '다른 상대 고르기',
  result: '게임 종료',
};
const DELIVERY_MESSAGES = {
  sent: '결과를 채팅에 입력했어요.',
  'not-sent': '결과를 보내지 못했어요. 대화창을 확인한 뒤 다시 보내 주세요.',
  unknown: '전송 여부는 대화창에서 확인해 주세요.',
};

const TARGET_IMAGE = new URL('./discs.svg', import.meta.url);
const PRIZE_IMAGE = new URL('./prizes.png', import.meta.url);
const GUN_IMAGE_LENGTH = 240; // gun.svg에서 회전 중심부터 총구까지의 길이

const COIN_MOTION_MS = 560;
const FALL_SECONDS = 0.65; // 맞은 과녁이 완전히 넘어갈 때까지 걸리는 시간
const FALLEN_ANGLE = 79;
const KEY_AIM_SPEED = 410; // 방향키로 조준점을 옮기는 속도(초당, 기기 좌표)
const MAX_FRAME_SECONDS = 0.06; // 화면이 끊겨도 한 프레임에 흘릴 수 있는 최대 시간
const TAP_DISTANCE = 9; // 손가락이 이만큼(px) 움직이면 누르기가 아니라 끌기로 본다.
const ARROW_KEYS = ['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown'];

/** 채팅에 보낼 결과 한 줄을 만든다. */
function resultText({ shooter, score, prize }) {
  const name = plainLine(shooter.name);
  const subject = shooter === SELF ? '나는' : name + particle(name, '(은)는');
  const outcome = prize === NO_PRIZE ? '경품을 따내지 못했다.' : `${prize.name}을 따냈다.`;
  return `*${subject} 사격에서 ${MAX_SCORE}점 만점에 ${score}점을 얻어 ${outcome}*`;
}

/** 기기 좌표(너비 1200)를 CSS 길이로 바꾼다. cqw를 쓰므로 창 크기가 바뀌어도 비율이 유지된다. */
function toCqw(value) {
  return `${(value * 100) / CABINET.width}cqw`;
}

/** 클래스와 글자를 넣은 요소를 만든다. 이름 같은 외부 값은 HTML로 해석되지 않도록 여기로 넣는다. */
function createNode(tag, className, text = '') {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}

/** 경품 그림. 경품이 없으면 줄표를 보여 준다. */
function renderPrize(prize) {
  const picture = createNode('span', prize.gift, prize === NO_PRIZE ? '–' : '');
  picture.setAttribute('aria-hidden', 'true');
  if (prize !== NO_PRIZE) {
    const image = new Image();
    image.alt = '';
    image.className = 'art';
    image.src = PRIZE_IMAGE;
    picture.append(image);
  }
  return picture;
}

/** 맞은 과녁이 넘어간 각도. 바닥에 부딪힌 뒤 조금 튀어 오르다 멈춘다. */
function fallAngle(sinceHit) {
  const impact = 0.145; // 바닥에 부딪히는 시각
  if (sinceHit >= FALL_SECONDS) return FALLEN_ANGLE;
  if (sinceHit < impact) return (sinceHit / impact) * FALLEN_ANGLE;
  const sinceImpact = sinceHit - impact;
  return FALLEN_ANGLE - 17 * Math.abs(Math.sin(sinceImpact * 28)) * Math.exp(-14 * sinceImpact);
}

/** 게임센터가 게임을 보여 주기 전에 부른다. 그림이 늦게 나타나지 않도록 모두 풀어 둔다. */
export function prepare(host) {
  return Promise.all([...host.shadowRoot.querySelectorAll('.art')].map((image) => image.decode()));
}

/** 게임을 화면에 붙이고 시작한다. 돌려주는 함수는 게임센터가 게임을 닫을 때 부른다. */
export function mount(root, ctx) {
  // ── 화면 요소 ──
  const panel = root.attachShadow({ mode: 'open' });
  const stylesheet = document.createElement('link');
  stylesheet.rel = 'stylesheet';
  stylesheet.href = new URL('./style.css', import.meta.url);
  panel.innerHTML = view;
  panel.prepend(stylesheet);

  /** 게임 화면 안에서 요소 하나를 찾는다. */
  const $ = (selector) => panel.querySelector(selector);
  const header = $('header');
  const stage = $('#stage');
  const cabinet = $('#play');
  const field = $('#field');
  const gun = $('#gun');
  const flight = $('#flight');
  const corkImage = $('#cork');
  const aimArea = $('#aim');
  const sight = $('#sight');
  const ammoDisplay = $('#ammo');
  const scoreDisplay = $('#score b');
  const coinSlot = $('#insert');
  const coin = $('#token');
  const modal = $('#veil');
  const modalTitle = $('#title');
  const modalNote = $('#copy');
  const picker = $('#deck');
  const selfButton = $('#me');
  const partnerButton = $('#them');
  const moreButton = $('#change');
  const entries = $('#entries');
  const deliveryStatus = $('#delivery');
  const quitButton = $('#quit');
  const retryButton = $('#retry');
  const okButton = $('#ok');
  const { signal } = ctx;

  // ── 상태 ──
  // 한 판의 흐름:
  //   대기 → 동전 연출(coinMotion) → 사수 선택(hasCredit, openModal 'choose' ↔ 'change')
  //   → 사격(shooter) → 결과(result, openModal 'result') → 대기
  //   사수 선택에서 동전을 반환하면 대기로 돌아간다.
  // 결과 전송(delivery):
  //   'sending' → 'sent' 또는 'unknown' → 확인을 누르면 대기
  //            → 'not-sent' → 다시 보내기를 누르면 'sending'

  let game = new ShootingRange();
  let coinMotion = null; // 동전이 들어가는 애니메이션. 재생 중에만 값이 있다.
  let hasCredit = false; // 동전을 넣었고 아직 사수를 고르지 않았다.
  let shooter = null; // 지금 쏘는 사람. SELF면 직접, 아니면 자동 플레이다.
  let result = null;
  let openModal = ''; // 열린 팝업: '', 'choose', 'change', 'result'
  let delivery = ''; // 결과 전송 상태. 보낼 결과가 없으면 빈 문자열이다.

  let partner = null; // 자동 플레이할 상대
  let pickedPartner = null; // 사용자가 직접 고른 상대. 추천 상대와 달리 다음 판에도 유지한다.
  let characters = []; // 마지막으로 조회한 상대 목록
  let pickerRequest = null; // 진행 중인 상대 목록 조회. 바뀌었으면 늦은 응답이므로 버린다.

  let muted = false;
  const heldKeys = new Set(); // 누르고 있는 방향키
  let aimPointerId = null; // 조준 중인 손가락. 마우스는 쓰지 않는다.
  let tap = null; // 버튼이나 목록에서 시작한 터치

  let visible = true; // 기기가 화면에 보이는지
  let frameId = null; // 예약한 프레임. 멈춰 있으면 null이다.
  let previousFrameAt = 0;
  let pausedAt = null; // 멈춘 시각. 움직이는 중이면 null이다.
  let pausedMs = 0; // 이번 판에서 멈춰 있던 시간의 합
  let drawnAimX; // 마지막으로 그린 조준점
  let drawnAimY;
  let recoilDrawn = false; // 마지막으로 그린 총이 반동 중이었는지

  // ── 소리 ──
  const sounds = {};
  for (const { id, volume, path } of SOUNDS) {
    sounds[id] = new Audio(new URL(path, import.meta.url));
    sounds[id].volume = volume;
  }

  /** 나고 있는 소리를 모두 멈춘다. */
  function silence() {
    Object.values(sounds).forEach((audio) => audio.pause());
  }

  /** 효과음을 처음부터 재생한다. 음소거했거나 게임이 멈췄거나 가려졌으면 내지 않는다. */
  function playSound(id) {
    if (muted || ctx.paused() || !visible) return;
    const audio = sounds[id];
    audio.currentTime = 0;
    audio.play().catch(() => {}); // 브라우저가 재생을 막아도 게임은 계속한다.
  }

  $('#mute').onclick = (event) => {
    muted = !muted;
    event.currentTarget.setAttribute('aria-pressed', muted);
    if (muted) silence();
    else playSound('button');
  };

  // ── 플레이어 선택 ──
  // 얼굴을 그릴 때마다 묻지 않도록 본인 사진은 한 번만 조회해 함께 쓴다.
  const selfAvatar = loadSelfAvatar();

  /** 내 프로필 사진의 주소를 조회한다. 실패하면 기본 그림을 쓰도록 null을 돌려준다. */
  async function loadSelfAvatar() {
    try {
      return await ctx.getSelfAvatar?.();
    } catch {
      return null;
    }
  }

  /** 플레이어의 동그란 얼굴 그림. 사진이 없거나 아직 받지 못했으면 사람 모양을 보여 준다. */
  function renderFace(player) {
    const face = createNode('span', 'badge');
    face.setAttribute('aria-hidden', 'true');
    face.innerHTML =
      '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M3 22a9 9 0 0 1 18 0"/></svg>';
    let selfPhotoShown = false;

    /** 사진을 불러와 사람 모양 자리에 넣는다. 불러오지 못하면 사람 모양이 그대로 남는다. */
    function loadImage(url, isSelfPhoto = false) {
      const image = new Image();
      image.alt = '';
      image.referrerPolicy = 'no-referrer'; // 사진 서버에 접속한 페이지 주소를 알리지 않는다.
      image.onload = () => {
        // 기본 그림이 본인 사진보다 늦게 도착해도 사진을 덮지 않게 한다.
        if (signal.aborted || selfPhotoShown) return;
        if (isSelfPhoto) selfPhotoShown = true;
        // 작은 상대 사진은 흐려지지 않게 원본 크기까지만 키운다.
        // 본인 사진은 다른 게임과 크기를 맞추려고 제한하지 않는다.
        const sourceSize = Math.min(image.naturalWidth, image.naturalHeight);
        const isVector = /\.svg(?:[?#]|$)/i.test(image.src);
        if (player !== SELF && sourceSize > 0 && !isVector) face.style.maxWidth = `${sourceSize}px`;
        face.replaceChildren(image);
      };
      image.src = url;
    }

    if (player.avatar) loadImage(player.avatar);
    if (player === SELF) {
      selfAvatar.then((url) => {
        if (!signal.aborted && typeof url === 'string' && url.trim()) loadImage(url, true);
      });
    }
    return face;
  }

  /** 얼굴과 이름을 함께 만든다. 긴 이름은 화면에서 잘리므로 title에 전체를 남긴다. */
  function renderIdentity(player) {
    const name = createNode('span', 'name', player.name);
    name.title = player.name;
    return [renderFace(player), name];
  }

  /** 선택 버튼의 내용. ap- 클래스는 게임센터 공통 선택창(../picker.css)의 모양을 쓰기 위한 것이다. */
  function renderChoice(player, mode) {
    const [face, name] = renderIdentity(player);
    face.classList.add('ap-face');
    name.classList.add('ap-name');
    if (!mode) return [face, name];
    return [face, name, createNode('span', 'ap-mode', `${mode} · ${SHOTS}발`)];
  }

  /** 더보기 버튼을 상황에 맞춘다. 고를 다른 상대가 없으면 숨기고, 상대를 모르면 이름 수정으로 쓴다. */
  function updateMoreButton() {
    const hasCharacters = characters.length > 0;
    moreButton.hidden = openModal !== 'choose' || !partner || characters.length === 1;
    moreButton.textContent = hasCharacters ? '더보기' : '이름 수정';
    moreButton.setAttribute('aria-label', hasCharacters ? '다른 상대 더보기' : '상대 이름 수정');
    moreButton.title = hasCharacters ? '다른 상대 고르기' : '상대 이름 수정';
  }

  /** 자동 플레이할 상대를 정한다. 상대가 없으면 버튼에 emptyLabel을 보여 준다. */
  function setPartner(player, emptyLabel = '이름 입력') {
    partner = player;
    partnerButton.replaceChildren(...renderChoice(player ?? { name: emptyLabel }, '자동 플레이'));
    updateMoreButton();
  }

  /** 사수 선택창을 열고 상대를 조회한다. 조회하는 동안에도 '나'는 바로 고를 수 있다. */
  function openPicker() {
    // 직접 고른 상대가 없으면 셸이 목록 맨 앞에 둔 추천 상대가 보인다.
    // 조회가 끝나기 전에 창을 닫으면 고른 기록도 사라진다.
    const requested = pickedPartner;
    pickedPartner = null;
    setPartner(null, '조회 중');
    showModal('choose');
    refreshPicker('open', requested);
  }

  /** 다른 상대 목록을 열거나(true) 선택창으로 접는다(false). 상대를 모르면 목록 대신 이름 입력칸이 열린다. */
  function toggleOtherPlayers(open, focusTarget) {
    showModal(open ? 'change' : 'choose', focusTarget);
  }

  /**
   * 상대 목록을 다시 조회하고 이어서 할 일을 한다. 그사이 대화 상대가 바뀌었을 수 있어 누를 때마다 확인한다.
   * action: 'open' 선택창을 막 열었다, 'start' 상대 버튼, 'more' 더보기, 'pick' 목록이나 이름을 골랐다.
   * requested: 고르려는 상대. 새 목록에 없으면 맨 앞의 추천 상대로 바꾼다.
   */
  async function refreshPicker(action, requested = partner) {
    const expectedModal = action === 'pick' ? 'change' : 'choose';
    if (pickerRequest || !hasCredit || signal.aborted || openModal !== expectedModal) return;
    const request = {};
    pickerRequest = request;
    let latest;
    try {
      latest = await ctx.getCharacters();
    } catch {
      if (!signal.aborted && request === pickerRequest) showPickerError();
      return;
    }
    // 기다리는 동안 창을 닫았거나 새로 조회했으면 이 응답은 쓰지 않는다.
    if (signal.aborted || request !== pickerRequest) return;
    pickerRequest = null;

    // 대화 상대가 원래 없으면 직접 입력한 이름을 그대로 쓴다.
    const isManualName = !characters.length && !latest.length;
    const confirmed = isManualName ? requested : latest.find(({ id }) => id === requested?.id);
    characters = latest;
    setPartner(confirmed || latest[0]);
    // 고른 상대가 목록에서 사라졌으면 기록도 지워, 다음에는 추천 상대로 돌아간다.
    if (action === 'open' || action === 'pick' || !confirmed) pickedPartner = confirmed ?? null;

    if (action === 'pick') {
      const mustChooseAgain = !confirmed && latest.length !== 1;
      toggleOtherPlayers(mustChooseAgain, partnerButton);
      return;
    }
    if (action === 'open' || shooter || ctx.paused() || !visible) return;
    if (action === 'start' && confirmed) startRound(partner);
    else if (latest.length !== 1) toggleOtherPlayers(true);
    else partnerButton.focus({ preventScroll: true });
  }

  /** 상대 조회에 실패하면 상대 버튼을 '다시 조회'로 바꾼다. 누르면 다시 조회한다. */
  function showPickerError() {
    pickerRequest = null;
    pickedPartner = null;
    const moreHadFocus = panel.activeElement === moreButton;
    setPartner(null, '다시 조회');
    if (openModal === 'change') toggleOtherPlayers(false, partnerButton);
    // 더보기 버튼이 숨겨지면 키보드 초점이 사라지므로 상대 버튼으로 옮긴다.
    else if (moreHadFocus && !ctx.paused()) partnerButton.focus({ preventScroll: true });
  }

  selfButton.append(...renderChoice(SELF, '직접 플레이'));
  $('#notice').textContent = `${SHOTS}발을 다 쏘면 결과가 채팅에 자동으로 입력돼요.`;
  selfButton.onclick = () => startRound(SELF);
  partnerButton.onclick = () => refreshPicker('start');
  moreButton.onclick = () => refreshPicker('more');

  // ── 팝업 ──
  /** 사수 선택, 상대 변경, 결과 팝업을 연다. focusTarget은 선택창에서 초점을 둘 버튼이다. */
  function showModal(kind, focusTarget = selfButton) {
    // 결과를 보내는 중이거나 다른 팝업이 떠 있으면 덮지 않는다. 선택창과 상대 목록끼리는 오간다.
    const isPicker = kind === 'choose' || kind === 'change';
    if (delivery || (openModal && !isPicker)) return;
    pickerRequest = null;
    openModal = kind;
    syncMotion(); // 팝업이 열려 있는 동안 과녁과 총을 멈춘다.

    const isChoosing = kind === 'choose';
    const isRoster = kind === 'change' && characters.length > 1;
    modal.hidden = false;
    picker.hidden = !isChoosing;
    $('#notice').hidden = !isChoosing;
    entries.hidden = isChoosing;
    updateMoreButton();
    entries.classList.toggle('ap-list', isRoster);
    modal.classList.toggle('arc-picker', isChoosing || isRoster);
    modal.classList.toggle('results', kind === 'result');
    cabinet.inert = true;
    header.inert = true;
    modalTitle.textContent = MODAL_TITLES[kind];
    modalNote.textContent = '';
    entries.replaceChildren();

    if (isChoosing) {
      okButton.textContent = '동전 반환';
      focusTarget.focus({ preventScroll: true });
      return;
    }
    if (isRoster) {
      renderRoster();
      okButton.textContent = '목록 접기';
      entries.scrollTop = 0;
      entries.firstElementChild?.focus({ preventScroll: true });
      return;
    }
    if (kind === 'result') renderResult();
    else if (!characters.length) renderNameForm();
    okButton.textContent = kind === 'result' ? '확인' : '돌아가기';
    (entries.querySelector('input') ?? okButton).focus({ preventScroll: true });
  }

  /** 지금 고른 상대를 뺀 나머지 상대 목록. */
  function renderRoster() {
    for (const character of characters) {
      if (character.id === partner.id) continue;
      const button = createNode('button', '');
      button.title = character.name;
      button.append(...renderChoice(character));
      button.onclick = () => refreshPicker('pick', character);
      entries.append(button);
    }
  }

  /** 대화 상대를 찾지 못했을 때 이름을 직접 적는 칸. */
  function renderNameForm() {
    modalTitle.textContent = '상대 이름';
    const row = createNode('div', 'manual');
    const input = createNode('input', '');
    const saveButton = createNode('button', 'key', '확인');
    input.setAttribute('aria-label', '상대 이름');
    input.autocomplete = 'off';
    input.placeholder = '이름을 입력하세요';
    input.value = partner?.name ?? '';
    input.oninput = () => {
      saveButton.disabled = !input.value.trim();
    };
    input.oninput(); // 빈 칸으로 열리면 확인 버튼도 처음부터 잠근다.
    saveButton.onclick = () => refreshPicker('pick', { name: input.value.trim() });
    input.onkeydown = (event) => {
      // 한글을 조합하는 중의 Enter는 글자를 확정하는 키이므로 저장하지 않는다.
      if (event.key !== 'Enter' || event.isComposing || event.repeat) return;
      event.preventDefault();
      saveButton.click();
    };
    row.append(renderFace({ name: '' }), input, saveButton);
    entries.append(row);
  }

  /** 결과 팝업의 사수, 점수, 경품. */
  function renderResult() {
    const row = createNode('div', 'final');
    const player = createNode('div', 'shooter');
    const total = createNode('div', 'total');
    const reward = createNode('div', 'reward');
    player.append(...renderIdentity(result.shooter));
    total.append(
      createNode('b', '', `${result.score}점`),
      createNode('span', '', `명중 ${result.hits} / ${SHOTS}`),
    );
    reward.append(renderPrize(result.prize), createNode('b', '', result.prize.name));
    row.append(player, total, reward);
    entries.append(row);
  }

  /** 팝업을 화면에서 치우고 기기를 다시 누를 수 있게 한다. */
  function hideModal() {
    pickerRequest = null;
    openModal = '';
    modal.hidden = true;
    cabinet.inert = false;
    header.inert = false;
  }

  /** 팝업에서 한 단계 뒤로 간다. 목록은 선택창으로, 선택창과 결과는 대기로 돌아간다. */
  function closeModal() {
    // 결과가 아직 전달되지 않았으면 닫지 않는다. 다시 보내거나 게임을 나가야 한다.
    if (delivery === 'sending' || delivery === 'not-sent') return;
    const closedKind = openModal;
    if (closedKind === 'change') {
      toggleOtherPlayers(false, characters.length > 1 || partner ? moreButton : partnerButton);
      return;
    }
    if (delivery) showDelivery('');
    hideModal();
    if (closedKind === 'choose') {
      hasCredit = false;
      ctx.setInProgress(false);
    } else if (closedKind === 'result') {
      result = null;
      game = new ShootingRange();
      drawField();
    }
    renderCabinet();
    coinSlot.focus({ preventScroll: true });
    syncMotion();
    playSound('button');
  }

  okButton.onclick = () => {
    if (ctx.paused() || !openModal) return;
    // 전송 여부를 모르면 사용자가 '계속하기'를 누를 때까지 나가기 확인을 유지한다.
    if (delivery === 'unknown') ctx.setInProgress(false);
    closeModal();
  };

  // ── 화면 그리기 ──
  const ammoCount = createNode('b', '');
  const rounds = createNode('span', 'rounds');
  rounds.append(...Array.from({ length: SHOTS }, () => createNode('i', 'round')));
  ammoDisplay.append(createNode('span', '', '남은 탄'), ammoCount, rounds);

  for (const { hinge } of CABINET.rows) {
    const rail = createNode('div', 'rail');
    rail.style.top = toCqw(hinge);
    field.append(rail);
  }
  // 한 레일의 과녁은 함께 움직인다. 과녁마다 옮기지 않고 레일별 묶음 하나만 옮긴다.
  const belts = CABINET.rows.map(() => {
    const belt = createNode('div', 'belt');
    field.append(belt);
    return belt;
  });
  const plates = game.targets.map(({ index, row, y, offset, radius, points }) => {
    const { hinge } = CABINET.rows[row];
    const carriage = createNode('div', 'carriage');
    carriage.dataset.points = points;
    carriage.innerHTML = `<div class="plate"><i><img class="art" src="${TARGET_IMAGE}" alt=""></i></div><b class="axle">${points}</b>`;
    carriage.style.left = toCqw(offset);
    carriage.style.top = toCqw(hinge);
    belts[row].append(carriage);
    const plate = carriage.firstElementChild;
    plate.style.width = toCqw(radius * 2);
    plate.style.height = toCqw(hinge - y + radius);
    return { carriage, plate, settled: false };
  });

  for (const prize of PRIZES) {
    const tier = createNode('span', 'tier');
    tier.append(renderPrize(prize), createNode('b', '', `${prize.min}점`));
    $('#awards').append(tier);
  }

  /** 진행 단계가 바뀔 때 기기를 갱신한다. 동전 투입구, 사수 얼굴, 조준 영역, 경품 칸이 바뀐다. */
  function renderCabinet() {
    coinSlot.hidden = !!shooter || !!result || hasCredit;
    const shooterStatus = $('#status');
    shooterStatus.hidden = !shooter;
    shooterStatus.setAttribute('aria-label', shooter ? `현재 사수 ${shooter.name}` : '현재 사수');
    shooterStatus.replaceChildren(...(shooter ? [renderFace(shooter)] : []));
    aimArea.hidden = !shooter;
    aimArea.classList.toggle('human', shooter === SELF);
    const hasWon = !!result && result.prize !== NO_PRIZE;
    $('#chute').classList.toggle('won', hasWon);
    $('#prize').replaceChildren(...(hasWon ? [renderPrize(result.prize)] : []));
    renderGauges();
  }

  /** 남은 탄, 점수, 재장전 표시를 갱신한다. 글자는 값이 바뀌었을 때만 고친다. */
  function renderGauges() {
    sight.classList.toggle('loading', !!game.shot);
    flight.classList.toggle('returning', !!game.shot?.landed);
    if (ammoCount.textContent !== String(game.ammo)) {
      ammoCount.textContent = game.ammo;
      ammoDisplay.setAttribute('aria-label', `남은 탄 ${game.ammo}발`);
      for (let i = 0; i < SHOTS; i++) {
        rounds.children[i].classList.toggle('spent', i >= game.ammo);
      }
    }
    if (scoreDisplay.textContent !== String(game.score)) scoreDisplay.textContent = game.score;
  }

  /** 움직이는 것(과녁, 총, 조준점, 코르크)을 현재 계산값대로 그린다. */
  function drawField() {
    drawTargets();
    drawGun();
    const cork = game.cork;
    if (corkImage.hidden !== !cork) corkImage.hidden = !cork;
    if (cork) {
      corkImage.style.transform = `translate(${toCqw(cork.x)},${toCqw(cork.y)}) rotate(${cork.angle}rad) scale(${cork.scale})`;
    }
  }

  /** 레일을 옮기고 맞은 과녁을 넘어뜨린다. 대기 중에는 과녁을 가운데에 모두 세운다. */
  function drawTargets() {
    const isIdle = !shooter && game.ammo === SHOTS;
    belts.forEach((belt, row) => {
      const x = isIdle ? CABINET.width / 2 : game.railCenters[row];
      belt.style.transform = `translateX(${toCqw(x)})`;
    });
    for (const target of game.targets) {
      const plateView = plates[target.index];
      if (isIdle) {
        plateView.plate.style.transform = '';
        plateView.carriage.classList.remove('hit');
        plateView.settled = false;
      }
      if (target.hitAt === null || plateView.settled) continue;
      plateView.carriage.classList.add('hit');
      const sinceHit = game.time - target.hitAt;
      plateView.plate.style.transform = `perspective(26cqw) rotateX(${fallAngle(sinceHit)}deg)`;
      plateView.settled = sinceHit >= FALL_SECONDS; // 다 넘어간 과녁은 더 그리지 않는다.
    }
  }

  /** 조준점이 움직였거나 반동 중일 때만 총과 조준점을 다시 그린다. */
  function drawGun() {
    const hasMoved = drawnAimX !== game.aimX || drawnAimY !== game.aimY;
    const isRecoiling = game.shot?.age < RECOIL_SECONDS;
    // 반동이 끝난 다음 한 번 더 그려야 총이 제자리로 돌아온다.
    if (hasMoved || isRecoiling || recoilDrawn) {
      const { angle, length } = game.barrel;
      gun.style.transform = `rotate(${angle}rad) scaleY(${length / GUN_IMAGE_LENGTH})`;
      recoilDrawn = isRecoiling;
    }
    if (hasMoved) {
      drawnAimX = game.aimX;
      drawnAimY = game.aimY;
      sight.style.transform = `translate(${toCqw(game.aimX)},${toCqw(game.aimY - CABINET.aimTop)})`;
    }
  }

  // ── 동전과 한 판 진행 ──
  coinSlot.onclick = () => {
    if (coinMotion || hasCredit || shooter || result || syncPause()) return;
    coinSlot.disabled = true;
    coin.hidden = false;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const keyframes = reducedMotion
      ? [
          { opacity: 1, transform: 'scaleY(.2)' },
          { opacity: 0, transform: 'scaleY(.08)' },
        ]
      : [
          { offset: 0, opacity: 0, transform: 'translateY(6.5cqw) scaleY(1) rotate(-16deg)' },
          { offset: 0.2, opacity: 1, transform: 'translateY(4.6cqw) scaleY(.97) rotate(-6deg)' },
          { offset: 0.53, opacity: 1, transform: 'translateY(1.9cqw) scaleY(.69) rotate(0deg)' },
          { offset: 0.83, opacity: 1, transform: 'translateY(.12cqw) scaleY(.25) rotate(0deg)' },
          { offset: 1, opacity: 0, transform: 'translateY(-.95cqw) scaleY(.12) rotate(0deg)' },
        ];
    coinMotion = coin.animate(keyframes, { duration: COIN_MOTION_MS, easing: 'ease-in-out' });
    coinMotion.onfinish = acceptCoin;
    ctx.setInProgress(true); // 여기서부터 나가려 하면 게임센터가 먼저 확인한다.
    playSound('coin');
  };

  /** 동전이 다 들어가면 사수 선택창을 연다. 멈춘 사이에 끝났으면 재개할 때 syncMotion이 다시 부른다. */
  function acceptCoin() {
    if (coinMotion?.playState !== 'finished' || syncPause()) return;
    coinMotion.onfinish = null;
    coinMotion = null;
    coinSlot.disabled = false;
    coin.hidden = true;
    hasCredit = true;
    renderCabinet();
    openPicker();
  }

  /** 고른 사람으로 한 판을 시작한다. SELF가 아니면 자동 플레이다. */
  function startRound(player) {
    const canStart = hasCredit && openModal === 'choose' && !shooter && !delivery;
    if (!canStart || !visible || ctx.paused()) return;
    hasCredit = false;
    hideModal();
    pausedAt = null;
    pausedMs = 0;
    playSound('button');
    shooter = player;
    if (shooter !== SELF) game.planAutoShot();
    renderCabinet();
    drawField();
    syncMotion();
    stage.focus(); // 방향키와 스페이스바를 바로 쓸 수 있게 한다.
  }

  /** 마지막 발이 끝나면 경품을 정하고 결과를 보여 준 뒤 채팅에 보낸다. */
  function finishRound() {
    const { hits, score } = game;
    const prize = prizeFor(score);
    result = { shooter, hits, score, prize };
    shooter = null;
    renderCabinet();
    if (prize !== NO_PRIZE) playSound('prize');
    showModal('result');
    sendResult();
  }

  $('#back').onclick = () => ctx.back();
  ctx.tutorial?.('shoot', header); // 게임센터가 헤더에 도움말 버튼을 넣는다.

  // ── 결과 전송 ──
  /** 전송 상태에 맞춰 안내와 버튼을 바꾼다. 빈 문자열이면 다음 판을 위해 안내를 지운다. */
  function showDelivery(state) {
    delivery = state;
    deliveryStatus.dataset.state = state;
    deliveryStatus.textContent = DELIVERY_MESSAGES[state] ?? '';
    modalNote.textContent = state === 'unknown' ? '전송 확인 안 됨' : '';

    const canRetry = state === 'not-sent';
    const isUndelivered = state === 'sending' || canRetry;
    quitButton.hidden = !state;
    quitButton.textContent = canRetry ? '그만하기' : '게임센터로';
    retryButton.hidden = !canRetry;
    okButton.hidden = isUndelivered;
    if (state === 'unknown') okButton.textContent = '계속하기';

    if (!state || ctx.paused()) return;
    // 누르던 버튼이 숨겨지면 초점이 사라지므로 안내로 옮긴다. 보내는 중에는 안내가 비어 있어 제목에 둔다.
    if (state === 'sending') modalTitle.focus({ preventScroll: true });
    else deliveryStatus.focus();
  }

  /** 결과를 채팅에 한 번 보낸다. 확실히 보내지 못했을 때('not-sent')만 다시 보낼 수 있다. */
  async function sendResult() {
    if (signal.aborted || (delivery && delivery !== 'not-sent')) return;
    showDelivery('sending');
    let outcome = 'sent';
    try {
      await ctx.send(resultText(result));
    } catch (error) {
      // 이미 전송됐을 수도 있는 오류는 'unknown'으로 둔다. 다시 보내면 채팅에 두 번 올라갈 수 있다.
      outcome = error?.delivery === 'not-sent' ? 'not-sent' : 'unknown';
    }
    if (signal.aborted) return;
    showDelivery(outcome);
    if (outcome === 'sent') ctx.setInProgress(false); // 결과가 전달됐으니 확인 없이 나가도 된다.
  }

  retryButton.onclick = () => {
    if (delivery === 'not-sent' && !ctx.paused()) sendResult();
  };
  quitButton.onclick = () => ctx.back();

  // ── 입력: 조준과 발사 ──
  /** 화면에서 가리킨 위치를 기기 좌표로 바꿔 겨눈다. */
  function aimAtPointer(event) {
    const bounds = stage.getBoundingClientRect();
    game.aimAt(
      ((event.clientX - bounds.left) * CABINET.width) / bounds.width,
      ((event.clientY - bounds.top) * CABINET.height) / bounds.height,
    );
  }

  /** 직접 플레이의 발사. 재장전에 멈춘 시간이 섞이지 않도록 입력 시각에서 뺀다. */
  function fireByHand(event) {
    if (shooter !== SELF || syncPause() || !game.fire(event.timeStamp - pausedMs)) return;
    playSound('shot');
    renderGauges();
  }

  /** 누르고 있던 키와 손가락을 잊는다. 멈춘 동안 뗀 키가 눌린 채로 남지 않게 한다. */
  function releaseInputs() {
    heldKeys.clear();
    aimPointerId = null;
  }

  // 마우스는 누르는 순간 쏘고, 터치는 끌어서 겨눈 뒤 손을 뗄 때 쏜다.
  aimArea.onpointermove = (event) => {
    if (shooter !== SELF || !event.isPrimary) return;
    if (event.pointerType === 'mouse' || aimPointerId === event.pointerId) aimAtPointer(event);
  };
  aimArea.onpointerdown = (event) => {
    if (shooter !== SELF || event.button || !event.isPrimary) return;
    stage.focus();
    aimAtPointer(event);
    if (event.pointerType === 'mouse') {
      fireByHand(event);
      return;
    }
    aimPointerId = event.pointerId;
    aimArea.setPointerCapture(aimPointerId); // 손가락이 과녁판 밖으로 나가도 조준을 이어간다.
  };
  aimArea.onpointerup = (event) => {
    if (aimPointerId !== event.pointerId) return;
    aimPointerId = null;
    // 과녁판 밖에서 손을 떼면 쏘지 않는다. 겨누다가 취소하는 방법이다.
    const { left, right, top, bottom } = aimArea.getBoundingClientRect();
    const { clientX, clientY } = event;
    if (clientX < left || clientX > right || clientY < top || clientY > bottom) return;
    aimAtPointer(event);
    fireByHand(event);
  };
  aimArea.onlostpointercapture = releaseInputs;

  // ── 입력: 버튼 터치 ──
  // 확장 프로그램 프레임 안에서는 브라우저가 만든 클릭이 버튼 밖으로 어긋날 수 있다.
  // 그래서 터치를 직접 판정한다. 같은 버튼에서 눌렀다 뗐고 거의 움직이지 않았을 때만 클릭으로 친다.
  panel.addEventListener(
    'touchstart',
    (event) => {
      const touch = event.touches[0];
      const inRoster = entries.classList.contains('ap-list') && entries.contains(event.target);
      const canTap = event.touches.length === 1 && (inRoster || event.target.closest('button'));
      tap = canTap ? { x: touch.clientX, y: touch.clientY, moved: false } : null;
      if (tap && inRoster) tap.scrollTop = entries.scrollTop;
    },
    { passive: true, signal },
  );
  panel.addEventListener(
    'touchmove',
    (event) => {
      if (!tap) return;
      const { clientX, clientY } = event.touches[0];
      // 한 번이라도 끌었으면 처음 위치로 돌아와도 상대를 고르지 않는다.
      if (Math.hypot(clientX - tap.x, clientY - tap.y) >= TAP_DISTANCE) tap.moved = true;
      // 이 프레임에서는 기본 스크롤이 움직이지 않을 때가 있어 목록을 직접 스크롤한다.
      if (tap.moved && tap.scrollTop !== undefined) {
        entries.scrollTop = tap.scrollTop + tap.y - clientY;
      }
    },
    { passive: true, signal },
  );
  panel.addEventListener(
    'touchcancel',
    () => {
      tap = null;
    },
    { passive: true, signal },
  );
  panel.addEventListener(
    'touchend',
    (event) => {
      const button = event.target.closest('button');
      if (!button || !event.cancelable) return;
      event.preventDefault(); // 브라우저가 만드는 클릭을 막아 두 번 눌리지 않게 한다.
      const isSingleTouch = !event.touches.length && event.changedTouches.length === 1;
      if (!tap || tap.moved || button.disabled || !isSingleTouch) return;
      const { clientX, clientY } = event.changedTouches[0];
      const isStill = Math.hypot(clientX - tap.x, clientY - tap.y) < TAP_DISTANCE;
      if (isStill && button.contains(panel.elementFromPoint(clientX, clientY))) button.click();
    },
    { passive: false, signal },
  );

  // ── 입력: 키보드 ──
  /** Tab 초점이 팝업 밖으로 나가지 않고 안에서 돌게 한다. */
  function moveModalFocus(event) {
    event.preventDefault();
    const controls = [...modal.querySelectorAll('button:enabled,input:enabled')].filter(
      (control) => !control.closest('[hidden],[inert]'),
    );
    if (!controls.length) return;
    const current = controls.indexOf(panel.activeElement);
    const last = controls.length - 1;
    let next = (current + 1) % controls.length;
    if (event.shiftKey) next = current <= 0 ? last : current - 1;
    controls[next].focus();
  }

  /** Esc는 팝업을 먼저 닫는다. 결과가 전달되지 않았거나 팝업이 없으면 게임센터로 돌아간다. */
  function handleEscape() {
    if (openModal && (!delivery || delivery === 'sent')) closeModal();
    else ctx.back();
  }

  window.addEventListener('blur', releaseInputs, { signal });
  document.addEventListener(
    'keydown',
    (event) => {
      if (!visible || ctx.paused() || event.ctrlKey || event.altKey || event.metaKey) return;
      if (openModal && event.key === 'Tab') {
        moveModalFocus(event);
        return;
      }
      if (event.isComposing) return;
      // Enter를 누르고 있으면 동전 투입에 이어 사수까지 저절로 선택되므로 반복 입력을 막는다.
      const isOnStartControl = openModal === 'choose' || panel.activeElement === coinSlot;
      if (event.repeat && event.key === 'Enter' && isOnStartControl) {
        event.preventDefault();
        return;
      }
      if (event.key === 'Escape') {
        if (!event.repeat) handleEscape();
        return;
      }
      if (shooter !== SELF || openModal) return;
      if (ARROW_KEYS.includes(event.key)) {
        event.preventDefault();
        stage.focus();
        heldKeys.add(event.key);
      } else if (event.code === 'Space' && !panel.activeElement?.closest('button')) {
        // 버튼에 초점이 있으면 스페이스바는 그 버튼을 누르는 키로 남겨 둔다.
        event.preventDefault();
        if (!event.repeat) fireByHand(event);
      }
    },
    { signal },
  );
  document.addEventListener('keyup', (event) => heldKeys.delete(event.key), { signal });

  // ── 프레임 루프 ──
  /** 지금 멈춰야 하는지 돌려주고, 멈춘 시간을 pausedMs에 쌓는다. 재장전 계산에서 이 시간을 뺀다. */
  function syncPause() {
    const isPaused = !!openModal || !visible || ctx.paused();
    if (isPaused) {
      pausedAt ??= performance.now();
    } else if (pausedAt !== null) {
      pausedMs += performance.now() - pausedAt;
      pausedAt = null;
    }
    return isPaused;
  }

  /** 멈춤 상태가 바뀔 때마다 동전 연출과 프레임 루프를 멈추거나 잇는다. */
  function syncMotion() {
    const isPaused = syncPause();
    coinSlot.classList.toggle('paused', isPaused);
    if (coinMotion) {
      if (isPaused && coinMotion.playState === 'running') coinMotion.pause();
      else if (!isPaused && coinMotion.playState === 'paused') coinMotion.play();
      else if (!isPaused && coinMotion.playState === 'finished') acceptCoin();
    }
    const isRunning = !!shooter && !isPaused;
    field.classList.toggle('running', isRunning);
    if (!isRunning) {
      // 쏘는 사람이 없거나 멈췄으면 프레임을 예약하지 않는다. 대기 화면이 CPU를 쓰지 않게 한다.
      if (frameId !== null) cancelAnimationFrame(frameId);
      frameId = null;
      releaseInputs();
      if (!visible || ctx.paused()) silence();
    } else if (frameId === null) {
      previousFrameAt = performance.now(); // 멈춰 있던 시간만큼 과녁이 건너뛰지 않게 한다.
      frameId = requestAnimationFrame(frame);
    }
  }

  /** 누르고 있는 방향키만큼 조준점을 옮긴다. */
  function aimByKeys(seconds) {
    if (!heldKeys.size) return;
    const step = seconds * KEY_AIM_SPEED;
    game.aimAt(
      game.aimX + step * (heldKeys.has('ArrowRight') - heldKeys.has('ArrowLeft')),
      game.aimY + step * (heldKeys.has('ArrowDown') - heldKeys.has('ArrowUp')),
    );
  }

  /** 한 프레임. 시간을 흘리고, 일어난 일을 소리와 표시에 반영하고, 다시 그린다. */
  function frame(now) {
    frameId = null;
    if (!shooter || syncPause()) return;
    const elapsed = (now - previousFrameAt) / 1000;
    const seconds = Math.max(0, Math.min(MAX_FRAME_SECONDS, elapsed));
    previousFrameAt = now;
    aimByKeys(seconds);

    // 직접 플레이만 실제 시각을 넘긴다. 프레임 시간은 상한이 있어 재장전을 재기에 정확하지 않다.
    const event = game.advance(seconds, shooter === SELF ? now - pausedMs : undefined);
    if (event === 'hit' || event === 'miss') {
      playSound(event === 'hit' ? 'hit' : 'land');
      renderGauges();
    } else if (event === 'ready') {
      sight.classList.remove('loading');
      if (shooter !== SELF) game.planAutoShot();
    } else if (event === 'done') {
      finishRound();
    }
    if (game.autoAim && game.followAutoAim()) {
      playSound('shot');
      renderGauges();
    }
    drawField();
    if (shooter) frameId = requestAnimationFrame(frame);
  }

  ctx.onPauseChange(syncMotion);
  const visibilityObserver = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    syncMotion();
  });
  visibilityObserver.observe(stage);

  // ── 시작과 정리 ──
  renderCabinet();
  drawField();
  stage.focus();
  return () => {
    visibilityObserver.disconnect();
    coinMotion?.cancel();
    coinMotion = null;
    if (frameId !== null) cancelAnimationFrame(frameId);
    silence();
  };
}
