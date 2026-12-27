# 커플 타로 자산 출처

## 카드 앞면

[Wikimedia Commons의 Roses & Lilies 컬렉션](https://commons.wikimedia.org/wiki/Category:Rider-Waite_tarot_deck_(Roses_%26_Lilies))에서 메이저 아르카나 0번부터 21번까지 사용했다. Pamela Colman Smith가 그린 1909년 Waite–Smith 덱을 Saskia Jansen이 소장본에서 스캔했다. JPEG 원본은 파일명만 `00.jpg`부터 `21.jpg`까지로 바꿨다. 역방향 회전과 모서리 처리는 화면에 표시할 때 적용한다.

[카드별 출처 기록](assets/1909/sources.json)에 각 파일의 원출처, Commons 설명 페이지와 확인한 판의 고정 링크, 원본 URL, 크기, SHA-256을 수록했다. 22개 파일의 Commons 표기는 모두 `PD-old-70-expired`와 `CC-PD-Mark`다. 이 퍼블릭 도메인 표기는 카드 앞면에 관한 것이다.

## 카드 효과음

Kenney Vleugels의 [Casino Audio 1.1](https://kenney.nl/assets/casino-audio)을 사용했다. [공식 배포본의 라이선스](assets/audio/Kenney-Casino-Audio-1.1-License.txt)는 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)이다.

실제 작업 원본은 [rowink의 고정 버전 미러](https://github.com/rowink/CC0-Sounds-Web/tree/d1ec58d4340219a8c0f6b1e3b10a6738ff57478f/public/sounds/kenney_casinoaudio)에서 받았다. 아래 네 파일은 가공 전 공식 ZIP의 해당 항목과 바이트 단위로 일치했다.

| 장면 | 미러 원본 | 공식 ZIP 내 파일 | 게임에서 재생하는 파일 |
| --- | --- | --- | --- |
| 덱 섞기 | cardShuffle.ogg | Audio/card-shuffle.ogg | shuffle.ogg |
| 나·관계 카드 놓기 | cardSlide4.ogg | Audio/card-slide-4.ogg | brush1.ogg |
| 상대 카드 놓기 | cardSlide5.ogg | Audio/card-slide-5.ogg | brush2.ogg |
| 카드 첫 공개 | cardShove3.ogg | Audio/card-shove-3.ogg | flip2.ogg |

[음원별 출처 기록](assets/audio/sources.json)에 원본 링크와 사용 구간, 페이드, 음량 조정, 인코딩 내역을 담았다. `sourceSha256`은 미러 원본, `sha256`은 가공한 게임 파일의 해시다. `officialVerification`에는 공식 ZIP과 내부 음원, 라이선스의 해시가 있다.

## 게임 화면과 도움말

- 이 프로젝트에서 제작한 `assets/table-cloth.png`는 탁자 천, `fan-back.png`는 카드 뒷면, `rays.png`와 `solar.png`는 부채꼴 덱의 광선과 태양 장식에 사용한다.
- [SVG 장식](assets/art/) 중 `slot-embroidery.svg`는 빈자리의 금사 테두리다. `slot-sun.svg`, `slot-moon.svg`, `slot-star.svg`는 각각 나·상대·관계를 나타낸다. `reveal-halo.svg`는 카드를 확대할 때 배경에 표시하는 광륜이다. 다섯 문양은 이 게임을 위해 그렸다.
- [도움말](tutorial/tarot/index.js)의 `1.webp`부터 `4.webp`까지는 가상 상대 ‘하늘’과 진행한 모의 게임 화면이다. 강조 테두리는 셸에서 그린다.
- `chat-1.webp`와 `chat-4.webp`는 [제타](https://zeta-ai.io/) 화면에서 말풍선 부분만 추출해 기존 대화와 프로필을 제외하고, 이 게임의 질문과 결과 예문을 넣은 편집본이다. 제타 UI의 권리는 해당 권리자에게 있다. 카드나 효과음의 라이선스는 제타 UI에 적용되지 않는다.
