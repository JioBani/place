// 별표로 감싸는 게임 지문에서 내부 별표는 전각으로 바꾸고 연속 줄바꿈은 공백 하나로 줄인다.
export function plainLine(text) {
  return text.replaceAll('*','＊').replace(/[\r\n\u2028\u2029]+/g,' ');
}

// 이름은 그대로 두고 조사만 반환한다. 한글 음절은 28개씩 묶이며 첫 음절에는 받침이 없다.
export function particle(name, pair) {
  const last = name.charCodeAt(name.length - 1);
  if (!(last >= 0xAC00 && last <= 0xD7A3)) return pair;
  const final = (last - 0xAC00) % 28 !== 0;
  switch (pair) {
    case '(와)과': return final ? '과' : '와';
    case '(이)가': return final ? '이' : '가';
    case '(은)는': return final ? '은' : '는';
    default: return pair;
  }
}
