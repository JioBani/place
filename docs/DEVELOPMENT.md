# 개발 안내

## 폴더 구조

```text
submission-extension/
├── manifest.json       Chrome 확장 프로그램 설정
├── SOURCES.md          그림·소리·라이브러리의 출처와 이용 조건
├── content.js          제타 대화방에 버튼과 패널 표시
├── relay.js            현재 대화방과 확장 프로그램 사이의 메시지 전달
├── panel.html          장소 선택 화면
├── panel.css           패널 스타일
├── panel.js            장소 선택과 게임 실행
├── pause.js            게임 일시 정지와 재개
├── tutorial.js         도움말 표시
├── tutorial.css        도움말 스타일
├── assets/             장소 카드 그림
└── modules/
    ├── shared.js       전송 문구의 별표와 줄바꿈 처리
    ├── arcade/         게임센터
    ├── tarot/          커플 타로
    └── board/          보드게임
docs/                   개발 문서, README 그림
tests/                  자동 검사(Node.js, Python Playwright)
```

아래 경로는 `submission-extension/` 기준입니다.

## 게임에서 대화방까지

```text
게임 모듈      결과나 질문을 문장으로 만들어 ctx.send(text) 호출
    ↓
panel.js       장소별 전송 형식 확인
    ↓
content.js     제타 최상위 화면에서 현재 대화방의 문서 ID 지정
    ↓
relay.js       같은 탭의 지정된 채팅 문서로 요청 전달
    ↓
content.js     채팅 화면에서 입력창과 답변 상태 확인 후 전송
```

`content.js`는 최상위 화면과 채팅 프레임에서 각각 실행됩니다. 게임은 `panel.js`의 `createModuleContext`에서 장소에 제공하는 기능을 통해 대화방과 통신합니다.

## 전송 문구 수정

| 게임 | 문장을 만드는 파일 | 함수 | 도움말 ID |
| --- | --- | --- | --- |
| 인형뽑기 | `modules/arcade/claw/index.js` | `resultText` | `claw` |
| 에어하키 | `modules/arcade/hockey/index.js` | `resultText` | `hockey` |
| 두더지 잡기 | `modules/arcade/mole/index.js` | `resultText` | `mole` |
| 펀치머신 | `modules/arcade/punch/index.js` | `resultText` | `punch` |
| 과녁 사격 | `modules/arcade/shoot/index.js` | `resultText` | `shoot` |
| 두근두근 마블 | `modules/board/marble/result.js` | `describeLanding`, `describeDrink`의 `outcome`을 `resultText`로 감쌉니다. | `marble` |
| 병뚜껑 꼬리치기 | `modules/board/cap/index.js` | `resultText` | `cap` |
| 커플 질문 카드 | `modules/board/card/index.js` | `resultText` | `card` |
| 커플 타로 | `modules/tarot/reading.js` | 질문은 `questionText`, 결과는 `resultText` | `tarot` |

게임센터는 각 게임의 `sendResult`가 전송을 맡고, 보드게임은 `modules/board/delivery.js`가 전송과 재시도를 관리합니다.

게임센터와 보드게임의 `narration` 문장은 `*한 줄*` 형식으로 보냅니다. 공통 함수 `modules/shared.js`의 `plainLine`은 본문 속 별표를 전각 별표로, 연속된 줄바꿈을 공백 하나로 바꿉니다. 질문 카드는 줄바꿈마다 공백을 하나씩 남기므로 자체 처리합니다. 타로의 `text` 형식은 여러 줄을 허용합니다.

문구를 바꾸면 `modules/<장소>/tutorial/<도움말 ID>/`도 확인하세요. 게임센터와 보드게임은 `index.js`의 `example`을 직접 수정하고, 타로는 위 함수로 예문을 생성합니다. 세 장소 모두 `exampleImage`가 가리키는 `chat-*.webp` 속 문장을 새 예문과 맞춰야 합니다.

## 새 게임이나 장소 추가

| 대상 | 등록 | 화면과 동작 |
| --- | --- | --- |
| 게임센터 | `modules/arcade/machines.js`에 게임 ID와 이름, 진입 파일 `entry`, 이름표 위치 `label`, 클릭 영역 `shape`를 넣습니다. | `modules/arcade/assets/room.png`에 게임기를 그려 넣고 위치를 맞춥니다. 각 게임의 `<id>/index.js`에서 `mount(host, ctx)`를 내보냅니다. 이 함수에서 열린 Shadow DOM을 만들고 같은 폴더의 `style.css`를 `<link>` 하나로 연결합니다. 그림을 미리 불러와야 하면 `prepare(host)`도 내보냅니다. 뒤로 가기 버튼에는 `id="back"`을 지정합니다. |
| 보드게임 | `modules/board/index.js`의 `games`, `view.js`의 `data-game` 버튼, `delivery.js`의 `notices`에 같은 ID를 씁니다. | `games`에서 불러오는 파일에 `mount(host, ctx)`를 구현하고 결과를 `ctx.send`에 넘깁니다. |
| 새 장소 | `panel.js`의 `places`에 장소 정보와 `module`, `sendMode`, `card`를 등록하고 `assets/`에 카드 그림을 넣습니다. | `modules/<module>/index.js`에서 `mount(root, ctx)`를 내보냅니다. |

새 게임에는 `modules/<장소>/tutorial/<도움말 ID>/index.js`와 슬라이드 그림을 함께 추가합니다. 게임 화면에서 `ctx.tutorial(id, container)`로 도움말을 연결하고, 도움말을 열고 닫을 때 게임이 멈췄다가 이어지는지 확인하세요.

## 메시지 전송 시점

| 장소 | 게임 | 전송 시점 |
| --- | --- | --- |
| 게임센터 | 인형뽑기 | 성공 여부와 관계없이 집게가 돌아올 때마다 |
| 게임센터 | 에어하키 | 한쪽이 먼저 3점을 얻어 경기가 끝날 때 |
| 게임센터 | 두더지 잡기 | 두 사람의 도전이 모두 끝날 때 |
| 게임센터 | 펀치머신 | 한 번 치고 점수가 나올 때 |
| 게임센터 | 과녁 사격 | 다섯 발을 모두 쏜 뒤 |
| 운세 | 커플 타로 | **질문 보내기**를 누를 때와 세 번째 카드를 뒤집을 때 각각 한 번 |
| 보드게임 | 두근두근 마블 | 추가 이동과 선택까지 한 차례가 끝날 때마다 |
| 보드게임 | 병뚜껑 꼬리치기 | 꼬리가 끊어져 승패가 정해질 때 |
| 보드게임 | 커플 질문 카드 | 카드를 한 장 뒤집을 때마다 |

대화창에 작성 중인 글이 있거나 캐릭터가 답변하는 중에는 전송을 멈춥니다. 전송 여부를 확인하지 못해도 자동으로 다시 보내지 않습니다.

## 자동 검사

저장소 최상위 폴더에서 실행합니다. Python 검사에는 Playwright와 Chromium이 필요합니다. 모든 검사는 모의 대화방을 사용하며 제타에 메시지를 보내지 않습니다.

```bash
node tests/tutorial.mjs
node tests/extension_particles.mjs
node tests/extension_self_avatar.cjs
python tests/extension_smoke.py
python tests/extension_cards.py
python tests/extension_modal.py
python tests/extension_places.py
```
