// node tests/extension_particles.mjs — 제출판의 이름 조사와 도움말 문구를 오프라인에서 확인한다.
import assert from 'node:assert/strict';
import {particle} from '../submission-extension/modules/shared.js';
import {describeLanding, resultText} from '../submission-extension/modules/board/marble/result.js';
import marble from '../submission-extension/modules/board/tutorial/marble/index.js';
import hockey from '../submission-extension/modules/arcade/tutorial/hockey/index.js';
import mole from '../submission-extension/modules/arcade/tutorial/mole/index.js';

const pairs = ['(와)과', '(이)가', '(은)는'];
for (const [name, expected] of [
  ['하늘', ['과','이','은']],
  ['단비', ['와','가','는']],
  ['서다현', ['과','이','은']],
  ['이하준', ['과','이','은']],
  ['Alex, 단비', ['와','가','는']],
  ['단비, 하늘', ['과','이','은']],
  ['힣', ['과','이','은']],
  ...['하늘, Alex','유리2','단비🌙','玲','하늘!','ㄱ',''].map(name => [name,pairs])
]) {
  assert.deepEqual(pairs.map(pair => particle(name,pair)), expected, name);
}

const landing = name => resultText(describeLanding({
  player:1, name, space:{type:'ask',text:'상대 이상형 맞혀 보기'}
}).outcome);
assert.equal(landing('하늘'), '*하늘이 ‘상대 이상형 맞혀 보기’ 질문 칸에 멈췄다.*');
assert.equal(landing('Alex'), '*Alex(이)가 ‘상대 이상형 맞혀 보기’ 질문 칸에 멈췄다.*');
assert.equal(landing('단비'), marble.slides[3].example);
assert.equal(hockey.slides[3].example, '*하늘이 에어하키에서 3대 1로 이겼다.*');
assert.equal(mole.slides[3].example, '*두더지 잡기 대결에서 내가 200점, 하늘이 160점을 얻어 내가 이겼다.*');
console.log('PASS particles, marble results, tutorial examples');
