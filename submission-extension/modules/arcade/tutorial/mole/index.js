// 두더지 잡기 도움말. example은 mole/index.js의 resultText와 형식을 맞춘다.
export default {
  title: '두더지 잡기',
  slides: [
    {
      image: '1.webp',
      focus: [27, 80, 46, 18],
      title: '동전 넣기',
      text: '동전을 넣으면 대결 상대를 고르는 창이 열립니다.',
    },
    {
      image: '2.webp',
      focus: [50, 68, 24, 13],
      title: '한 사람씩 20초',
      text: '상대를 확인하고 ‘경기 시작’을 눌러 보세요. 내 차례가 끝나면 상대가 자동으로 플레이합니다.',
    },
    {
      image: '3.webp',
      focus: [58, 19, 22, 29],
      title: '한 마리에 10점',
      text: '올라온 두더지를 직접 눌러 보세요. 더 많이 잡으면 승리합니다.',
    },
    {
      image: '4.webp',
      focus: [23, 32, 54, 33],
      title: '대결 결과',
      text: '두 사람의 차례가 모두 끝나면 점수와 승패가 제타 대화창에 한 번 전송됩니다. 상대에게 한 판 더 하자고 제안해 보세요.',
      exampleImage: 'chat-4.webp',
      example: '*두더지 잡기 대결에서 내가 200점, 하늘이 160점을 얻어 내가 이겼다.*',
    },
  ],
};
