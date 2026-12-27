// 보드게임이 함께 지키는 규칙. 보낼 문장을 다듬는 plainLine은 모든 장소가 쓰는 ../shared.js에 있다.

/**
 * 제타가 직접 제공하는 프로필 사진 주소인지 확인한다.
 * 다른 서버의 그림을 불러오지 않으려는 검사이므로, 허용할 곳을 바꾸려면 여기만 고친다.
 */
export function isProfileImage(url) {
  return Boolean(url?.startsWith('https://image.zeta-ai.io/'));
}
