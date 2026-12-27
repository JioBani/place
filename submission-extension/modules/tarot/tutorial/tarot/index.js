import {TarotReading} from '../../reading.js';

export default {
  title:'커플 타로',
  slides:[
    {
      image:'1.webp', keepSize:true, focus:[22, 1, 66, 23], title:'질문 적기',
      text:'상대를 확인하고 질문을 적은 뒤 ‘질문 보내기’를 누르면 제타 대화창에 질문이 전송됩니다. 상대의 답장이 끝나면 카드가 펼쳐집니다.',
      exampleImage:'chat-1.webp',
      example:TarotReading.questionText('하늘','다음 봄에도 함께할 수 있을까?')
    },
    {
      image:'2.webp', focus:[42, 53, 19, 27], title:'한 장씩 고르기',
      text:'상대를 생각하며 카드 한 장을 골라 보세요. 상대는 자동으로 한 장을 고릅니다.'
    },
    {
      image:'3.webp', focus:[44, 56, 34, 25], title:'두 사람 사이의 카드',
      text:'두 사람이 고른 카드 사이에서 관계 카드가 정해집니다. 궁금한 카드부터 뒤집어 보세요.'
    },
    {
      image:'4.webp', focus:[23, 21, 54, 35], title:'카드로 이어 가는 대화',
      text:'세 번째 카드를 뒤집으면 세 장의 이름과 방향이 제타 대화창에 자동으로 전송됩니다. 상대에게 ‘어느 카드가 제일 우리 같아?’라고 물어보세요.',
      exampleImage:'chat-4.webp',
      example:TarotReading.resultText('하늘',[{name:'세계',side:'역'},{name:'절제',side:'정'},{name:'교황',side:'정'}])
    }
  ]
};
