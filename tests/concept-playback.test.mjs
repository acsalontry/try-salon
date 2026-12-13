import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const script=html.match(/<script id="try-concept-playback">([\s\S]*?)<\/script>/)[1];
function target(values={}){const events={};return Object.assign({addEventListener(n,f){(events[n]??=[]).push(f)},emit(n){for(const f of events[n]||[])f()}},values)}
function setup(blocked=false){
 let calls=0,loads=0,intersect;
 const button=target({hidden:false});
 const video=target({paused:true,error:null,setAttribute(){},load(){loads++;this.error=null},play(){calls++;if(blocked)return Promise.reject(new Error('blocked'));this.paused=false;this.emit('playing');return Promise.resolve()}});
 const box={querySelector(s){return s==='video'?video:button}};
 const document=target({hidden:false,querySelector(s){assert.equal(s,'.try-concept__video');return box}});
 const window=target({IntersectionObserver:class{constructor(f){intersect=f}observe(el){assert.equal(el,box)}}});
 vm.runInNewContext(script,{document,window});
 return {button,video,document,window,show(){intersect([{isIntersecting:true}])},allow(){blocked=false},get calls(){return calls},get loads(){return loads}};
}
const settle=async()=>{await Promise.resolve();await Promise.resolve()};
test('starts muted inline playback when the CONCEPT video becomes visible',async()=>{const s=setup();assert.equal(s.calls,0);s.show();await settle();assert.equal(s.calls,1);assert.equal(s.video.muted,true);assert.equal(s.video.defaultMuted,true);assert.equal(s.video.playsInline,true);assert.equal(s.button.hidden,true)});
test('blocked autoplay offers a direct tap retry',async()=>{const s=setup(true);s.show();await settle();assert.equal(s.button.hidden,false);s.allow();s.button.emit('click');assert.equal(s.calls,2);await settle();assert.equal(s.button.hidden,true)});
test('a failed load can be retried and return from background resumes playback',async()=>{const s=setup();s.show();await settle();s.video.paused=true;s.video.error={code:2};s.video.emit('error');assert.equal(s.button.hidden,false);s.button.emit('click');assert.equal(s.loads,1);s.video.paused=true;s.document.hidden=true;s.document.emit('visibilitychange');assert.equal(s.calls,2);s.document.hidden=false;s.document.emit('visibilitychange');assert.equal(s.calls,3)});
test('only CONCEPT markup and its scoped playback helpers changed',()=>{
 const clean=html.replace(/<div class="try-concept__video">[\s\S]*?<\/div>\n    <style id="try-concept-playback-style">[\s\S]*?<\/script>/,'[CONCEPT]');
 assert.equal(createHash('sha256').update(clean).digest('hex'),'86683848b0831af1ae1b69beb6fb00b5b25b4cae8b6e9433095fdd167f963a1f');
});
test('CONCEPT has a real JPEG poster and an AVC baseline level 3.1 faststart movie',()=>{
 const data=readFileSync(new URL('../videos/concept-compatible-v3.mp4',import.meta.url));
 const config=data.indexOf(Buffer.from('avcC'));assert(config>0);assert.equal(data[config+5],66);assert.equal(data[config+7],31);
 assert(data.indexOf(Buffer.from('moov'))<data.indexOf(Buffer.from('mdat')));
 const poster=readFileSync(new URL('../images/video-posters/concept-v3.jpg',import.meta.url));assert.equal(poster.readUInt16BE(0),0xffd8);
});
