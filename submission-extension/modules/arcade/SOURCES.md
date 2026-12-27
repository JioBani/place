# 게임센터 자산과 이용 조건

## 그림과 도움말

| 구분 | 제작 방식 |
| --- | --- |
| 공통 | `assets/room.png`는 프로젝트의 게임센터 전경 일러스트입니다. 조이스틱 프로필과 인물 선택 아이콘은 프로젝트에서 그린 SVG입니다. |
| 인형뽑기 | 기기와 집게 부품은 직접 그린 SVG입니다. `claw/assets/plush.png`는 OpenAI 이미지 생성 도구로 제작한 봉제인형 6종을 배경에서 분리해 512픽셀 정사각형 6칸에 배치했습니다. |
| 에어하키 | 테이블과 손잡이, 퍽을 SVG와 CSS로 제작했습니다. |
| 두더지 잡기 | 기판과 두더지, 망치를 SVG로 그렸습니다. 구멍과 망치 줄, 타격 효과는 코드로 표시합니다. |
| 펀치머신 | 기기와 글러브를 SVG로 그렸습니다. `punch/bag.webp`는 직접 모델링한 샌드백을 각도별로 렌더링한 30장입니다. `punch/finish.webp`는 절차적으로 만든 표면 무늬입니다. |
| 과녁 사격 | `shoot/cabinet.png`와 `shoot/prizes.png`는 OpenAI 이미지 생성 도구로 만든 기기 배경과 경품입니다. 부스와 총, 거치대, 과녁은 직접 그린 SVG입니다. |

각 게임의 `tutorial` 이미지 4장은 게임 화면을 촬영한 WebP입니다. `chat-*.webp`는 제타 대화창 캡처에서 말풍선 모양만 남기고 게임별 예문을 넣은 이미지입니다. 원래 대화와 사용자 프로필은 포함하지 않았습니다.

제타의 말풍선 디자인 등 화면 요소에 대해 별도의 재배포 허가를 받았다는 증빙은 확인하지 못했습니다. 아래의 CC0와 MIT 이용 조건은 각각 해당 녹음과 물리 엔진에만 적용됩니다.

기기 구조와 작동 방식을 참고한 자료입니다. 외부 사진과 영상은 배포 파일에 넣지 않았습니다.

