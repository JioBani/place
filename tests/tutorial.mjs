// node tests/tutorial.mjs [--assets [tarot ...]] — no browser or network.
import assert from 'node:assert/strict';
import {stat} from 'node:fs/promises';

globalThis.window = new EventTarget();
let dialog;
const decoding = [];
globalThis.Image = class {
  naturalWidth = 800;
  naturalHeight = 600;
  decode() {
    return new Promise((resolve,reject)=>decoding.push({resolve,reject}));
  }
};
globalThis.document = Object.assign(new EventTarget(),{
  hidden:false,
  createElement: () => ({
    dataset:{},style:{},setAttribute(){},nodes:new Map(),
    querySelector(selector) {
      if (!this.nodes.has(selector)) this.nodes.set(selector,{
        style:{setProperty(){}},replaceWith:img=>{this.image=img;},
        getBoundingClientRect:()=>({width:370,height:323}),
        replaceChildren(child){this.child=child;}
      });
      return this.nodes.get(selector);
    },
    remove(){this.isConnected=false;},showModal(){this.open=true;},close(){this.open=false;}
  }),
  body:{append(node){dialog=node;}}
});
const groups = {arcade:['claw','hockey','punch','mole','shoot'],board:['board','cap','card'],tarot:['tarot']};
const selected = process.argv.slice(3);
for (const id of selected) assert.ok(Object.values(groups).flat().includes(id),id);
for (const folder of ['submission-extension']) {
  const base = new URL('../'+folder+'/',import.meta.url);
  const {gameContext} = await import(new URL('pause.js',base));
  const events = new EventTarget(), session = new AbortController(), game = new AbortController();
  let ad = false;
  const ctx = gameContext('arcade',session.signal,()=>ad,events);
  const changes = [];
  ctx.onCoverChange(value=>changes.push(value));
  const header = {append(button){button.parentNode=this;button.isConnected=true;}};
  const help = ctx.tutorial('claw',header,game.signal);
  assert.equal(ctx.tutorial('claw',header,game.signal),help);
  const click = () => help.onclick({stopPropagation(){}});
  click();
  const first = dialog;
  click();
  assert.equal(dialog,first);
  assert.equal(ctx.covered(),true);
  ad=true;
  events.dispatchEvent(new Event('change'));
  window.dispatchEvent(Object.assign(new Event('keydown'),{key:'Escape'}));
  assert.equal(first.open,false);
  assert.deepEqual(changes,[true]);
  document.hidden=true;
  document.dispatchEvent(new Event('visibilitychange'));
  ad=false;
  events.dispatchEvent(new Event('change'));
  assert.deepEqual(changes,[true]);
  document.hidden=false;
  document.dispatchEvent(new Event('visibilitychange'));
  events.dispatchEvent(new Event('change'));
  click();
  game.abort();
  assert.equal(dialog.open,false);
  assert.equal(help.isConnected,false);
  click();
  assert.equal(dialog.open,false);
  assert.deepEqual(changes,[true,false,true,false]);
  const second = ctx.tutorial('claw',header);
  const {default:claw} = await import(new URL('modules/arcade/tutorial/claw/index.js',base));
  const original = claw.slides;
  claw.slides = [1,2,3].map(n=>({
    title:'Step '+n,text:'Explain '+n,image:n+'.webp',
    ...(n>1 ? {example:'Line '+n,exampleImage:'chat-'+n+'.webp'} : {})
  }));
  second.onclick({stopPropagation(){}});
  await new Promise(resolve=>setImmediate(resolve));
  const find = selector=>dialog.querySelector(selector);
  assert.equal(dialog.style.opacity,'0');
  decoding.shift().resolve();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(dialog.style.opacity,'');
  const previous = dialog.image;
  Object.assign(find('section'),{scrollHeight:588,clientHeight:500});
  const next = find('#tutorial-next');
  const advance = next.onclick();
  next.onclick();
  assert.equal(decoding.length,2);
  assert.equal(dialog.image,previous);
  assert.equal(find('figure').hidden,false);
  assert.equal(find('h2').textContent,previous.alt);
  decoding.shift().resolve();
  await Promise.resolve();
  assert.equal(dialog.image,previous);
  decoding.shift().resolve();
  await advance;
  assert.notEqual(dialog.image,previous);
  assert.equal(find('h2').textContent,dialog.image.alt);
  assert.equal(find('aside div').child.alt,'Line 2');
  assert.equal(find('figure').style.maxWidth,370*(1-90/323)+'px');
  for (const overflow of [0,260]) {
    find('section').scrollHeight = 500+overflow;
    window.dispatchEvent(new Event('resize'));
    assert.equal(find('figure').style.maxWidth,'');
  }
  const failure = next.onclick();
  decoding.shift().reject(Error('image failed'));
  decoding.shift().reject(Error('example failed'));
  await failure;
  assert.equal(find('aside div').child,'Line 3');
  assert.equal(find('figure').hidden,true);
  assert.equal(find('[role=status]').hidden,false);
  const late = find('#tutorial-prev').onclick();
  find('#tutorial-close').onclick();
  decoding.shift().resolve();
  decoding.shift().resolve();
  await late;
  assert.equal(dialog.open,false);
  assert.equal(find('figure').hidden,true);
  assert.deepEqual(changes,[true,false,true,false,true,false]);
  session.abort();
  claw.slides = original;
  console.log(folder,'cover, duplicate, Escape, abort, decode, failure and close OK');
  if (!process.argv.includes('--assets')) continue;
  for (const [group,ids] of Object.entries(groups)) for (const id of ids) {
    if (selected.length && !selected.includes(id)) continue;
    const dir = new URL('modules/'+group+'/tutorial/'+id+'/',base);
    const {default:data} = await import(new URL('index.js',dir));
    assert.ok(data.title && data.slides.length>=2 && data.slides.some(s=>s.example),id);
    for (const [index,s] of data.slides.entries()) {
      assert.ok(s.title && s.text && /^[\w.-]+\.(webp|png|jpg)$/i.test(s.image),id);
      assert.ok((await stat(new URL(s.image,dir))).size>0);
      if (s.example || s.exampleImage) {
        assert.ok(s.example && s.exampleImage === 'chat-'+(index+1)+'.webp',id);
        assert.ok((await stat(new URL(s.exampleImage,dir))).size>0);
      }
      if (s.focus) {
        const [x,y,w,h] = s.focus;
        assert.ok(s.focus.every(Number.isFinite) && x>=0 && y>=0 && w>0 && h>0 && x+w<=100 && y+h<=100,id);
      }
    }
    console.log(folder,id,data.slides.length);
  }
}
