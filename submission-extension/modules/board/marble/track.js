// 굽은 길 위에 칸을 놓고 두 말을 움직인다.
// 좌표는 모두 view.js의 SVG viewBox(1000×680)를 기준으로 하고, 화면에는 백분율로 옮긴다.
import {goalIndex} from './spaces.js';

const stepMs = 255;

/**
 * 길을 따라 잰 거리로 20칸의 중앙을 정한다. 화면 모양은 S자이고 아래 줄에서 출발한다.
 * 직선은 아래 770, 가운데 620, 위 770이며, 6번과 13번 칸은 굽은 구간 전체를 차지한다.
 */
function tileCenters(roadLength) {
  const curve=(roadLength-770*2-620)/2;
  return [
    70,210,350,490,630,770,770+curve/2,
    ...Array.from({length:6},(_,i)=>770+curve+124*i),
    1390+curve*1.5,
    ...Array.from({length:6},(_,i)=>1390+curve*2+140*i)
  ];
}

/**
 * 말판의 칸과 말을 만든다.
 * onSelect(i)는 편집하려고 칸을 눌렀을 때, onPeek(i)와 onLeave()는 칸에 올라가고 벗어날 때 부른다.
 */
export function createTrack({$,pawns,asset,effects,signal,onSelect,onPeek,onLeave}) {
  const viewBox=$('.path').viewBox.baseVal;
  const road=$('#road');
  // 두 말이 있는 칸 번호. [나, 상대] 순서다.
  const positions=[0,0];

  /** SVG 요소를 만들어 parent 안에 넣는다. */
  function addSvg(parent,name,attributes) {
    const element=document.createElementNS('http://www.w3.org/2000/svg',name);
    for(const [key,value] of Object.entries(attributes)) element.setAttribute(key,value);
    $(parent).append(element);
    return element;
  }

  /** 칸의 색 띠와 경계선을 그리고, 칸마다 중앙 좌표와 색 띠를 돌려준다. */
  function drawRoad() {
    const roadLength=road.getTotalLength();
    const centers=tileCenters(roadLength);
    // 경계선은 이웃한 두 중앙의 가운데에 둔다.
    const cuts=centers.map((at,i)=>i ? (centers[i-1]+at)/2 : 0).concat(roadLength);
    const spots=centers.map((center,i)=>{
      const cut=cuts[i];
      // 길을 1만큼 더 간 점과 이어 그 자리의 방향을 구하고, 경계선을 길과 직각으로 세운다.
      const p=road.getPointAtLength(cut), q=road.getPointAtLength(cut+1);
      const angle=Math.atan2(q.y-p.y,q.x-p.x)*180/Math.PI;
      addSvg('#dividers','path',{d:'M0 -70V70',transform:'translate('+p.x+' '+p.y+') rotate('+angle+')'});
      // 길 전체를 점선으로 그리되 이 칸의 구간만 보이게 해서 굽은 칸도 길 모양대로 칠한다.
      const band=addSvg('#bands','use',{href:'#road','stroke-dasharray':'0 '+cut+' '+(cuts[i+1]-cut)+' '+roadLength});
      const {x,y}=road.getPointAtLength(center);
      return {x,y,band};
    });
    addSvg('#dividers','path',{d:'M960 42V182'});
    return spots;
  }

  /** 길 위에 누를 수 있는 칸을 하나 만든다. 출발과 도착은 편집할 수 없어 막아 둔다. */
  function createTile({x,y},i) {
    const tile=document.createElement('button');
    tile.className='tile';
    tile.style.left=x/viewBox.width*100+'%';
    tile.style.top=y/viewBox.height*100+'%';
    tile.innerHTML='<small>'+String(i).padStart(2,'0')+'</small><img alt=""><span></span>';
    tile.onfocus=tile.onpointerenter=()=>onPeek(i);
    tile.onpointerleave=tile.onblur=onLeave;
    if(i && i<goalIndex) tile.onclick=()=>onSelect(i);
    else {
      tile.disabled=true;
      tile.querySelector('small').textContent=i?'FINISH':'START';
    }
    $('#tiles').append(tile);
    return tile;
  }

  const points=drawRoad().map((spot,i)=>({...spot,tile:createTile(spot,i)}));

  /** 칸의 종류·그림·문구를 화면에 반영한다. */
  function drawTile(i,type,icon,text) {
    const {tile,band}=points[i];
    tile.dataset.type=band.dataset.type=type;
    tile.querySelector('img').src=asset('art/'+icon+'.svg');
    tile.querySelector('span').textContent=text;
    tile.classList.toggle('long',text.length>11);
    tile.ariaLabel=i+'칸 '+text;
  }

  /** 두 말이 설 좌표. 같은 칸에 있으면 leftPlayer를 왼쪽에 두고 나란히 벌린다. */
  function anchors(leftPlayer=0) {
    return positions.map((position,player)=>{
      const {x,y}=points[position];
      const shift=positions[0]===positions[1] ? (player===leftPlayer?-27:27) : 0;
      return {x:x+shift,y:y-29};
    });
  }

  /**
   * 두 말을 현재 칸에 놓고 그 좌표를 돌려준다.
   * leaving은 방금 떠나는 칸이다. 말이 완전히 벗어날 때까지 그 칸의 글씨도 말 아래에 둔다.
   */
  function place(leftPlayer,leaving) {
    points.forEach(({tile},i)=>tile.classList.toggle('occupied',i===leaving || positions.includes(i)));
    const end=anchors(leftPlayer);
    pawns.forEach((pawn,player)=>{
      pawn.style.left=end[player].x/viewBox.width*100+'%';
      pawn.style.top=end[player].y/viewBox.height*100+'%';
    });
    return end;
  }

  /**
   * 굽은 칸(6번, 13번)을 드나들 때 거쳐 갈 점을 돌려준다. 직선 구간이면 null이다.
   * 두 점을 곧장 이으면 말이 길 밖을 가로지르므로 굽은 길 안쪽으로 돌려 보낸다.
   */
  function cornerRoute(from,to) {
    const lower=Math.min(from,to);
    const corner=lower===5||lower===6 ? 6 : lower===12||lower===13 ? 13 : null;
    if(corner===null) return null;
    const {x,y}=points[corner];
    // 6번은 오른쪽으로, 13번은 왼쪽으로 굽어 있어 안쪽 방향이 반대다.
    const side=corner===6 ? 1 : -1;
    /** 굽은 칸의 중앙에서 안쪽으로 offset, 위로 dy만큼 떨어진 점. scale은 그곳에서의 말 크기다. */
    const via=(offset,dy,scale)=>({x:x-offset*side,y:y-dy,scale});
    if(lower===corner)return [via(25,143,.82)];
    const route=[via(80,24,.57),via(42,24,.57)];
    return from===corner ? route.reverse() : route;
  }

  /**
   * 말을 start에서 end까지 미끄러뜨린다.
   * 말은 이미 end에 놓여 있고, 여기서는 떨어진 거리만큼 밀어 둔 상태에서 제자리로 돌아오게 한다.
   * 판의 가로세로 비율이 고정이라 세로 거리도 판 너비를 기준으로 계산한다.
   */
  function glide(pawn,start,end,route) {
    if(start.x===end.x && start.y===end.y)return;
    const frames=[start,...(route||[]),end].map(({x,y,scale=1})=>{
      const dx=(x-end.x)/viewBox.width*100, dy=(y-end.y)/viewBox.width*100;
      return {transform:'translate('+dx+'cqw,'+dy+'cqw) scale('+scale+')'};
    });
    return effects.animate(pawn,frames,{duration:stepMs,easing:route?'ease-in-out':'ease'});
  }

  /** player의 말을 한 칸씩 옮긴다. steps가 음수면 뒤로 간다. */
  async function walk(player,steps) {
    const count=Math.abs(steps);
    for(let i=0;i<count;i++) {
      if(signal.aborted)return;
      const from=positions[player], to=from+Math.sign(steps);
      const dx=points[to].x-points[from].x;
      // 두 말이 겹친 칸을 드나들 때는 움직이는 말을 진행 방향 쪽에 두어 서로 지나치지 않게 한다.
      const start=anchors(dx<0?player:1-player);
      positions[player]=to;
      const end=place(dx>0?player:1-player,from);
      if(effects.reducedMotion.matches) await effects.pause(stepMs);
      else {
        const route=cornerRoute(from,to);
        // 직선에서는 살짝 뛰어오르는 움직임을 겹친다. 이동과 함께 끝나므로 따로 기다리지 않는다.
        if(!route)effects.animate(pawns[player],[{translate:'-50% -50%'},{translate:'-50% -56%'},{translate:'-50% -50%'}],stepMs);
        // 다른 말도 자리를 비켜 줄 수 있어 둘을 함께 움직인다.
        await Promise.all(pawns.map((pawn,j)=>glide(pawn,start[j],end[j],j===player && route)));
      }
      if(signal.aborted)return;
      if(positions[1-player]!==from) points[from].tile.classList.remove('occupied');
      effects.play(i===count-1?'land':'step');
    }
  }

  /** 새 판을 위해 두 말을 출발 칸으로 되돌린다. */
  function returnToStart() {
    const start=anchors();
    positions.fill(0);
    const end=place();
    if(!effects.reducedMotion.matches)pawns.forEach((pawn,i)=>glide(pawn,start[i],end[i]));
  }

  place();
  return {positions,tiles:points.map(({tile})=>tile),drawTile,walk,returnToStart};
}