- 인형뽑기 [신촌 오락실 현장](https://www.gamemeca.com/view.php?gid=1775071) · [경품 기기 구조](https://www.smartind.com/crane-kiosk/pid48/the-winners-nest/) · [유리 기기 설치 사례](https://www.jisun-arcade.com/products/full-transparent-claw-machine)
- 에어하키 [Dynamo Pro Style](https://gameexchange.biz/dynamo-pro-style-8-air-hockey/) · [경기 영상 설명](https://www.youtube.com/watch?v=sQIGwqnxhQE) · [USAA 경기 규칙](https://goldstandardairhockey.com/usaa-official-rules-of-air-hockey/)
- 두더지 잡기 [Bob’s Space Racers 기기 매뉴얼](https://www.betson.com/wp-content/uploads/wpallimport/files/redemption-service-manuals/whac-a-mole-se-bobs-space-racers-games.pdf) · [Tolefun Carnival Games 플레이 영상](https://www.youtube.com/watch?v=E4jY5BDXtH8)에서 가까운 구멍과 먼 구멍을 오가는 망치 동작을 관찰했습니다.
- 펀치머신은 [실물 제품 사진](https://www.mancaveempire.com/products/kalkomat-boxer-dynamic-boxing-arcade-machine)과 [Kalkomat Boxer 5 기술 자료](https://www.kalkomat.com/wp-content/uploads/2023/08/5ede01e9d39ae_Kalkomat_Manual_BOXER5_rev1_2.pdf)를 참고해 기둥과 샌드백, 투입구, 발판을 배치했습니다.
  - [ComboBoxer 매뉴얼](https://cdn02.plentyone.com/jpqm6015vd5h/frontend/kmshandel/Handbuecher/ArcadeGames/Kalkomat/Kalkomat_Manual_Comboboxer_rev3.02-2.pdf)의 센서와 스프링 설명을 참고해 샌드백이 접히고 내려오는 동작을 구현했습니다. [Boxer 5 조작 안내](https://manualzz.com/doc/58606328/kalkomat-boxer-5-manual)의 중앙 타격 절차를 게임에서는 움직이는 글러브가 노란 표시에 닿을 때 치는 방식으로 바꿨습니다. 점수는 게임 자체 기준으로 계산합니다.
  - [프로복서의 펀치 기계 시연](https://www.youtube.com/watch?v=9UQc29EXbN8)과 [콤콤오락실 펀치기계](https://www.youtube.com/watch?v=1YrBBx1Ye5w)는 영상의 미리보기 이미지만 참고했습니다.
- 과녁 사격 [강남 오락실 현장](https://www.gamemeca.com/view.php?gid=1664752) · [Sega Amusements 설치 사례](https://segaarcade.com/news/shoot-it-win-it-is-right-on-target)

## 녹음 효과음

아래 파일은 Freesound의 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) 녹음에서 사용 구간을 잘라 음량과 끝부분을 다듬은 Ogg 파일입니다. 구간은 원본 기준 초 단위입니다.

| 파일 | 녹음자 및 원본 번호 | 사용 구간 |
| --- | --- | --- |
| `assets/coin.ogg` | [kumorikyou 607293](https://datasets-server.huggingface.co/rows?dataset=0x3/freesound-laion-640k&config=default&split=train&offset=718&length=1) | 0–0.560 |
| `assets/audio/button.ogg` | [DeWildAshDev 858919](https://freesound.org/people/DeWildAshDev/sounds/858919/) | 0.008–0.163 |
| `assets/audio/land.ogg` | [KoimeMatsuchiya 872227](https://freesound.org/people/KoimeMatsuchiya/sounds/872227/) | 0.072–0.340 |
| `assets/audio/prize.ogg` | [stomachache 130524](https://freesound.org/people/stomachache/sounds/130524/) | 0–0.395 |
| `hockey/strike.ogg`, `hockey/strike2.ogg` | [krb21 118604](https://freesound.org/people/krb21/sounds/118604/) | 7.598–7.738, 4.590–4.730 |
| `hockey/rail.ogg`, `hockey/rail2.ogg` | [krb21 118604](https://freesound.org/people/krb21/sounds/118604/) | 8.031–8.185, 4.862–5.016 |
| `hockey/goal.ogg` | [krb21 118604](https://freesound.org/people/krb21/sounds/118604/) | 15.198–15.698 |
| `punch/impact.ogg` | [Félix Blume 178831](https://freesound.org/people/felix.blume/sounds/178831/) | 107.006–107.417 |
| `shoot/shot.ogg` | [cribbler 376498](https://freesound.org/people/cribbler/sounds/376498/) | 1.228–1.445 |
| `shoot/hit.ogg` | [nellylongarms 627525](https://freesound.org/people/nellylongarms/sounds/627525/) | 6.078–6.417 |

동전음의 출처와 CC0 표기는 공개 미러에 기록된 개별 녹음 정보를 기준으로 합니다. 에어하키 원본도 [공개 미러](https://datasets-server.huggingface.co/rows?dataset=0x3/freesound-laion-640k&config=default&split=train&offset=216108&length=1)에서 받았습니다.

## 물리 엔진

인형뽑기에 [Matter.js 0.20.0](https://registry.npmjs.org/matter-js/-/matter-js-0.20.0.tgz)을 사용했습니다. 공식 빌드에 로컬 CommonJS 바인딩과 기본 내보내기를 추가해 ES 모듈로 불러옵니다. Liam Brummitt와 기여자의 저작권 고지 및 MIT 라이선스 전문은 [claw/vendor/LICENSE](claw/vendor/LICENSE)에 있습니다.
