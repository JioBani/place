// 말판 편집. 칸을 누르면 그 자리에서 문구와 종류를 고치고, 저장하면 바로 말판에 반영한다.
//
// 편집 상태는 세 가지다.
//   고르기  selected가 null이다. 칸을 누르거나 끌 수 있다.
//   고치기  selected 칸의 입력창(form)이 열려 있다.
//   복사    입력창을 닫고 붙여 넣을 칸을 기다린다. '복사 취소' 버튼(stopCopy)이 보인다.
import {isMove,textLimit,saveSpaces} from './spaces.js';
import {setupTileDrag} from './drag.js';

/**
 * 편집 버튼과 입력창을 연결한다.
 * paint(i, space)는 칸을 다시 그리며, space를 넘기면 저장 전 내용을 미리 보여 준다.
 * onEditingChange(열림)는 편집을 시작하거나 마칠 때 부른다.
 */
export function setupEditor({$,asset,paint,play,onEditingChange,ctx}) {
  const editButton=$('#edit'), editor=$('#editor'), form=$('#settings');
  const word=$('#word'), amount=$('#amount'), types=$('#types'), notice=$('#editTitle');
  const tiles=$('#tiles'), stopCopy=$('#stop'), resetDialog=$('#confirmReset');
  let selected=null, distance=2, version, spaces;

  /** i번 칸의 버튼을 찾는다. */
  const tile=i=>tiles.children[i];
  /** 입력창에서 지금 고른 칸 종류를 알려 준다. */
  const currentType=()=>$('#types input:checked').value;

  /** 편집할 말판을 바꾼다. 칸 종류 버튼도 그 말판에 맞춰 다시 만든다. */
  function setBoard(nextVersion,nextSpaces) {
    version=nextVersion;
    spaces=nextSpaces;
    types.replaceChildren();
    word.value='';
    for(const [type,text] of Object.entries(version.kinds)) {
      const label=document.createElement('label');
      label.innerHTML='<input required type="radio" name="kind" value="'+type+'"><img src="'+asset('art/'+type+'.svg')+'" alt="">'+text;
      types.append(label);
    }
  }

  // ── 편집 열고 닫기 ──

  /** 편집 화면을 연다. */
  function openEditor() {
    $('#tip').hidden=true;
    $('.room').classList.add('editing');
    editor.hidden=false;
    onEditingChange(true);
    editButton.ariaPressed='true';
    editButton.textContent='편집 마치기';
    deselect();
  }

  /** 저장하지 않은 입력은 버리고 편집 화면을 닫는다. */
  function closeEditor() {
    drag.cancel();
    deselect();
    editor.hidden=true;
    $('.room').classList.remove('editing');
    editButton.ariaPressed='false';
    editButton.textContent='말판 편집';
    editButton.focus();
    onEditingChange(false);
  }

  /** Esc를 눌렀을 때 가장 마지막에 시작한 일부터 하나씩 되돌린다. */
  function cancelEdit() {
    if(drag.isActive())drag.cancel();
    else if(!stopCopy.hidden)returnToForm();
    else if(selected!==null)cancelTile();
    else closeEditor();
  }

  // ── 칸 고르기 ──

  /** 칸을 눌렀을 때 부른다. 복사 중이면 붙여 넣고, 아니면 입력창을 연다. */
  function selectTile(i) {
    if(editor.hidden || selected===i)return;
    if(!stopCopy.hidden) {
      // 아직 저장하지 않은 입력을 복사했을 수 있어 원래 칸에도 같은 내용을 저장한다.
      spaces[selected]=spaces[i]=draft();
      paint(i);
      commit();
      return;
    }
    deselect();
    selected=i;
    tile(i).classList.add('selected');
    fillForm(spaces[i]);
    openForm();
  }

  /** 고른 칸을 저장된 내용으로 다시 그리고 입력창을 닫는다. */
  function deselect() {
    if(selected!==null) {
      paint(selected);
      tile(selected).classList.remove('selected');
      selected=null;
    }
    stopCopy.hidden=true;
    form.hidden=true;
    notice.textContent='';
  }

  /** 입력을 버리고, 키보드 사용자가 이어서 고를 수 있게 초점을 칸으로 돌려준다. */
  function cancelTile() {
    const cell=tile(selected);
    deselect();
    cell.focus({preventScroll:true});
  }

  // ── 입력창 ──

  /** 고른 칸의 자리에서 입력창을 펼친다. */
  function openForm() {
    const cell=tile(selected);
    // 말판 중심에서 떨어진 비율을 CSS에 넘긴다. 창 크기가 바뀌어도 입력창이 칸을 따라간다.
    form.style.setProperty('--cell-x',(parseFloat(cell.style.left)-50)/100);
    form.style.setProperty('--cell-y',(parseFloat(cell.style.top)-50)*.68/100);
    $('#cellName').textContent=selected+'번 칸 문구';
    form.hidden=false;
    word.focus({preventScroll:true});
    word.select();
  }

  /** 입력창을 주어진 칸 내용으로 채운다. '기본값' 버튼도 같은 함수를 쓴다. */
  function fillForm(space) {
    $('#types input[value="'+space.type+'"]').checked=true;
    word.value=space.text;
    distance=space.n||2;
    updateForm();
  }

  /** 지금 입력창에 적힌 내용을 칸 하나로 만든다. */
  function draft() {
    const type=currentType();
    return {type,text:word.value.trim(),n:isMove(type)?distance:0};
  }

  /** 입력이 바뀔 때마다 글자 수, 버튼 상태, 말판의 미리 보기를 함께 맞춘다. */
  function updateForm() {
    const space=draft(), limit=textLimit(space.type);
    form.dataset.type=space.type;
    $('#distance').hidden=!isMove(space.type);
    if(word.maxLength!==limit)word.maxLength=limit;
    amount.textContent=distance+'칸';
    $('#minus').disabled=distance===1;
    $('#plus').disabled=distance===6;
    $('#count').textContent=word.value.length+' / '+word.maxLength;
    $('#save').disabled=$('#duplicate').disabled=!space.text || word.value.length>word.maxLength;
    paint(selected,space);
  }

  /** 줄바꿈과 넘치는 글자를 정리하고 화면을 맞춘다. */
  function onWordInput(event) {
    if(form.hidden)return;
    // 한글 조합 중에 값을 다시 쓰면 글자가 깨진다. 이때는 개수와 버튼 상태만 맞춘다.
    if(event.isComposing)return updateForm();
    const text=word.value.replace(/[\r\n]+/g,' ').slice(0,word.maxLength);
    if(text!==word.value)word.value=text;
    updateForm();
  }

  /** 종류를 바꾼다. 직접 쓴 문구는 남기고, 기본 문구였다면 새 종류의 기본 문구로 바꾼다. */
  function onTypeChange() {
    const {defaults}=version;
    const previousType=tile(selected).dataset.type;
    const untouched=defaults.some(space=>space.type===previousType && space.text===word.value);
    if(untouched || !word.value.trim()) {
      word.value=defaults.find(space=>space.type===currentType()).text;
    }
    word.value=word.value.slice(0,textLimit(currentType()));
    updateForm();
  }

  /** 복사를 그만두고 고치던 입력창으로 돌아간다. */
  function returnToForm() {
    stopCopy.hidden=true;
    openForm();
  }

  /** 말판을 저장한다. 저장소가 막혀 있어도 이번 화면에는 적용한다. */
  function commit() {
    deselect();
    try {saveSpaces(version,spaces);}
    catch {notice.textContent='저장이 제한되어 이 창에서만 적용돼요.';}
    play('choice');
  }

  // ── 버튼 연결 ──

  const drag=setupTileDrag({
    $,ctx,
    canDrag:()=>!editor.hidden && selected===null,
    onSwap(from,to) {
      [spaces[from],spaces[to]]=[spaces[to],spaces[from]];
      paint(from);
      paint(to);
      commit();
    }
  });
  editButton.onclick=()=>editor.hidden?openEditor():closeEditor();
  types.onchange=onTypeChange;
  word.addEventListener('compositionend',onWordInput);
  word.oninput=onWordInput;
  word.onkeydown=event=>{
    // keyCode 229는 한글 조합을 끝내는 Enter다. 저장으로 처리하지 않는다.
    if(event.key!=='Enter'||event.isComposing||event.keyCode===229)return;
    event.preventDefault();
    if(!event.repeat && !$('#save').disabled)form.requestSubmit();
  };
  $('#minus').onclick=()=>{distance--;updateForm();};
  $('#plus').onclick=()=>{distance++;updateForm();};
  $('#duplicate').onclick=()=>{
    form.hidden=true;
    stopCopy.hidden=false;
    tile(selected).focus({preventScroll:true});
  };
  stopCopy.onclick=returnToForm;
  $('#cancel').onclick=cancelTile;
  $('#restore').onclick=()=>fillForm(version.defaults[selected]);
  // 문구가 비었거나 너무 길면 updateForm이 저장 버튼을 잠가 여기까지 오지 않는다.
  form.onsubmit=event=>{
    event.preventDefault();
    spaces[selected]=draft();
    commit();
  };
  $('#clear').onclick=()=>resetDialog.showModal();
  $('#keep').onclick=()=>resetDialog.close();
  $('#resetBoard').onclick=()=>{
    resetDialog.close();
    version.defaults.forEach((space,i)=>{spaces[i]=space;paint(i);});
    commit();
  };

  return {selectTile,cancelEdit,openEditor,closeEditor,setBoard};
}
