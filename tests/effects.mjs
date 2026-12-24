import assert from 'node:assert/strict';
import { B, active, click, close, drag, ev, logs, saved, shot, sleep, step, tab } from './harness.mjs';


const until=async(c,expr,want,ms=4000)=>{let got;const t0=Date.now();await c.bringToFront();do{got=await ev(c,`return ${expr}`).catch(e=>e.message);if(JSON.stringify(got)===JSON.stringify(want))return;await sleep(80)}while(Date.now()-t0<ms);assert.deepEqual(got,want)};
const put=(c,s)=>ev(c,`return (await fetch('/api/state',{method:'PUT',body:JSON.stringify(${JSON.stringify(s)})})).status`);
const el=(id,type,p={})=>({id,type,...p});
const css=(sel,prop)=>`getComputedStyle(document.querySelector('.stage ${sel}')).getPropertyValue('${prop}')`;
const feed=(c,load,temp)=>ev(c,`window.nzxt??={v1:{width:640,height:640,shape:'circle'}}; await new Promise(r=>setTimeout(r,window.__f?0:1200)); clearInterval(window.__f); window.__d={cpus:[{load:${load},temperature:${temp}}],gpus:[],ram:{},kraken:{}}; const go=()=>window.nzxt.v1.onMonitoringDataUpdate(window.__d); go(); window.__f=setInterval(go,1000)`);
try{
 const ed=await tab(B+'/'); await sleep(1200); const lcd=await tab(B+'/?kraken=1'); await sleep(800); await ed.bringToFront();
 const base={gpu:'auto',active:'p1',from:'test'};
 await step('blur, filters, glass on elements and background',async()=>{ await put(ed,{...base,presets:[{id:'p1',name:'FX',bg:{fill:{mode:'gradient',color:'#ff0000ff',color2:'#0000ffff'},brightness:.5,saturation:2,hue:30,blur:4},elements:[
   el('stripes','chart',{w:500,h:300}), el('t','text',{text:'BEHIND',w:560,h:120}), el('g','shape',{w:300,h:260,fill:{mode:'solid',color:'#ffffff22'},glass:14,radius:40}), el('f','text',{y:560,blur:3,brightness:1.5,saturation:.5,hue:90})]}]});
   await until(ed,css('[data-id=f] .fx','filter'),'blur(3px) brightness(1.5) saturate(0.5) hue-rotate(90deg)'); await until(lcd,css('.bg-media','filter'),'blur(4px) brightness(0.5) saturate(2) hue-rotate(30deg)');
   assert.equal(await ev(ed,`return ${css('[data-id=g] .glass','backdrop-filter')}`),'blur(14px)'); assert.equal(await ev(ed,`return ${css('[data-id=g] .glass','border-radius')}`),'40px'); assert.equal(await ev(ed,`return ${css('[data-id=t] .glass','display')}`),'none'); });
 await sleep(300); await shot(ed,'fx-glass');
 await step('reactions follow the CAM feed',async()=>{ const react=[{prop:'scale',sensor:'cpuLoad',min:0,max:100,from:1,to:2},{prop:'x',sensor:'cpuTemp',min:40,max:80,from:0,to:100},{prop:'opacity',sensor:'cpuLoad',min:0,max:100,from:0,to:1},{prop:'shadow',sensor:'cpuLoad',min:0,max:100,from:0,to:40}];
   await put(ed,{...base,presets:[{id:'p1',name:'R',elements:[el('r','shape',{react,shadowColor:'#00ff00ff'})]}]});
   for(const [load,temp,m] of [[.5,60,'matrix(1.5, 0, 0, 1.5, 50, 0)'],[1,99,'matrix(2, 0, 0, 2, 100, 0)']]) { await feed(lcd,load,temp); for(const c of [ed,lcd]){ await until(c,css('[data-id=r] .react','transform'),m); await until(c,`Number(${css('[data-id=r] .fx','opacity')})`,load);} }
   assert.match(await ev(ed,`return ${css('[data-id=r] .fx','filter')}`),/drop-shadow\(rgb\(0, 255, 0\) 0px 0px 20px\)/); await ev(lcd,`clearInterval(window.__f)`); });
 await step('entrance and loop animations run, entrance replays on preset switch',async()=>{ const els=['pulse','fade','spin','float'].map((loop,i)=>el('l'+loop,'text',{loop,enter:['fade','zoom','up','left'][i],loopTime:1,loopAmount:50,enterTime:.4,y:150+i*110}));
   await put(ed,{...base,presets:[{id:'p1',name:'A',elements:els},{id:'p2',name:'B',elements:[]}]}); await sleep(700);
   const names=`document.getAnimations().map(a=>a.animationName).filter(n=>/^(loop|enter)-/.test(n)).sort()`; await until(ed,names,['loop-fade','loop-float','loop-pulse','loop-spin',...['fade','left','up','zoom'].map(x=>'enter-'+x)].sort());
   await ed.bringToFront(); const seen=await ev(ed,`const s=new Set();for(let i=0;i<20;i++){s.add(${css('[data-id=lfade] .fx','opacity')});await new Promise(r=>setTimeout(r,50))}return [...s].map(Number)`); assert.ok(Math.min(...seen)<.65&&Math.max(...seen)>.85,'fade range '+seen);
   await ed.bringToFront(); await click(ed,'.left li button','B'); await sleep(200); await click(ed,'.left li button','A'); await sleep(120); assert.ok(await ev(ed,`return document.getAnimations().some(a=>/^enter-/.test(a.animationName)&&a.playState==='running')`)); });
 await step('own CSS applies, cannot leave its element, broken CSS is refused',async()=>{ await put(ed,{...base,presets:[{id:'p1',name:'C',css:'.el text { letter-spacing: 7px; } body { background: red; } header { display: none; }',elements:[
     el('a','text',{css:'mix-blend-mode: screen; & text { font-style: italic; }'}), el('b','text',{y:450,css:'} } header { display:none } .x { a {'}), el('c','text',{y:550,css:':root, .editor:has(&), body { outline: 9px solid red }'})]}]});
   for(const c of [ed,lcd]){ await until(c,css('[data-id=a]','mix-blend-mode'),'screen'); await until(c,css('[data-id=a] text','font-style'),'italic'); await until(c,css('[data-id=b] text','letter-spacing'),'7px'); assert.equal(await ev(c,`return ${css('[data-id=b] text','font-style')}`),'normal'); }
   assert.notEqual(await ev(ed,`return getComputedStyle(document.querySelector('header')).display`),'none'); assert.notEqual(await ev(ed,`return getComputedStyle(document.body).backgroundColor`),'rgb(255, 0, 0)'); assert.equal(await ev(ed,`return getComputedStyle(document.body).outlineStyle`),'none');
   await click(ed,'.left li button','Text'); assert.match(await ev(ed,`const ps=[];for(const b of [...document.querySelectorAll('.left ul:last-of-type li button:first-child')]){b.click();ps.push(document.querySelector('.problem')?.textContent??'')}return ps.join('|')`),/not used/); });
 await step('imported CSS stays off (and loads nothing) until allowed',async()=>{ const hits=c=>ev(c,`return performance.getEntriesByType('resource').filter(r=>r.name.includes('tracker')).length`);
   await ev(ed,`const i=document.querySelector('header input[type=file]'),d=new DataTransfer();d.items.add(new File([JSON.stringify({name:'Evil',cssBlocked:false,css:'.el{background:url(/tracker-p.png)}',elements:[{type:'text',css:'background:url(/tracker-e.png);font-style:italic'}]})],'e.json'));i.files=d.files;i.dispatchEvent(new Event('change'))`);
   await until(lcd,`document.querySelectorAll('.el').length`,1); await sleep(900); for(const c of [ed,lcd]) { assert.equal(await hits(c),0); assert.equal(await ev(c,`return ${css('.el','font-style')}`),'normal'); }
   assert.equal(active(saved()).cssBlocked,true); await shot(ed,'fx-blocked'); await click(ed,'.left button','Duplicate preset'); await sleep(400); assert.equal(active(saved()).cssBlocked,true);
   await click(ed,'.notice button','Allow this CSS'); await until(lcd,css('.el','font-style'),'italic'); await until(ed,css('.el','font-style'),'italic'); await sleep(300); assert.ok(await hits(ed)>0,'control: allowed CSS does load'); assert.equal(await ev(ed,`return document.querySelectorAll('.notice').length`),0); });
 await step('editor controls: add a reaction, type CSS',async()=>{ await click(ed,'.left button','New preset'); await click(ed,'#add-menu section button','Text'); await click(ed,'.right button','Add reaction'); await sleep(300); assert.equal(active(saved()).elements[0].react[0].sensor,'audioBass');
   await ev(ed,`for(const d of document.querySelectorAll('.right details'))d.open=true; const s=[...document.querySelectorAll('.right label')].find(l=>l.textContent.startsWith('Change')).querySelector('select'); s.value='rot'; s.dispatchEvent(new Event('change')); const t=document.querySelector('textarea'); t.value='font-style: oblique'; t.dispatchEvent(new Event('change'))`); await sleep(400);
   const e=active(saved()).elements[0]; assert.deepEqual([e.react[0].prop,e.react[0].to,e.css],['rot',90,'font-style: oblique']);
   await ev(ed,`const t=document.querySelector('textarea'); t.focus()`); await ed.keyboard.press('Delete'); await sleep(300); assert.equal(active(saved()).elements.length,1,'Delete inside the CSS box must not delete the element'); await ev(ed,`document.querySelector('.right').scrollTop=520`); await shot(ed,'fx-inspector'); });
 await step('CSS reloads while typing, broken CSS keeps the last version',async()=>{ await ev(ed,`for(const d of document.querySelectorAll('.right details'))d.open=true; const t=document.querySelector('textarea'); t.value=''; t.focus()`);
   const shown=()=>ev(ed,`return getComputedStyle(document.querySelector('.stage .el')).fontStyle`);
   await ed.keyboard.type('font-style: italic;'); await sleep(300); assert.equal(await shown(),'italic'); assert.equal(await ev(ed,`return document.activeElement.tagName`),'TEXTAREA');
   await ed.keyboard.type(' }} x'); await sleep(300); assert.equal(await shown(),'italic'); assert.match(await ev(ed,`return document.querySelector('.problem').textContent`),/not used/); });
 await step('frosted glass is a switch that reveals its settings',async()=>{ const pick=async type=>{ await click(ed,'#add-menu section button',type); await sleep(300); };
   const labels=()=>ev(ed,`return [...document.querySelectorAll('.right label')].map(l=>l.textContent).filter(t=>t.startsWith('Glass'))`), flip=async()=>{ await ev(ed,`document.querySelector('#switch-glass').click()`); await sleep(400); return active(saved()).elements.at(-1); };
   await click(ed,'.left button','New preset'); await pick('Text'); assert.deepEqual(await labels(),[]); assert.equal((await flip()).glass,14); assert.deepEqual(await labels(),['Glass blur','Glass corners','Glass tint']);
   assert.equal(await ev(ed,`return ${css('.glass','background-color')}`),'rgba(255, 255, 255, 0.15)'); await shot(ed,'fx-switch'); assert.equal((await flip()).glass,0); assert.deepEqual(await labels(),[]);
   await pick('Shape'); const e=await flip(); assert.deepEqual([e.glass,e.fill.color],[14,'#1f2a3055']); assert.deepEqual(await labels(),['Glass blur']);
   await click(ed,'header button','Undo (Ctrl+Z)'); await sleep(400); const u=active(saved()).elements.at(-1); assert.deepEqual([u.glass,u.fill.color],[0,'#1f2a30ff']); });
 await step('RGB: choosing it gives the border a width, colors can be removed, added and replaced',async()=>{ await click(ed,'.left button','New preset'); await click(ed,'#add-menu section button','Shape'); await sleep(200);
   const pick=(label,value)=>ev(ed,`const f=[...document.querySelectorAll('.right fieldset')].find(f=>f.querySelector('legend').textContent==='Border color'); const s=${label==='mode'?`f.querySelector('select')`:`[...f.querySelectorAll('label')].find(l=>l.textContent.startsWith('${label}')).querySelector('select')`}; s.value='${value}'; s.dispatchEvent(new Event('change',{bubbles:true}))`);
   const got=async()=>{ await sleep(300); return active(saved()).elements[0]; };
   await pick('mode','rgb'); let e=await got(); assert.deepEqual([e.borderW,e.borderFill.mode,e.borderFill.colors.length],[6,'rgb',8]); await shot(ed,'fx-rgb');
   await click(ed,'.palette button','Remove color 1'); e=await got(); assert.deepEqual([e.borderFill.colors.length,e.borderFill.colors[0]],[7,'#ff8000ff']);
   await click(ed,'.palette button','Add a color'); e=await got(); assert.equal(e.borderFill.colors.length,8);
   await pick('Palette','Police'); e=await got(); assert.deepEqual(e.borderFill.colors,['#ff0022ff','#0044ffff']);
   await pick('Effect','breathe'); assert.equal((await got()).borderFill.effect,'breathe'); assert.match(await ev(ed,`return document.querySelector('.rgb-bar').style.animation`),/fill-t/); });
 console.log('console errors:',logs);
} finally { await close(); }
