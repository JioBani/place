// 상대 선택. 현재 대화의 캐릭터를 자동으로 고르고, 여러 명이면 목록에서, 없으면 이름을 적어 고른다.
import {isProfileImage} from '../shared.js';

/** 이름 뒤에 받침에 맞는 '이'나 '가'를 붙인다. 한글이 아닌 이름에는 '가'를 붙인다. */
function withSubjectParticle(name) {
  const last=name.charCodeAt(name.length-1);
  // 한글 음절은 44032(가)부터 28개씩 받침 순서로 놓여 있어, 나머지가 0이면 받침이 없다.
  return name+(last>=44032 && last<=55203 && (last-44032)%28?'이':'가');
}

/**
 * 상대 자리와 선택창을 맡는다.
 * onReady()는 상대가 정해졌을 때, display()는 안내줄을 바꿀 때 부른다.
 */
export function createPartner({$,all,asset,ctx,effects,pawns,display,onReady}) {
  const {signal}=ctx;
  const picker=$('#partner'), dialog=$('#people'), candidateList=$('#candidates');
  const nameForm=$('#custom'), nameInput=$('#manual'), nameSubmit=$('#custom button');
  const defaultPhoto=asset('art/default.svg');
  // 지금 상대. 직접 적은 이름이면 id가 없다. subject는 '단비가'처럼 조사를 붙인 이름이다.
  let partner, name, subject;
  // 조회할 때마다 올린다. 답이 왔을 때 번호가 다르면 이미 낡은 조회이므로 버린다.
  let lookup=0;

  /** 내 자리와 말에 내 프로필 사진을 넣는다. 두 장이 모두 준비될 때까지 '나'로 둔다. */
  async function showSelfAvatar() {
    try {
      const url=await ctx.getSelfAvatar();
      if(!url || signal.aborted)return;
      const badges=[$('.self'),pawns[0].querySelector('.owner')];
      const images=badges.map(()=>{
        const image=new Image();
        image.alt='나';
        image.referrerPolicy='no-referrer';
        image.src=url;
        return image;
      });
      await Promise.all(images.map(image=>image.decode()));
      if(!signal.aborted)badges.forEach((badge,i)=>badge.replaceChildren(images[i]));
    } catch { /* 사진이 없거나 읽을 수 없으면 '나'를 유지한다. */ }
  }

  /** 상대 사진을 넣는다. 직접 적은 상대는 기본 그림, 사진을 못 읽은 상대는 이름 첫 글자를 쓴다. */
  function setAvatar(image,person) {
    image.hidden=false;
    /** 이름 첫 글자로 그림을 만든다. */
    function showInitial() {
      image.onerror=null;
      const letter=Array.from(person.name)[0].codePointAt(0);
      image.src='data:image/svg+xml,'+encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" fill="#18384a"/><text x="20" y="27" font-size="21" text-anchor="middle" fill="#fff7e3">&#${letter};</text></svg>`);
    }
    image.onerror=null;
    if(person.id==null) image.src=defaultPhoto;
    else if(isProfileImage(person.avatar)) {
      image.onerror=showInitial;
      image.src=person.avatar;
    } else showInitial();
  }

  /** 상대를 정하고 화면의 이름과 사진을 모두 바꾼다. person이 없으면 자리에 prompt를 보여 준다. */
  function choose(person,prompt='상대 선택') {
    partner=person;
    name=person?.name;
    $('#partner span').textContent=name || prompt;
    picker.ariaLabel=name?'상대 고르기 · '+name:prompt;
    for(const image of all('#cursor img, img.owner, .portrait')) {
      if(person) setAvatar(image,person);
      else image.hidden=true;
    }
    pawns[1].querySelector('img').alt=name?name+'의 말':'고양이 말';
    if(person) {
      subject=withSubjectParticle(name);
      onReady();
    } else {
      display(prompt==='다시 찾기'?'상대를 찾지 못했어요.':'누구와 함께할까요?');
    }
    if(dialog.open) dialog.close();
  }

  /** 지금 대화의 상대를 찾는다. openDialog가 true면 찾은 뒤 선택창을 연다. */
  async function detect(openDialog=false) {
    const request=++lookup;
    // 상대가 정해질 때까지 주사위를 굴릴 수 없게 한다.
    picker.disabled=$('#go').disabled=true;
    candidateList.replaceChildren();
    nameForm.hidden=true;
    let candidates;
    try { candidates=await ctx.getCharacters(); } catch {
      if(signal.aborted || request!==lookup)return;
      choose(null,'다시 찾기');
      picker.disabled=false;
      return;
    }
    // 조회 중 도움말을 열었다면 상대 선택창이 그 위를 덮지 않게 한다.
    if(ctx.covered())await effects.pause(0);
    if(signal.aborted || request!==lookup)return;

    nameForm.hidden=candidates.length>0;
    if(nameForm.hidden) {
      nameInput.value='';
      nameSubmit.disabled=true;
    }
    for(const person of candidates) candidateList.append(createCandidate(person));

    // 이미 고른 상대가 목록에 있으면 유지하고, 없으면 셸이 추천한 상대(selected)를 고른다.
    // 추천은 최근 대화에서 가장 많이 말한 사람이며, 같으면 가장 최근에 말한 사람이다.
    if(candidates.length) choose(candidates.find(c=>c.id===partner?.id) ?? candidates.find(c=>c.selected));
    else choose(partner?.id==null?partner:null,'이름 입력');
    picker.disabled=false;
    if(openDialog) dialog.showModal();
  }

  /** 선택창 목록에 넣을 상대 버튼을 만든다. */
  function createCandidate(person) {
    const button=document.createElement('button'), image=document.createElement('img');
    image.alt='';
    image.referrerPolicy='no-referrer';
    setAvatar(image,person);
    button.append(image,person.name);
    button.onclick=()=>choose(person);
    return button;
  }

  /** 게임용 말판을 연 직후에 부른다. 상대를 찾는 동안 말판을 다시 고를 수 있게 초점을 옮긴다. */
  function start() {
    $('#partner span').textContent='찾는 중';
    display('');
    detect();
    $('#choose').focus({preventScroll:true});
  }

  picker.onclick=()=>detect(true);
  $('#dismiss').onclick=()=>dialog.close();
  nameInput.oninput=()=>nameSubmit.disabled=!nameInput.value.trim();
  nameForm.onsubmit=event=>{
    event.preventDefault();
    if(nameInput.value.trim()) choose({name:nameInput.value.trim()});
  };
  showSelfAvatar();

  return {
    get name() { return name; },
    get subject() { return subject; },
    start,
    // 새 판을 시작할 때 상대를 다시 확인한다. 같은 상대가 목록에 있으면 그대로 이어진다.
    restart:()=>detect(),
    cancelLookup() { lookup++; },
    lock() { picker.disabled=true; }
  };
}
