// 편집 중에 마우스로 칸을 끌어 다른 칸과 자리를 바꾼다. 터치에서는 화면을 밀어야 하므로 쓰지 않는다.

/**
 * 말판에 끌기 동작을 붙인다.
 * canDrag()가 true일 때만 시작하고, 다른 칸 위에서 놓으면 onSwap(원래 칸, 놓은 칸)을 부른다.
 * 놓기 전에는 칸의 내용과 저장값을 바꾸지 않는다.
 */
export function setupTileDrag({$,ctx,canDrag,onSwap}) {
  const tiles=$('#tiles');
  // 누르고 있는 칸의 정보. 6px 이상 움직여 끌기가 시작되면 preview가 생긴다.
  let drag=null, suppressClick=false;

  /** 끌기를 멈추고 화면을 원래대로 돌린다. 놓아서 끝낸 경우에도 정리하려고 부른다. */
  function cancel() {
    if(!drag)return;
    const {source,target,preview,id}=drag;
    drag=null;
    suppressClick=true;
    preview?.remove();
    source.classList.remove('drag-origin');
    target?.classList.remove('drag-target');
    tiles.classList.remove('dragging');
    if(source.hasPointerCapture(id))source.releasePointerCapture(id);
  }

  /** 손에 든 칸을 만들고, 끄는 동안 쓸 크기와 위치를 한 번만 잰다. */
  function lift() {
    const {source}=drag;
    const preview=document.createElement('div');
    preview.className='drag-preview';
    preview.setAttribute('aria-hidden','true');
    preview.dataset.type=source.dataset.type;
    preview.append(source.querySelector('img').cloneNode(),source.querySelector('span').cloneNode(true));
    tiles.after(preview);
    tiles.classList.add('dragging');
    source.classList.add('drag-origin');
    drag.preview=preview;
    drag.bounds=$('.field').getBoundingClientRect();
    drag.edge=preview.offsetWidth/2+5;
    drag.height=preview.offsetHeight;
    drag.top=$('.editTools').getBoundingClientRect().bottom;
    drag.cells=Array.from(tiles.children,cell=>cell.getBoundingClientRect());
  }

  /** 포인터 아래의 칸을 바꿀 대상으로 표시한다. */
  function markTarget(event) {
    const hit=tiles.getRootNode().elementFromPoint(event.clientX,event.clientY)?.closest('.tile:enabled');
    const target=hit===drag.source?null:hit;
    if(drag.target===target)return;
    drag.target?.classList.remove('drag-target');
    target?.classList.add('drag-target');
    drag.target=target;
  }

  /**
   * 손에 든 칸을 포인터가 있는 줄의 바로 위에 띄운다.
   * 높이를 포인터의 y와 처음 잰 칸 위치로만 정해야 칸 사이의 틈을 지날 때 위아래로 튀지 않는다.
   */
  function movePreview(event) {
    const {preview,bounds,edge,height,cells}=drag;
    const left=Math.max(edge,Math.min(bounds.width-edge,event.clientX-bounds.left));
    let above=event.clientY, below=event.clientY;
    // 굽은 칸은 두 줄에 걸칠 수 있어 같은 높이의 칸을 모두 비교한다.
    for(const cell of cells) {
      if(event.clientY<cell.top || event.clientY>cell.bottom)continue;
      above=Math.min(above,cell.top);
      below=Math.max(below,cell.bottom);
    }
    let top=above-height-12;
    // 위쪽 편집 도구를 가리면 줄 아래로 내린다.
    if(top<drag.top+6)top=below+12;
    preview.style.translate=left+'px '+(top-bounds.top)+'px';
  }

  /** 포인터를 따라간다. 조금 흔들린 클릭을 끌기로 보지 않도록 6px부터 시작한다. */
  function follow(event) {
    if(!drag.preview) {
      if(Math.hypot(event.clientX-drag.x,event.clientY-drag.y)<6)return;
      lift();
    }
    markTarget(event);
    movePreview(event);
  }

  tiles.onpointerdown=event=>{
    if(event.button!==0 || !event.isPrimary || drag)return;
    suppressClick=false;
    if(!canDrag() || event.pointerType!=='mouse')return;
    const source=event.target.closest('.tile:enabled');
    if(!source)return;
    drag={source,id:event.pointerId,x:event.clientX,y:event.clientY};
    source.setPointerCapture(event.pointerId);
  };
  tiles.onpointermove=event=>{
    if(event.pointerId!==drag?.id)return;
    // 창 밖에서 버튼을 놓고 돌아오면 끌던 칸을 제자리에 둔다.
    if(!(event.buttons&1))return cancel();
    follow(event);
  };
  tiles.onpointerup=event=>{
    if(event.pointerId!==drag?.id)return;
    follow(event);
    // 끌지 않고 뗀 경우다. 이어지는 클릭이 칸 편집을 연다.
    if(!drag.preview){drag=null;return;}
    const {source,target}=drag;
    cancel();
    if(!target)return;
    const cells=Array.from(tiles.children);
    onSwap(cells.indexOf(source),cells.indexOf(target));
  };
  // 포인터 캡처 뒤 원래 버튼에 합성되는 클릭으로 편집창이 열리지 않게 한다.
  tiles.addEventListener('click',event=>{
    if(suppressClick && event.detail)event.stopPropagation();
  },true);
  tiles.onpointercancel=tiles.onlostpointercapture=event=>{
    if(event.pointerId===drag?.id)cancel();
  };
  // 창을 떠나거나, 게임이 닫히거나, 화면이 가려지면 끌기를 이어 갈 수 없다.
  window.addEventListener('blur',cancel,{signal:ctx.signal});
  ctx.signal.addEventListener('abort',cancel,{once:true});
  ctx.onCoverChange(covered=>{if(covered)cancel();});

  return {cancel,isActive:()=>drag!==null};
}
