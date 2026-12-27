// 두근두근 마블의 화면과 차례 진행.
//
// 화면 순서: 말판 선택(#sets) → 상대 선택 → 게임(.room) → 승리(#victory) → 다시 하기
// 한 차례:   beginTurn → roll → 이동 칸이면 한 번 더 이동 → resolveTile → finishTurn → 상대의 beginTurn
//
// 파일별 역할
//   spaces.js   말판 문구와 저장            result.js   안내와 전송 문장
//   track.js    길·칸·말의 위치와 이동      dice.js     주사위 연출
//   partner.js  상대 선택                    editor.js   말판 편집 (drag.js는 칸 끌기)
//   effects.js  움직임·대기·효과음          view.js     HTML
import {goalIndex,loadSpaces,isMove,versions} from './spaces.js';
import {setupEditor} from './editor.js';
import {createEffects} from './effects.js';
import {createTrack} from './track.js';
import {createDice} from './dice.js';
import {createPartner} from './partner.js';
import {describeLanding,describeDrink,resultText} from './result.js';
import {view} from './view.js';

// 그림은 게임 목록과 카드 게임도 함께 쓰므로 marble 폴더가 아니라 board 폴더에 있다.
const asset = path => new URL('../'+path,import.meta.url).href;

/** 칸에 보이는 글. 이동 칸은 문구 뒤에 칸 수를 붙인다. */
const spaceLabel = ({text,n}) => n ? text+' '+n+'칸' : text;

