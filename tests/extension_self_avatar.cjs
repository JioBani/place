// Run with node tests/extension_self_avatar.cjs. No browser or network.
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const vm = require('node:vm');

let receive;
let rows = [];
const runtime = {
  id: 'local-test',
  sendMessage(message) { assert.equal(message.type, 'identify'); return 'document'; },
  onMessage: {addListener(fn) { receive = fn; }}
};
const document = {
  addEventListener() {},
  querySelectorAll(selector) {
    if (selector==='#zeta [role=log] button > img.size-8')
      return rows.flatMap(item=>item.querySelectorAll('button > img.size-8'));
    assert.equal(selector, '#zeta [role=log]');
    return [{querySelectorAll: () => rows}];
  }
};
vm.runInNewContext(readFileSync(join(__dirname,'../submission-extension/content.js'),'utf8'), {
  URL, document, chrome:{runtime}, location:{origin:'https://frame.pingpong.ai'},
  window:{addEventListener() {}}, top:{}, parent:{postMessage() {}},
  MutationObserver:class { observe() {} }, requestAnimationFrame() {}
});

function read(action='selfAvatar') {
  let result;
  receive({type:'chat',action},{id:runtime.id},response => { result=response.value; });
  return result;
}
function row(y,src,visible=true,alt='Guest',self=false) {
  return {
    closest:()=>null, getBoundingClientRect:()=>({top:y}),
    querySelectorAll(selector) {
      assert.equal(selector,'button > img.size-8');
      return src ? [{src,alt,closest:selector=>self && selector==='.ml-auto' ? {} : null,checkVisibility:()=>visible,
        getBoundingClientRect:()=>({top:y})}] : [];
    }
  };
}
const cdn='https://image.zeta-ai.io/';
const own=cdn+'user-plot-chat-profile-image/test/';
rows=[row(1,cdn+'profile-image/plot/character/1.png'),
      row(2,cdn+'user-chat-profile-image/default.png'),
      row(3,'https://invalid.example/user-plot-chat-profile-image/test/1.png'),
      row(4,own+'hidden.png',false)];
assert.equal(read(),null);
rows.push(row(6,own+'new.png?w=32&q=75&f=webp'),row(5,own+'old.png'));
assert.equal(read(),own+'new.png?w=256&q=75&f=webp');
assert.equal(read('characters').length,1);
assert.equal(read('characters')[0].id,'character');
rows.push(...Array.from({length:16},(_,i)=>row(7+i)));
assert.equal(read(),own+'new.png?w=256&q=75&f=webp');
assert.equal(read('characters').length,0);
rows=[row(1,own+'other.png?w=640')];
assert.equal(read(),own+'other.png?w=640');
const shared=cdn+'profile-image/123/';
rows=[row(1,shared+'one.png',true,'A'),row(2,shared+'two.jpeg',true,'B'),
      row(3,shared+'happy.png?w=32',true,'A'),row(4,shared+'mine.png?w=32',true,'A',true),
      row(5,cdn+'user-chat-profile-image/default-profile-light.png'),
      row(6,shared+'intro.png',true,''),row(7,shared+'hidden.png',false,'A',true)];
assert.equal(read(),shared+'mine.png?w=256');
const people=read('characters');
assert.equal(people.length,2);
assert.equal(people[0].count,2);
assert.equal(people[0].avatar,shared+'happy.png?w=256');
assert.equal(people[0].selected,true);
assert.equal(people[1].name,'B');
rows=[];
assert.equal(read(),null);
console.log('PASS current chat self avatar, fallback, ordering and separate character list');
