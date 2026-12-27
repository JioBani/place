// 말이 멈춘 뒤 보여 줄 안내와 제타 대화창에 보낼 결과 문장.
// 문장을 고치려면 이 파일만 보면 된다. 전송은 index.js의 finishTurn이 맡는다.
//
// detail   말판 아래 안내줄에 보이는 글
// outcome  대화창으로 보내는 결과 문장. 보내기 직전에 resultText가 지문 형식으로 바꾼다.
// player   0은 나, 1은 상대
import {particle,plainLine} from '../../shared.js';

/** 결과 문장을 대화창에 보낼 한 줄로 만든다. 제타는 별표로 감싼 글을 행동 지문으로 보여 준다. */
export const resultText = outcome => '*'+plainLine(outcome)+'*';

/** 결과 문장의 주어. 상대 이름에는 받침에 맞춰 '이'나 '가'를 붙인다. 한글로 끝나지 않으면 '(이)가'로 적는다. */
const actorName = (player,name) => player ? name+particle(name,'(이)가') : '내가';

/**
 * 멈춘 칸의 안내와 결과 문장을 만든다.
 * repeated는 이번 판에서 이미 나온 질문인지, drinking은 술자리 말판인지 뜻한다.
 */
export function describeLanding({space:{type,text},position,player,name,drinking,repeated}) {
  const actor=actorName(player,name);
  switch(type) {
    case 'ask':
      if(!repeated) return {detail:text,outcome:actor+' ‘'+text+'’ 질문 칸에 멈췄다.'};
      if(drinking) return {detail:'같은 질문이 또 나왔어요. 함께 건배!',outcome:'둘이 건배할 차례였다.'};
      return {
        detail:'같은 질문이 또 나왔어요. 다르게 답해요.',
        outcome:actor+' ‘'+text+'’ 질문 칸에 다시 멈춰 다르게 답할 차례였다.'
      };
    case 'act':
      return {detail:text,outcome:actor+' ‘'+text+'’ 미션을 받았다.'};
    case 'drink':
      return {detail:text,outcome:actor+' ‘'+text+'’ 칸에 걸렸다.'};
    case 'start':
      return {detail:'출발 칸으로 돌아왔어요.',outcome:actor+' 출발점으로 돌아왔다.'};
    case 'goal':
      return {detail:'',outcome:actor+' 먼저 도착점에 들어와 이겼다.'};
    default:
      // 이동 칸을 따라간 끝이 또 이동 칸이면 더 움직이지 않고 멈춘다.
      return {detail:position+'번 칸에서 멈춰요.',outcome:actor+' 이동 칸에 멈췄다.'};
  }
}

/** 상대가 술 칸에 걸렸을 때 누가 마셨는지 적는다. covered가 true면 내가 대신 마신 경우다. */
export function describeDrink({name,subject,covered}) {
  if(covered) return {detail:'내가 '+name+' 대신 마셨어요.',outcome:'내가 '+name+' 대신 마셨다.'};
  return {detail:subject+' 마셨어요.',outcome:actorName(1,name)+' 직접 마셨다.'};
}