/** 게임을 연다. ctx의 항목은 board/index.js의 createGameContext에 설명되어 있다. */
export function mount(root,ctx) {
  const {signal}=ctx;

  // ── 화면 준비 ──

  const shadow=root.attachShadow({mode:'open'});
  shadow.innerHTML=view;
  const css=document.createElement('link');
  css.rel='stylesheet';
  css.href=new URL('style.css',import.meta.url).href;
  shadow.prepend(css);
  const $=selector=>shadow.querySelector(selector);
  /** 화면 안에서 선택자에 맞는 요소를 모두 찾는다. */
  const all=selector=>Array.from(shadow.querySelectorAll(selector));
  for(const img of all('[data-art]')) img.src=asset(img.dataset.art);

  const boardMenu=$('#sets'), room=$('.room'), victory=$('#victory');
  const back=$('#back'), chooser=$('#choose'), edit=$('#edit'), editor=$('#editor');
  const go=$('#go'), instead=$('#instead'), tip=$('#tip'), cursor=$('#cursor');
  const seats=all('.seat'), pawns=all('.pawn');

  const header=$('header'), help=ctx.tutorial('marble',header);
  // 창이 열리면 헤더를 누를 수 없으므로 같은 도움말 버튼을 창 안으로 옮겼다가 되돌린다.
  if(help) for(const dialog of all('dialog')) {
    dialog.addEventListener('beforetoggle',event=>{
      if(event.newState==='open')dialog.append(help);
      else if(help.parentNode===dialog)header.append(help);
    },{signal});
  }

  // ── 게임 상태 ──

  // 한 번 연 말판은 이 창을 닫을 때까지 보관한다. 저장이 막힌 브라우저에서도 편집한 내용이 남는다.
  const loadedBoards=new Map();
  // spaces는 지금 쓰는 말판의 20칸, drinking은 술자리 말판인지 여부다.
  let spaces, drinking;
  // 말판을 고를 때 누른 버튼. 말판 선택으로 돌아가면 초점을 여기로 돌려준다.
  let openedBy=null;
  // 첫 주사위를 굴린 뒤부터 승부가 날 때까지 true다. 이 동안에는 말판과 상대를 바꿀 수 없다.
  let started=false;
  // 이번 판에서 이미 나온 질문.
  const askedQuestions=new Set();

  const effects=createEffects({$,ctx,asset});
  const partner=createPartner({$,all,asset,ctx,effects,pawns,display,onReady:readyToRoll});
  const track=createTrack({
    $,pawns,asset,effects,signal,
    onSelect:i=>selectTile(i),
    onPeek:showTip,
    onLeave:hideTip
  });
  const {selectTile,cancelEdit,openEditor,closeEditor,setBoard}=
    setupEditor({$,asset,paint,play:effects.play,onEditingChange,ctx});
  const tumble=createDice({$,effects});

  // ── 헤더 ──

  // 말판 목록에서 '보기·편집'으로 들어왔다면 뒤로 가기는 게임이 아니라 편집만 닫는다.
  back.onclick=()=>openedBy?.dataset.edit ? closeEditor() : ctx.back();

  document.addEventListener('keydown',event=>{
    // 열린 창은 브라우저가 Esc로 닫는다. keyCode 229는 한글 조합을 취소하는 Esc다.
    if(event.key==='Escape' && !$('dialog[open]') && !event.repeat && !event.isComposing && event.keyCode!==229) {
      event.preventDefault();
      if(editor.hidden) ctx.back();
      else cancelEdit();
    }
  },{signal});

  // ── 말판 고르기와 편집 ──

  /** 칸 하나를 그린다. space를 넘기면 저장 전 편집 내용을 미리 보여 준다. */
  function paint(i,space=spaces[i]) {
    // 출발 그림은 병뚜껑이 열리는 모양이라 술자리에서만 쓴다.
    const icon=space.type==='start' && !drinking ? 'forward' : space.type;
    track.drawTile(i,space.type,icon,spaceLabel(space));
  }

  /** 내가 굴릴 차례에 칸을 가리키면 작은 칸의 글씨를 크게 보여 준다. */
  function showTip(i) {
    if(!go.disabled && editor.hidden) {
      tip.textContent=i+' · '+spaceLabel(spaces[i]);
      tip.hidden=false;
    }
  }

  /** 칸 문구 확대를 닫는다. */
  function hideTip() { tip.hidden=true; }

  /** 고른 말판을 펼친다. 버튼의 data-version은 게임 시작, data-edit는 편집을 뜻한다. */
  function openBoard(button) {
    const {version:playId,edit:editId}=button.dataset;
    const id=playId||editId;
    const version=versions[id];
    if(!loadedBoards.has(id))loadedBoards.set(id,loadSpaces(version));
    spaces=loadedBoards.get(id);
    drinking=id==='drink';
    openedBy=button;

    $('main').classList.remove('choosing');
    boardMenu.hidden=true;
    room.hidden=edit.hidden=false;
    chooser.hidden=Boolean(editId);
    room.ariaLabel=version.name+' 말판';
    $('#boardName').textContent=version.name;
    $('#resetName').textContent=version.name;
    $('#drinkLegend').hidden=!drinking;
    $('#drinkLegend').textContent=version.kinds.drink||'';
    instead.textContent=drinking?'내가 대신 마셔 주기':'';
    hideTip();
    spaces.forEach((_,i)=>paint(i));
    setBoard(version,spaces);
    effects.play('choice');

    if(editId) {
      back.ariaLabel='말판 선택으로 돌아가기';
      openEditor();
      track.tiles[1].focus({preventScroll:true});
    } else partner.start();
  }

  /** 말판 선택 화면으로 돌아간다. */
  function showBoardMenu() {
    // 늦게 도착한 상대 목록이 닫힌 게임 화면을 바꾸지 않게 한다.
    partner.cancelLookup();
    hideTip();
    $('main').classList.add('choosing');
    boardMenu.hidden=false;
    room.hidden=edit.hidden=chooser.hidden=true;
    $('#boardName').textContent='두근두근 마블';
    back.ariaLabel='게임 선택으로 돌아가기';
    openedBy.focus({preventScroll:true});
    openedBy=null;
  }

  /** 편집을 열고 닫을 때 헤더를 맞춘다. 목록에서 바로 편집했다면 닫을 때 목록으로 돌아간다. */
  function onEditingChange(editing) {
    if(!editing && openedBy?.dataset.edit)return showBoardMenu();
    chooser.hidden=editing || started;
  }

  /** 내가 굴릴 차례에만 편집을 허용한다. 말이 움직이는 동안 칸 내용이 바뀌는 것을 막는다. */
  function allowEditing(allowed) {
    edit.hidden=edit.disabled=!allowed;
    $('#tiles').inert=!allowed;
    hideTip();
  }

  for(const button of all('[data-version],[data-edit]')) button.onclick=()=>openBoard(button);
  chooser.onclick=showBoardMenu;

  // ── 차례 진행 ──

  /**
   * 말판 아래 안내줄을 바꾼다. button이 비면 버튼을 숨기고, action이 없으면 누를 수 없게 한다.
   */
  function display(title,detail='',button='',action=null) {
    $('.copy b').textContent=title;
    $('.copy span').textContent=detail;
    $('#go span').textContent=button;
    go.onclick=action;
    go.disabled=!action;
    go.hidden=!button;
    $('#go svg').toggleAttribute('hidden',button!=='주사위 굴리기');
    // 버튼이 잠겼다 풀리면 초점이 사라진다. 판을 시작한 뒤에는 키보드로 이어 갈 수 있게 돌려준다.
    if(action && !shadow.activeElement && track.positions.some(Boolean)) go.focus({preventScroll:true});
  }

  /** 다음 차례를 시작한다. player는 0이 나, 1이 상대다. */
  function beginTurn(player) {
    ctx.clearDelivery();
    allowEditing(!player);
    effects.play('choice');
    $('.landed')?.classList.remove('landed');
    seats.forEach((seat,i)=>seat.classList.toggle('active',i===player));
    if(player) partnerTurn();
    else readyToRoll();
  }

  /** 내가 주사위를 누르기를 기다린다. 상대를 처음 골랐을 때도 여기서 시작한다. */
  function readyToRoll() {
    display('내 차례','','주사위 굴리기',()=>roll(0));
  }

  /** 상대의 사진이 자리에서 버튼까지 와서 주사위를 누르는 모습을 보여 준 뒤 굴린다. */
  async function partnerTurn() {
    display(partner.subject+' 주사위를 굴리는 중','','주사위 굴리기');
    const roomBox=room.getBoundingClientRect();
    const seatBox=seats[1].getBoundingClientRect(), buttonBox=go.getBoundingClientRect();
    // 숨은 요소는 높이가 0이므로 먼저 보이게 한 뒤 크기를 잰다.
    cursor.hidden=false;
    const x=buttonBox.left-roomBox.left+buttonBox.width*.45;
    const y=buttonBox.top-roomBox.top-cursor.offsetHeight*.86;
    cursor.style.left=x+'px';
    cursor.style.top=y+'px';
    const dx=seatBox.left-roomBox.left-x, dy=seatBox.top-roomBox.top-y;
    await effects.animate(cursor,[
      {transform:'translate('+dx+'px,'+dy+'px)',opacity:0},
      {transform:'translate('+(dx-45)+'px,'+(dy*.83)+'px)',opacity:1,offset:.25},
      {transform:'translate(15px,-18px)',offset:.8},
      {transform:'translate(0,0)'}
    ],{duration:effects.reducedMotion.matches?1:1150,easing:'ease-in-out'});
    if(signal.aborted)return;
    go.classList.add('pressed');
    await effects.pause(450);
    cursor.hidden=true;
    go.classList.remove('pressed');
    await roll(1);
  }

  /** 주사위를 굴리고 말을 옮긴다. 이동 칸은 한 차례에 한 번만 따라간다. */
  async function roll(player) {
    if(signal.aborted)return;
    if(!started) {
      started=true;
      chooser.hidden=true;
      // 이때부터 나가려고 하면 확인창이 뜬다.
      ctx.setInProgress(true);
      partner.lock();
    }
    allowEditing(false);
    const number=Math.floor(Math.random()*6)+1;
    // 도착 칸을 지나치는 눈이 나와도 도착 칸에서 멈춘다.
    const steps=Math.min(number,goalIndex-track.positions[player]);
    display(player?partner.subject+' 주사위를 굴리는 중':'내 차례');
    await tumble(number);
    if(signal.aborted)return;
    display('주사위 '+number);
    await track.walk(player,steps);
    if(signal.aborted)return;

    const position=track.positions[player], space=spaces[position];
    if(isMove(space.type)) {
      const moreSteps=space.type==='back' ? -Math.min(space.n,position) : Math.min(space.n,goalIndex-position);
      const {classList}=track.tiles[position];
      classList.add('landed');
      display(spaceLabel(space));
      await effects.pause(680);
      classList.remove('landed');
      await track.walk(player,moreSteps);
    }
    if(!signal.aborted) resolveTile(player);
  }

  /** 말이 멈춘 칸을 처리한다. 상대가 술 칸에 걸렸을 때만 내 선택을 기다린다. */
  function resolveTile(player) {
    const position=track.positions[player], space=spaces[position];
    const {type,text}=space;
    track.tiles[position].classList.add('landed');
    if(type==='goal') celebrate(player);

    if(drinking && type==='drink' && player) {
      askWhoDrinks(text);
      return;
    }
    const repeated=type==='ask' && askedQuestions.has(text);
    if(type==='ask') askedQuestions.add(text);
    finishTurn(player,describeLanding({space,position,player,name:partner.name,drinking,repeated}),type==='goal');
  }

  /** 상대가 직접 마실지 내가 대신 마실지 버튼 두 개로 묻는다. */
  function askWhoDrinks(text) {
    const {name,subject}=partner;
    /** 고른 답으로 차례를 마친다. 여기서 두 버튼이 모두 잠기므로 답은 한 번만 고를 수 있다. */
    function decide(covered) {
      instead.hidden=true;
      effects.play('choice');
      finishTurn(1,describeDrink({name,subject,covered}));
    }
    instead.hidden=false;
    instead.onclick=()=>decide(true);
    display(name+'의 차례',text,subject+' 직접 마시기',()=>decide(false));
  }

  /**
   * 결과를 보여 주고 대화창에 보낸다. 전송이 끝나야 다음 버튼이 열린다.
   * 실패와 재시도는 delivery.js가 처리하므로 여기서는 기다리기만 한다.
   */
  async function finishTurn(player,{detail,outcome},finished=false) {
    const heading=finished ? '' : player ? partner.name+'의 차례' : '내 차례';
    display(heading,detail);
    try {
      await ctx.send(resultText(outcome));
    } catch(error) {
      // 게임을 닫아 전송 대기가 취소된 경우만 넘긴다.
      if(!signal.aborted) throw error;
      return;
    }
    // 도움말을 보는 동안에는 다음 버튼으로 초점을 옮기지 않는다.
    if(ctx.covered())await effects.pause(0);
    if(signal.aborted)return;
    if(finished) {
      started=false;
      ctx.setInProgress(false);
      display(heading,detail,'다시 하기',restart);
    } else display(heading,detail,'다음 차례',()=>beginTurn(1-player));
  }

  // ── 승리와 다시 하기 ──

  /** 승리 그림을 띄운다. 술자리 말판에는 건배 그림, 나머지에는 두 말과 하트를 쓴다. */
  function celebrate(player) {
    const images=drinking?['victory']:['teal','act','amber'];
    const picture=$('.toast');
    picture.classList.toggle('pair',!drinking);
    picture.replaceChildren(...images.map(id=>{
      const img=document.createElement('img');
      img.alt='';
      img.src=asset('art/'+id+'.svg');
      return img;
    }));
    $('#victory h2').textContent=player?partner.name+'의 승리':'내 승리';
    victory.hidden=false;
    if(!effects.reducedMotion.matches) {
      effects.animate(victory,[{opacity:0,scale:.88},{opacity:1,scale:1}],{duration:310,easing:'ease-out'});
    }
  }

  /** 같은 말판과 상대로 새 판을 시작한다. */
  function restart() {
    victory.hidden=true;
    // 움직이는 건배 그림이 숨은 채 남지 않게 떼어 낸다.
    $('.toast').replaceChildren();
    chooser.hidden=false;
    askedQuestions.clear();
    track.returnToStart();
    beginTurn(0);
    // 그사이 대화 상대가 바뀌었을 수 있어 내 차례를 연 뒤에 확인한다.
    partner.restart();
  }

  return effects.stopAll;
}
