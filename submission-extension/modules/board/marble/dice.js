// 화면 가운데로 굴러 나오는 주사위.

// 눈 1~6이 각각 정육면체의 어느 면에 있는지 [X축, Y축] 회전 각도로 적는다.
const faceAngles = [[0,0],[0,90],[-90,0],[90,0],[0,-90],[0,180]];
// 한 면을 3×3으로 나눴을 때 점을 찍을 자리. 왼쪽 위가 1, 오른쪽 아래가 9다.
const facePips = ['5','19','159','1379','13579','134679'];

/** 주사위 여섯 면을 그리고, 정해진 눈으로 굴리는 함수를 돌려준다. */
export function createDice({$,effects}) {
  const overlay=$('#throw'), cube=$('.cube');
  facePips.forEach((pips,i)=>{
    const face=document.createElement('div');
    face.className='face';
    const [x,y]=faceAngles[i];
    face.style.transform='rotateX('+x+'deg) rotateY('+y+'deg) translateZ(6.95cqw)';
    face.innerHTML=Array.from(pips,pip=>
      '<i style="grid-area:'+Math.ceil(pip/3)+'/'+((pip-1)%3+1)+'"></i>').join('');
    cube.append(face);
  });

  /** number가 앞을 보도록 굴리고, 눈을 읽을 시간을 준 뒤 치운다. */
  return async function tumble(number) {
    const [x,y]=faceAngles[number-1];
    // 면이 놓인 각도만큼 정육면체를 거꾸로 돌리면 그 면이 앞으로 온다.
    const finish='rotateX('+(-x)+'deg) rotateY('+(-y)+'deg)';
    overlay.hidden=false;
    cube.style.transform=finish;
    effects.play(number%2?'roll':'roll-alt');
    if(!effects.reducedMotion.matches) await effects.animate(cube,[
      {transform:'translate(120%,145%) rotateX(570deg) rotateY(410deg) scale(.45)'},
      {transform:'translate(-22%,-55%) rotateX(225deg) rotateY(178deg) scale(1.16)',offset:.56},
      {transform:finish}
    ],{duration:690,easing:'ease-out'});
    await effects.pause(470);
    overlay.hidden=true;
  };
}
