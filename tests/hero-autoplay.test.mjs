import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import test from 'node:test';
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const script = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]).find(s => s.includes("var hero = document.getElementById('main_visual')"));
function target(values = {}) {
  const handlers = new Map();
  return Object.assign({addEventListener(name, fn) { if (!handlers.has(name)) handlers.set(name, []); handlers.get(name).push(fn); }, emit(name) { for (const fn of handlers.get(name) || []) fn(); }}, values);
}
function setup({ blocked = false, hidden = false, playing = false } = {}) {
  const classes = new Set();
  const button = target({hidden:true});
  const message = {textContent:''};
  let deny = blocked, calls = 0, loads = 0;
  const video = target({paused:!playing,readyState:playing?4:0,networkState:1,error:null,muted:false,defaultMuted:false,playsInline:false,attrs:{},
    setAttribute(k,v){this.attrs[k]=v;}, load(){loads++;this.error=null;this.networkState=1;},
    play(){calls++; if(deny) return Promise.reject(Object.assign(new Error('blocked'),{name:'NotAllowedError'}));this.paused=false;this.readyState=4;this.emit('playing');return Promise.resolve();}
  });
  const hero = {querySelector(s){return s==='.try-hero-video'?video:s==='.try-hero-play'?button:message;},classList:{add(x){classes.add(x)},remove(x){classes.delete(x)}}};
  const document = target({hidden,getElementById(){return hero;}});
  const window = target();
  vm.runInNewContext(script,{document,window,HTMLMediaElement:{HAVE_CURRENT_DATA:2,NETWORK_NO_SOURCE:3},setTimeout(){}});
  return {video,button,message,document,window,classes,allow(){deny=false},get calls(){return calls},get loads(){return loads}};
}
const settle = async () => {await Promise.resolve();await Promise.resolve();};
test('requests muted inline autoplay immediately without a click', async()=>{const s=setup();await settle();assert.equal(s.calls,1);assert.equal(s.video.muted,true);assert.equal(s.video.defaultMuted,true);assert.equal(s.video.playsInline,true);assert.equal(s.button.hidden,true);assert(s.classes.has('try-hero-is-playing'));});
test('a blocked autoplay retains the photo and offers a synchronous user retry',async()=>{const s=setup({blocked:true});await settle();assert(!s.classes.has('try-hero-is-playing'));assert.equal(s.button.hidden,false);s.allow();s.button.emit('click');assert.equal(s.calls,2);await settle();assert(s.classes.has('try-hero-is-playing'));assert.equal(s.button.hidden,true);});
test('returning from a background tab resumes playback',async()=>{const s=setup({hidden:true});assert.equal(s.calls,0);s.document.hidden=false;s.document.emit('visibilitychange');await settle();assert.equal(s.calls,1);});
test('returning through the back-forward cache resumes paused video',async()=>{const s=setup();await settle();s.video.paused=true;s.video.emit('pause');s.window.emit('pageshow');await settle();assert.equal(s.calls,2);assert(s.classes.has('try-hero-is-playing'));});
test('a failed source retains the photo and reloads on manual retry',async()=>{const s=setup();await settle();s.video.paused=true;s.video.error={code:2};s.video.emit('error');assert.equal(s.button.hidden,false);assert(!s.classes.has('try-hero-is-playing'));s.button.emit('click');await settle();assert.equal(s.loads,1);assert(s.classes.has('try-hero-is-playing'));});
test('an already playing video is revealed without restarting',async()=>{const s=setup({playing:true});await settle();assert.equal(s.calls,0);assert(s.classes.has('try-hero-is-playing'));});
test('desktop and mobile reference one optimized video, with no screen-based source switch',()=>{const tag=html.match(/<video class="try-hero-video"[\s\S]*?<\/video>/)[0];assert.match(tag,/autoplay muted loop playsinline/);assert.match(tag,/preload="auto"/);assert.match(tag,/hero-shared-v2\.mp4/);assert.equal((tag.match(/<source/g)||[]).length,1);});
test('the shared movie stays lightweight and puts playback metadata before media data',()=>{
  const data=readFileSync(new URL('../videos/hero-shared-v2.mp4',import.meta.url));
  const boxes=[];
  for(let offset=0;offset+8<=data.length;){
    let size=data.readUInt32BE(offset);const type=data.toString('ascii',offset+4,offset+8);
    if(size===1) size=Number(data.readBigUInt64BE(offset+8));
    if(size===0) size=data.length-offset;
    assert(size>=8 && offset+size<=data.length);boxes.push({type,offset});offset+=size;
  }
  const moov=boxes.find(b=>b.type==='moov');const mdat=boxes.find(b=>b.type==='mdat');
  assert(moov && mdat && moov.offset<mdat.offset);assert(mdat.offset<64*1024);
  assert(data.length<2*1024*1024);
});
test('all inline videos use early metadata for mobile streaming',()=>{
  const sources=[...html.matchAll(/<(?:video|source)\b[^>]*\bsrc="(\/videos\/[^\"]+\.mp4)"/g)].map(m=>m[1]);
  assert.equal(sources.length,5);
  for(const src of sources){
    const data=readFileSync(new URL('..'+src,import.meta.url));const boxes=[];
    for(let offset=0;offset+8<=data.length;){
      let size=data.readUInt32BE(offset);const type=data.toString('ascii',offset+4,offset+8);
      if(size===1) size=Number(data.readBigUInt64BE(offset+8));
      if(size===0) size=data.length-offset;
      assert(size>=8 && offset+size<=data.length);boxes.push(type);offset+=size;
    }
    assert(boxes.indexOf('moov')<boxes.indexOf('mdat'),src);
    assert(data.length<3*1024*1024,src);
  }
});
