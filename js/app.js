import * as store from './store.js';
import { vapidPublicKey } from './push-config.js';
import { merge3, same } from './merge.js';
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad=n=>String(n).padStart(2,'0');
const ds=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const pd=s=>{const[y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d)};
const add=(s,n)=>{const d=pd(s);d.setDate(d.getDate()+n);return ds(d)};
const MIN='2026-12-01',MAX='2027-12-31';
const clamp=s=>s<MIN?MIN:s>MAX?MAX:s;
const isDate=s=>/^\d{4}-\d{2}-\d{2}$/.test(s||'');
const today=()=>ds(new Date());
const monday=s=>{const d=pd(s);d.setDate(d.getDate()-(d.getDay()+6)%7);return ds(d)};
const dow=s=>(pd(s).getDay()+6)%7;
const MN=['January','February','March','April','May','June','July','August','September','October','November','December'];
const WD=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const WD7=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
const COLORS=['#ff5a36','#2f55d4','#d93d78','#1f8a5b','#7a4fd0','#c98a00','#0e8fa3','#8c5a3c'];
const CLS=['#2f55d4','#d93d78','#1f8a5b','#b5652a','#7b4fe0','#0e7c93','#c2410c','#4d5b7c','#a1307a','#3f7d20','#9a6b00','#1d6fa5'];
const PRESETS=['Drink 8 glasses of water','Read 10 pages','Move 30 minutes','Sleep by 11pm','No phone first hour','Journal 3 lines','Stretch 10 minutes','Study 1 hour'];
const SUBJ=['Maths','English','Science','History','Geography','PE','Art','Music','Languages','Computing'];
const DURS=[15,30,45,60,90,120,180,240];
const H=48;
const uid=()=>Math.random().toString(36).slice(2,9);
const dim=(y,m)=>new Date(y,m+1,0).getDate();
const col=c=>/^#[0-9a-f]{6}$/i.test(c||'')?c:'#6b6f86';
const tm=s=>{if(!/^\d{1,2}:\d{2}$/.test(s||''))return null;const[h,m]=s.split(':').map(Number);return h*60+m};
const hm=n=>pad(Math.floor(n/60))+':'+pad(n%60);
const fT=n=>{const h=Math.floor(n/60)%24,m=n%60;return (h%12||12)+(m?':'+pad(m):'')+(h<12?'am':'pm')};
const fD=s=>{const d=pd(s);return WD[d.getDay()].slice(0,3)+' '+d.getDate()+' '+MN[d.getMonth()].slice(0,3)};
const daysTo=s=>Math.round((pd(s)-pd(today()))/864e5);
const rel=s=>{const n=daysTo(s);return n===0?'Today':n===1?'Tomorrow':n===-1?'Yesterday':fD(s)};
const durL=m=>m<60?m+' min':m%15?durTxt(m):m===60?'1 hr':(m/60)+' hrs';
const durTxt=m=>m<60?m+' min':Math.floor(m/60)+' hr'+(m%60?' '+(m%60)+' min':'');
const nowMin=()=>{const d=new Date();return d.getHours()*60+d.getMinutes()};
const snap=m=>Math.round(m/15)*15;

let me=null,mode='loading',ready=false,slow=false,pending=false,unsub=null,email='';
const docs={},dirty=new Set(),timers={},writing={};
let st={view:'day',day:clamp(today()),wk:null,ym:null,wm:'grid'};
let undoFn=null,toastT=null,refocus=null,drag=null,noClick=false,lastKey='',focus=null,lastSlot={},fDone=null,fRest=false,fAc=null,lastGradeCls='';
const openSteps=new Set();
let lcache=new Map(),scache=new Map();

const S=()=>docs.settings||{};
const HS=()=>{const v=+S().hs;return Number.isInteger(v)&&v>=4&&v<=12?v:7};
const HE=()=>{const v=+S().he;return Number.isInteger(v)&&v>=14&&v<=24?v:22};
const TT=()=>docs.tt||{};
const classes=()=>TT().classes||[];
const clsOf=id=>id?classes().find(c=>c.id===id):null;
const habits=()=>docs.habits?.list||[];
const goals=()=>docs.goals?.list||[];
const todos=()=>docs.todo?.list||[];
const cds=()=>docs.cd?.list||[];
const mk=s=>'m'+s.slice(0,7);
const wk=s=>'w'+monday(s);
const tasks=s=>docs[wk(s)]?.days?.[s]||[];
const clsColor=id=>{const c=clsOf(id);return c?col(c.color):'var(--c1)'};
const lsGet=k=>{try{return localStorage.getItem(k)}catch(e){return null}};
const lsSet=(k,v)=>{try{v==null?localStorage.removeItem(k):localStorage.setItem(k,v)}catch(e){}};
const ordinal=n=>n+((n%100>10&&n%100<14)?'th':(['th','st','nd','rd'][n%10]||'th'));
const fmtN=n=>Number.isInteger(+n)?String(+n):(+n).toFixed(1);

/* repeating plans: docs.rep.list = [{id,t,at,dur,cls,f:'d'|'w'|'m',days,n,from,until,sk:{date:1},dn:{date:1}}] */
const reps=()=>docs.rep?.list||[];
function repOn(r,s){
 if(!isDate(r.from)||s<r.from||(isDate(r.until)&&s>r.until)||r.sk?.[s])return false;
 if(r.hol&&holOn(s))return false;
 if(r.f==='d')return true;
 if(r.f==='m'){const want=+r.from.slice(8),d=pd(s);return +s.slice(8)===Math.min(want,dim(d.getFullYear(),d.getMonth()))}
 const days=Array.isArray(r.days)&&r.days.length?r.days:[dow(r.from)];
 if(!days.includes(dow(s)))return false;
 const n=+r.n||1;return n<2||Math.round((pd(monday(s))-pd(monday(r.from)))/6048e5)%n===0;
}
const occ=s=>reps().filter(r=>repOn(r,s));
const repDone=(r,s)=>!!r.dn?.[s];
const RP=[['','Doesn\'t repeat'],['d','Every day'],['wd','Every weekday (Mon–Fri)'],['w','Every week'],['2w','Every 2 weeks'],['m','Every month']];
const isWkdays=a=>Array.isArray(a)&&a.length===5&&[0,1,2,3,4].every(i=>a.includes(i));
const rpKey=r=>!r?'':r.f==='d'?'d':r.f==='m'?'m':(+r.n||1)>1?'2w':isWkdays(r.days)?'wd':'w';
function repSpec(rp,f,day){const days=[0,1,2,3,4,5,6].filter(k=>f['wd'+k]);return rp==='d'?{f:'d'}:rp==='m'?{f:'m'}:rp==='wd'?{f:'w',days:[0,1,2,3,4],n:1}:{f:'w',days:days.length?days:[dow(day)],n:rp==='2w'?2:1}}
function repTxt(r){if(r.f==='d')return 'every day';if(r.f==='m'){const n=+r.from.slice(8);return `every month on the ${ordinal(n)}${n>28?' (or the last day)':''}`}const n=+r.n||1;if(n<2&&isWkdays(r.days))return 'every weekday';const days=(Array.isArray(r.days)&&r.days.length?r.days:[dow(r.from)]).slice().sort((a,b)=>a-b);return `every ${n>1?'2 weeks':'week'} on ${days.map(i=>WD7[i]).join(', ')}`}
const wdChecks=sel=>WD7.map((d,i)=>`<label class="wdl"><input type="checkbox" name="wd${i}"${sel.includes(i)?' checked':''}><span>${d}</span></label>`).join('');
const TRP={d:'daily',w:'weekly','2w':'every 2 weeks',m:'monthly'};
function nextDue(s,rp,dm){if(rp==='d')return add(s,1);if(rp==='w')return add(s,7);if(rp==='2w')return add(s,14);if(rp==='m'){const d=pd(s),m=d.getMonth()+1,y=d.getFullYear()+Math.floor(m/12),mm=m%12;return ds(new Date(y,mm,Math.min(dm||d.getDate(),dim(y,mm))))}return ''}

/* mood: month doc md = {day: 1..5}, ml = {day: one line} */
const MOODS=[[1,'Awful','😫','#8a7fb5'],[2,'Bad','🙁','#4f8ad8'],[3,'Okay','😐','#d4ad2f'],[4,'Good','🙂','#4caf6e'],[5,'Great','😄','#ff7a45']];
const moodOf=s=>{const v=+(docs[mk(s)]?.md?.[+s.slice(8)]);return v>=1&&v<=5?v:0};

/* focus log: month doc f = [{d:day, m:minutes, c:classId}] */
const fOn=s=>(docs[mk(s)]?.f||[]).filter(e=>e&&e.d===+s.slice(8));
const fMin=s=>fOn(s).reduce((a,e)=>a+(+e.m||0),0);

/* saving. docs is what you see and srv is each section as the server last had it. A change is kept on this device
   (localStorage) until the server has it, and is merged with whatever your other device or the sheet saved meanwhile. */
const srv={},unsent=new Set(),sending=new Set(),TAB=uid();
let live=false,tries=0,tryT=null,saveErr='',saidErr=false;
const qKey=k=>`p27q:${me}:${k}:${TAB}`;
const STUCK=25e3; // a save can hang if the phone sleeps part-way. Sending it again is safe
const LOADING='Still loading your planner, one moment…';
function mutate(k,def,fn,re=true){
 if(!ready){toast(LOADING);return}
 const d=structuredClone(docs[k]??def);fn(d);docs[k]=d;dirty.add(k);tpm=null;
 clearTimeout(timers[k]);timers[k]=setTimeout(()=>flush(k),450);
 if(re)render();
 schedSoon();
}
function flush(k){
 clearTimeout(timers[k]);dirty.delete(k);
 if(mode==='db'&&me){keep(k);send(k)}
 else{try{localStorage.setItem('p27:'+k,JSON.stringify(docs[k]))}catch(e){}}
}
const flushAll=()=>{for(const k of [...dirty])flush(k)};
addEventListener('pagehide',flushAll);
function keep(k){unsent.add(k);lsSet(qKey(k),JSON.stringify({b:srv[k]??null,m:docs[k]}))}
async function send(k){
 if(sending.has(k)||!me)return;
 const who=me,base=srv[k],mine=docs[k],t0=Date.now();sending.add(k);
 try{
  const out=await Promise.race([store.commit(who,k,cur=>merge3(base,mine,cur)),new Promise((_,no)=>setTimeout(()=>no({code:'unavailable'}),STUCK))]);
  sending.delete(k);if(me!==who)return;
  tries=0;saveErr='';if(!(heard[k]>=t0))setTimeout(()=>{if(me===who&&!(heard[k]>=t0))refresh()},6e3);
  if(srv[k]===base)srv[k]=out;
  docs[k]=docs[k]===mine?out:merge3(mine,docs[k],out);
  if(dirty.has(k)){/* changed again: its own timer sends the rest */}
  else if(same(docs[k],srv[k])){unsent.delete(k);lsSet(qKey(k),null)}
  else{keep(k);send(k)}
  if(!same(out,mine)){tpm=null;safeRender()}
  if(!unsent.size)renderFoot();
 }catch(e){
  sending.delete(k);if(me!==who)return;
  saveErr=e?.code||'error';renderFoot();
  if(saveErr!=='unavailable'&&navigator.onLine&&!saidErr){saidErr=true;toast(saveErr==='permission-denied'?'Couldn\'t save: check the Firestore rules in the setup guide.':'Couldn\'t save that yet. It\'s kept on this device and will be sent again.')}
  clearTimeout(tryT);tryT=setTimeout(sendAll,Math.min(60e3,2e3*2**Math.min(5,tries++)));
 }
}
/* Firebase's library can lose its connection without noticing, for example while the phone is asleep, and then never hears
   about changes from your other device again. So open a fresh one when you come back to the app, when a save isn't reported
   back, every couple of minutes while the app is on screen, and every 10 seconds while it's still trying to open. */
const heard={};let fresh=Date.now(),hidAt=0;
function refresh(){if(!me||!navigator.onLine||document.hidden||dlg.open||Date.now()-fresh<5e3)return;fresh=Date.now();store.reconnect().catch(()=>{})}
setInterval(()=>{if(!ready||Date.now()-fresh>120e3)refresh()},10e3);
function sendAll(){clearTimeout(tryT);if(ready&&mode==='db')for(const k of [...unsent])send(k)}
addEventListener('online',()=>{tries=0;sendAll()});
/* a section arrived from the server, or from this device's saved copy of it */
function take(k,D){
 heard[k]=Date.now();
 const mine=dirty.has(k)||unsent.has(k)||sending.has(k),was=srv[k],v=mine?merge3(was,docs[k],D):D;
 if(D===undefined)delete srv[k];else srv[k]=D;
 if(v===undefined)delete docs[k];else docs[k]=v;
 if(unsent.has(k))keep(k);
}
/* changes this device made but never got to send, because it was offline or was closed too quickly */
function adopt(){
 const pre=`p27q:${me}:`,ks=[];try{for(let i=0;i<localStorage.length;i++){const x=localStorage.key(i);if(x.startsWith(pre))ks.push(x)}}catch(e){}
 for(const x of ks){const k=x.slice(pre.length).split(':')[0];let o=null;try{o=JSON.parse(lsGet(x))}catch(e){}
  if(KEY.test(k)&&o?.m&&typeof o.m==='object'){docs[k]=merge3(o.b??undefined,o.m,docs[k]);keep(k)}
  if(x!==qKey(k))lsSet(x,null)}
}
/* undo puts back only what the action changed, so newer changes from another device stay */
const blank=k=>k[0]==='w'?{days:{},top:[]}:k[0]==='m'?{c:{}}:k==='tt'||k==='settings'?{}:{list:[]};
function undoable(keys,msg,fn){
 if(!ready){toast(LOADING);return}
 const was={},now={};for(const k of keys)was[k]=docs[k];
 fn();for(const k of keys)now[k]=docs[k];
 toast(msg,()=>{for(const k of keys){docs[k]=merge3(now[k],was[k]??blank(k),docs[k])??blank(k);dirty.add(k);flush(k)}tpm=null;render()});
}
const withUndo=(k,msg,fn,def)=>undoable([k],msg,()=>mutate(k,def,fn));
/* the day lists have no ids, so find the exact item you tapped: another device may have changed the list since it was drawn */
let shown={};
const pick=(s,i)=>shown[wk(s)]?.days?.[s]?.[i]??tasks(s)[i];
function posOf(l,x,i=-1){
 if(!x||!l)return -1;if(l[i]&&same(l[i],x))return i;
 for(const f of [y=>same(y,x),y=>y.t===x.t&&(y.at||'')===(x.at||''),y=>x.sx?y.sx===x.sx:!!x.td&&y.td===x.td]){const j=l.findIndex(f);if(j>=0)return j}
 return -1;
}
const MOVED='That was just changed on another device, so here\'s the latest.';
function toast(msg,undo){
 const el=$('#toast'),box=dlg.open?dlg:document.body;if(el.parentElement!==box)box.append(el); // an open dialog covers the rest of the page
 $('#tmsg').textContent=msg;undoFn=undo||null;$('#tundo').hidden=!undo;$('#toast').hidden=false;
 clearTimeout(toastT);toastT=setTimeout(()=>{$('#toast').hidden=true;undoFn=null},6000);
}

/* habits */
const inM=(f,h,s)=>(docs[mk(s)]?.[f]?.[h]||[]).includes(+s.slice(8));
const isDone=(h,s)=>inM('c',h,s);
const isSkip=(h,s)=>inM('s',h,s);
const skipUsed=(h,s)=>{const m=monday(s);for(let i=0;i<7;i++){const d=add(m,i);if(d!==s&&isSkip(h,d))return true}return false};
function sinceOf(x){if(isDate(x.since))return x.since;if(scache.has(x.id))return scache.get(x.id);const t=clamp(today());let r=t;for(let d=MIN;d<=t;d=add(d,1))if(isDone(x.id,d)){r=d;break}scache.set(x.id,r);return r}
/* habit schedules: sch 'd' (every day), 'days' (days:[0..6], Monday=0) or 'wk' (per times a week); goal/unit for counted habits; rem = own reminder time */
const hDays=x=>x.sch==='days'&&Array.isArray(x.days)&&x.days.length?x.days:null;
const weekly=x=>x.sch==='wk'&&+x.per>0;
const offDay=(x,s)=>{const d=hDays(x);return !!d&&!d.includes(dow(s))};
const goalOf=x=>Math.max(1,Math.min(99,Math.round(+x.goal||1)));
const cntOf=(x,s)=>{const v=docs[mk(s)]?.n?.[x.id]?.[+s.slice(8)];return v!=null?+v:isDone(x.id,s)?goalOf(x):0};
function wkDone(id,s,before){const m=monday(s);let n=0;for(let i=0;i<7;i++){const d=add(m,i);if(before&&d>=s)break;if(isDone(id,d))n++}return n}
const need=(x,s)=>weekly(x)?isDone(x.id,s)||wkDone(x.id,s,true)<+x.per:!offDay(x,s);
const wkMet=(x,m)=>wkDone(x.id,m)>=+x.per;
function wkRun(x,cur){const last=monday(clamp(today())),first=monday(MIN);if(cur){let m=last,n=wkMet(x,m)?1:0;m=add(m,-7);while(m>=first&&wkMet(x,m)){n++;m=add(m,-7)}return n}let b=0,n=0;for(let m=first;m<=last;m=add(m,7)){if(wkMet(x,m)){n++;if(n>b)b=n}else if(m<last)n=0}return b}
function streak(x){if(weekly(x))return wkRun(x,true);const h=x.id;let d=clamp(today());if(!isDone(h,d)&&!isSkip(h,d))d=add(d,-1);let n=0;while(d>=MIN&&(isDone(h,d)||isSkip(h,d)||offDay(x,d))){if(isDone(h,d))n++;d=add(d,-1)}return n}
function best(x){if(weekly(x))return wkRun(x,false);const h=x.id;let b=0,n=0;const end=clamp(today());for(let d=MIN;d<=end;d=add(d,1)){if(isDone(h,d)){n++;if(n>b)b=n}else if(!isSkip(h,d)&&!offDay(x,d)&&d!==end)n=0}return b}
function score(x){const t=clamp(today());let from=add(t,-29);const sn=sinceOf(x);if(from<sn)from=sn;
 if(weekly(x)){let dn=0;for(let d=from;d<=t;d=add(d,1))if(isDone(x.id,d))dn++;const days=Math.round((pd(t)-pd(from))/864e5)+1;return Math.min(100,Math.round(dn/Math.max(1,Math.round(days/7*x.per))*100))}
 let dn=0,tot=0;for(let d=from;d<=t;d=add(d,1)){if(isSkip(x.id,d))continue;if(isDone(x.id,d)){dn++;tot++}else if(d!==t&&!offDay(x,d))tot++}return tot?Math.round(dn/tot*100):null}
function toggle(h,s){mutate(mk(s),{c:{}},d=>{d.c||(d.c={});const a=d.c[h]||(d.c[h]=[]),n=+s.slice(8),i=a.indexOf(n);if(i<0){a.push(n);const k=d.s?.[h];if(k&&k.includes(n))k.splice(k.indexOf(n),1)}else a.splice(i,1);if(d.n?.[h])delete d.n[h][n]})}
function setSkip(h,s,on){mutate(mk(s),{c:{}},d=>{d.s||(d.s={});const a=d.s[h]||(d.s[h]=[]),n=+s.slice(8),i=a.indexOf(n);if(on&&i<0)a.push(n);if(!on&&i>=0)a.splice(i,1)})}
function setCount(x,s,v){const g=goalOf(x);mutate(mk(s),{c:{}},d=>{const day=+s.slice(8);d.n||(d.n={});const m=d.n[x.id]||(d.n[x.id]={});if(v>0)m[day]=v;else delete m[day];d.c||(d.c={});const a=d.c[x.id]||(d.c[x.id]=[]),i=a.indexOf(day);if(v>=g){if(i<0)a.push(day);const k=d.s?.[x.id];if(k&&k.includes(day))k.splice(k.indexOf(day),1)}else if(i>=0)a.splice(i,1)})}
const PX={'Drink 8 glasses of water':{goal:8,unit:'glasses'}};
function addHabit(name){
 if(habits().length>=10)return;
 mutate('habits',{list:[]},d=>{const used=d.list.map(x=>x.color);d.list.push({id:uid(),name,since:clamp(today()),color:COLORS.find(c=>!used.includes(c))||COLORS[d.list.length%COLORS.length],...(PX[name]||{})})});
}
function schTxt(x){const g=goalOf(x),d=hDays(x);let t=weekly(x)?`${x.per}× a week`:d?(isWkdays(d)?'Weekdays':d.slice().sort((a,b)=>a-b).map(i=>WD7[i]).join(', ')):'Every day';if(g>1)t+=` · ${g}${x.unit?' '+x.unit:''} a day`;if(tm(x.rem)!=null)t+=` · reminder ${fT(tm(x.rem))}`;return t}
function habRow(x,s){
 const id=esc(x.id),on=isDone(x.id,s),sk=isSkip(x.id,s),wkly=weekly(x),off=!on&&!sk&&!need(x,s),g=goalOf(x),n=g>1?cntOf(x,s):0,k=streak(x),sc=score(x),can=!wkly&&!on&&!sk&&!off&&!skipUsed(x.id,s),wc=wkly?wkDone(x.id,s):0;
 const info=sk?'Skip day used':wkly?`${wc}/${x.per} this week${wc>=+x.per?' ✓':''}${k?` · ${k} week streak`:''}`:off?'Rest day, not planned today':`${k?`${k} day streak`:'Start a streak'}${sc!=null?` · ${sc}% of the last 30 days`:''}`;
 const unit=x.unit?' '+esc(x.unit):'',prog=g>1?`${n}/${g}${unit} · `:'';
 const lbl=g>1?` aria-label="${esc(x.name)}: ${n} of ${g}${unit}. ${on?'Done. Tap to start again.':'Tap to add one.'}"`:'';
 return `<div class="habr${off?' off':''}"><button class="hab${on?' on':''}${sk?' sk':''}" data-a="${g>1?'hinc':'tog'}" data-h="${id}" data-d="${s}" aria-pressed="${on}"${lbl} ${habOf(x)}><span class="tick">${g>1&&!on?`<b>${n}</b>`:''}</span><span class="nm">${esc(x.name)}<small>${prog}${info}</small></span></button>${g>1&&n>0&&!on?`<button class="skip" data-a="hdec" data-h="${id}" data-d="${s}" aria-label="Take one off ${esc(x.name)}">−1</button>`:sk?`<button class="skip" data-a="unskip" data-h="${id}" data-d="${s}">Undo skip</button>`:can?`<button class="skip" data-a="skip" data-h="${id}" data-d="${s}" title="One free skip a week keeps your streak alive">Skip</button>`:''}</div>`;
}

/* timetable */
const hols=()=>TT().hol||[];
const holOn=s=>hols().find(h=>isDate(h.from)&&h.from<=s&&s<=(isDate(h.to)?h.to:h.from));
const holWeek=m=>{for(let i=0;i<5;i++)if(!holOn(add(m,i)))return false;return true};
function letter(s){
 const t=TT();if(!t.ab)return '';const m=monday(s);if(lcache.has(m))return lcache.get(m);
 const a=isDate(t.anchor)?t.anchor:monday(today());let n=0;
 if(m>=a){for(let w=a;w<m;w=add(w,7))if(!holWeek(w))n++}else{for(let w=m;w<a;w=add(w,7))if(!holWeek(w))n++}
 const f=t.first==='B'?'B':'A',r=n%2?(f==='A'?'B':'A'):f;lcache.set(m,r);return r;
}
function blocks(s){
 const out=[];
 if(!holOn(s)){const L=letter(s),dw=dow(s),ab=TT().ab;for(const sl of TT().slots||[]){if(sl.day!==dw)continue;if(ab&&sl.wk&&sl.wk!==L)continue;const c=clsOf(sl.cls);if(!c)continue;const a=tm(sl.start),b=tm(sl.end);if(a==null||b==null||b<=a)continue;out.push({k:'c',s:a,e:b,t:c.name,room:c.room||'',color:col(c.color),cls:c.id})}}
 tasks(s).forEach((x,i)=>{const a=tm(x.at);if(a==null)return;out.push({k:'i',s:a,e:a+(+x.dur||60),t:x.t,done:!!x.done,i,color:clsColor(x.cls),q:!!x.quiet})});
 for(const r of occ(s)){const a=tm(r.at);if(a==null)continue;out.push({k:'r',s:a,e:a+(+r.dur||60),t:r.t,done:repDone(r,s),r:r.id,color:clsColor(r.cls),q:!!r.quiet})}
 for(const r of rtToday(s)){const a=tm(r.at);if(a==null||!(+r.dur))continue;const n=rtDone(r,s).length;out.push({k:'t',s:a,e:a+ +r.dur,t:r.name,done:r.items.length>0&&n>=r.items.length,rt:r.id,color:'var(--acc)'})}
 return out.sort((a,b)=>a.s-b.s||b.e-a.e);
}
function lay(items){
 let cl=[],lanes=[],end=-1;
 const close=()=>{const n=lanes.length;cl.forEach(x=>x.n=n);cl=[];lanes=[]};
 for(const it of items){if(cl.length&&it.s>=end){close();end=-1}let l=lanes.findIndex(e=>e<=it.s);if(l<0){l=lanes.length;lanes.push(it.e)}else lanes[l]=it.e;it.l=l;cl.push(it);end=Math.max(end,it.e)}
 close();return items;
}
function nextClassDate(cid,s){for(let i=1;i<=21;i++){const d=add(s,i);if(d>MAX)break;if(blocks(d).some(b=>b.k==='c'&&b.cls===cid))return d}return ''}

/* day items */
function addItem(s,item){mutate(wk(s),{days:{},top:[]},d=>{d.days||(d.days={});(d.days[s]||(d.days[s]=[])).push(item)})}
function moveItem(from,i,to,item){
 if(wk(from)===wk(to))mutate(wk(from),{days:{},top:[]},d=>{d.days||(d.days={});const l=d.days[from]||(d.days[from]=[]);if(from===to){l[i]=item}else{l.splice(i,1);(d.days[to]||(d.days[to]=[])).push(item)}});
 else{mutate(wk(from),{days:{},top:[]},d=>{d.days?.[from]?.splice(i,1)},false);addItem(to,item)}
}
function addTodo(x){mutate('todo',{list:[]},d=>{d.list.push({id:uid(),t:x.t,due:isDate(x.due)?x.due:'',cls:x.cls||'',done:false,steps:[]})})}

/* rendering pieces */
const habOf=h=>`style="--h:${col(h.color)}"`;
function clsOpts(sel){return '<option value="">None</option>'+classes().map(c=>`<option value="${esc(c.id)}"${c.id===sel?' selected':''}>${esc(c.name)}</option>`).join('')}
/* the hours drawn: the ones from Settings, stretched when something falls outside them so nothing is hidden */
let gS=7,gE=22;
function fitHours(dates){let a=HS()*60,z=HE()*60;for(const s of dates)for(const b of blocks(s)){a=Math.min(a,b.s);z=Math.max(z,Math.min(1440,b.e))}gS=Math.floor(a/60);gE=Math.ceil(z/60)}
function grid(dates,one){
 fitHours(dates);const hs=gS,he=gE,n=he-hs,t=today(),now=nowMin(),ht=n*H;
 let h=`<div class="cal" id="cal"><div class="cg${one?' one':''}" style="--n:${dates.length}"><div class="ch corner"></div>`;
 h+=dates.map(s=>{const d=pd(s),hol=holOn(s);return `<button class="ch${s===t?' now':''}" data-a="goday" data-d="${s}" aria-label="Open ${fD(s)}">${WD7[dow(s)]}<b>${d.getDate()}</b>${hol?`<small>${esc(hol.name||'Holiday')}</small>`:''}</button>`}).join('');
 h+=`<div class="ax" style="height:${ht}px">${[...Array(n)].map((_,i)=>i?`<span style="top:${i*H}px">${fT((hs+i)*60)}</span>`:'').join('')}</div>`;
 for(const s of dates){
  h+=`<div class="col${holOn(s)?' hol':''}" data-d="${s}" style="height:${ht}px">`;
  for(const b of lay(blocks(s))){
   const a=Math.max(b.s,hs*60),z=Math.min(b.e,he*60);if(z<=a)continue;
   const top=(a-hs*60)/60*H,hh=Math.max(18,(z-a)/60*H-2),pos=`top:${top}px;height:${hh}px;left:calc(${b.l/b.n*100}% + 2px);width:calc(${100/b.n}% - 4px)`;
   const sz=z-a<=20?' sh xs':z-a<60?' sh':'';
   if(b.k==='c')h+=`<button class="blk${sz} cls" data-a="cls" data-c="${esc(b.cls)}" data-d="${s}" style="--b:${b.color};${pos}" aria-label="${esc(b.t)} class, ${fT(b.s)} to ${fT(b.e)}"><b>${esc(b.t)}</b><span>${fT(b.s)}${b.room?' · '+esc(b.room):''}</span></button>`;
   else if(b.k==='t')h+=`<button class="blk${sz} rtn${b.done?' done':''}" data-a="rtgo" data-rt="${esc(b.rt)}" data-d="${s}" style="--b:${b.color};${pos}" aria-label="${esc(b.t)} routine, ${fT(b.s)}"><b>☰ ${esc(b.t)}</b><span>${fT(b.s)}–${fT(b.e)}</span></button>`;
   else if(b.k==='r')h+=`<button class="blk${sz} rep${b.done?' done':''}" data-a="redit" data-r="${esc(b.r)}" data-d="${s}" style="--b:${b.color};${pos}" aria-label="${esc(b.t)}, repeats, ${fT(b.s)} to ${fT(b.e)}. Drag to change just this day."><b><i class="rp" aria-hidden="true">↻</i>${esc(b.t)}</b><span>${fT(b.s)}–${fT(b.e)}</span><span class="rz" aria-hidden="true"></span></button>`;
   else h+=`<button class="blk${sz}${b.done?' done':''}" data-a="edit" data-d="${s}" data-i="${b.i}" style="--b:${b.color};${pos}" aria-label="${esc(b.t)}, ${fT(b.s)} to ${fT(b.e)}. Drag to move, drag the bottom edge to resize."><b>${esc(b.t)}</b><span>${fT(b.s)}–${fT(b.e)}</span><span class="rz" aria-hidden="true"></span></button>`;
  }
  if(s===t&&now>=hs*60&&now<he*60)h+=`<div class="nowl" style="top:${(now-hs*60)/60*H}px"></div>`;
  h+='</div>';
 }
 return h+'</div></div>';
}
function taskList(s,list){return list.map(([x,i])=>`<div class="task${x.done?' done':''}"><button class="cb${x.done?' on':''}" data-a="tdn" data-d="${s}" data-i="${i}" aria-pressed="${!!x.done}" aria-label="Done: ${esc(x.t)}"></button><button class="tt" data-a="edit" data-d="${s}" data-i="${i}">${x.at&&tm(x.at)!=null?`<em>${fT(tm(x.at))}</em>`:''}${x.star?'<i class="star" title="Top 3 for today">★</i>':''}${esc(x.t)}</button><button class="x" data-a="tdel" data-d="${s}" data-i="${i}" aria-label="Delete ${esc(x.t)}">×</button></div>`).join('')}
const idx=s=>tasks(s).map((x,i)=>[x,i]);
function repRows(s,list){return list.map(r=>{const dn=repDone(r,s),id=esc(r.id);return `<div class="task${dn?' done':''}"><button class="cb${dn?' on':''}" data-a="rdn" data-r="${id}" data-d="${s}" aria-pressed="${dn}" aria-label="Done: ${esc(r.t)}"></button><button class="tt" data-a="redit" data-r="${id}" data-d="${s}">${tm(r.at)!=null?`<em>${fT(tm(r.at))}</em>`:''}<i class="rp" title="Repeats ${esc(repTxt(r))}">↻</i>${esc(r.t)}</button><button class="x" data-a="rskip" data-r="${id}" data-d="${s}" aria-label="Skip ${esc(r.t)} on ${fD(s)}">×</button></div>`}).join('')}
function todoRow(x,brief){
 const c=clsOf(x.cls),sp=x.steps||[],sd=sp.filter(s=>s.done).length,T=today(),id=esc(x.id);
 return `<div class="todo${x.done?' done':''}"><button class="cb${x.done?' on':''}" data-a="tdone" data-id="${id}" aria-pressed="${!!x.done}" aria-label="Done: ${esc(x.t)}"></button><div class="tm"><button class="tt" data-a="tedit" data-id="${id}">${esc(x.t)}</button>
 <div class="meta">${c?`<span class="pill" style="--b:${col(c.color)}">${esc(c.name)}</span>`:''}${x.due?`<span class="${x.due<T&&!x.done?'late':''}">${x.due<T&&!x.done?'Overdue · ':'Due '}${rel(x.due)}</span>`:''}${sp.length?`<span>${sd}/${sp.length} steps</span>`:''}${TRP[x.rp]?`<span>↻ ${TRP[x.rp]}</span>`:''}${+x.est?`<span>~${durTxt(+x.est)}</span>`:''}${!x.done&&tdPlanMap()[x.id]?`<span class="pln">Planned ${relL(tdPlanMap()[x.id].s)}${tm(tdPlanMap()[x.id].at)!=null?' '+fT(tm(tdPlanMap()[x.id].at)):''}</span>`:''}</div>
 ${brief?'':`<details data-id="${id}"${openSteps.has(x.id)?' open':''}><summary>${sp.length?'Steps':'Add steps'}</summary>${sp.map((s,j)=>`<div class="task${s.done?' done':''}"><button class="cb${s.done?' on':''}" data-a="tstep" data-id="${id}" data-j="${j}" aria-pressed="${!!s.done}" aria-label="Done: ${esc(s.t)}"></button><span>${esc(s.t)}</span><button class="x" data-a="tsdel" data-id="${id}" data-j="${j}" aria-label="Remove step">×</button></div>`).join('')}<form class="add" data-f="tstep" data-id="${id}"><input id="ts-${id}" name="t" maxlength="100" placeholder="Add a step" aria-label="New step"><button>Add</button></form></details>`}</div>
 ${brief?'':`<button class="x" data-a="tdel2" data-id="${id}" aria-label="Delete ${esc(x.t)}">×</button>`}</div>`;
}
function cdChips(){const T=today(),l=cds().filter(x=>isDate(x.date)&&x.date>=T).sort((a,b)=>a.date<b.date?-1:1).slice(0,4);if(!l.length)return '';return `<div class="cds">${l.map(x=>{const n=daysTo(x.date);return `<button class="cdc" data-a="tab" data-v="todo">${n?`<b>${n}</b> day${n===1?'':'s'} to ${esc(x.t)}`:`<b>Today:</b> ${esc(x.t)}`}</button>`}).join('')}</div>`}
const ftxt=()=>{const l=Math.max(0,Math.round((focus.end-Date.now())/1000));return Math.floor(l/60)+':'+pad(l%60)};
/* focus timer: the running session is kept in localStorage so it survives the app being closed */
const FKEY='p27focus';
const fPct=()=>focus?Math.min(100,Math.max(0,(Date.now()-focus.start)/(focus.end-focus.start)*100)):0;
function fPref(){let p={};try{p=JSON.parse(lsGet('p27fpref')||'{}')||{}}catch(e){}return {len:+p.len||25,brk:p.brk==null?5:+p.brk,cls:p.cls||''}}
function fSave(){lsSet(FKEY,focus?JSON.stringify({start:focus.start,end:focus.end,len:focus.len,brk:focus.brk,cls:focus.cls||'',mode:focus.mode,nx:focus.nx||null}):null)}
function chime(ac){if(!ac)return;try{ac.resume?.();[0,.35].forEach((t,i)=>{const o=ac.createOscillator(),g=ac.createGain();o.frequency.value=i?1046:784;g.gain.value=.08;o.connect(g).connect(ac.destination);o.start(ac.currentTime+t);o.stop(ac.currentTime+t+.5)})}catch(e){}}
function fNotify(title,body){if(!document.hidden||!('Notification' in window)||Notification.permission!=='granted')return;navigator.serviceWorker?.getRegistration().then(r=>r?.showNotification(title,{body,icon:'icons/icon-192.png',badge:'icons/icon-192.png',tag:'focus'})).catch(()=>{})}
function logFocus(min,cls,start){min=Math.round(min);if(!(min>=1))return;const s=ds(new Date(start));if(s<MIN||s>MAX)return;if((docs[mk(s)]?.f||[]).some(e=>e.s===start))return;mutate(mk(s),{c:{}},d=>{const e={d:+s.slice(8),m:min,s:start};if(cls)e.c=cls;(d.f||(d.f=[])).push(e)},false)}
function fStart(o){clearInterval(focus?.iv);let ac=fAc;if(!ac){try{ac=new (window.AudioContext||window.webkitAudioContext)()}catch(e){}}fAc=ac;try{ac?.resume?.()}catch(e){}fDone=null;const now=Date.now();focus={...o,start:now,end:now+o.len*60e3,iv:setInterval(fTick,1000)};fSave();focus.kept=lsGet(FKEY)!=null;renderNow()}
function fTick(){if(!focus)return;if(Date.now()>=focus.end){fEnd(true);return}const f=document.getElementById('ft');if(f)f.textContent=ftxt();const p=document.getElementById('fp');if(p)p.style.width=fPct()+'%'}
function fEnd(finished){
 const f=focus;if(!f)return;clearInterval(f.iv);focus=null;
 let o=null;try{o=JSON.parse(lsGet(FKEY)||'null')}catch(e){}if(f.kept&&o?.start!==f.start){fDone=null;safeRender();return} // another tab already ended it
 fSave();
 if(f.mode==='brk'){fDone=finished&&f.nx?{...f.nx,after:1}:null;if(finished){chime(fAc);fNotify('Break over','Ready for another round?');toast('Break over. Ready for another round?')}}
 else{const min=finished?f.len:Math.floor((Date.now()-f.start)/60e3);logFocus(min,f.cls,f.start);
  if(finished){fDone={len:f.len,brk:f.brk,cls:f.cls};chime(fAc);fNotify('Focus session done',`${f.len} minutes${clsOf(f.cls)?' of '+clsOf(f.cls).name:''}. ${f.brk?`Take a ${f.brk} minute break.`:'Nice work.'}`);toast(`Nice! ${f.len} minutes of focus logged.`)}
  else{fDone=null;toast(min>=1?`Stopped. Logged ${durTxt(min)} of focus.`:'Focus stopped.')}}
 if(st.view==='day')renderNow();else safeRender();
}
function fRestore(){let o=null;try{o=JSON.parse(lsGet(FKEY)||'null')}catch(e){}if(!o||!(o.end>0)||focus)return;if(Date.now()<o.end){focus={...o,kept:true,iv:setInterval(fTick,1000)};renderNow();return}lsSet(FKEY,null);if(o.mode!=='brk'){logFocus(o.len,o.cls,o.start);fDone={len:o.len,brk:o.brk,cls:o.cls};toast(`Your ${o.len} minute focus session finished while you were away. It's logged.`);renderNow()}}
function nowHTML(){
 const t=today(),n=nowMin(),bl=blocks(t).filter(b=>!(b.k!=='c'&&b.done)),fm=fMin(t);
 const c=bl.find(b=>b.s<=n&&n<b.e),nx=bl.find(b=>b.s>n);
 const later=tasks(t).some(x=>!x.done&&tm(x.at)!=null&&tm(x.at)>=n);
 return `<div><span class="nl">Now</span>${c?`<b class="nt">${esc(c.t)}</b><span>${durTxt(c.e-n)} left${c.room?' · '+esc(c.room):''}</span>`:`<b class="nt">Free time</b><span>${nx?'Nothing on until '+fT(nx.s):'Nothing else planned today'}</span>`}</div>
 <div><span class="nl">Next</span>${nx?`<b class="nt">${esc(nx.t)}</b><span>${fT(nx.s)} · in ${durTxt(nx.s-n)}${nx.room?' · '+esc(nx.room):''}</span>`:'<b class="nt">All clear</b><span>Nothing else on the timeline</span>'}</div>
 <div class="nacts">${focus?`<button class="nb2 on" data-a="focus">Stop ${focus.mode==='brk'?'break':'focus'} · <span id="ft">${ftxt()}</span></button><span class="fst">${focus.mode==='brk'?'Break time':esc(clsOf(focus.cls)?.name||'Focusing')}</span>`:fDone?`${fDone.brk&&!fDone.after?`<button class="nb2 on" data-a="fbrk">Take a ${fDone.brk} min break</button>`:''}<button class="nb2" data-a="fagain">Another ${fDone.len} min</button><button class="nb2" data-a="fdone">Done for now</button>`:'<button class="nb2" data-a="focus">Focus timer</button>'}${n<15*60?'<button class="nb2" data-a="ckam">Plan my day</button>':'<button class="nb2" data-a="ckpm">Wrap up today</button>'}${later?'<button class="nb2" data-a="push">Running late? Push the rest back 15 min</button>':''}${fm?`<span class="fst">${durTxt(fm)} focused today</span>`:''}</div>${focus?`<div class="fbar" aria-hidden="true"><i id="fp" style="width:${fPct()}%"></i></div>`:''}`;
}
function renderNow(){
 if(drag)return;const el=$('#now');if(el)el.innerHTML=nowHTML();
 const hs=gS,he=gE,n=nowMin();document.querySelectorAll('.nowl').forEach(l=>{if(n<hs*60||n>=he*60)l.remove();else l.style.top=(n-hs*60)/60*H+'px'});
}

const clsTabs=v=>`<div class="seg sp" role="group" aria-label="Classes pages"><button data-a="tab" data-v="timetable" aria-pressed="${v==='timetable'}">Timetable</button><button data-a="tab" data-v="grades" aria-pressed="${v==='grades'}">Grades</button><button data-a="tab" data-v="topics" aria-pressed="${v==='topics'}">Topics</button></div>`;
/* study time: per day and subject, the larger of focus-timer minutes and ticked-off timed plans with that subject */
function studyBy(days){
 const by={};
 for(const s of days){const per={},at=(k,f,v)=>{(per[k]||(per[k]={f:0,p:0}))[f]+=v};
  for(const e of fOn(s))at(clsOf(e.c)?e.c:'','f',+e.m||0);
  for(const x of tasks(s))if(x.done&&clsOf(x.cls)&&tm(x.at)!=null)at(x.cls,'p',+x.dur||60);
  for(const r of occ(s))if(repDone(r,s)&&clsOf(r.cls)&&tm(r.at)!=null)at(r.cls,'p',+r.dur||60);
  for(const[k,v]of Object.entries(per))by[k]=(by[k]||0)+Math.max(v.f,v.p)}
 return by;
}
const weekDays=s=>[...Array(7)].map((_,i)=>add(monday(s),i));
function studyRows(by,other){
 const rows=classes().filter(c=>+c.sg||by[c.id]).map(c=>{const m=by[c.id]||0,g=+c.sg||0,p=g?Math.min(100,Math.round(m/g*100)):0;
  return `<div class="sgr" style="--b:${col(c.color)}"><div class="row"><span class="pill">${esc(c.name)}</span><span class="muted">${durTxt(m)}${g?` of ${durTxt(g)}`:''}${g&&m>=g?' ✓':''}</span></div>${g?`<div class="bar"><i style="width:${p}%;background:var(--b)"></i></div>`:''}</div>`});
 if(other&&by[''])rows.push(`<div class="sgr" style="--b:#6b6f86"><div class="row"><span class="pill">No subject</span><span class="muted">${durTxt(by[''])}</span></div></div>`);
 return rows.join('');
}
function focusCard(days){
 const by=studyBy(days),dt=days.map(s=>Object.values(studyBy([s])).reduce((a,b)=>a+b,0)),ft=dt.reduce((a,b)=>a+b,0),mx=Math.max(30,...dt),goals=classes().some(c=>+c.sg);
 return `<section class="card"><h3>Study this week</h3>${ft?`<p class="muted">${durTxt(ft)} in total</p><div class="fdays" aria-hidden="true">${days.map((s,i)=>`<div><span class="fb"><i style="height:${Math.round(dt[i]/mx*100)}%"></i></span><span>${WD7[dow(s)].slice(0,2)}</span></div>`).join('')}</div>`:'<p class="empty">Use the focus timer, or tick off timed plans that have a subject, and your study time shows up here.</p>'}${studyRows(by,true)}${classes().length?`<button class="ghost" data-a="sgoals" style="margin-top:12px">${goals?'Change weekly goals':'Set weekly study goals'}</button>`:''}</section>`;
}

/* revision planner: a countdown with rev:{n,len,from}, plus one-off sessions tagged ex:<countdown id> */
function revDays(from,exam,n){const D=Math.round((pd(exam)-pd(from))/864e5);if(D<1)return [];n=Math.min(n,D);const out=[];for(let k=1;k<=n;k++)out.push(add(from,Math.ceil(D*k/n)-1));return [...new Set(out)]}
function freeSlot(s,pref,len){const busy=blocks(s).map(b=>[b.s,b.e]),lo=Math.max(HS()*60,6*60),hi=Math.min(HE()*60,23*60),ok=t=>t>=lo&&t+len<=hi&&!busy.some(([a,b])=>t<b&&a<t+len);for(let t=pref;t+len<=hi;t+=15)if(ok(t))return t;for(let t=pref-15;t>=lo;t-=15)if(ok(t))return t;return null}
const rangeKeys=(a,b)=>{const ks=new Set();for(let s=a;s<=b;s=add(s,1))ks.add(wk(s));return [...ks]};
const multiUndo=undoable;
function revCount(x){let n=0,d=0;if(!x.rev||!isDate(x.rev.from))return {n,d};for(let s=x.rev.from;s<x.date&&s<=MAX;s=add(s,1))for(const i of tasks(s))if(i.ex===x.id){n++;if(i.done)d++}return {n,d}}
function revStrip(x,keepDone){const to=add(x.date,-1);let n=0;for(const k of rangeKeys(x.rev?.from||today(),to))if(docs[k]?.days)mutate(k,{days:{},top:[]},d=>{for(const s of Object.keys(d.days||{})){const a=d.days[s];d.days[s]=a.filter(i=>i.ex!==x.id||(keepDone&&i.done));n+=a.length-d.days[s].length}},false);return n}
function revDlg(){
 const T=clamp(today());
 openDlg(`<h3>Plan revision</h3>
 <label class="fld">Exam or SAC<input name="t" required maxlength="60" placeholder="e.g. Methods SAC 2"></label>
 <div class="two"><label class="fld">Subject<select name="cls">${clsOpts('')}</select></label><label class="fld">Date<input type="date" name="date" required min="${add(T,1)}" max="${MAX}"></label></div>
 <div class="two"><label class="fld">Study sessions<select name="n">${[2,3,4,5,6,8,10,12].map(n=>`<option value="${n}"${n===4?' selected':''}>${n} sessions</option>`).join('')}</select></label><label class="fld">Each session<select name="len">${[30,45,60,90].map(m=>`<option value="${m}"${m===45?' selected':''}>${durL(m)}</option>`).join('')}</select></label></div>
 <div class="two"><label class="fld">Start revising<input type="date" name="from" min="${T}" max="${MAX}" value="${T}"></label><label class="fld">Best time<input type="time" name="at" value="16:30"></label></div>
 <p class="muted" style="margin:0">Sessions are spread out up to the day before, at your best time or the nearest free time. It also adds a countdown. You can drag any session to a better spot.</p>`,
 f=>{
  const t=(f.t||'').trim(),date=f.date,from=isDate(f.from)?f.from:T,len=+f.len||45,pref=tm(f.at)??16*60+30;
  if(!t||!isDate(date))return false;if(date<=from){toast('The exam needs to be after the day you start revising');return false}
  const days=revDays(from,date,+f.n||4),id=uid(),keys=['cd',...rangeKeys(from,add(date,-1))];
  multiUndo(keys,`Planned ${days.length} study session${days.length===1?'':'s'} for ${t}`,()=>{
   mutate('cd',{list:[]},d=>{d.list.push({id,t,date,cls:f.cls||'',rev:{n:days.length,len,from}})},false);
   days.forEach((s,k)=>{const at=freeSlot(s,pref,len),item={t:`Revise for ${t} (${k+1}/${days.length})`,done:false,ex:id};if(at!=null){item.at=hm(at);item.dur=len}if(f.cls)item.cls=f.cls;addItem(s,item)});
  });
 },null,'Plan sessions');
}
const V={
day(){
 const s=st.day,T=today(),h=habits(),d=pd(s),ns=h.filter(x=>need(x,s)),done=ns.filter(x=>isDone(x.id,s)).length,pct=ns.length?Math.round(done/ns.length*100):0;
 const doy=Math.round((d-pd('2027-01-01'))/864e5)+1,hol=holOn(s),L=letter(s);
 const sub=(s<'2027-01-01'?`Warm-up month: 2027 starts in ${Math.round((pd('2027-01-01')-d)/864e5)} days`:`Day ${doy} of 365`)+(L?` · Week ${L}`:'')+(hol?` · ${esc(hol.name||'Holiday')}`:'');
 const due=todos().filter(x=>!x.done&&x.due&&x.due<=add(T,3)).sort((a,b)=>a.due<b.due?-1:1);
 const any=idx(s).filter(([x])=>tm(x.at)==null).sort((a,b)=>(b[0].star?1:0)-(a[0].star?1:0)),ra=occ(s).filter(r=>tm(r.at)==null),unf=leftOn(s).length;
 const showMv=unf>0&&add(s,1)<=MAX&&(s<T||(s===T&&nowMin()>=17*60));
 const yd=add(T,-1),yu=s===T&&yd>=MIN?leftOn(yd).length:0,showCarry=yu>0&&lsGet('p27carry')!==T;
 const mo=moodOf(s),ml=docs[mk(s)]?.ml?.[+s.slice(8)]||'';
 return `<div class="row head"><div class="dn"><button class="nb" data-a="dprev" aria-label="Previous day">‹</button><div><h2>${WD[d.getDay()]}, ${MN[d.getMonth()]} ${d.getDate()}</h2><p>${sub}</p></div><button class="nb" data-a="dnext" aria-label="Next day">›</button></div>${s!==clamp(T)?'<button class="ghost" data-a="dtoday">Back to today</button>':''}${showMv?`<button class="ghost" data-a="mvtom" data-d="${s}">Move ${unf} unfinished to ${s===T?'tomorrow':fD(add(s,1))}</button>`:''}<button class="pri sp" data-a="newitem">+ Add to day</button></div>
 ${quickBox('d')}
 ${s===T?ritualHTML()||recapNudge():''}
 ${showCarry?`<div class="carry"><span>${yu} thing${yu===1?'':'s'} from yesterday ${yu===1?'wasn\'t':'weren\'t'} done.</span><button class="pri" data-a="carryy">Move to today</button><button class="ghost" data-a="carryx">Leave ${yu===1?'it':'them'}</button></div>`:''}
 ${s===T?`<section class="nowc" id="now" aria-live="polite">${nowHTML()}</section>`:''}
 ${cdChips()}
 <div class="dayg">
 <section class="card tl"><h3>Your day</h3><p class="muted">Tap an empty time to add something. Drag a block to move it, or its bottom edge to change how long it is.</p>${trayHTML(s)}${grid([s],true)}</section>
 <div class="side">
 <section class="card oh"><h3>Habits</h3>
  ${ns.length?`<div class="meter"><b>${done}/${ns.length}</b><span>done${s===T?' today':''}</span><div class="bar"><i style="width:${pct}%"></i></div></div>`:''}
  ${h.map(x=>habRow(x,s)).join('')}
  ${h.length?'<p class="muted">You get one free skip per habit each week, so a busy day won\'t break your streak.</p>':'<p class="empty">Pick a few habits for 2027. Three is plenty to start: small and daily beats big and rare.</p>'}
  <details class="edit"${h.length?'':' open'}><summary>Edit habits</summary>
   ${h.length?'<p class="muted" style="margin:0 0 4px">Tap a habit to choose its days, set a daily goal like 8 glasses, or give it its own reminder.</p>':''}
   ${h.map(x=>`<div class="hl" ${habOf(x)}><i></i><button class="tt" data-a="hedit" data-h="${esc(x.id)}">${esc(x.name)}<small>${esc(schTxt(x))} · best ${best(x)}${weekly(x)?' weeks':''}</small></button><button class="x" data-a="delhab" data-h="${esc(x.id)}" aria-label="Remove ${esc(x.name)}">×</button></div>`).join('')}
   ${h.length<10?`<div class="chips">${PRESETS.filter(p=>!h.some(x=>x.name===p)).map(p=>`<button class="chip" data-a="preset" data-t="${esc(p)}">+ ${esc(p)}</button>`).join('')}</div>
   <form class="add" data-f="hab"><input id="habin" name="t" maxlength="60" placeholder="Your own habit" aria-label="New habit"><button>Add</button></form>`:'<p class="muted">10 habits is the limit. Fewer is easier to keep.</p>'}
  </details>
 </section>
 ${s===T&&classes().some(c=>+c.sg)?`<section class="card og"><h3>Study this week</h3>${studyRows(studyBy(weekDays(T)),false)}<button class="ghost" data-a="sgoals" style="margin-top:10px">Change goals</button></section>`:''}
 ${rtCard(s)}
 ${s===T?tpCard():''}
 <section class="card od"><h3>Due soon</h3>${due.length?due.map(x=>todoRow(x,true)).join(''):'<p class="empty">Nothing due in the next 3 days.</p>'}<button class="ghost" data-a="tab" data-v="todo" style="margin-top:10px">All to-dos</button></section>
 <section class="card oa"><h3>Anytime today</h3>${any.length||ra.length?taskList(s,any)+repRows(s,ra):'<p class="empty">Things to do today that don\'t need a time.</p>'}
  <form class="add" data-f="task" data-d="${s}"><input id="taskin" name="t" maxlength="120" placeholder="Add a task" aria-label="New task"><input type="time" name="at" aria-label="Time (optional)" title="Time (optional)"><button>Add</button></form>
  <p class="muted">Give it a time and it goes on your timeline. Tap any task to make it repeat.</p></section>
 ${s<=T?`<section class="card om"><h3>${s===T?'How was today?':'How was this day?'}</h3><div class="moods" role="group" aria-label="Mood">${MOODS.map(([v,l,e,c])=>`<button class="mood" data-a="mood" data-v="${v}" data-d="${s}" aria-pressed="${mo===v}" style="--m:${c}"><span class="e" aria-hidden="true">${e}</span>${l}</button>`).join('')}</div><input class="ml" id="ml-${s}" data-ml="${s}" maxlength="140" value="${esc(ml)}" placeholder="One line about the day (optional)" aria-label="One line about the day"></section>`:''}
 </div></div>`;
},
week(){
 const m=st.wk,days=[...Array(7)].map((_,i)=>add(m,i)),w=docs[wk(m)]||{},top=w.top||[],rv=w.review||{},h=habits(),e=pd(days[6]),b=pd(m),T=today(),L=letter(m);
 const range=`${MN[b.getMonth()].slice(0,3)} ${b.getDate()} – ${MN[e.getMonth()].slice(0,3)} ${e.getDate()}, ${e.getFullYear()}`;
 const due=todos().filter(x=>!x.done&&x.due&&x.due>=m&&x.due<=days[6]).sort((a,c)=>a.due<c.due?-1:1);
 return `<div class="row head"><div class="dn"><button class="nb" data-a="wprev" aria-label="Previous week">‹</button><div><h2>Week of ${range}</h2><p>${holWeek(m)?`${esc(holOn(m).name||'Holiday')} · `:L?`Week ${L} · `:''}Plan it, then tick it off day by day</p></div><button class="nb" data-a="wnext" aria-label="Next week">›</button></div>
 <div class="row sp"><div class="seg" role="group" aria-label="Layout"><button data-a="wm" data-m="grid" aria-pressed="${st.wm==='grid'}">Timetable</button><button data-a="wm" data-m="list" aria-pressed="${st.wm==='list'}">List</button></div><button class="pri" data-a="newitem">+ Add</button></div></div>
 ${st.wm==='grid'?trayHTML(T>=m&&T<=days[6]?T:m)+grid(days):`<div class="week">${days.map(s=>{const d=pd(s),l=idx(s).sort((a,c)=>(a[0].at||'99')<(c[0].at||'99')?-1:1);return `<section class="card wd${s===T?' now':''}"><h3>${WD7[dow(s)]} <small>${MN[d.getMonth()].slice(0,3)} ${d.getDate()}</small></h3>
  ${h.length?`<div class="dots">${h.map(x=>`<i class="${isDone(x.id,s)?'on':''}" ${habOf(x)} title="${esc(x.name)}"></i>`).join('')}</div>`:''}
  ${taskList(s,l)}${repRows(s,occ(s))}
  <form class="add" data-f="task" data-d="${s}"><input id="wt-${s}" name="t" maxlength="120" placeholder="Add" aria-label="New task for ${WD[d.getDay()]}"><button>+</button></form></section>`}).join('')}</div>`}
 <div class="cols under">
 <section class="card"><h3>Top 3 this week</h3><div class="top">${[0,1,2].map(i=>`<label>${i+1}<input id="top${i}" data-top="${i}" maxlength="80" value="${esc(top[i]||'')}" placeholder="${['The one thing that matters most','Something for a goal','Something just for you'][i]}"></label>`).join('')}</div></section>
 <section class="card"><h3>Due this week</h3>${due.length?due.map(x=>todoRow(x,true)).join(''):'<p class="empty">Nothing due this week.</p>'}</section>
 <section class="card"><h3>Week review</h3><p class="muted">Two minutes on Sunday: look back, then set up next week.</p>
  ${m<=T?`<button class="pri" data-a="rcopen" data-k="w" data-d="${m}" style="margin-bottom:12px">See this week's recap</button>`:''}
  <label class="fld">What went well?<textarea id="rv-good" data-rv="good" rows="2">${esc(rv.good||'')}</textarea></label>
  <label class="fld" style="margin-top:8px">What drained me?<textarea id="rv-drain" data-rv="drain" rows="2">${esc(rv.drain||'')}</textarea></label>
  <button class="ghost" data-a="nextwk" style="margin-top:10px">Set next week's top 3 →</button></section>
 ${focusCard(days)}
 </div>`;
},
month(){
 const [y,m]=st.ym,n=dim(y,m),h=habits(),key='m'+y+'-'+pad(m+1),md=docs[key]||{},T=today();
 const days=[...Array(n)].map((_,i)=>`${y}-${pad(m+1)}-${pad(i+1)}`);
 const upto=days.filter(s=>s<=T).length||n,ulist=days.slice(0,upto);
 const pctM=(x,c)=>Math.min(100,Math.round(c/(weekly(x)?Math.max(1,Math.round(ulist.length/7*x.per)):Math.max(1,ulist.filter(s=>!offDay(x,s)).length))*100));
 const f=`${y}-${pad(m+1)}-01`,start=add(f,-dow(f)),cells=Math.ceil((dow(f)+n)/7)*7;
 let cal='';
 for(let i=0;i<cells;i++){const s=add(start,i),out=s.slice(0,7)!==f.slice(0,7),hol=holOn(s),th=[];
  for(const x of cds())if(x.date===s)th.push({t:x.t,cd:1,b:'var(--acc)'});
  for(const [x] of idx(s).sort((a,c)=>(a[0].at||'99')<(c[0].at||'99')?-1:1))th.push({t:(tm(x.at)!=null?fT(tm(x.at))+' ':'')+x.t,b:clsColor(x.cls),dn:x.done});
  for(const x of todos())if(x.due===s&&!x.done)th.push({t:'Due: '+x.t,b:clsColor(x.cls)});
  for(const r of occ(s))th.push({t:(tm(r.at)!=null?fT(tm(r.at))+' ':'')+'↻ '+r.t,b:clsColor(r.cls),dn:repDone(r,s)});
  const mo=moodOf(s);
  cal+=`<button class="md${out?' out':''}${s===T?' td':''}${hol?' hol':''}" data-a="goday" data-d="${s}" aria-label="${fD(s)}${th.length?', '+th.length+' things':''}"><b>${pd(s).getDate()}</b>${mo?`<span class="mmd" aria-hidden="true">${MOODS[mo-1][2]}</span>`:''}${th.slice(0,3).map(x=>`<span class="mp${x.cd?' cd':''}${x.dn?' dn':''}" style="--b:${x.b}">${esc(x.t)}</span>`).join('')}${th.length>3?`<span class="more">+${th.length-3} more</span>`:''}<span class="mdots">${th.slice(0,5).map(x=>`<i style="--b:${x.b}"></i>`).join('')}</span></button>`}
 return `<div class="row head"><div class="dn"><button class="nb" data-a="mprev" aria-label="Previous month">‹</button><div><h2>${MN[m]} ${y}</h2><p>${y===2026?'Warm-up month before 2027':'Tap a day to open it'}</p></div><button class="nb" data-a="mnext" aria-label="Next month">›</button></div></div>
 <div class="card"><div class="mcal">${WD7.map(x=>`<span class="wh">${x}</span>`).join('')}${cal}</div></div>
 <section class="sec"><h2>Habits this month</h2>
 ${h.length?`<div class="scroll card"><table class="grid"><thead><tr><th></th>${days.map(s=>{const g=pd(s).getDay();return `<th class="${g%6===0?'we':''}">${+s.slice(8)}<small>${WD[g][0]}</small></th>`}).join('')}<th>Done</th></tr></thead><tbody>
 ${h.map(x=>{const c=days.filter(s=>isDone(x.id,s)).length;return `<tr ${habOf(x)}><th title="${esc(x.name)}">${esc(x.name)}</th>${days.map(s=>{const on=isDone(x.id,s),sk=isSkip(x.id,s);return `<td><button class="cell${on?' on':''}${sk?' sk':''}${s===T?' td':''}${!on&&offDay(x,s)?' off':''}" data-a="tog" data-h="${esc(x.id)}" data-d="${s}" aria-pressed="${on}" aria-label="${esc(x.name)}, ${MN[m]} ${+s.slice(8)}${sk?', skip day':''}"></button></td>`}).join('')}<td class="pct">${pctM(x,c)}%</td></tr>`}).join('')}
 </tbody></table></div>`:'<div class="card"><p class="empty">Add habits on the Today page and they appear here as a month grid.</p><button class="pri" data-a="tab" data-v="day">Add habits</button></div>'}</section>
 <div class="cols under">
 <section class="card"><h3>How it went</h3>${f<=T?`<button class="pri" data-a="rcopen" data-k="m" data-d="${f}" style="margin-bottom:14px">See your ${MN[m]} recap</button>`:''}${h.length?h.map(x=>{const c=days.filter(s=>isDone(x.id,s)).length,p=pctM(x,c);return `<div style="margin-bottom:10px" ${habOf(x)}><div class="row" style="justify-content:space-between"><span>${esc(x.name)}</span><b>${c} days</b></div><div class="bar"><i style="width:${p}%;background:var(--h)"></i></div></div>`}).join(''):'<p class="empty">No habits yet.</p>'}
 <p class="muted">Percent compares what you did with what each habit had planned so far this month. Striped squares are skip days. Faded ones are rest days.</p></section>
 <section class="card"><h3>Month notes</h3><textarea id="mnotes" data-k="${key}" rows="6" placeholder="Wins, lessons, what to change next month">${esc(md.notes||'')}</textarea></section></div>`;
},
year(){
 const h=habits(),T=today(),g=goals(),cdd=new Set(cds().map(x=>x.date)),mm=st.ymode==='m',moods=[];let total=0,perfect=0,fmin=0;
 for(const k of Object.keys(docs))if(/^m\d{4}-\d{2}$/.test(k))for(const e of docs[k]?.f||[])fmin+=+e?.m||0;
 const rows=MN.map((nm,m)=>{const n=dim(2027,m);let cells='';for(let i=1;i<=31;i++){if(i>n){cells+='<i></i>';continue}
  const s=`2027-${pad(m+1)}-${pad(i)}`,ns=h.filter(x=>need(x,s)),c=ns.filter(x=>isDone(x.id,s)).length,all=ns.length>0&&c===ns.length,mo=moodOf(s),ex=`${s===T?' t':''}${cdd.has(s)?' cd':''}`;
  total+=h.filter(x=>isDone(x.id,s)).length;if(all)perfect++;if(mo)moods.push([mo,all]);
  if(mm){const M=MOODS[mo-1];cells+=`<button class="q${mo?' mo':''}${ex}"${mo?` style="--m:${M[3]}"`:''} data-a="goday" data-d="${s}" aria-label="${nm} ${i}: ${mo?M[1]:'no mood logged'}"></button>`}
  else{const l=!c?0:all?4:Math.min(3,Math.ceil(c/ns.length*3));cells+=`<button class="q l${l}${ex}" data-a="goday" data-d="${s}" aria-label="${nm} ${i}: ${c} of ${ns.length} habits"></button>`}}
  return `<div class="yr"><span>${nm.slice(0,3)}</span><div class="sq">${cells}</div></div>`}).join('');
 const dh=h.filter(x=>!weekly(x)),bs=dh.reduce((a,x)=>Math.max(a,best(x)),0),cur=dh.reduce((a,x)=>Math.max(a,streak(x)),0);
 const fTot=fmin<60?fmin+' min':(fmin/60).toFixed(fmin<600?1:0).replace(/\.0$/,'')+' hrs';
 const avgM=l=>l.length?l.reduce((a,x)=>a+x[0],0)/l.length:0,am=avgM(moods),ah=moods.filter(x=>x[1]),ao=moods.filter(x=>!x[1]);
 const stats=mm?[[moods.length,'days logged'],[moods.length?am.toFixed(1):'–','average mood out of 5'],[moods.filter(x=>x[0]===5).length,'great days'],[moods.length?MOODS[Math.round(am)-1][2]:'–','your usual mood']]:[[total,'habit check-ins'],[perfect,'perfect days'],[cur,'current best streak'],[bs,'longest streak'],[fTot,'of focus logged']];
 const insight=mm&&ah.length>=3&&ao.length>=3?`<p class="card ins">On days you finished all your habits, your mood averaged <b>${avgM(ah).toFixed(1)}</b>, compared with <b>${avgM(ao).toFixed(1)}</b> on other days.</p>`:'';
 return `<div class="row head"><div><h2>Your 2027 in squares</h2><p>${mm?'Each square is a day, coloured by your mood. Log it at the bottom of the Today page.':'Each square is a day. It gets darker as you do more of the habits planned for it, and turns orange when you do them all.'} Outlined squares are countdown dates. Tap one to open that day.</p></div><div class="seg sp" role="group" aria-label="Colour the squares by"><button data-a="ymode" data-m="h" aria-pressed="${!mm}">Habits</button><button data-a="ymode" data-m="m" aria-pressed="${mm}">Mood</button></div></div>
 <div class="card year">${rows}${mm?`<div class="legend">${MOODS.map(([v,l,e,c])=>`<span style="--m:${c}"><i></i>${e} ${l}</span>`).join('')}</div>`:''}</div>
 ${insight}
 <div class="stats">${stats.map(([n,l])=>`<div class="stat card"><b>${n}</b><span>${l}</span></div>`).join('')}</div>
 <section class="sec"><h2>3 big goals for 2027</h2><p class="muted">Three goals you can actually remember beat ten you forget by February. Break each into steps and tick them off.</p>
 <div class="goals">${g.map((x,i)=>{const sd=x.steps.filter(s=>s.done).length,p=x.steps.length?Math.round(sd/x.steps.length*100):0;return `<section class="card goal"><span class="gn">Goal ${i+1}</span><input class="gt" id="g-${esc(x.id)}" data-goal="${esc(x.id)}" maxlength="80" value="${esc(x.t)}" aria-label="Goal ${i+1}">
  <div class="meter" style="margin-top:10px"><span>${sd} of ${x.steps.length} steps</span><div class="bar"><i style="width:${p}%"></i></div></div>
  ${x.steps.map((s,j)=>`<div class="task${s.done?' done':''}"><button class="cb${s.done?' on':''}" data-a="gs" data-g="${esc(x.id)}" data-i="${j}" aria-label="Done: ${esc(s.t)}" aria-pressed="${!!s.done}"></button><span>${esc(s.t)}</span><button class="x" data-a="gsdel" data-g="${esc(x.id)}" data-i="${j}" aria-label="Remove step">×</button></div>`).join('')}
  <form class="add" data-f="step" data-g="${esc(x.id)}"><input id="gs-${esc(x.id)}" name="t" maxlength="100" placeholder="Add a step" aria-label="New step"><button>Add</button></form>
  <div class="row" style="margin-top:12px"><button class="ghost" data-a="delgoal" data-g="${esc(x.id)}">Remove</button></div></section>`}).join('')}
 ${g.length<3?`<section class="card"><h3>Add a goal</h3><form class="add" data-f="goal"><input id="goalin" name="t" maxlength="80" placeholder="e.g. Run a 5k by June" aria-label="New goal"><button>Add</button></form></section>`:''}</div></section>`;
},
todo(){
 const T=today(),wEnd=add(monday(T),6),open=todos().filter(x=>!x.done).sort((a,b)=>(a.due||'9')<(b.due||'9')?-1:(a.due||'9')>(b.due||'9')?1:0),dn=todos().filter(x=>x.done).sort((a,b)=>(a.dd||'')<(b.dd||'')?-1:(a.dd||'')>(b.dd||'')?1:0);
 const G=[['Overdue',x=>x.due&&x.due<T],['Today',x=>x.due===T],['This week',x=>x.due>T&&x.due<=wEnd],['Next week',x=>x.due>wEnd&&x.due<=add(wEnd,7)],['Later',x=>x.due>add(wEnd,7)],['No date yet',x=>!x.due]];
 const up=cds().filter(x=>isDate(x.date)).sort((a,b)=>a.date<b.date?-1:1),past=up.filter(x=>x.date<T),fut=up.filter(x=>x.date>=T);
 return `<div class="head"><h2>To do</h2><p>Homework, assignments and anything with a due date, with your countdowns on top.</p></div>
 ${quickBox('t')}
 <section><div class="cdg">${fut.map(x=>{const n=daysTo(x.date),c=clsOf(x.cls);return `<section class="card cdk" style="--b:${c?col(c.color):'var(--c1)'}"><div class="row"><span class="big">${n}</span><span>${n===0?'today!':n===1?'day to go':'days to go'}</span><button class="x" data-a="cddel" data-id="${esc(x.id)}" aria-label="Delete countdown ${esc(x.t)}">×</button></div><p class="t2">${esc(x.t)}</p><p>${fD(x.date)}${c?' · '+esc(c.name):''}</p>${x.rev?(()=>{const r=revCount(x);return r.n?`<p class="rvp">${r.d}/${r.n} study sessions done</p><button class="ghost" data-a="revrm" data-id="${esc(x.id)}">Remove unfinished sessions</button>`:''})():''}</section>`}).join('')}
 <section class="card"><h3>Plan revision</h3><p class="muted">For an exam or SAC. It adds a countdown and spreads study sessions over the days before it.</p><button class="pri" data-a="revnew">Plan an exam or SAC</button></section>
 <section class="card"><h3>New countdown</h3><p class="muted">Exams, trips, birthdays, the last day of term.</p><form class="add" data-f="cd"><input id="cdin" name="t" maxlength="60" placeholder="e.g. Maths exam" aria-label="Countdown name"><input type="date" name="date" min="${clamp(T)}" max="${MAX}" aria-label="Date"><select name="cls" aria-label="Subject">${clsOpts('')}</select><button>Add</button></form></section></div>
 ${past.length?`<p class="muted">Past: ${past.map(x=>esc(x.t)).join(', ')} <button class="ghost" data-a="cdclear">Clear past countdowns</button></p>`:''}</section>
 <section class="sec"><h2>To-dos</h2>
 <div class="card"><form class="add" data-f="todo" style="margin:0"><input id="tdin" name="t" maxlength="120" placeholder="e.g. Finish history essay" aria-label="New to-do"><input type="date" name="due" min="${MIN}" max="${MAX}" aria-label="Due date (optional)"><select name="cls" aria-label="Subject">${clsOpts('')}</select><button>Add</button></form>
 ${open.length?'':'<p class="empty" style="margin-top:14px">All clear. Add homework, assignments or errands above. Leave the date empty for things with no deadline.</p>'}
 ${G.map(([n,fn])=>{const l=open.filter(fn);return l.length?`<div class="grp"><h3>${n} <small>${l.length}</small>${n==='Overdue'?'<button class="ghost sm" data-a="tmove">Move all to today</button>':''}</h3>${l.map(x=>todoRow(x)).join('')}</div>`:''}).join('')}
 ${dn.length?`<details class="grp" style="margin-top:14px"><summary>Done (${dn.length})</summary>${dn.slice(-30).reverse().map(x=>todoRow(x)).join('')}<button class="ghost" data-a="tclear" style="margin-top:10px">Clear done</button></details>`:''}</div></section>`;
},
timetable(){
 const t=TT(),cl=classes(),ls=lastSlot,dayOpts=sel=>WD7.map((d,i)=>`<option value="${i}"${i===sel?' selected':''}>${['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'][i]}</option>`).join('');
 const slots=(t.slots||[]).filter(s=>clsOf(s.cls)).sort((a,b)=>(tm(a.start)||0)-(tm(b.start)||0));
 return `<div class="row head"><div><h2>Timetable</h2><p>Set up your classes once. They repeat every week on your Today and Week pages.</p></div>${clsTabs('timetable')}</div>
 <div class="cols">
 <section class="card"><h3>Classes</h3>
  ${cl.map(c=>`<div class="crow"><button class="cdot" data-a="ccol" data-id="${esc(c.id)}" style="--b:${col(c.color)}" aria-label="Change colour for ${esc(c.name)}"></button><input class="cn" id="cn-${esc(c.id)}" data-cname="${esc(c.id)}" maxlength="40" value="${esc(c.name)}" aria-label="Class name"><input class="cr" id="cr-${esc(c.id)}" data-croom="${esc(c.id)}" maxlength="20" value="${esc(c.room||'')}" placeholder="Room" aria-label="Room"><button class="x" data-a="cdelc" data-id="${esc(c.id)}" aria-label="Delete ${esc(c.name)}">×</button></div>`).join('')}
  ${cl.length<8?`<div class="chips">${SUBJ.filter(x=>!cl.some(c=>c.name===x)).map(x=>`<button class="chip" data-a="csubj" data-t="${x}">+ ${x}</button>`).join('')}</div>`:''}
  <form class="add" data-f="cls"><input id="clsin" name="t" maxlength="40" placeholder="Class or activity" aria-label="New class"><input name="room" maxlength="20" placeholder="Room" aria-label="Room" style="flex:0 1 110px"><button>Add</button></form>
  <p class="muted">Tap a dot to change its colour. Works for work shifts, sport and lessons too.</p></section>
 <section class="card"><h3>Add a class time</h3>${cl.length?`<form class="add" data-f="slot" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr))"><label class="fld">Class<select name="cls">${cl.map(c=>`<option value="${esc(c.id)}"${c.id===ls.cls?' selected':''}>${esc(c.name)}</option>`).join('')}</select></label><label class="fld">Day<select name="day">${dayOpts(ls.day??0)}</select></label><label class="fld">Starts<input type="time" name="start" required value="${esc(ls.start||'09:00')}"></label><label class="fld">Ends<input type="time" name="end" required value="${esc(ls.end||'10:00')}"></label>${t.ab?`<label class="fld">Which weeks<select name="wk"><option value="">Every week</option><option value="A"${ls.wk==='A'?' selected':''}>Week A only</option><option value="B"${ls.wk==='B'?' selected':''}>Week B only</option></select></label>`:''}<button style="align-self:end">Add class time</button></form><p class="muted">After adding, the next slot starts where this one ended, so a full day is quick to enter.</p>`:'<p class="empty">Add a class first, then give it times here.</p>'}</section>
 </div>
 <section class="sec"><h2>Your week${t.ab?' (A and B)':''}</h2><div class="pat">${WD7.map((d,i)=>{const l=slots.filter(s=>s.day===i);return `<section class="card"><h3>${['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'][i]}</h3>${l.length?l.map(s=>{const c=clsOf(s.cls);return `<div class="slot" style="--b:${col(c.color)}"><span>${fT(tm(s.start)||0)}–${fT(tm(s.end)||0)} ${esc(c.name)}${t.ab&&s.wk?` <b>(${s.wk})</b>`:''}</span><button class="x" data-a="sdel" data-id="${esc(s.id)}" aria-label="Remove ${esc(c.name)} at ${fT(tm(s.start)||0)}">×</button></div>`}).join(''):'<p class="muted" style="margin:6px 0 0">Free</p>'}</section>`}).join('')}</div></section>
 <div class="cols sec">
 <section class="card"><h3>Week A and Week B</h3><label class="chk"><input type="checkbox" id="abon" data-a="abon"${t.ab?' checked':''}> My timetable changes every other week</label>
  ${t.ab?`<p style="margin:6px 0">This week (from ${fD(monday(today()))}) is:</p><div class="seg" role="group" aria-label="This week"><button data-a="abset" data-l="A" aria-pressed="${letter(today())==='A'}">Week A</button><button data-a="abset" data-l="B" aria-pressed="${letter(today())==='B'}">Week B</button></div><p class="muted">Holiday weeks don't count, so the pattern picks up where it left off after a break.</p>`:'<p class="muted">Turn this on if your school alternates between two timetables.</p>'}</section>
 <section class="card"><h3>Holidays</h3>${hols().map(x=>`<div class="hl" style="--h:var(--acc)"><i></i><span>${esc(x.name||'Holiday')} · ${fD(x.from)}${x.to&&x.to!==x.from?' – '+fD(x.to):''}</span><button class="x" data-a="hdel" data-id="${esc(x.id)}" aria-label="Remove ${esc(x.name||'holiday')}">×</button></div>`).join('')}
  <form class="add" data-f="hol"><input id="holin" name="t" maxlength="40" placeholder="e.g. Term break" aria-label="Holiday name"><input type="date" name="from" min="${MIN}" max="${MAX}" aria-label="First day" required><input type="date" name="to" min="${MIN}" max="${MAX}" aria-label="Last day"><button>Add</button></form><p class="muted">No classes show on holiday days.</p></section>
 <section class="card"><h3>Day hours</h3><div class="set"><label>Day starts<select id="hs" data-set="hs">${[4,5,6,7,8,9,10,11,12].map(v=>`<option value="${v}"${v===HS()?' selected':''}>${fT(v*60)}</option>`).join('')}</select></label><label>Day ends<select id="he" data-set="he">${[14,15,16,17,18,19,20,21,22,23,24].map(v=>`<option value="${v}"${v===HE()?' selected':''}>${v===24?'Midnight':fT(v*60)}</option>`).join('')}</select></label></div><p class="muted">Sets the hours shown on your timelines.</p></section>
 </div>`;
},
grades(){
 const T=today(),cl=classes(),G=docs.grades||{},L=(G.list||[]).filter(g=>+g.of>0&&+g.sc>=0),tg=G.tg||{};
 const pc=g=>+g.sc/+g.of*100,avg=l=>{let s=0,w=0;for(const g of l){const k=+g.w||1;s+=pc(g)*k;w+=k}return w?s/w:null},r1=n=>Math.round(n);
 const groups=cl.map(c=>({c,l:L.filter(g=>g.cls===c.id)})),orph=L.filter(g=>!clsOf(g.cls));if(orph.length)groups.push({c:{id:'',name:'Other',color:'#6b6f86'},l:orph});
 const wr=groups.filter(x=>x.l.length),ov=wr.length?wr.reduce((a,x)=>a+avg(x.l),0)/wr.length:null,top=wr.slice().sort((a,b)=>avg(b.l)-avg(a.l))[0];
 const head=`<div class="row head"><div><h2>Grades</h2><p>Log your marks and see how each subject is going.</p></div>${clsTabs('grades')}</div>`;
 if(!cl.length&&!L.length)return head+`<div class="card"><p class="empty">Add your classes on the Timetable page first, then log results for each one here.</p><button class="pri" data-a="tab" data-v="timetable">Add classes</button></div>`;
 const sel=lastGradeCls&&clsOf(lastGradeCls)?lastGradeCls:cl[0]?.id;
 return head+`<div class="stats">${[[ov==null?'–':r1(ov)+'%','overall average'],[L.length,L.length===1?'result logged':'results logged'],[top?esc(top.c.name):'–','strongest subject']].map(([n,l])=>`<div class="stat card"><b>${n}</b><span>${l}</span></div>`).join('')}</div>
 <div class="gg">
 <section class="card"><h3>Add a result</h3>${cl.length?`<form class="gform" data-f="grade">
  <label class="fld">Subject<select name="cls">${cl.map(c=>`<option value="${esc(c.id)}"${c.id===sel?' selected':''}>${esc(c.name)}</option>`).join('')}</select></label>
  <label class="fld">What was it<input id="grin" name="t" maxlength="60" placeholder="e.g. Chapter 3 test"></label>
  <div class="two"><label class="fld">Score<input type="number" name="sc" required min="0" step="any" inputmode="decimal" placeholder="e.g. 42"></label><label class="fld">Out of<input type="number" name="of" required min="0.01" step="any" inputmode="decimal" value="100"></label></div>
  <div class="two"><label class="fld">Counts as${wSel(1)}</label><label class="fld">Date<input type="date" name="d" min="${MIN}" max="${MAX}" value="${clamp(T)}"></label></div>
  <button class="pri">Add result</button></form>`:'<p class="empty">Add a class on the Timetable page to log results for it.</p>'}</section>
 ${groups.map(({c,l})=>{const a=avg(l),t=c.id?+tg[c.id]||0:0,so=l.slice().sort((x,y)=>(x.d||'')<(y.d||'')?-1:(x.d||'')>(y.d||'')?1:0);let nd='';
  if(t&&l.length){let S=0,W=0;for(const g of l){const k=+g.w||1;S+=pc(g)*k;W+=k}const n=t*(W+1)-S;nd=n<=0?`You're at or above your ${t}% target. Keep it up.`:n>100?`You'd need over 100% on one task to reach ${t}%, so aim to lift it over the next few.`:`To reach ${t}%, aim for about ${Math.ceil(n)}% on your next task.`}
  return `<section class="card gc" style="--b:${col(c.color)}"><div class="gh"><h3>${esc(c.name)}</h3><span class="gbig">${a==null?'–':r1(a)+'%'}</span></div>
  ${so.length>1?`<div class="gbars" aria-hidden="true">${so.slice(-14).map(g=>`<i style="height:${Math.max(4,Math.min(100,pc(g)))}%"></i>`).join('')}</div>`:''}
  ${c.id?`<label class="gtg">Target<input type="number" min="1" max="100" data-tg="${esc(c.id)}" value="${t||''}" placeholder="–" inputmode="numeric" aria-label="Target percentage for ${esc(c.name)}">%</label>`:''}
  ${nd?`<p class="gneed">${nd}</p>`:''}
  ${so.length?so.slice().reverse().map(g=>`<button class="gr" data-a="gedit" data-id="${esc(g.id)}"><span>${esc(g.t||'Result')}<small>${g.d?fD(g.d):''}${(+g.w||1)!==1?` · ${(WTS.find(w=>w[0]===+g.w)||[0,''])[1].toLowerCase()}`:''}</small></span><b>${fmtN(g.sc)}/${fmtN(g.of)}</b><em>${r1(pc(g))}%</em></button>`).join(''):'<p class="empty">No results yet.</p>'}
  </section>`}).join('')}
 </div>`;
}};

function render(){
 lcache=new Map();scache=new Map();tpm=null;
 const cov=docs.settings?.cover||'gingham';document.documentElement.dataset.cover=cov;const tc=$('meta[name=theme-color]');if(tc)tc.content=getComputedStyle(document.documentElement).getPropertyValue('--c1').trim()||'#2f55d4';
 document.querySelectorAll('.covers .sw').forEach(b=>b.setAttribute('aria-pressed',b.dataset.c===cov));
 const nv=st.view==='grades'||st.view==='topics'?'timetable':st.view==='recap'?(st.rc?.k==='m'?'month':'week'):st.view;
 document.querySelectorAll('nav button').forEach(b=>b.dataset.v===nv?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current'));
 const dl=daysTo('2027-01-01');$('#sub').textContent=dl>0?`${dl} day${dl===1?'':'s'} until 2027`:'Plan the day, keep the habits';
 if(mode==='loading'){$('#main').innerHTML=`<div class="load"><h2>Opening your planner…</h2>${loadErr?`<p>${loadErr}</p><button class="pri" data-a="reload">Try again</button>`:slow?'<p>Still connecting. Your saved planner can\'t be reached yet.</p>':''}</div>`;return}
 const c0=$('#cal'),keep=c0?{t:c0.scrollTop,l:c0.scrollLeft}:null;
 const key=st.view+'|'+(st.view==='week'?st.wk+st.wm:st.view==='day'?st.day:'');
 $('#main').innerHTML=V[st.view]();
 const c1=$('#cal');
 if(c1){
  if(key===lastKey&&keep){c1.scrollTop=keep.t;c1.scrollLeft=keep.l}
  else{const hasT=!!c1.querySelector('.ch.now'),hs=gS,first=c1.querySelector('.blk');const target=hasT?nowMin()-60:first?parseFloat(first.style.top)/H*60+hs*60-30:8*60;c1.scrollTop=Math.max(0,(target-hs*60)/60*H);const tc=c1.querySelector('.ch.now');if(tc&&c1.scrollWidth>c1.clientWidth)c1.scrollLeft=Math.max(0,tc.offsetLeft-52)}
 }
 lastKey=key;shown={...docs};
 renderFoot();
 badge();
 if(ready&&!fRest){fRest=true;setTimeout(fRestore,0)}
 if(refocus){const el=document.getElementById(refocus);refocus=null;el?.focus()}
}
/* don't redraw while someone is typing, dragging or part-way through a tap: the tap would be lost */
let press=false,loadErr='';
const typing=()=>{const a=document.activeElement;return !!a&&a.matches('input,textarea,select')&&$('#main').contains(a)};
function safeRender(){if(press||drag||tdrag||typing()||dlg.open){pending=true;return}render()}
function catchUp(){if(!pending)return;if(press||drag||tdrag){setTimeout(catchUp,60);return}if(!dlg.open&&!document.activeElement?.matches('input,textarea,select')){pending=false;render()}}
document.addEventListener('focusout',()=>setTimeout(catchUp,0));
document.addEventListener('pointerdown',()=>{press=true},true);
for(const ev of ['pointerup','pointercancel'])addEventListener(ev,()=>setTimeout(()=>{press=false;catchUp()},120),true); // iPhones send the click a moment later

function go(v){
 st.view=v;st.wk=monday(st.day);const d=pd(st.day);st.ym=[d.getFullYear(),d.getMonth()];
 if(location.hash.slice(1)!==v)history.replaceState(null,'','#'+v);
 render();window.scrollTo(0,0);
}

/* dialog */
const dlg=$('#dlg'),dform=$('#dform');let dsub=null,ddel=null,dext=null;
function openDlg(html,onSave,onDel,saveL='Save',extra=null,delL='Delete'){
 dform.innerHTML=html+`<div class="acts">${onDel?`<button type="button" class="danger" data-x="del">${delL}</button>`:''}<button type="button" class="ghost" data-x="close">Cancel</button><button class="pri">${saveL}</button></div>`;
 dsub=onSave;ddel=onDel;dext=extra;syncWhen();
 const af=dform.querySelector('[data-autofocus]'),h=dform.querySelector('h3');
 if(!af&&h&&matchMedia('(pointer:coarse)').matches){h.tabIndex=-1;h.setAttribute('autofocus','')}
 dlg.showModal();
 if(af)af.focus();else if(!matchMedia('(pointer:coarse)').matches)dform.querySelector('input:not([type=checkbox]):not([type=radio]):not([type=file]),select,textarea')?.focus();
}
function syncWhen(){dform.querySelectorAll('[data-when]').forEach(el=>{const[n,v]=el.dataset.when.split('=');el.hidden=!v.split('|').includes(dform.elements[n]?.value??'')})}
dform.addEventListener('change',syncWhen);
dform.addEventListener('change',e=>{const i=e.target;if(i.matches?.('[data-impf]')&&i.files?.[0])i.files[0].text().then(t=>{dform.elements.j.value=t}).catch(()=>toast('Couldn\'t read that file'))});
dform.addEventListener('submit',e=>{e.preventDefault();const f=Object.fromEntries(new FormData(dform));if(!dsub||dsub(f)!==false)dlg.close()});
dform.addEventListener('click',e=>{const g=e.target.closest('[data-go]');if(g){dlg.close();goTo(g.dataset.go);return}const x=e.target.closest('[data-x]')?.dataset.x;if(x&&dext?.[x]){const f=dext[x];dlg.close();f();return}if(x==='close')dlg.close();else if(x==='del'){dlg.close();ddel?.()}else if(x==='tt'){dlg.close();go('timetable')}else if(['exp','imp','out','bk','dl'].includes(x)){dlg.close();ACT[x]()}});
dlg.addEventListener('click',e=>{if(e.target===dlg)dlg.close()});
dlg.addEventListener('close',()=>{const t=$('#toast');if(t.parentElement===dlg)document.body.append(t);if(pending){pending=false;render()}});
function itemDlg(s,i,pre={},rId=null){
 const r=rId?reps().find(z=>z.id===rId):null;if(rId&&!r)return;
 const x=i!=null?pick(s,i):null;if(i!=null&&!x)return;
 const v=r||x||{t:'',at:pre.at||'',dur:60,cls:''},dur=+v.dur||60,rk=rpKey(r),wds=r?(Array.isArray(r.days)&&r.days.length?r.days:[dow(r.from)]):[dow(s)];
 openDlg(`<h3>${r?'Edit repeating plan':x?'Edit':'Add to your day'}</h3>
 <label class="fld">What<input name="t" required maxlength="120" value="${esc(v.t)}" placeholder="e.g. Gym, Study maths, Dentist"></label>
 <div class="two"><label class="fld">${r?'Starts':'Day'}<input type="date" name="d" required min="${MIN}" max="${MAX}" value="${r?r.from:s}"></label><label class="fld">Start time<input type="time" name="at" value="${esc(tm(v.at)!=null?v.at:'')}"></label></div>
 <div class="two"><label class="fld">How long<select name="dur">${(DURS.includes(dur)?DURS:[...DURS,dur].sort((a,b)=>a-b)).map(m=>`<option value="${m}"${m===dur?' selected':''}>${durL(m)}</option>`).join('')}</select></label><label class="fld">Subject<select name="cls">${clsOpts(v.cls)}</select></label></div>
 <label class="fld">Repeat<select name="rp">${RP.map(([k,l])=>`<option value="${k}"${k===rk?' selected':''}>${l}</option>`).join('')}</select></label>
 <div class="wdays" data-when="rp=w|2w" role="group" aria-label="Repeat on these days">${wdChecks(wds)}</div>
 <label class="fld" data-when="rp=d|wd|w|2w|m">Stop repeating after (optional)<input type="date" name="until" min="${MIN}" max="${MAX}" value="${esc(r?.until||'')}"></label>
 <label class="chk" data-when="rp=d|wd|w|2w|m"><input type="checkbox" name="hol"${r?.hol?' checked':''}> Skip it on holidays (set them on the Timetable page)</label>
 <label class="chk" data-when="rp=d|wd|w|2w|m"><input type="checkbox" name="quiet"${r?.quiet?' checked':''}> No reminders for this one</label>
 <p class="muted" style="margin:0">Leave the time empty to keep it as an anytime task.</p>
 ${x?`<label class="chk"><input type="checkbox" name="done"${x.done?' checked':''}> Done</label>`:''}
 ${r?`<label class="chk"><input type="checkbox" name="done"${repDone(r,s)?' checked':''}> Done on ${fD(s)}</label><button type="button" class="ghost" data-x="rskip1">Skip just ${fD(s)}</button><p class="muted" style="margin:0">Changes here apply to every repeat. To change just one day, drag it on the timeline.</p>`:''}`,
 f=>{
  const t=(f.t||'').trim();if(!t)return false;const nd=isDate(f.d)?clamp(f.d):s,rp=f.rp||'',base={t};
  if(tm(f.at)!=null){base.at=f.at;base.dur=+f.dur||60}if(f.cls)base.cls=f.cls;
  if(rp){
   const spec=repSpec(rp,f,nd),until=isDate(f.until)&&f.until>=nd?f.until:'';
   if(r){mutate('rep',{list:[]},d=>{const y=d.list.find(z=>z.id===r.id);if(!y)return;for(const k of ['t','at','dur','cls','f','days','n','hol','quiet'])delete y[k];Object.assign(y,base,spec,{from:nd,until});if(f.hol)y.hol=1;if(f.quiet)y.quiet=1;y.dn||(y.dn={});if(f.done)y.dn[s]=1;else delete y.dn[s]});return}
   const nr={id:uid(),...base,...spec,from:nd,until,sk:{},dn:{}};if(f.hol)nr.hol=1;if(f.quiet)nr.quiet=1;
   if(x?.sx)nr.sx=x.sx;
   if(x)mutate(wk(s),{days:{}},d=>{const j=posOf(d.days?.[s],x,i);if(j>=0)d.days[s].splice(j,1)},false);
   mutate('rep',{list:[]},d=>{d.list.push(nr)});toast('Repeats '+repTxt(nr));return;
  }
  const j=x?posOf(tasks(s),x,i):-1,now=tasks(s)[j]||x,item={}; // keep its links to a to-do, topic, exam or the sheet
  if(x)for(const[k,v]of Object.entries(now))if(!['t','at','dur','cls','done'].includes(k))item[k]=v;
  Object.assign(item,base,{done:x&&!!f.done===!!x.done?!!now.done:!!f.done});
  if(r){mutate('rep',{list:[]},d=>{const y=d.list.find(z=>z.id===r.id);if(!y)return;if(s<=y.from)d.list=d.list.filter(z=>z.id!==r.id);else y.until=add(s,-1)},false);addItem(s,item);toast(`Stopped repeating. Kept it on ${fD(s)}.`);return}
  if(j>=0)moveItem(s,j,nd,item);else addItem(nd,item);
 },
 x?()=>withUndo(wk(s),'Deleted',d=>{const j=posOf(d.days?.[s],x,i);if(j>=0)d.days[s].splice(j,1)},{days:{}}):r?()=>withUndo('rep','Repeating plan deleted',d=>{d.list=d.list.filter(z=>z.id!==r.id)},{list:[]}):null,
 'Save',
 r?{rskip1:()=>withUndo('rep',`Skipped ${fD(s)}. It still repeats.`,d=>{const y=d.list.find(z=>z.id===r.id);if(y){y.sk||(y.sk={});y.sk[s]=1}},{list:[]})}:null,
 r?'Delete all repeats':'Delete');
}
function clsDlg(cid,s){
 const c=clsOf(cid);if(!c)return;
 openDlg(`<h3>${esc(c.name)}</h3><p style="margin:0">${c.room?esc(c.room)+' · ':''}${fD(s)}</p>
 <label class="fld">Add homework for this class<input name="t" maxlength="120" placeholder="e.g. Finish worksheet 4"></label>
 <label class="fld">Due<input type="date" name="due" min="${MIN}" max="${MAX}" value="${nextClassDate(cid,s)||add(s,1)}"></label>
 <p class="muted" style="margin:0">The due date starts at your next ${esc(c.name)} class.</p>
 <button type="button" class="ghost" data-x="tt">Edit timetable</button>`,
 f=>{const t=(f.t||'').trim();if(t){addTodo({t,due:f.due,cls:cid});toast('Added to your to-dos')}},null,'Add homework');
}
function todoDlg(id){
 const x=todos().find(y=>y.id===id);if(!x)return;
 openDlg(`<h3>Edit to-do</h3><label class="fld">What<input name="t" required maxlength="120" value="${esc(x.t)}"></label>
 <div class="two"><label class="fld">Due<input type="date" name="due" min="${MIN}" max="${MAX}" value="${esc(x.due||'')}"></label><label class="fld">Subject<select name="cls">${clsOpts(x.cls)}</select></label></div>
 <label class="fld">Repeat<select name="rp">${[['','Doesn\'t repeat'],['d','Every day'],['w','Every week'],['2w','Every 2 weeks'],['m','Every month']].map(([k,l])=>`<option value="${k}"${k===(x.rp||'')?' selected':''}>${l}</option>`).join('')}</select></label>
 <label class="fld">Takes about<select name="est">${[0,15,30,45,60,90,120,180].map(m=>`<option value="${m}"${m===(+x.est||0)?' selected':''}>${m?durL(m):'Not sure'}</option>`).join('')}</select></label>
 <p class="muted" style="margin:0">When you tick off a repeating to-do, the next one is added with a new due date. It needs a due date to repeat. The time estimate is used when you plan it into your day.</p>`,
 f=>{const t=(f.t||'').trim();if(!t)return false;mutate('todo',{list:[]},d=>{const y=d.list.find(z=>z.id===id);if(y){y.t=t;const due=isDate(f.due)?f.due:'';if(due!==y.due)delete y.dm;y.due=due;y.cls=f.cls||'';if(TRP[f.rp])y.rp=f.rp;else delete y.rp;if(+f.est)y.est=+f.est;else delete y.est}})},
 ()=>withUndo('todo','To-do deleted',d=>{d.list=d.list.filter(z=>z.id!==id)},{list:[]}));
}
function habitDlg(id){
 const x=habits().find(y=>y.id===id);if(!x)return;const sch=weekly(x)?'wk':hDays(x)?'days':'d',g=goalOf(x);
 openDlg(`<h3>Edit habit</h3>
 <label class="fld">Habit<input name="t" required maxlength="60" value="${esc(x.name)}"></label>
 <label class="fld">How often<select name="sch">${[['d','Every day'],['days','On certain days'],['wk','A number of times a week']].map(([k,l])=>`<option value="${k}"${k===sch?' selected':''}>${l}</option>`).join('')}</select></label>
 <div class="wdays" data-when="sch=days" role="group" aria-label="Days">${wdChecks(hDays(x)||[0,1,2,3,4])}</div>
 <label class="fld" data-when="sch=wk">Times a week<select name="per">${[1,2,3,4,5,6].map(n=>`<option value="${n}"${n===(+x.per||3)?' selected':''}>${n} time${n>1?'s':''} a week</option>`).join('')}</select></label>
 <div class="two"><label class="fld">Daily goal<input type="number" name="goal" min="1" max="99" step="1" inputmode="numeric" value="${g}"></label><label class="fld">Counting<input name="unit" maxlength="20" value="${esc(x.unit||'')}" placeholder="e.g. glasses, pages"></label></div>
 <p class="muted" style="margin:0">Keep the goal at 1 for a simple tick. Set it higher to tap once per glass, page or set.</p>
 <label class="fld">Reminder<input type="time" name="rem" value="${esc(tm(x.rem)!=null?x.rem:'')}"></label>
 <p class="muted" style="margin:0">Leave empty for no reminder. It's only sent on days the habit is planned and still not done. Reminders need to be on in Settings.</p>`,
 f=>{const t=(f.t||'').trim();if(!t)return false;const days=[0,1,2,3,4,5,6].filter(k=>f['wd'+k]);
  mutate('habits',{list:[]},d=>{const y=d.list.find(z=>z.id===id);if(!y)return;y.name=t;for(const k of ['sch','days','per','goal','unit','rem'])delete y[k];
   if(f.sch==='days'&&days.length&&days.length<7){y.sch='days';y.days=days}else if(f.sch==='wk'){y.sch='wk';y.per=Math.max(1,Math.min(6,+f.per||3))}
   const gg=Math.max(1,Math.min(99,Math.round(+f.goal||1)));if(gg>1){y.goal=gg;const u=(f.unit||'').trim();if(u)y.unit=u}
   if(tm(f.rem)!=null)y.rem=f.rem})},
 ()=>withUndo('habits','Habit removed',d=>{d.list=d.list.filter(z=>z.id!==id)},{list:[]}),'Save',null,'Remove habit');
}
const WTS=[[1,'Normal'],[0.5,'Half weight'],[2,'Double weight'],[3,'Triple weight (big exam)']];
const wSel=v=>`<select name="w">${WTS.map(([k,l])=>`<option value="${k}"${k===(+v||1)?' selected':''}>${l}</option>`).join('')}</select>`;
function gradeDlg(id){
 const g=(docs.grades?.list||[]).find(z=>z.id===id);if(!g)return;
 openDlg(`<h3>Edit result</h3>
 <label class="fld">Subject<select name="cls">${classes().map(c=>`<option value="${esc(c.id)}"${c.id===g.cls?' selected':''}>${esc(c.name)}</option>`).join('')}${clsOf(g.cls)?'':'<option value="" selected>Other</option>'}</select></label>
 <label class="fld">What was it<input name="t" maxlength="60" value="${esc(g.t||'')}"></label>
 <div class="two"><label class="fld">Score<input type="number" name="sc" required min="0" step="any" inputmode="decimal" value="${esc(g.sc)}"></label><label class="fld">Out of<input type="number" name="of" required min="0.01" step="any" inputmode="decimal" value="${esc(g.of)}"></label></div>
 <div class="two"><label class="fld">Counts as${wSel(g.w)}</label><label class="fld">Date<input type="date" name="d" min="${MIN}" max="${MAX}" value="${esc(g.d||'')}"></label></div>`,
 f=>{const sc=parseFloat(f.sc),of=parseFloat(f.of);if(!(sc>=0)||!(of>0))return false;mutate('grades',{list:[]},d=>{const y=d.list.find(z=>z.id===id);if(y)Object.assign(y,{cls:f.cls||'',t:(f.t||'').trim()||'Result',sc,of,w:+f.w||1,d:isDate(f.d)?f.d:(y.d||'')})})},
 ()=>withUndo('grades','Result deleted',d=>{d.list=d.list.filter(z=>z.id!==id)},{list:[]}));
}

/* actions */
const findTodo=(d,id)=>d.list.find(z=>z.id===id);
const ACT={
 tab:b=>go(b.dataset.v),
 cover:b=>mutate('settings',{},d=>{d.cover=b.dataset.c}),
 tog:b=>toggle(b.dataset.h,b.dataset.d),
 skip:b=>{setSkip(b.dataset.h,b.dataset.d,true);toast('Skip day used. Your streak is safe.')},
 unskip:b=>setSkip(b.dataset.h,b.dataset.d,false),
 dprev:()=>{st.day=clamp(add(st.day,-1));render()},
 dnext:()=>{st.day=clamp(add(st.day,1));render()},
 dtoday:()=>{st.day=clamp(today());render()},
 wprev:()=>{const n=add(st.wk,-7);if(n>=monday(MIN)){st.wk=n;render()}},
 wnext:()=>{const n=add(st.wk,7);if(n<=MAX){st.wk=n;render()}},
 nextwk:()=>{const n=add(st.wk,7);if(n<=MAX){st.wk=n;refocus='top0';render();$('#top0')?.scrollIntoView({block:'center'})}},
 wm:b=>{st.wm=b.dataset.m;render()},
 mprev:()=>{let[y,m]=st.ym;m--;if(m<0){m=11;y--}if(y>2026||m===11){st.ym=[y,m];render()}},
 mnext:()=>{let[y,m]=st.ym;m++;if(m>11){m=0;y++}if(y<=2027){st.ym=[y,m];render()}},
 goday:b=>{st.day=clamp(b.dataset.d);go('day')},
 newitem:()=>{const T=today();let s=st.view==='week'?(T>=st.wk&&T<=add(st.wk,6)?T:st.wk):st.day;itemDlg(clamp(s),null,{at:s===T?hm(Math.min(23*60,snap(nowMin()+30))):''})},
 edit:b=>itemDlg(b.dataset.d,+b.dataset.i),
 cls:b=>clsDlg(b.dataset.c,b.dataset.d),
 tdn:b=>{const s=b.dataset.d,x=pick(s,+b.dataset.i),i=posOf(tasks(s),x,+b.dataset.i);if(!ready){toast(LOADING);return}if(i<0){render();toast(MOVED);return}
  const on=!x.done;mutate(wk(s),{days:{}},d=>{d.days[s][i].done=on});if(x.td)syncTodo(x.td,on);if(on&&x.tp)tpAsk(x.tp)},
 tdel:b=>{const s=b.dataset.d,x=pick(s,+b.dataset.i);if(posOf(tasks(s),x,+b.dataset.i)<0){render();toast(MOVED);return}withUndo(wk(s),'Task deleted',d=>{d.days[s].splice(posOf(d.days[s],x,+b.dataset.i),1)},{days:{}})},
 preset:b=>addHabit(b.dataset.t),
 delhab:b=>withUndo('habits','Habit removed',d=>{d.list=d.list.filter(x=>x.id!==b.dataset.h)},{list:[]}),
 gs:b=>mutate('goals',{list:[]},d=>{const s=d.list.find(x=>x.id===b.dataset.g)?.steps[+b.dataset.i];if(s)s.done=!s.done}),
 gsdel:b=>withUndo('goals','Step removed',d=>{d.list.find(x=>x.id===b.dataset.g)?.steps.splice(+b.dataset.i,1)},{list:[]}),
 delgoal:b=>withUndo('goals','Goal removed',d=>{d.list=d.list.filter(x=>x.id!==b.dataset.g)},{list:[]}),
 tdone:b=>{const id=b.dataset.id,z=todos().find(y=>y.id===id);if(!z)return;const on=!((shown.todo?.list||[]).find(y=>y.id===id)||z).done;if(!!z.done===on){render();return}
  let nx='';logTodo(z,on);syncPlan(id,on);mutate('todo',{list:[]},d=>{nx=markTodo(d,id,on)});if(nx)toast(`Next one added for ${fD(nx)}`)},
 tedit:b=>todoDlg(b.dataset.id),
 tdel2:b=>withUndo('todo','To-do deleted',d=>{d.list=d.list.filter(z=>z.id!==b.dataset.id)},{list:[]}),
 tstep:b=>mutate('todo',{list:[]},d=>{const s=findTodo(d,b.dataset.id)?.steps?.[+b.dataset.j];if(s)s.done=!s.done}),
 tsdel:b=>mutate('todo',{list:[]},d=>{findTodo(d,b.dataset.id)?.steps?.splice(+b.dataset.j,1)}),
 tclear:()=>withUndo('todo','Cleared done to-dos',d=>{d.list=d.list.filter(z=>!z.done)},{list:[]}),
 cddel:b=>{const x=cds().find(z=>z.id===b.dataset.id);if(!x)return;if(!x.rev){withUndo('cd','Countdown deleted',d=>{d.list=d.list.filter(z=>z.id!==x.id)},{list:[]});return}
  multiUndo(['cd',...rangeKeys(x.rev.from,add(x.date,-1))],'Deleted the countdown and its unfinished study sessions',()=>{revStrip(x,true);mutate('cd',{list:[]},d=>{d.list=d.list.filter(z=>z.id!==x.id)})})},
 revnew:()=>{if(!ready){toast('Still loading your planner, one moment…');return}revDlg()},
 revrm:b=>{const x=cds().find(z=>z.id===b.dataset.id);if(!x?.rev)return;multiUndo(rangeKeys(x.rev.from,add(x.date,-1)),'Removed the unfinished study sessions',()=>{revStrip(x,true);render()})},
 sgoals:()=>{const cl=classes();if(!cl.length){toast('Add your classes on the Timetable page first');return}
  openDlg(`<h3>Weekly study goals</h3><p class="muted" style="margin:0">Hours a week you want to study each subject outside class. Time counts from the focus timer and from ticked-off timed plans with that subject, like revision sessions.</p>${cl.map(c=>`<label class="fld">${esc(c.name)}<select name="sg_${esc(c.id)}">${[0,1,1.5,2,2.5,3,4,5,6,7,8,10,12].map(h=>`<option value="${h*60}"${h*60===(+c.sg||0)?' selected':''}>${h?h+(h===1?' hour':' hours')+' a week':'No goal'}</option>`).join('')}</select></label>`).join('')}`,
  f=>{mutate('tt',{},d=>{for(const c of d.classes||[]){const v=+f['sg_'+c.id]||0;if(v)c.sg=v;else delete c.sg}})},null,'Save')},
 cdclear:()=>withUndo('cd','Cleared past countdowns',d=>{const T=today();d.list=d.list.filter(z=>z.date>=T)},{list:[]}),
 csubj:b=>addClass(b.dataset.t,''),
 ccol:b=>mutate('tt',{},d=>{const c=d.classes?.find(x=>x.id===b.dataset.id);if(c)c.color=CLS[(CLS.indexOf(c.color)+1)%CLS.length]}),
 cdelc:b=>withUndo('tt','Class deleted',d=>{d.classes=(d.classes||[]).filter(x=>x.id!==b.dataset.id);d.slots=(d.slots||[]).filter(x=>x.cls!==b.dataset.id)},{}),
 sdel:b=>withUndo('tt','Class time removed',d=>{d.slots=(d.slots||[]).filter(x=>x.id!==b.dataset.id)},{}),
 hdel:b=>withUndo('tt','Holiday removed',d=>{d.hol=(d.hol||[]).filter(x=>x.id!==b.dataset.id)},{}),
 abon:b=>mutate('tt',{},d=>{d.ab=b.checked;if(b.checked&&!isDate(d.anchor)){d.anchor=monday(today());d.first='A'}}),
 abset:b=>mutate('tt',{},d=>{d.anchor=monday(today());d.first=b.dataset.l}),
 push:()=>{const T=today(),n=nowMin();withUndo(wk(T),'Pushed the rest of today back 15 min',d=>{for(const x of d.days?.[T]||[]){const a=tm(x.at);if(!x.done&&a!=null&&a>=n)x.at=hm(Math.min(a+15,23*60+45))}},{days:{}})},
 focus:()=>{
  if(focus){fEnd(false);return}
  const p=fPref();
  openDlg(`<h3>Focus timer</h3>
  <div class="two"><label class="fld">Focus for<select name="len">${[10,15,20,25,30,45,50,60,90].map(m=>`<option value="${m}"${m===p.len?' selected':''}>${m} min</option>`).join('')}</select></label><label class="fld">Then a break of<select name="brk">${[0,5,10,15,20].map(m=>`<option value="${m}"${m===p.brk?' selected':''}>${m?m+' min':'No break'}</option>`).join('')}</select></label></div>
  <label class="fld">Working on<select name="cls">${clsOpts(p.cls)}</select></label>
  <p class="muted" style="margin:0">Your focus time is saved and shows on the Week page by subject. If your phone locks, the time still counts and is logged when you come back.</p>`,
  f=>{const o={len:+f.len||25,brk:+f.brk||0,cls:f.cls||''};lsSet('p27fpref',JSON.stringify(o));fStart({...o,mode:'f'})},null,'Start');
 },
 fbrk:()=>{if(fDone?.brk)fStart({len:fDone.brk,brk:0,cls:'',mode:'brk',nx:{len:fDone.len,brk:fDone.brk,cls:fDone.cls}})},
 fagain:()=>{if(fDone)fStart({len:fDone.len,brk:fDone.brk,cls:fDone.cls,mode:'f'})},
 fdone:()=>{fDone=null;renderNow()},
 redit:b=>itemDlg(b.dataset.d,null,{},b.dataset.r),
 rdn:b=>mutate('rep',{list:[]},d=>{const r=d.list.find(x=>x.id===b.dataset.r);if(!r)return;r.dn||(r.dn={});const s=b.dataset.d;if(r.dn[s])delete r.dn[s];else r.dn[s]=1}),
 rskip:b=>withUndo('rep',`Skipped on ${fD(b.dataset.d)}. It still repeats.`,d=>{const r=d.list.find(x=>x.id===b.dataset.r);if(r){r.sk||(r.sk={});r.sk[b.dataset.d]=1}},{list:[]}),
 hinc:b=>{const x=habits().find(y=>y.id===b.dataset.h);if(!x)return;const s=b.dataset.d,g=goalOf(x),n=cntOf(x,s);setCount(x,s,n>=g?0:n+1)},
 hdec:b=>{const x=habits().find(y=>y.id===b.dataset.h);if(x)setCount(x,b.dataset.d,Math.max(0,cntOf(x,b.dataset.d)-1))},
 hedit:b=>habitDlg(b.dataset.h),
 mood:b=>{const s=b.dataset.d,v=+b.dataset.v;mutate(mk(s),{c:{}},d=>{d.md||(d.md={});const k=+s.slice(8);if(+d.md[k]===v)delete d.md[k];else d.md[k]=v})},
 ymode:b=>{st.ymode=b.dataset.m;render()},
 mvtom:b=>{const s=b.dataset.d,to=add(s,1);if(to<=MAX)carry(s,to,`Moved # to ${s===today()?'tomorrow':fD(to)}`)},
 carryy:()=>{const T=today();lsSet('p27carry',T);carry(add(T,-1),T,'Moved # from yesterday to today')},
 carryx:()=>{lsSet('p27carry',today());render()},
 tmove:()=>{const T=today();withUndo('todo','Moved overdue to-dos to today',d=>{for(const x of d.list)if(!x.done&&x.due&&x.due<T)x.due=T},{list:[]})},
 gedit:b=>gradeDlg(b.dataset.id),
};
function addClass(name,room){mutate('tt',{},d=>{d.classes||(d.classes=[]);const used=d.classes.map(c=>c.color);d.classes.push({id:uid(),name,room,color:CLS.find(c=>!used.includes(c))||CLS[d.classes.length%CLS.length]})})}

document.addEventListener('click',e=>{
 if(tNoClick&&e.target.closest('.tchip')){tNoClick=false;return}
 if(noClick){noClick=false;if(e.target.closest('.blk')){e.preventDefault();return}}
 const b=e.target.closest('[data-a]');
 if(b&&!b.disabled&&!dform.contains(b)){ACT[b.dataset.a]?.(b);return}
 const c=e.target.closest('.col');
 if(c&&e.target===c){const r=c.getBoundingClientRect(),m=Math.floor(((e.clientY-r.top)/H*60+gS*60)/15)*15;itemDlg(c.dataset.d,null,{at:hm(Math.max(0,Math.min(23*60+45,m)))})}
});
$('#tundo').addEventListener('click',()=>{const f=undoFn;undoFn=null;$('#toast').hidden=true;f?.()});
document.addEventListener('toggle',e=>{const d=e.target;if(d.tagName==='DETAILS'&&d.dataset.id){d.open?openSteps.add(d.dataset.id):openSteps.delete(d.dataset.id)}},true);
document.addEventListener('submit',e=>{
 if(e.target===dform||e.target.id==='authf')return;
 e.preventDefault();const f=e.target,k=f.dataset.f,el=f.elements,v=(el.t?.value||'').trim();
 refocus=f.querySelector('input')?.id||null;
 if(k==='hab'){if(v)addHabit(v)}
 else if(k==='task'){if(v){const at=el.at?.value||'';addItem(f.dataset.d,tm(at)!=null?{t:v,done:false,at,dur:60}:{t:v,done:false})}}
 else if(k==='goal'){if(v&&goals().length<3)mutate('goals',{list:[]},d=>{d.list.push({id:uid(),t:v,steps:[]})})}
 else if(k==='step'){if(v)mutate('goals',{list:[]},d=>{d.list.find(x=>x.id===f.dataset.g)?.steps.push({t:v,done:false})})}
 else if(k==='todo'){if(v)addTodo({t:v,due:el.due.value,cls:el.cls.value})}
 else if(k==='tstep'){if(v)mutate('todo',{list:[]},d=>{const x=findTodo(d,f.dataset.id);if(x)(x.steps||(x.steps=[])).push({t:v,done:false})})}
 else if(k==='cd'){if(!v){toast('Give the countdown a name');return}if(!isDate(el.date.value)){toast('Pick a date for the countdown');return}mutate('cd',{list:[]},d=>{d.list.push({id:uid(),t:v,date:el.date.value,cls:el.cls.value||''})})}
 else if(k==='cls'){if(v)addClass(v,(el.room?.value||'').trim())}
 else if(k==='slot'){const a=tm(el.start.value),z=tm(el.end.value);if(a==null||z==null||z<=a){toast('The end time needs to be after the start time');return}
  const sl={id:uid(),cls:el.cls.value,day:+el.day.value,start:hm(a),end:hm(z),wk:el.wk?.value||''};
  lastSlot={cls:sl.cls,day:sl.day,start:hm(z),end:hm(Math.min(23*60+55,z+(z-a))),wk:sl.wk};refocus=null;
  mutate('tt',{},d=>{(d.slots||(d.slots=[])).push(sl)});toast(`Added ${clsOf(sl.cls)?.name||'class'} on ${WD7[sl.day]} at ${fT(a)}`)}
 else if(k==='grade'){const sc=parseFloat(el.sc.value),of=parseFloat(el.of.value),c=el.cls.value;if(!clsOf(c)){toast('Pick a subject');return}if(!(sc>=0)||!(of>0)){toast('Enter the score and what it was out of');return}
  lastGradeCls=c;mutate('grades',{list:[]},d=>{(d.list||(d.list=[])).push({id:uid(),cls:c,t:v||'Result',sc,of,w:+el.w.value||1,d:isDate(el.d.value)?el.d.value:today()})});toast(`Added ${Math.round(sc/of*100)}% for ${clsOf(c).name}`)}
 else if(k==='topic'){if(v&&!addTopics(f.dataset.c,[v]))toast('That topic is already on the list')}
 else if(k==='quick'){if(v&&quickAdd(v,f.dataset.ctx)===false)refocus=null}
 else if(k==='hol'){const fr=el.from.value;if(!isDate(fr)){toast('Pick the first day of the holiday');return}let to=el.to.value;if(!isDate(to)||to<fr)to=fr;mutate('tt',{},d=>{(d.hol||(d.hol=[])).push({id:uid(),name:v||'Holiday',from:fr,to});d.hol.sort((a,b)=>a.from<b.from?-1:1)})}
});
document.addEventListener('input',e=>{
 const t=e.target;
 if(t.dataset.qa!=null){const p=t.form?.querySelector('.qap');if(p)p.textContent=t.value.trim()?quickPreview(parseQuick(t.value,t.dataset.qa)):QHINT;return}
 if(t.dataset.search!=null){const r=$('#sres');if(r)r.innerHTML=searchHTML(t.value);return}
 if(t.id==='mnotes')mutate(t.dataset.k,{c:{}},d=>{d.notes=t.value},false);
 else if(t.dataset.top!=null)mutate(wk(st.wk),{days:{},top:[]},d=>{d.top||(d.top=[]);d.top[+t.dataset.top]=t.value},false);
 else if(t.dataset.rv)mutate(wk(t.dataset.wk||st.wk),{days:{},top:[]},d=>{d.review||(d.review={});d.review[t.dataset.rv]=t.value},false);
 else if(t.dataset.goal)mutate('goals',{list:[]},d=>{const g=d.list.find(x=>x.id===t.dataset.goal);if(g)g.t=t.value},false);
 else if(t.dataset.cname){if(t.value.trim())mutate('tt',{},d=>{const c=d.classes?.find(x=>x.id===t.dataset.cname);if(c)c.name=t.value.trim()},false)}
 else if(t.dataset.croom)mutate('tt',{},d=>{const c=d.classes?.find(x=>x.id===t.dataset.croom);if(c)c.room=t.value.trim()},false);
 else if(t.dataset.ml){const s=t.dataset.ml;mutate(mk(s),{c:{}},d=>{d.ml||(d.ml={});const k=+s.slice(8);if(t.value.trim())d.ml[k]=t.value;else delete d.ml[k]},false)}
});
document.addEventListener('change',e=>{const t=e.target;if(t.dataset.set)mutate('settings',{},d=>{d[t.dataset.set]=+t.value});
 else if(t.dataset.tg!=null){const v=Math.round(+t.value);mutate('grades',{list:[]},d=>{d.tg||(d.tg={});if(t.value!==''&&v>=1&&v<=100)d.tg[t.dataset.tg]=v;else delete d.tg[t.dataset.tg]})}
 else if(t.name==='cls'&&t.form?.dataset.f==='grade')lastGradeCls=t.value});
addEventListener('hashchange',()=>{const v=location.hash.slice(1);if(V[v]&&v!==st.view){if(v==='recap')st.rc=null;go(v)}});

/* drag to move and resize */
function startDrag(){
 if(!drag||drag.active)return;const b=drag.b,x=drag.r?reps().find(z=>z.id===drag.r):pick(drag.d,drag.i);if(!x){drag=null;return}
 drag.active=true;drag.x=x;drag.s0=tm(x.at);drag.dur0=+x.dur||60;drag.col=b.parentElement;drag.cal=b.closest('.cal');
 try{b.setPointerCapture(drag.id)}catch(e){}
 b.classList.add('drag');if(drag.type==='touch')navigator.vibrate?.(10);
}
document.addEventListener('pointerdown',e=>{
 const b=e.target.closest('.blk[data-i],.blk[data-r]');if(!b||e.button>0||!ready)return;
 drag={b,rz:e.target.classList.contains('rz'),id:e.pointerId,x:e.clientX,y:e.clientY,d:b.dataset.d,i:+b.dataset.i,r:b.dataset.r||null,active:false,type:e.pointerType};
 if(e.pointerType==='touch')drag.t=setTimeout(startDrag,350);
});
document.addEventListener('pointermove',e=>{
 if(!drag||e.pointerId!==drag.id)return;
 const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
 if(!drag.active){if(Math.hypot(dx,dy)<6)return;if(drag.type==='touch'){clearTimeout(drag.t);drag=null;return}startDrag();if(!drag)return}
 e.preventDefault();
 const b=drag.b,hs=gS,he=gE,lab=b.querySelector('span:not(.rz)');
 if(drag.rz){const nd=Math.max(15,Math.min(he*60-drag.s0,snap(drag.dur0+dy/H*60)));drag.nd=nd;b.style.height=Math.max(18,nd/60*H-2)+'px';if(lab)lab.textContent=fT(drag.s0)+'–'+fT(drag.s0+nd)}
 else{
  const c=[...drag.cal.querySelectorAll('.col')].find(c=>{const r=c.getBoundingClientRect();return e.clientX>=r.left&&e.clientX<r.right})||b.parentElement;
  if(c!==b.parentElement)c.appendChild(b);
  const s=Math.max(hs*60,Math.min(he*60-15,snap(drag.s0+dy/H*60)));drag.ns=s;drag.nc=c;
  b.style.top=(s-hs*60)/60*H+'px';b.style.left='2px';b.style.width='calc(100% - 4px)';if(lab)lab.textContent=fT(s)+'–'+fT(s+drag.dur0);
 }
});
function endDrag(e,cancel){
 if(!drag||(e&&e.pointerId!==drag.id))return;
 clearTimeout(drag.t);const g=drag;drag=null;
 if(!g.active)return;
 noClick=true;setTimeout(()=>{noClick=false},60);
 if(g.r){const r=reps().find(z=>z.id===g.r),to=g.nc?.dataset.d||g.d;if(cancel||!r){render();return}
  const it={t:r.t,done:to===g.d&&repDone(r,g.d),at:r.at,dur:+r.dur||60};if(r.cls)it.cls=r.cls;if(r.quiet)it.quiet=1;
  if(g.rz){if(g.nd==null||g.nd===g.dur0){render();return}it.dur=g.nd}else{if((g.ns==null||g.ns===g.s0)&&to===g.d){render();return}it.at=hm(g.ns??g.s0)}
  mutate('rep',{list:[]},d=>{const y=d.list.find(z=>z.id===g.r);if(y){y.sk||(y.sk={});y.sk[g.d]=1}},false);addItem(to,it);toast('Changed just this day. The rest still repeat.');return}
 const i=posOf(tasks(g.d),g.x,g.i),x=tasks(g.d)[i];
 if(cancel||!x){render();if(!cancel)toast(MOVED);return}
 const item={...x},to=g.nc?.dataset.d||g.d;
 if(g.rz){if(g.nd==null||g.nd===g.dur0){render();return}item.dur=g.nd}
 else{if((g.ns==null||g.ns===g.s0)&&to===g.d){render();return}item.at=hm(g.ns??g.s0)}
 moveItem(g.d,i,to,item);
}
document.addEventListener('pointerup',e=>endDrag(e,false));
document.addEventListener('pointercancel',e=>endDrag(e,true));
document.addEventListener('touchmove',e=>{if(drag?.active||tdrag?.active)e.preventDefault()},{passive:false});
document.addEventListener('contextmenu',e=>{if(e.target.closest('.blk'))e.preventDefault()});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&drag){const g=drag;endDrag({pointerId:g.id},true)}});


/* account, sync, import/export, install */
const standalone=matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
const ios=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
const KEY=/^(settings|habits|goals|tt|todo|cd|rep|grades|rt|tp|m\d{4}-\d{2}|w\d{4}-\d{2}-\d{2})$/;
function renderFoot(){
 const tools='<button class="lnk" data-a="settings">Settings</button><button class="lnk" data-a="exp">Copy my data</button><button class="lnk" data-a="imp">Import data</button>';
 $('#foot').innerHTML=mode==='db'
  ?`<span>Signed in as <b>${esc(email)}</b>. ${unsent.size&&saveErr?'Your latest changes are saved on this device and will sync when it can connect.':'Your planner syncs between your phone and computer.'}</span><span class="fl">${tools}<button class="lnk" data-a="out">Sign out</button></span>`
  :`<span>${store.configured?'':'Sync isn\'t set up yet, so this only saves in this browser.'}</span><span class="fl">${tools}</span>`;
}
function dataJSON(){const o={};for(const k of Object.keys(docs))if(KEY.test(k))o[k]=docs[k];return JSON.stringify({planner2027:1,docs:o})}
function importJSON(text){
 let o;try{o=JSON.parse(text)}catch(e){return -1}
 const d=o?.docs;if(!d||typeof d!=='object')return -1;let n=0;
 for(const[k,v]of Object.entries(d))if(KEY.test(k)&&v&&typeof v==='object'&&!Array.isArray(v)){docs[k]=structuredClone(v);dirty.add(k);flush(k);n++}
 return n;
}
Object.assign(ACT,{
 exp:async()=>{const j=dataJSON();try{await navigator.clipboard.writeText(j);toast('Copied your planner data. Paste it somewhere safe as a backup.')}catch(e){openDlg(`<h3>Your data</h3><p class="muted" style="margin:0">Select all of this text and copy it.</p><textarea rows="8" readonly>${esc(j)}</textarea>`,()=>{},null,'Done')}},
 imp:()=>{if(!ready){toast('Still loading your planner, one moment…');return}openDlg(`<h3>Import data</h3><p class="muted" style="margin:0">Choose a backup file, or paste the text from "Copy my data" in your Claude planner or another device. Anything with the same dates or lists gets replaced.</p><label class="fld">Backup file<input type="file" accept=".json,application/json,text/plain" data-impf></label><textarea name="j" rows="6" required placeholder="Or paste here"></textarea>`,f=>{const n=importJSON(f.j||'');if(n<0){toast('That text isn\'t planner data');return false}render();toast(`Imported ${n} section${n===1?'':'s'} of your planner`)},null,'Import')},
 reload:()=>location.reload(),
 out:async()=>{flushAll();for(let i=0;i<40&&unsent.size&&navigator.onLine;i++)await new Promise(r=>setTimeout(r,100));store.logOut()},
 hintx:()=>{$('#hint').hidden=true;try{localStorage.setItem('p27hint','1')}catch(e){}}
});

const showAuth=on=>{$('#auth').hidden=!on;$('#app').hidden=on};
let signup=false;
function authMode(s){signup=s;$('#authh').textContent=s?'Create your account':'Sign in';$('#ago').textContent=s?'Create account':'Sign in';$('#aswap').textContent=s?'Already have an account? Sign in':'New here? Create an account';$('#ap').autocomplete=s?'new-password':'current-password';$('#aforgot').hidden=s;$('#aerr').hidden=true}
const authErr=e=>({'auth/invalid-credential':'That email and password don\'t match.','auth/invalid-login-credentials':'That email and password don\'t match.','auth/wrong-password':'That email and password don\'t match.','auth/user-not-found':'No account with that email yet. Create one instead.','auth/email-already-in-use':'There\'s already an account with that email. Sign in instead.','auth/weak-password':'Use at least 6 characters for your password.','auth/invalid-email':'That email doesn\'t look right.','auth/network-request-failed':'No internet connection. Try again when you\'re online.','auth/too-many-requests':'Too many tries. Wait a minute and try again.','auth/popup-blocked':'The Google window was blocked. Allow pop-ups and try again.','auth/operation-not-allowed':'This sign-in method isn\'t turned on yet in Firebase (see the setup guide).','auth/unauthorized-domain':'This website isn\'t on Firebase\'s list of allowed domains yet (see the setup guide).'}[e?.code]||'Something went wrong. Try again.');
function authMsg(m,ok){const p=$('#aerr');p.textContent=m;p.className=ok?'muted':'late';p.hidden=false}
$('#authf').addEventListener('submit',async e=>{e.preventDefault();const em=$('#ae').value.trim(),pw=$('#ap').value;$('#ago').disabled=true;try{signup?await store.signUp(em,pw):await store.signIn(em,pw)}catch(x){authMsg(authErr(x))}$('#ago').disabled=false});
$('#aswap').addEventListener('click',()=>authMode(!signup));
$('#aforgot').addEventListener('click',async()=>{const em=$('#ae').value.trim();if(!em){authMsg('Type your email first, then tap "Forgot password".');return}try{await store.reset(em);authMsg('Check your email for a link to reset your password.',true)}catch(x){authMsg(authErr(x))}});
$('#ag').addEventListener('click',async()=>{try{await store.google()}catch(x){if(x?.code!=='auth/popup-closed-by-user'&&x?.code!=='auth/cancelled-popup-request')authMsg(authErr(x))}});
if(standalone)$('#agoogle').hidden=true;

function local(){
 mode='local';ready=true;
 try{for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k.startsWith('p27:')&&KEY.test(k.slice(4)))docs[k.slice(4)]=JSON.parse(localStorage.getItem(k))}}catch(e){}
 render();
}
function startUser(u){
 flushAll();unsub?.();unsub=null;live=false;loadErr='';for(const o of [docs,srv])for(const k of Object.keys(o))delete o[k];dirty.clear();unsent.clear();sending.clear();
 if(!u){me=null;email='';mode='loading';ready=false;authMode(false);showAuth(true);return}
 me=u.uid;email=u.email||'';showAuth(false);mode='loading';ready=false;slow=false;render();
 setTimeout(()=>{if(!ready&&me===u.uid){slow=true;render()}},8000);
 connect(u.uid,0);
}
/* if the live connection stops, Firestore doesn't bring it back by itself, so start it again. Until the planner has
   loaded once nothing can be edited: a blank planner must never be saved over the real one. */
function connect(who,fails){
 unsub=store.listen(who,snap=>{
  fails=0;loadErr='';live=!snap.metadata.fromCache;
  for(const ch of snap.docChanges()){const id=ch.doc.id;if(KEY.test(id))take(id,ch.type==='removed'?undefined:ch.doc.data())}
  tpm=null;
  if(!ready){if(snap.metadata.fromCache&&!snap.size)return;ready=true;mode='db';slow=false;adopt();render()}
  else safeRender();
  if(live)sendAll();
  schedSoon();
 },err=>{
  unsub=null;live=false;if(me!==who)return;
  const denied=err?.code==='permission-denied';
  if(!ready){loadErr=denied?'Your planner can\'t be opened: check the Firestore rules in the setup guide.':'Can\'t reach your planner right now. Your data is safe, and this keeps trying.';render()}
  else if(denied)toast('Lost access to your planner: check the Firestore rules in the setup guide.');
  setTimeout(()=>{if(me===who&&!unsub)connect(who,fails+1)},Math.min(60e3,2e3*2**Math.min(5,fails)));
 });
}
let lastToday=today();
document.addEventListener('visibilitychange',()=>{if(document.hidden){flushAll();hidAt=Date.now();return}if(Date.now()-hidAt>5e3)refresh();if(unsent.size){tries=0;sendAll()}if(today()!==lastToday){const was=lastToday;lastToday=today();if(st.day===clamp(was))st.day=clamp(today());if(ready)go(st.view)}});

async function boot(){
 const h=location.hash.slice(1);if(V[h])st.view=h;
 st.wk=monday(st.day);const d=pd(st.day);st.ym=[d.getFullYear(),d.getMonth()];
 if(ios&&!standalone){try{if(!localStorage.getItem('p27hint'))$('#hint').hidden=false}catch(e){}}
 render();
 setInterval(()=>{if(!ready||document.hidden)return;if(today()!==lastToday){if(typing()||press||dlg.open)return;const was=lastToday;lastToday=today();if(st.day===clamp(was))st.day=clamp(today());go(st.view);return}if(st.view==='day')renderNow()},30000);
 if('serviceWorker' in navigator&&location.protocol!=='file:'){
  const had=!!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange',()=>{if(had&&!dlg.open&&!document.activeElement?.matches('input,textarea,select')){flushAll();location.reload()}});
  navigator.serviceWorker.register('./sw.js').then(r=>r.update()).catch(()=>{});
 }
 if(!store.configured){local();return}
 try{await store.init()}catch(e){ // don't fall back to an empty planner that never syncs
  loadErr='Couldn\'t load sync. Check your internet connection. Your planner is safe, and it opens once you\'re back online.';render();
  addEventListener('online',()=>location.reload());setInterval(()=>{if(navigator.onLine&&!document.hidden)location.reload()},30e3);return}
 store.onUser(startUser);
}
// run after the whole module has loaded, so code further down is ready for the first render
queueMicrotask(boot);

/* reminders: this device works out the next week of reminders and saves them to
   users/{uid}/push/schedule; a scheduled GitHub Action sends the ones that are due. */
const REMD={cls:10,hw:19,cd:1,hab:0,am:0,pm:0,wr:0};
const remP=()=>({...REMD,...(docs.settings?.rem||{})});
const atMs=(s,min)=>{const d=pd(s);d.setMinutes(min);return d.getTime()};
const rid=s=>String(s).replace(/[^a-z0-9]/gi,'').slice(0,60);
function buildSchedule(){
 lcache=new Map();
 const p=remP(),now=Date.now(),T=today(),out=[],cls=+p.cls,hw=+p.hw,hab=+p.hab;
 for(let i=0;i<8;i++){const s=add(T,i);if(s>MAX)break;
  if(+p.am)out.push({id:'k'+s.replace(/-/g,'')+'a',at:atMs(s,+p.am*60),title:'Plan your day',body:'One minute to see what\'s on and pick your top 3.',ck:'am',day:s,url:'./#day'});
  if(+p.pm)out.push({id:'k'+s.replace(/-/g,'')+'p',at:atMs(s,+p.pm*60),title:'Wrap up today',body:'Tick off today, log your mood and set up tomorrow.',ck:'pm',day:s,url:'./#day'});
  if(+p.wr&&dow(s)===6)out.push({id:'z'+s.replace(/-/g,''),at:atMs(s,+p.wr*60),title:'Your week recap is ready',body:'See how your week went, then set up the next one.',url:'./#recap'});
  if(cls)for(const b of blocks(s)){if((b.k!=='c'&&b.done)||b.q)continue;out.push({id:rid('b'+s+b.k+b.s+b.t),at:atMs(s,b.s-cls),title:`${b.t} at ${fT(b.s)}`,body:(b.k==='c'?'Class starts':'Starts')+` in ${cls} min`+(b.room?' · '+b.room:''),url:'./#day'})}
  const hn=habits().filter(x=>need(x,s));
  if(hab&&hn.length)out.push({id:'h'+s.replace(/-/g,''),at:atMs(s,hab*60),title:'Habit check-in',body:'Tick off today\'s habits before bed.',hab:s,habs:hn.map(x=>x.id),url:'./#day'});
  for(const x of hn){const r=tm(x.rem);if(r==null)continue;const g=goalOf(x);out.push({id:rid('q'+x.id+s),at:atMs(s,r),title:x.name,body:g>1?`Goal today: ${g}${x.unit?' '+x.unit:''}`:'Time for this habit.',hab:s,hid:x.id,url:'./#day'})}
 }
 if(hw)for(const x of todos()){if(x.done||!isDate(x.due)||x.due<T||x.due>add(T,8))continue;const sub=clsOf(x.cls)?.name||'From your to-do list';
  if(x.due>T)out.push({id:rid('t'+x.id+x.due),at:atMs(add(x.due,-1),hw*60),title:`Due tomorrow: ${x.t}`,body:sub,url:'./#todo'});
  out.push({id:rid('u'+x.id+x.due),at:atMs(x.due,7*60+30),title:`Due today: ${x.t}`,body:sub,url:'./#todo'});
 }
 if(+p.cd)for(const x of cds()){if(!isDate(x.date)||x.date<T||x.date>add(T,8))continue;
  out.push({id:rid('c'+x.id+x.date),at:atMs(add(x.date,-1),(hw||19)*60),title:`Tomorrow: ${x.t}`,body:'Get everything ready tonight.',url:'./#todo'});
  out.push({id:rid('d'+x.id+x.date),at:atMs(x.date,7*60+30),title:`Today: ${x.t}`,body:'You\'ve got this!',url:'./#todo'});
 }
 return out.filter(x=>x.at>now-60e3).sort((a,b)=>a.at-b.at).slice(0,250);
}
let schedT=null,lastSched='',subChecked=false;
function schedSoon(){clearTimeout(schedT);schedT=setTimeout(syncSchedule,4000)}
function syncSchedule(){
 if(mode!=='db'||!me||!ready||!live)return; // only from an up-to-date planner
 ensureSub();
 const items=buildSchedule(),j=JSON.stringify(items);
 if(j===lastSched)return;lastSched=j;
 store.writePush(me,'schedule',{items,updated:Date.now()}).catch(()=>{lastSched=''});
}
setInterval(()=>{if(!document.hidden)syncSchedule()},30*60e3);

const b64u=s=>{const b=atob((s+'='.repeat((4-s.length%4)%4)).replace(/-/g,'+').replace(/_/g,'/'));return Uint8Array.from(b,c=>c.charCodeAt(0))};
const subId=e=>rid(btoa(e).slice(-48))||'device';
const device=()=>ios?'iPhone':/Android/.test(navigator.userAgent)?'Android':'Computer';
async function pushState(){
 if(ios&&!standalone)return {ok:false,why:'install'};
 if(!('serviceWorker' in navigator)||!('PushManager' in window)||!('Notification' in window))return {ok:false,why:'unsupported'};
 const reg=await navigator.serviceWorker.getRegistration();if(!reg)return {ok:false,why:'unsupported'};
 return {ok:true,reg,sub:await reg.pushManager.getSubscription(),perm:Notification.permission};
}
const saveSub=sub=>{const j=sub.toJSON();return store.writePush(me,'subs',{[subId(j.endpoint)]:{endpoint:j.endpoint,keys:j.keys,device:device(),added:Date.now()}},true)};
async function ensureSub(){if(subChecked||!me||!vapidPublicKey)return;subChecked=true;try{const s=await pushState();if(s.ok&&s.sub&&s.perm==='granted')await saveSub(s.sub)}catch(e){}}
async function enablePush(s){
 if(!vapidPublicKey){toast('Reminders aren\'t switched on for this app yet.');return false}
 const perm=await Notification.requestPermission();
 if(perm!=='granted'){toast(ios?'Notifications are off. Turn them on in iPhone Settings → Notifications → Planner.':'Notifications are blocked. Allow them for this site in your browser settings.');return false}
 const sub=s.sub||await s.reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:b64u(vapidPublicKey)});
 await saveSub(sub);lastSched='';syncSchedule();
 s.reg.showNotification('Reminders are on',{body:'This is how your planner reminders will look.',icon:'icons/icon-192.png',badge:'icons/icon-192.png',tag:'rem-on'});
 return true;
}
async function disablePush(s){if(!s.sub)return;const id=subId(s.sub.endpoint);try{await s.sub.unsubscribe()}catch(e){}await store.removeSub(me,id).catch(()=>{})}
const COVERS=[['gingham','Gingham','#2f55d4'],['polka','Polka dots','#d93d78'],['stripes','Stripes','#1f8a5b'],['spots','Spots','#b5652a'],['icy','Icy blue','#2a7fb8'],['jelly','Grape jelly','#7b4fe0']];
ACT.settings=async()=>{
 const db=mode==='db',s=db?await pushState().catch(()=>({ok:false,why:'unsupported'})):{ok:false,why:'signin'},p=remP(),on=!!(s.ok&&s.sub&&s.perm==='granted'),cov=docs.settings?.cover||'gingham';
 const opt=(name,list,v)=>`<select name="${name}">${list.map(([k,l])=>`<option value="${k}"${String(k)===String(v)?' selected':''}>${l}</option>`).join('')}</select>`;
 const hrs=(a,b,pre)=>{const r=[[0,'Off']];for(let h=a;h<=b;h++)r.push([h,(pre||'')+fT(h*60)]);return r};
 const why={install:'On iPhone, reminders only work in the installed app. In Safari tap Share → Add to Home Screen, open Planner from your home screen, then come back here.',unsupported:'This browser can\'t get reminders. Use the installed app on iPhone, or Chrome or Edge on a computer.',signin:'Sign in to use reminders.'};
 const note=!s.ok?`<p class="late" style="margin:0">${why[s.why]||why.unsupported}</p>`:s.perm==='denied'?'<p class="late" style="margin:0">Notifications are blocked for this app. Turn them on in your phone or browser settings, then come back here.</p>':'';
 openDlg(`<h3>Settings</h3>
 <section class="sset"><h4>Reminders</h4>${note}
  <label class="chk"><input type="checkbox" name="on"${on?' checked':''}${s.ok&&s.perm!=='denied'?'':' disabled'}> Send reminders to this ${ios?'iPhone':'device'}</label>
  <div class="two"><label class="fld">Classes and plans${opt('cls',[[0,'Off'],[5,'5 min before'],[10,'10 min before'],[15,'15 min before'],[30,'30 min before']],p.cls)}</label>
  <label class="fld">Homework due${opt('hw',hrs(15,21,'Night before, '),p.hw)}</label></div>
  <div class="two"><label class="fld">Countdowns${opt('cd',[[1,'Day before and morning of'],[0,'Off']],p.cd)}</label>
  <label class="fld">Habit check-in${opt('hab',hrs(17,22),p.hab)}</label></div>
  <div class="two"><label class="fld">Morning plan${opt('am',hrs(6,10),p.am)}</label><label class="fld">Evening wrap-up${opt('pm',hrs(18,22),p.pm)}</label></div>
  <label class="fld">Week recap${opt('wr',hrs(15,21,'Sunday '),p.wr)}</label>
  <p class="muted" style="margin:0">Reminders are sent about every 5 minutes, so one can arrive a few minutes early or late. Turn them on separately on each device you want them on.</p>
  <label class="chk"><input type="checkbox" name="badge"${S().badge===false?'':' checked'}> Show what's left today as a number on the app icon</label></section>
 <section class="sset"><h4>Cover</h4><div class="swr" role="radiogroup" aria-label="Cover">${COVERS.map(([k,l,c])=>`<label class="swl"><input type="radio" name="cover" value="${k}"${k===cov?' checked':''}><span class="sw" style="--s:${c}"></span><span>${l}</span></label>`).join('')}</div></section>
 <section class="sset"><h4>Day hours</h4><div class="two"><label class="fld">Day starts${opt('hs',[4,5,6,7,8,9,10,11,12].map(v=>[v,fT(v*60)]),HS())}</label><label class="fld">Day ends${opt('he',[14,15,16,17,18,19,20,21,22,23,24].map(v=>[v,v===24?'Midnight':fT(v*60)]),HE())}</label></div><p class="muted" style="margin:0">The hours your Today and Week timelines show.</p>
 <div class="two"><label class="fld">Free after school from${opt('fw',[900,930,960,990,1020,1050,1080].map(v=>[v,fT(v)]),+S().fw||960)}</label><label class="fld">Weekend plans from${opt('fe',[480,540,600,660,720].map(v=>[v,fT(v)]),+S().fe||600)}</label></div><p class="muted" style="margin:0">When you tap a to-do to plan it, it goes in the first free time after these.</p></section>
 <section class="sset"><h4>Your data</h4><p class="muted" style="margin:0">${db?'Your planner is backed up automatically once a day, and the last 14 backups are kept.':'Sign in to get automatic daily backups.'} You can also save a backup file, or bring data in from a file or the Claude planner.</p><div class="row">${db?'<button type="button" class="ghost" data-x="bk">Restore a backup</button>':''}<button type="button" class="ghost" data-x="dl">Download a backup file</button><button type="button" class="ghost" data-x="imp">Import data</button></div></section>
 <section class="sset"><h4>Account</h4>${db?`<p style="margin:0">Signed in as <b>${esc(email)}</b>. Your planner syncs between your phone and computer.</p><button type="button" class="ghost" data-x="out">Sign out</button>`:`<p style="margin:0">Not signed in, so this planner only saves in this browser.</p>`}</section>`,
 f=>{
  const rem={cls:+f.cls||0,hw:+f.hw||0,cd:+f.cd||0,hab:+f.hab||0,am:+f.am||0,pm:+f.pm||0,wr:+f.wr||0},want=!!f.on;
  mutate('settings',{},d=>{d.rem=rem;if(COVERS.some(c=>c[0]===f.cover))d.cover=f.cover;d.hs=+f.hs||7;d.he=+f.he||22;d.badge=!!f.badge;d.fw=+f.fw||960;d.fe=+f.fe||600});lastSched='';
  if(s.ok&&want&&!on)enablePush(s).then(ok=>{if(ok)toast('Reminders are on for this device')}).catch(()=>toast('Couldn\'t turn on reminders. Try again.'));
  else if(s.ok&&!want&&on)disablePush(s).then(()=>toast('Reminders are off for this device'));
  else toast('Settings saved');
 },null,'Save');
};
ACT.rem=ACT.settings;

/* move unfinished plans to another day, with one undo for both week docs */
function carry(from,to,msg){
 const L=leftOn(from);if(!L.length)return;
 undoable([...new Set([wk(from),wk(to)])],msg.replace('#',`${L.length} thing${L.length===1?'':'s'}`),()=>{
  mutate(wk(from),{days:{},top:[]},d=>{const a=d.days?.[from];if(a)for(const x of L){const j=posOf(a,x);if(j>=0)a.splice(j,1)}},false);
  mutate(wk(to),{days:{},top:[]},d=>{d.days||(d.days={});(d.days[to]||(d.days[to]=[])).push(...structuredClone(L))});
 });
}
/* number on the app icon: to-dos due today or overdue, plus today's unfinished plans */
function badge(){
 if(!ready||!('setAppBadge' in navigator))return;const T=today();
 const n=S().badge===false?0:todos().filter(x=>!x.done&&x.due&&x.due<=T).length+tasks(T).filter(x=>!x.done).length+occ(T).filter(r=>!repDone(r,T)).length;
 (n?navigator.setAppBadge(n):navigator.clearAppBadge()).catch(()=>{});
}

/* backups: the reminder sender copies users/{uid}/planner into users/{uid}/backups/{date} once a day */
const bkApi={list:uid=>store.listBackups(uid),save:(uid,id,data)=>store.saveBackup(uid,id,data)};
const bkName=b=>`${fD(b.id.slice(0,10))}${/before/.test(b.id)?`, just before a restore at ${fT(+b.id.slice(-4,-2)*60+ +b.id.slice(-2))}`:''} · ${b.n||Object.keys(b.docs||{}).length} sections`;
async function restoreBk(b){
 const cur={};for(const k of Object.keys(docs))if(KEY.test(k))cur[k]=docs[k];const d=new Date();
 try{await bkApi.save(me,`${today()}-before-restore-${pad(d.getHours())}${pad(d.getMinutes())}`,{at:Date.now(),docs:cur,n:Object.keys(cur).length})}catch(e){toast('Couldn\'t save your planner as it is now, so nothing was changed. Check your connection.');return}
 let n=0;for(const[k,v]of Object.entries(b.docs||{}))if(KEY.test(k)&&v&&typeof v==='object'&&!Array.isArray(v)){docs[k]=structuredClone(v);dirty.add(k);flush(k);n++}
 render();toast(`Restored ${n} sections from ${fD(b.id.slice(0,10))}`);
}
Object.assign(ACT,{
 bk:async()=>{
  if(mode!=='db'||!me){toast('Sign in to use backups');return}
  let l=[];try{l=await bkApi.list(me)}catch(e){toast('Couldn\'t load your backups. Check your connection.');return}
  if(!l.length){toast('No backups yet. The first one is made within a day.');return}
  openDlg(`<h3>Restore a backup</h3><p class="muted" style="margin:0">Pick a day to go back to. Your lists, and each week and month in that backup, go back to how they were then, so newer changes to them are replaced. Your planner as it is right now is saved as a backup first, so you can switch back.</p><div class="bkl">${l.map((b,i)=>`<label class="chk"><input type="radio" name="b" value="${esc(b.id)}"${i?'':' checked'}> ${esc(bkName(b))}</label>`).join('')}</div>`,
   f=>{const b=l.find(x=>x.id===f.b);if(b)restoreBk(b)},null,'Restore');
 },
 dl:()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([dataJSON()],{type:'application/json'}));a.download=`planner-backup-${today()}.json`;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},2000);toast('Saved a backup file to your downloads')},
});

/* quick add: understands things like "methods homework due fri", "gym tomorrow 5pm for 1 hr", "piano every tue 4pm" */
const relL=s=>{const r=rel(s);return /^(Today|Tomorrow|Yesterday)$/.test(r)?r.toLowerCase():r};
const QHINT='Type a plan or to-do in your own words. Try "essay due fri" or "gym tomorrow 5pm".';
const FAR='That date is outside this planner. It covers December 2026 to December 2027.';
const DAY3=['mon','tue','wed','thu','fri','sat','sun'],MON3=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
const DAYRE='(mon(?:days?)?|tue(?:s|sdays?)?|wed(?:nesdays?)?|thu(?:r|rs|rsdays?)?|fri(?:days?)?|sat(?:urdays?)?|sun(?:days?)?)',DAY1='(mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)',DAYS_RE='((?:mon|tues|wednes|thurs|fri|satur|sun)days)',SEP='(?:\\s?,\\s?(?:(?:and|&)\\s)?|\\s(?:and|&)\\s|\\s)';
const MONRE='(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
function ymd(day,mon,yr){const T=today();let y=yr?(yr<100?2000+yr:yr):+T.slice(0,4);if(day<1||day>dim(y,mon))return '';const f=()=>`${y}-${pad(mon+1)}-${pad(day)}`;if(!yr&&f()<T)y++;return f()}
/* "9am to 10:30am", "5-6pm", "11-3pm", "3:30-4:30", "from 4 to 5". Plain numbers like "pages 10 to 20" are left alone */
function timeRange(s){
 for(const m of s.matchAll(/\s(from\s|at\s)?(\d{1,2})(?::([0-5]\d))?\s?(am|pm)?(?:\s?[-–—]\s?|\s(?:to|until|till?)\s)(\d{1,2})(?::([0-5]\d))?\s?(am|pm)?(?=\s)/gi)){
  const h1=+m[2],h2=+m[5],p1=(m[4]||'').toLowerCase(),p2=(m[7]||'').toLowerCase(),t=(h,mi,p)=>(p?h%12+(p==='pm'?12:0):h)*60+(+mi||0);
  if(!(p1||p2||(m[3]&&m[6])||(/from/i.test(m[1]||'')&&h1<=12&&h2<=12)))continue;
  if((p1&&(h1<1||h1>12))||(p2&&(h2<1||h2>12))||h1>23||h2>23)continue;
  let a,b;
  if(p2&&!p1&&h1<=12){b=t(h2,m[6],p2);a=t(h1,m[3],p2);if(a>=b)a=t(h1,m[3],p2==='pm'?'am':'pm')}
  else if(p1&&!p2&&h2<=12){a=t(h1,m[3],p1);b=t(h2,m[6],p1);if(b<=a)b+=720}
  else{a=p1?t(h1,m[3],p1):pmish(m[2])*60+(+m[3]||0);b=p2?t(h2,m[6],p2):pmish(m[5])*60+(+m[6]||0);if(b<=a&&!p1&&!p2&&h2<=12)b+=720}
  if(b<=a)b+=1440;
  if(b-a>=5&&b-a<=720)return {a,dur:b-a,i:m.index,n:m[0].length};
 }
 return null;
}
/* without am or pm, 1 to 6 means the afternoon. "05:30" is taken as written */
const pmish=h=>+h>=1&&+h<=6&&!/^0/.test(h)?+h+12:+h;
function parseQuick(raw,ctx){
 // punctuation gets a space first, so "fri," and "January 26, 2027" still read as dates. It's joined up again at the end
 let s=' '+String(raw).replace(/\s+/g,' ').trim().replace(/([,;!?]|\.$)(?=\s|$)/g,' $1').replace(/(\d)\.([0-5]\d)(?=\s?[ap]m\b)/gi,'$1:$2')+' ',m;const T=today(),r={date:'',at:null,dur:null,rp:'',days:null,due:false,cls:'',out:false};
 const cut=re=>{const x=s.match(re);if(x)s=s.slice(0,x.index)+' '+s.slice(x.index+x[0].length);return x};
 if(cut(/\s(?:every\s?day|daily)(?=\s)/i))r.rp='d';
 else if(cut(/\s(?:every\s?weekday|weekdays)(?=\s)/i))r.rp='wd';
 else if(cut(/\s(?:every\s(?:2|two|other)\sweeks?|fortnightly)(?=\s)/i))r.rp='2w';
 else if(cut(/\s(?:every\s?month|monthly)(?=\s)/i))r.rp='m';
 else if((m=cut(new RegExp(`\\severy\\s(${DAYRE}(?:${SEP}${DAYRE})*)(?=\\s)`,'i')))||(!/\s(?:due|by)\s/i.test(s)&&(m=cut(new RegExp(`\\s(?:on\\s)?(${DAYS_RE}(?:${SEP}${DAYS_RE})*)(?=\\s)`,'i'))))){r.rp='w';r.days=[...new Set([...m[1].matchAll(new RegExp(DAYRE,'gi'))].map(x=>DAY3.indexOf(x[1].slice(0,3).toLowerCase())))]}
 else if(cut(/\s(?:every\sweekend|(?:on\s)?weekends)(?=\s)/i)){r.rp='w';r.days=[5,6]}
 else if(cut(/\s(?:every\s?week|weekly)(?=\s)/i))r.rp='w';
 if(cut(/\s(?:due|by)(?=\s)/i))r.due=true;
 const tr=timeRange(s);if(tr){r.at=tr.a;r.dur=tr.dur;s=s.slice(0,tr.i)+' '+s.slice(tr.i+tr.n)}
 if(tr){/* it already has a start and an end */}
 else if(m=cut(/\sfor\s(\d+(?:\.\d+)?)\s?(h|hrs?|hours?|m|mins?|minutes?)(?=\s)/i)||cut(/\s(\d+(?:\.\d+)?)\s?(h|hrs?|hours?|mins?|minutes?)(?=\s)/i)){const n=parseFloat(m[1]);r.dur=Math.max(15,Math.min(480,Math.round(/^h/i.test(m[2])?n*60:n)))}
 if(tr){}
 else if(m=cut(/\s(?:at\s)?(\d{1,2})(?::([0-5]\d))?\s?(am|pm)(?=\s)/i)){let h=+m[1]%12;if(/pm/i.test(m[3]))h+=12;r.at=h*60+(+m[2]||0)}
 else if(m=cut(/\s(?:at\s)?([01]?\d|2[0-3]):([0-5]\d)(?=\s)/)){r.at=pmish(m[1])*60+ +m[2]}
 else if(m=cut(/\sat\s(\d{1,2})(?=\s)/i)){let h=+m[1];if(h>=1&&h<=7)h+=12;if(h<24)r.at=h*60}
 else if(cut(/\s(?:at\s)?(?:noon|midday)(?=\s)/i))r.at=12*60;
 if(cut(/\s(?:today|tonight)(?=\s)/i))r.date=T;
 else if(cut(/\s(?:tomorrow|tmrw?|tmw)(?=\s)/i))r.date=add(T,1);
 else if(m=cut(/\sin\s(\d{1,3})\sdays?(?=\s)/i))r.date=add(T,+m[1]);
 else if(m=cut(/\sin\s(\d{1,2})\sweeks?(?=\s)/i))r.date=add(T,7*m[1]);
 else if(cut(/\snext\sweek(?=\s)/i))r.date=add(monday(T),7);
 else if(m=cut(/\s(20\d\d)-(\d\d)-(\d\d)(?=\s)/)){if(+m[2]>=1&&+m[2]<=12)r.date=ymd(+m[3],+m[2]-1,+m[1])}
 else if(m=cut(new RegExp(`\\s(\\d{1,2})(?:st|nd|rd|th)?\\s(?:of\\s)?${MONRE}(?:\\s?,?\\s?(20\\d\\d))?(?=\\s)`,'i')))r.date=ymd(+m[1],MON3.indexOf(m[2].slice(0,3).toLowerCase()),+m[3]||0);
 else if(m=cut(new RegExp(`\\s${MONRE}\\s(\\d{1,2})(?:st|nd|rd|th)?(?:\\s?,?\\s?(20\\d\\d))?(?=\\s)`,'i')))r.date=ymd(+m[2],MON3.indexOf(m[1].slice(0,3).toLowerCase()),+m[3]||0);
 else if(m=cut(/\s(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?(?=\s)/)){if(+m[2]>=1&&+m[2]<=12)r.date=ymd(+m[1],+m[2]-1,+m[3]||0)}
 else if(!r.rp||r.rp!=='w'||r.days){if(m=cut(new RegExp(`\\s(?:(next|this|on)\\s)?${DAY1}(?=\\s)`,'i'))){const w=DAY3.indexOf(m[2].slice(0,3).toLowerCase());let n=(w-dow(T)+7)%7;if(n===0&&r.due)n=7;if(m[1]&&m[1].toLowerCase()==='next'&&n<7&&dow(T)<=w)n+=7;r.date=add(T,n)}}
 if(r.date){r.out=r.date<MIN||r.date>MAX;r.date=clamp(r.date)}
 const low=s.toLowerCase(),cl=classes();
 const full=cl.filter(c=>low.includes(c.name.toLowerCase())).sort((a,b)=>b.name.length-a.name.length)[0];
 const part=full||cl.find(c=>c.name.toLowerCase().split(/[^a-z0-9]+/).filter(w=>w.length>=4).some(w=>new RegExp(`\\b${w}`).test(low)));
 const ini=part||cl.find(c=>{const w=c.name.split(/[^a-z0-9]+/i).filter(Boolean);return w.length>1&&new RegExp(`\\b${w.map(x=>x[0]).join('')}\\b`,'i').test(low)}); // PE
 if(ini)r.cls=ini.id;
 let t=s.replace(/\s+/g,' ').replace(/(?:\s?[,;])+(?=\s|$)/g,',').replace(/\s([!?.])(?=\s|$)/g,'$1').trim().replace(/^(?:on|at|for|and|,|-|–)\s+|\s+(?:on|at|for|and|,|-|–)$/gi,'').replace(/^[,\-–:.\s]+|[,\-–:.\s]+$/g,'').trim();
 r.t=t?t[0].toUpperCase()+t.slice(1):'';
 r.kind=r.due||(ctx==='t'&&r.at==null&&r.rp!=='d'&&r.rp!=='wd')?'todo':'plan';
 return r;
}
function quickPreview(p){
 if(p.out)return FAR;
 if(!p.t)return 'Add a few words about what it is.';
 const parts=[p.kind==='todo'?'To-do':p.rp?'Repeating plan':'Plan'];
 if(p.kind==='todo'){parts.push(p.date?'due '+rel(p.date):'no due date');if(p.dur)parts.push('takes about '+durTxt(p.dur));if(p.rp&&TRP[p.rp])parts.push(TRP[p.rp])}
 else{const day=p.date||today();if(p.rp){const spec=p.rp==='w'&&p.days?.length?{f:'w',days:p.days,n:1,from:day}:{...repSpec(p.rp,{},day),from:day};parts.push(repTxt(spec))}else parts.push(rel(day));parts.push(p.at!=null?`${fT(p.at)}–${fT(p.at+(p.dur||60))}`:'anytime')}
 const c=clsOf(p.cls);if(c)parts.push(c.name);
 return `→ ${parts.join(' · ')}: "${p.t}"`;
}
function quickAdd(text,ctx){
 const p=parseQuick(text,ctx);if(p.out){toast(FAR);return false}if(!p.t){toast('Add a few words about what it is.');return false}
 if(p.kind==='todo'){const x={id:uid(),t:p.t,due:p.date||'',cls:p.cls||'',done:false,steps:[]};if(p.dur)x.est=p.dur;if(TRP[p.rp]&&x.due)x.rp=p.rp;withUndo('todo',`Added to-do "${p.t}"${x.due?', due '+relL(x.due):''}`,d=>{d.list.push(x)},{list:[]});return true}
 const day=clamp(p.date||today()),base={t:p.t};if(p.at!=null){base.at=hm(Math.min(p.at,23*60+45));base.dur=p.dur||60}if(p.cls)base.cls=p.cls;
 if(p.rp){const spec=p.rp==='w'&&p.days?.length?{f:'w',days:p.days,n:1}:repSpec(p.rp,{},day),nr={id:uid(),...base,...spec,from:day,until:'',sk:{},dn:{}};withUndo('rep',`"${p.t}" repeats ${repTxt(nr)}`,d=>{d.list.push(nr)},{list:[]});return true}
 withUndo(wk(day),`Added "${p.t}" to ${relL(day)}${p.at!=null?' at '+fT(p.at):''}`,d=>{d.days||(d.days={});(d.days[day]||(d.days[day]=[])).push({...base,done:false})},{days:{},top:[]});
 return true;
}
const quickBox=ctx=>`<form class="qa" data-f="quick" data-ctx="${ctx}"><input id="qa-${ctx}" name="t" maxlength="160" autocomplete="off" enterkeyhint="done" data-qa="${ctx}" placeholder="${ctx==='t'?'Quick add: methods homework due fri':'Quick add: gym tomorrow 5pm, essay due fri'}" aria-label="Quick add" aria-describedby="qap-${ctx}"><button>Add</button><p class="qap muted" id="qap-${ctx}" aria-live="polite">${QHINT}</p></form>`;

/* morning plan and evening wrap-up: month doc ck = {day: {am:1, pm:1}} */
const ckDone=(s,w)=>!!docs[mk(s)]?.ck?.[+s.slice(8)]?.[w];
function ritualHTML(){
 const T=today(),n=nowMin(),x=lsGet('p27ckx');
 if(n>=4*60&&n<12*60&&!ckDone(T,'am')&&x!==T+'am')return `<div class="ritual"><span><b>Good morning!</b> Take a minute to plan your day.</span><button class="pri" data-a="ckam">Plan my day</button><button class="ghost" data-a="ckx" data-w="am">Not now</button></div>`;
 if(n>=18*60&&!ckDone(T,'pm')&&x!==T+'pm')return `<div class="ritual"><span><b>Evening wrap-up.</b> Tick off today, log your mood and set up tomorrow.</span><button class="pri" data-a="ckpm">Wrap up today</button><button class="ghost" data-a="ckx" data-w="pm">Not now</button></div>`;
 return '';
}
const ckList=a=>a.length?`<ul class="ckl">${a.join('')}</ul>`:'';
function ckAm(){
 const T=today(),bl=blocks(T).filter(b=>!(b.k!=='c'&&b.done)),due=todos().filter(x=>!x.done&&x.due&&x.due<=T),soon=todos().filter(x=>!x.done&&x.due>T&&x.due<=add(T,2)),tpd=tpDueList().slice(0,3),cd=cds().filter(x=>isDate(x.date)&&x.date>=T&&x.date<=add(T,7)),hn=habits().filter(x=>need(x,T)&&!isDone(x.id,T)),stars=tasks(T).filter(x=>x.star);
 openDlg(`<h3>Plan my day</h3><p class="muted" style="margin:0">${fD(T)}. One minute to see what's on and pick what matters.</p>
 <section class="sset"><h4>On today</h4>${bl.length?ckList(bl.map(b=>`<li><b>${fT(b.s)}</b> ${esc(b.t)}${b.room?' · '+esc(b.room):''}</li>`)):'<p class="muted" style="margin:0">Nothing on the timeline yet.</p>'}
 ${due.length?`<p class="ckh">Due today${due.some(x=>x.due<T)?' or overdue':''}</p>${ckList(due.map(x=>`<li>${esc(x.t)}${x.due<T?' <span class="late">overdue</span>':''}</li>`))}`:''}
 ${soon.length?`<p class="ckh">Due in the next 2 days</p>${ckList(soon.map(x=>`<li>${esc(x.t)} · ${rel(x.due)}</li>`))}`:''}
 ${cd.length?`<p class="ckh">Coming up</p>${ckList(cd.map(x=>{const n=daysTo(x.date);return `<li>${esc(x.t)} · ${n?`in ${n} day${n===1?'':'s'}`:'today'}</li>`}))}`:''}
 ${tpd.length?`<p class="ckh">Topics to revise</p>${ckList(tpd.map(x=>`<li>${esc(x.t)}${clsOf(x.cls)?' · '+esc(clsOf(x.cls).name):''}</li>`))}`:''}
 ${hn.length?`<p class="ckh">Habits for today</p><p style="margin:0">${hn.map(x=>esc(x.name)).join(', ')}</p>`:''}</section>
 <section class="sset"><h4>Top 3 for today</h4><p class="muted" style="margin:0">What would make today a good day? They go at the top of Anytime today with a star.</p>${[0,1,2].map(i=>`<input class="ckin" name="s${i}" maxlength="100" value="${esc(stars[i]?.t||'')}" placeholder="${['Most important','Next','Something just for you'][i]}" aria-label="Top thing ${i+1}">`).join('')}</section>`,
 f=>{
  const vals=[0,1,2].map(i=>(f['s'+i]||'').trim());
  mutate(wk(T),{days:{},top:[]},d=>{d.days||(d.days={});const a=d.days[T]||(d.days[T]=[]),old=stars.slice(0,3).map(x=>a[posOf(a,x)]),gone=new Set();vals.forEach((v,i)=>{if(old[i]){if(v)old[i].t=v;else gone.add(old[i])}else if(v&&v!==stars[i]?.t)a.push({t:v,done:false,star:1})});d.days[T]=a.filter(x=>!gone.has(x))},false);
  mutate(mk(T),{c:{}},d=>{d.ck||(d.ck={});const k=+T.slice(8);(d.ck[k]||(d.ck[k]={})).am=1});
  toast('Your day is planned. Have a good one!');
 },null,'Done');
}
function ckPm(){
 const T=today(),un=idx(T).filter(([x])=>!x.done),ro=occ(T).filter(r=>!repDone(r,T)),hn=habits().filter(x=>need(x,T)&&!isDone(x.id,T)),mo=moodOf(T),ml=docs[mk(T)]?.ml?.[+T.slice(8)]||'',T1=add(T,1),tb=T1<=MAX?blocks(T1):[],tdue=todos().filter(x=>!x.done&&x.due===T1),tcd=cds().filter(x=>x.date===T1);
 openDlg(`<h3>Wrap up today</h3>
 <section class="sset"><h4>Tick off what you did</h4>${un.length||ro.length?`<div class="ckb">${un.map(([x,i])=>`<label class="chk"><input type="checkbox" name="t${i}"> ${x.star?'★ ':''}${esc(x.t)}</label>`).join('')}${ro.map(r=>`<label class="chk"><input type="checkbox" name="r_${esc(r.id)}"> ↻ ${esc(r.t)}</label>`).join('')}</div>`:'<p style="margin:0">Everything on today\'s list is done. Nice work!</p>'}
 ${un.length&&T1<=MAX?'<label class="chk"><input type="checkbox" name="mv" checked> Move anything I didn\'t tick to tomorrow</label>':''}</section>
 ${hn.length?`<section class="sset"><h4>Habits</h4><div class="ckb">${hn.map(x=>`<label class="chk"><input type="checkbox" name="h_${esc(x.id)}"> ${esc(x.name)}${goalOf(x)>1?` (all ${goalOf(x)}${x.unit?' '+esc(x.unit):''})`:''}</label>`).join('')}</div></section>`:''}
 <section class="sset"><h4>How was today?</h4><div class="moods" role="radiogroup" aria-label="Mood">${MOODS.map(([v,l,e,c])=>`<label class="mood mr" style="--m:${c}"><input type="radio" name="mood" value="${v}"${mo===v?' checked':''}><span class="e" aria-hidden="true">${e}</span>${l}</label>`).join('')}</div><input class="ml" name="ml" maxlength="140" value="${esc(ml)}" placeholder="One line about the day (optional)" aria-label="One line about the day"></section>
 <section class="sset"><h4>Tomorrow</h4>${tb.length||tdue.length||tcd.length?ckList([...tb.slice(0,6).map(b=>`<li><b>${fT(b.s)}</b> ${esc(b.t)}</li>`),...tdue.map(x=>`<li>Due: ${esc(x.t)}</li>`),...tcd.map(x=>`<li>${esc(x.t)} is tomorrow</li>`)]):'<p class="muted" style="margin:0">Nothing planned yet. Use quick add on the Today page to add something.</p>'}</section>`,
 f=>{
  const ticks=un.filter(([,i])=>f['t'+i]);
  if(ticks.length)mutate(wk(T),{days:{},top:[]},d=>{const a=d.days?.[T];for(const[x,i]of ticks){const j=posOf(a,x,i);if(j>=0)a[j].done=true}},false);
  for(const[x]of ticks)if(x.td)syncTodo(x.td,true,false);
  const rt=ro.filter(r=>f['r_'+r.id]);if(rt.length)mutate('rep',{list:[]},d=>{for(const r of rt){const y=d.list.find(z=>z.id===r.id);if(y){y.dn||(y.dn={});y.dn[T]=1}}},false);
  for(const x of hn)if(f['h_'+x.id]){if(goalOf(x)>1)setCount(x,T,goalOf(x));else if(!isDone(x.id,T))toggle(x.id,T)}
  const v=+f.mood||0,l=(f.ml||'').trim();
  mutate(mk(T),{c:{}},d=>{const k=+T.slice(8);d.md||(d.md={});d.ml||(d.ml={});if(v)d.md[k]=v;if(l)d.ml[k]=l;else delete d.ml[k];d.ck||(d.ck={});(d.ck[k]||(d.ck[k]={})).pm=1},false);
  if(f.mv&&leftOn(T).length)carry(T,T1,'Day wrapped up. Moved # to tomorrow.');
  else{render();toast('Day wrapped up. Sleep well!')}
 },null,'Finish the day');
}

/* search across the planner */
function searchItems(){
 const out=[],T=today(),P=(type,text,sub,go,date)=>{if(text&&String(text).trim())out.push({type,text:String(text),sub:sub||'',go,date:isDate(date)?date:''})};
 for(const k of Object.keys(docs)){
  if(/^w\d/.test(k)){const w=docs[k]||{},m=k.slice(1);
   for(const[s,a]of Object.entries(w.days||{}))for(const x of a||[])P(x.ex?'Revision':'Plan',x.t,fD(s)+(tm(x.at)!=null?' · '+fT(tm(x.at)):'')+(x.done?' · done':''),'day:'+s,s);
   (w.top||[]).forEach(t=>P('Week top 3',t,'Week of '+fD(m),'week:'+m,m));
   if(w.review){P('Week review',w.review.good,'What went well · week of '+fD(m),'week:'+m,m);P('Week review',w.review.drain,'What drained me · week of '+fD(m),'week:'+m,m)}}
  else if(/^m\d/.test(k)){const md=docs[k]||{},ym=k.slice(1);
   if(md.notes)P('Month notes',md.notes,MN[+ym.slice(5)-1]+' '+ym.slice(0,4),'month:'+ym,ym+'-01');
   for(const[day,l]of Object.entries(md.ml||{})){const s=ym+'-'+pad(day);P('Day note',l,fD(s),'day:'+s,s)}}
 }
 for(const r of reps())P('Repeating',r.t,repTxt(r),'day:'+(repOn(r,T)?T:clamp(r.from)));
 for(const x of todos()){P(x.done?'Done to-do':'To-do',x.t,(x.due?'Due '+fD(x.due):'No due date')+(clsOf(x.cls)?' · '+clsOf(x.cls).name:''),'todo:',x.due);for(const s of x.steps||[])P('Step',s.t,'In '+x.t,'todo:',x.due)}
 for(const x of cds())P('Countdown',x.t,fD(x.date),'todo:',x.date);
 for(const g of goals()){P('Goal',g.t,'Year goals','year:');for(const s of g.steps||[])P('Goal step',s.t,'In '+g.t,'year:')}
 for(const h of habits())P('Habit',h.name,schTxt(h),'day:'+clamp(T));
 for(const c of classes())P('Class',c.name,c.room?'Room '+c.room:'','timetable:');
 for(const g of docs.grades?.list||[])P('Result',g.t,`${clsOf(g.cls)?.name||'Other'} · ${Math.round(+g.sc/+g.of*100)}%${g.d?' · '+fD(g.d):''}`,'grades:',g.d);
 for(const x of topics())P('Topic',x.t,(clsOf(x.cls)?.name||'Other')+(tpCur(x)?' · '+TPC[tpCur(x)][0]:''),'topics:');
 for(const r of routines())P('Routine',r.name,r.items.join(', '),'day:'+clamp(T));
 for(const h of hols())P('Holiday',h.name,fD(h.from),'day:'+h.from,h.from);
 return out;
}
function searchRun(q){
 const terms=String(q).toLowerCase().split(/\s+/).filter(Boolean);if(!terms.length)return [];const now=pd(today());
 const inT=x=>terms.every(t=>x.text.toLowerCase().includes(t)),dist=x=>x.date?Math.abs(pd(x.date)-now):9e15;
 return searchItems().filter(x=>{const h=(x.text+' '+x.sub+' '+x.type).toLowerCase();return terms.every(t=>h.includes(t))}).sort((a,b)=>(inT(b)-inT(a))||(dist(a)-dist(b))).slice(0,40);
}
function snip(text,terms){
 let t=String(text).replace(/\s+/g,' ');
 if(t.length>110){const i=Math.max(0,t.toLowerCase().indexOf(terms[0]||'')-40);t=(i?'…':'')+t.slice(i,i+110)+(i+110<t.length?'…':'')}
 const re=terms.length?new RegExp('('+terms.slice().sort((a,b)=>b.length-a.length).map(w=>w.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|')+')','gi'):null;
 return re?t.split(re).map((p,i)=>i%2?`<mark>${esc(p)}</mark>`:esc(p)).join(''):esc(t);
}
function searchHTML(q){
 const terms=String(q).toLowerCase().split(/\s+/).filter(Boolean);
 if(!terms.length)return '<p class="muted" style="margin:0">Try a subject, a homework name or a word from your notes.</p>';
 const r=searchRun(q);if(!r.length)return `<p class="muted" style="margin:0">Nothing found for "${esc(q.trim())}".</p>`;
 return r.map(x=>`<button type="button" class="sr" data-go="${esc(x.go)}"><span class="st">${esc(x.type)}</span><b>${snip(x.text,terms)}</b><small>${esc(x.sub)}</small></button>`).join('');
}
function goTo(g){const i=g.indexOf(':'),v=g.slice(0,i),a=g.slice(i+1);if(v==='day'&&isDate(a)){st.day=clamp(a);go('day')}else if(v==='week'&&isDate(a)){st.day=clamp(a);go('week')}else if(v==='month'){st.day=clamp(a+'-01');go('month')}else if(V[v])go(v)}
Object.assign(ACT,{
 search:()=>openDlg(`<h3>Search</h3><input class="sinp" name="q" type="search" data-search data-autofocus autocomplete="off" enterkeyhint="search" placeholder="Search plans, to-dos, grades, notes…" aria-label="Search your planner"><div class="sres" id="sres" aria-live="polite">${searchHTML('')}</div>`,f=>{const r=searchRun(f.q||'');if(!r[0])return false;goTo(r[0].go)},null,'Open top result'),
 ckam:()=>{if(!ready){toast('Still loading your planner, one moment…');return}ckAm()},
 ckpm:()=>{if(!ready){toast('Still loading your planner, one moment…');return}ckPm()},
 ckx:b=>{lsSet('p27ckx',today()+b.dataset.w);render()},
});
document.addEventListener('keydown',e=>{if(dlg.open||e.target.matches?.('input,textarea,select,[contenteditable]'))return;if(e.key==='/'||((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k')){e.preventDefault();ACT.search()}});

/* routines: docs.rt.list = [{id,name,items:[text],when:''|'d'|'wd'|'we',from,at,dur}]
   month doc: rd = {day:{routineId:[done step indexes]}}, ra = {day:[ids added by hand]}, rs = {day:[ids hidden]} */
const routines=()=>docs.rt?.list||[];
const dayArr=(f,s)=>docs[mk(s)]?.[f]?.[+s.slice(8)]||[];
function rtOn(r,s){if(dayArr('rs',s).includes(r.id))return false;if(dayArr('ra',s).includes(r.id))return true;if(isDate(r.from)&&s<r.from)return false;const w=dow(s);return r.when==='d'||(r.when==='wd'&&w<5&&!holOn(s))||(r.when==='we'&&w>=5)}
const rtToday=s=>routines().filter(r=>Array.isArray(r.items)&&rtOn(r,s));
const rtDone=(r,s)=>docs[mk(s)]?.rd?.[+s.slice(8)]?.[r.id]||[];
const RTWHEN=[['','Only on days I add it'],['d','Every day'],['wd','School days (Mon–Fri, not holidays)'],['we','Weekends']];
const RTW={'':'When you add it',d:'Every day',wd:'School days',we:'Weekends'};
const RTT=[
 ['School morning',['Glass of water','Shower and get dressed','Breakfast','Pack bag and lunch','Check today\'s timetable'],'wd','07:00',60],
 ['After school',['Snack and a drink','Unpack bag','Check to-dos and due dates','Homework block','Short break outside'],'wd','16:00',30],
 ['Evening wind-down',['Tidy desk','Pack bag for tomorrow','Plan tomorrow','Phone away','Read for 10 minutes'],'d','21:30',30],
 ['Exam or SAC day',['Good breakfast','Pens, calculator and ID','Quick look over notes','Water bottle','Arrive 15 minutes early'],'','',30]];
function rtCard(s){
 const L=rtToday(s),off=routines().filter(r=>!L.includes(r));
 return `<section class="card ort"><h3>Routines</h3>${L.map(r=>{const dn=rtDone(r,s),n=r.items.length,id=esc(r.id);return `<div class="rtc" id="rt-${id}"><div class="rth"><b>${esc(r.name)}</b><span class="muted">${tm(r.at)!=null?fT(tm(r.at))+' · ':''}${Math.min(dn.length,n)}/${n}</span><button class="x" data-a="rthide" data-rt="${id}" data-d="${s}" aria-label="Hide ${esc(r.name)} for this day">×</button></div>${r.items.map((t,i)=>{const on=dn.includes(i);return `<div class="task${on?' done':''}"><button class="cb${on?' on':''}" data-a="rtt" data-rt="${id}" data-i="${i}" data-d="${s}" aria-pressed="${on}" aria-label="Done: ${esc(t)}"></button><span>${esc(t)}</span></div>`}).join('')}</div>`}).join('')||`<p class="empty">${routines().length?'No routine on this day.':'Routines are checklists you reuse, like a school-morning or after-school routine.'}</p>`}
 ${off.length?`<div class="chips">${off.map(r=>`<button class="chip" data-a="rtadd" data-rt="${esc(r.id)}" data-d="${s}">+ ${esc(r.name)}</button>`).join('')}</div>`:''}
 <button class="ghost" data-a="rtman" style="margin-top:8px">${routines().length?'Edit routines':'Set up routines'}</button></section>`;
}
function rtDlg(id,tpl){
 const r=id?routines().find(x=>x.id===id):null,v=r||(tpl?{name:tpl[0],items:tpl[1],when:tpl[2],at:tpl[3],dur:tpl[4]}:{name:'',items:[],when:'',at:'',dur:30});
 openDlg(`<h3>${r?'Edit routine':'New routine'}</h3>
 <label class="fld">Name<input name="name" required maxlength="40" value="${esc(v.name)}" placeholder="e.g. After school"></label>
 <label class="fld">Steps, one per line<textarea name="items" rows="6" class="plain" placeholder="Snack&#10;Unpack bag&#10;Homework">${esc((v.items||[]).join('\n'))}</textarea></label>
 <label class="fld">Show it<select name="when">${RTWHEN.map(([k,l])=>`<option value="${k}"${k===(v.when||'')?' selected':''}>${l}</option>`).join('')}</select></label>
 <label class="fld" data-when="when=d|wd|we">Starting<input type="date" name="from" min="${MIN}" max="${MAX}" value="${esc(r?.from||clamp(today()))}"></label>
 <div class="two"><label class="fld">Time (optional)<input type="time" name="at" value="${esc(tm(v.at)!=null?v.at:'')}"></label><label class="fld">How long<select name="dur">${[10,15,20,30,45,60,90].map(m=>`<option value="${m}"${m===(+v.dur||30)?' selected':''}>${durL(m)}</option>`).join('')}</select></label></div>
 <p class="muted" style="margin:0">With a time, it shows on your timeline and you get a reminder if reminders are on. "School days" skips the holidays you set on the Timetable page.</p>`,
 f=>{const name=(f.name||'').trim(),items=(f.items||'').split('\n').map(x=>x.trim()).filter(Boolean).slice(0,20);if(!name||!items.length){toast('Give it a name and at least one step');return false}
  const o={name,items,when:['d','wd','we'].includes(f.when)?f.when:'',from:isDate(f.from)?f.from:clamp(today())};if(tm(f.at)!=null){o.at=f.at;o.dur=+f.dur||30}
  mutate('rt',{list:[]},d=>{if(r){const y=d.list.find(z=>z.id===r.id);if(y){delete y.at;delete y.dur;Object.assign(y,o)}}else d.list.push({id:uid(),...o})});
  toast(r?'Routine saved':`Added the ${name} routine`)},
 r?()=>withUndo('rt','Routine deleted',d=>{d.list=d.list.filter(z=>z.id!==r.id)},{list:[]}):null,'Save',null,'Delete routine');
}
function rtManDlg(){
 const L=routines(),ex={new:()=>rtDlg(null)};L.forEach(r=>{ex['e'+r.id]=()=>rtDlg(r.id)});RTT.forEach((t,i)=>{ex['t'+i]=()=>rtDlg(null,t)});
 const tp=RTT.map((t,i)=>[t,i]).filter(([t])=>!L.some(r=>r.name===t[0]));
 openDlg(`<h3>Routines</h3><p class="muted" style="margin:0">Checklists you reuse. They show on the Today page on the days you choose, and you tick the steps off.</p>
 ${L.map(r=>`<button type="button" class="gr" data-x="e${esc(r.id)}"><span>${esc(r.name)}<small>${RTW[r.when||'']}${tm(r.at)!=null?' · '+fT(tm(r.at)):''} · ${r.items.length} steps</small></span><em>Edit</em></button>`).join('')}
 ${tp.length?`<h4 class="ckh">Start from a template</h4><div class="chips" style="margin:0">${tp.map(([t,i])=>`<button type="button" class="chip" data-x="t${i}">+ ${esc(t[0])}</button>`).join('')}</div>`:''}
 <button type="button" class="ghost" data-x="new">Make your own</button>`,()=>{},null,'Close',ex);
}

/* to-dos on the timeline: tap a chip to auto-place it, or drag it onto a day column. Planned items carry td:<to-do id> */
let tpm=null,tdrag=null,tNoClick=false;
function tdPlanMap(){if(tpm)return tpm;tpm={};const T=today();for(const k of Object.keys(docs))if(/^w\d/.test(k))for(const[s,a]of Object.entries(docs[k]?.days||{}))for(const x of a||[])if(x.td&&s>=T&&(!tpm[x.td]||s<tpm[x.td].s))tpm[x.td]={s,at:x.at};return tpm}
const freeFrom=s=>dow(s)<5&&!holOn(s)?(+S().fw||960):(+S().fe||600);
function slotFrom(s,from,len){const busy=blocks(s).map(b=>[b.s,b.e]),hi=Math.min(HE()*60,23*60);for(let t=Math.ceil(from/15)*15;t+len<=hi;t+=15)if(!busy.some(([a,b])=>t<b&&a<t+len))return t;return null}
function planTodo(x,s,t,len){const it={t:x.t,at:hm(t),dur:len,done:false,td:x.id};if(clsOf(x.cls))it.cls=x.cls;withUndo(wk(s),`Planned "${x.t}" for ${relL(s)} at ${fT(t)}`,d=>{d.days||(d.days={});(d.days[s]||(d.days[s]=[])).push(it)},{days:{},top:[]})}
function autoPlan(id,start){
 const x=todos().find(z=>z.id===id);if(!x)return;const len=+x.est||60,T=today();let s=!isDate(start)||start<T?T:start;
 const last=x.due&&x.due>=s?(x.due>s?add(x.due,-1):s):add(s,13);
 for(;s<=last&&s<=MAX;s=add(s,1)){let from=Math.max(freeFrom(s),HS()*60);if(s===T)from=Math.max(from,nowMin()+15);const t=slotFrom(s,from,len);if(t!=null){planTodo(x,s,t,len);return}}
 toast('No free time found before it\'s due. Drag it onto the timeline instead.');
}
function trayHTML(s){
 const T=today();if(s<T)return '';const pm=tdPlanMap(),L=todos().filter(x=>!x.done&&!pm[x.id]&&(!x.due||x.due<=add(T,14))).sort((a,b)=>(a.due||'9')<(b.due||'9')?-1:(a.due||'9')>(b.due||'9')?1:0).slice(0,8);if(!L.length)return '';
 const touch=matchMedia('(pointer:coarse)').matches;
 return `<div class="tray"><p class="muted">To fit in: tap one to put it in your next free time, or ${touch?'press and hold it, then drag':'drag it'} onto the timeline.</p><div class="tchips">${L.map(x=>`<button class="tchip" data-a="tplan" data-id="${esc(x.id)}" data-d="${s}" style="--b:${clsColor(x.cls)}"><b>${esc(x.t)}</b><span>${+x.est?durTxt(+x.est):'about 1 hr'}${x.due?` · due ${relL(x.due)}`:''}</span></button>`).join('')}</div></div>`;
}
function tStart(){if(!tdrag||tdrag.active)return;tdrag.active=true;try{tdrag.c.setPointerCapture(tdrag.pid)}catch(e){}tdrag.c.classList.add('drag');if(tdrag.type==='touch')navigator.vibrate?.(10);const x=todos().find(z=>z.id===tdrag.id);tdrag.len=+x?.est||60;tdrag.t0=x?.t||''}
function tEnd(e,cancel){
 if(!tdrag||(e&&e.pointerId!==tdrag.pid))return;clearTimeout(tdrag.t);const g=tdrag;tdrag=null;g.c.classList.remove('drag');g.g?.remove();
 if(!g.active)return;tNoClick=true;setTimeout(()=>{tNoClick=false},80);if(cancel)return;
 if(!g.col){toast('Drop it on the timeline to plan it');return}
 const x=todos().find(z=>z.id===g.id);if(x)planTodo(x,g.col.dataset.d,g.m,g.len);
}
document.addEventListener('pointerdown',e=>{const c=e.target.closest('.tchip');if(!c||e.button>0||!ready)return;tdrag={c,id:c.dataset.id,pid:e.pointerId,x:e.clientX,y:e.clientY,active:false,type:e.pointerType};if(e.pointerType==='touch')tdrag.t=setTimeout(tStart,350)});
document.addEventListener('pointermove',e=>{
 if(!tdrag||e.pointerId!==tdrag.pid)return;
 if(!tdrag.active){if(Math.hypot(e.clientX-tdrag.x,e.clientY-tdrag.y)<6)return;if(tdrag.type==='touch'){clearTimeout(tdrag.t);tdrag=null;return}tStart()}
 e.preventDefault();
 const col=[...document.querySelectorAll('.cal .col')].find(c=>{const r=c.getBoundingClientRect(),cr=c.closest('.cal').getBoundingClientRect();return e.clientX>=r.left&&e.clientX<r.right&&e.clientY>=Math.max(r.top,cr.top)&&e.clientY<Math.min(r.bottom,cr.bottom)});
 if(!col){tdrag.g?.remove();tdrag.g=null;tdrag.col=null;return}
 const r=col.getBoundingClientRect(),hs=gS,he=gE,m=Math.max(hs*60,Math.min(he*60-15,snap((e.clientY-r.top)/H*60+hs*60-tdrag.len/2)));
 if(!tdrag.g){tdrag.g=document.createElement('div');tdrag.g.className='blk ghost'}
 if(tdrag.g.parentElement!==col)col.appendChild(tdrag.g);
 tdrag.g.style.cssText=`top:${(m-hs*60)/60*H}px;height:${Math.max(18,tdrag.len/60*H-2)}px;left:2px;width:calc(100% - 4px);--b:var(--acc)`;
 tdrag.g.innerHTML=`<b>${esc(tdrag.t0)}</b><span>${fT(m)}–${fT(m+tdrag.len)}</span>`;tdrag.col=col;tdrag.m=m;
 const cal=col.closest('.cal'),cr=cal.getBoundingClientRect();if(e.clientY<cr.top+40)cal.scrollTop-=14;else if(e.clientY>cr.bottom-40)cal.scrollTop+=14;
});
document.addEventListener('pointerup',e=>tEnd(e,false));
document.addEventListener('pointercancel',e=>tEnd(e,true));
Object.assign(ACT,{
 tplan:b=>{if(tNoClick)return;autoPlan(b.dataset.id,b.dataset.d)},
 rtt:b=>{const s=b.dataset.d,id=b.dataset.rt,i=+b.dataset.i;mutate(mk(s),{c:{}},d=>{const k=+s.slice(8);d.rd||(d.rd={});const m=d.rd[k]||(d.rd[k]={}),a=m[id]||(m[id]=[]),j=a.indexOf(i);if(j<0)a.push(i);else a.splice(j,1)});const r=routines().find(x=>x.id===id);if(r&&rtDone(r,s).length>=r.items.length)toast(`${r.name} done. Nice!`)},
 rtadd:b=>{const s=b.dataset.d,id=b.dataset.rt;mutate(mk(s),{c:{}},d=>{const k=+s.slice(8);d.ra||(d.ra={});d.rs||(d.rs={});const a=d.ra[k]||(d.ra[k]=[]);if(!a.includes(id))a.push(id);if(d.rs[k])d.rs[k]=d.rs[k].filter(x=>x!==id)})},
 rthide:b=>{const s=b.dataset.d,id=b.dataset.rt;withUndo(mk(s),'Hidden for this day',d=>{const k=+s.slice(8);d.ra||(d.ra={});d.rs||(d.rs={});if(d.ra[k])d.ra[k]=d.ra[k].filter(x=>x!==id);const a=d.rs[k]||(d.rs[k]=[]);if(!a.includes(id))a.push(id)},{c:{}})},
 rtgo:b=>{const id=b.dataset.rt;st.day=clamp(b.dataset.d);go('day');setTimeout(()=>{const el=document.getElementById('rt-'+id);if(el){el.scrollIntoView({block:'center'});el.classList.add('flash');setTimeout(()=>el.classList.remove('flash'),1400)}},60)},
 rtman:()=>{if(!ready){toast('Still loading your planner, one moment…');return}rtManDlg()},
});

/* finished to-dos: the month doc keeps tdn = [{d:day,i:to-do id,t:title}] so recaps still count them after "Clear done" */
function logTodo(x,on){
 const T=today(),day=isDate(x.dd)?x.dd:'';
 if(day&&docs[mk(day)]?.tdn?.some(e=>e.i===x.id))mutate(mk(day),{c:{}},d=>{d.tdn=(d.tdn||[]).filter(e=>e.i!==x.id)},false);
 if(on&&T>=MIN&&T<=MAX)mutate(mk(T),{c:{}},d=>{(d.tdn||(d.tdn=[])).push({d:+T.slice(8),i:x.id,t:x.t})},false);
}
/* tick a to-do on or off. A repeating one adds its next copy, skipping dates that have already gone by. Returns that date */
function markTodo(d,id,on){
 const x=findTodo(d,id);if(!x)return '';x.done=on;if(on)x.dd=today();else delete x.dd;
 if(!on||!TRP[x.rp]||!isDate(x.due)||x.nx)return '';
 const T=today(),dm=x.rp==='m'?+x.dm||+x.due.slice(8):0;let n=nextDue(x.due,x.rp,dm);while(n&&n<T)n=nextDue(n,x.rp,dm);
 if(!n||n>MAX)return '';
 x.nx=1;const y={id:uid(),t:x.t,due:n,cls:x.cls||'',done:false,steps:(x.steps||[]).map(s=>({t:s.t,done:false})),rp:x.rp};if(+x.est)y.est=+x.est;if(dm>28)y.dm=dm;d.list.push(y);return n;
}
/* a to-do and its block on the timeline tick together */
function syncTodo(id,on,re=true){const z=todos().find(y=>y.id===id);if(!z||!!z.done===on)return;let nx='';logTodo(z,on);mutate('todo',{list:[]},d=>{nx=markTodo(d,id,on)},re);if(nx)toast(`Next one added for ${fD(nx)}`)}
function syncPlan(id,on){const T=today();if(tasks(T).some(x=>x.td===id&&!!x.done!==on))mutate(wk(T),{days:{}},d=>{for(const x of d.days[T])if(x.td===id)x.done=on},false)}
/* what's still to do on a day, not counting time set aside for a to-do that's already finished */
const leftOn=s=>tasks(s).filter(x=>!x.done&&!(x.td&&todos().find(z=>z.id===x.td)?.done));

/* topic tracker: docs.tp.list = [{id,cls,t,log:[{d:date,c:1|2|3}]}], c is how well you know it.
   The latest rating sets when it comes back: 2 days, 5 days, or 14 then 30 then 60 days while it stays "Got it" */
const topics=()=>docs.tp?.list||[];
const TPC=[null,['Don\'t get it yet','!','#d23f28'],['Getting there','~','#ad7200'],['Got it','✓','#1f8a5b']];
const TPG=[14,30,60];
const tpLast=x=>(x.log||[])[(x.log||[]).length-1]||null;
const tpCur=x=>tpLast(x)?.c||0;
function tpNext(x){
 const last=tpLast(x);if(!last)return '';let g=0,p='';
 for(const e of x.log){if(e.c!==3){g=0;continue}if(!g||Math.round((pd(e.d)-pd(p))/864e5)>=7){g=Math.min(TPG.length,g+1);p=e.d}}
 return add(last.d,last.c===1?2:last.c===2?5:TPG[g-1]);
}
const tpExam=cls=>{const T=today();return cls?cds().filter(x=>x.cls===cls&&isDate(x.date)&&x.date>=T).sort((a,b)=>a.date<b.date?-1:1)[0]||null:null};
/* due now: subjects with an exam in the next 2 weeks first, then the topics you know least, then the longest overdue */
function tpDueList(){
 const T=today(),near={};for(const c of classes()){const e=tpExam(c.id);near[c.id]=e&&daysTo(e.date)<=14?0:1}
 return topics().map(x=>({x,n:tpNext(x)})).filter(o=>o.n&&o.n<=T).sort((a,b)=>((near[a.x.cls]??1)-(near[b.x.cls]??1))||(tpCur(a.x)-tpCur(b.x))||(a.n<b.n?-1:a.n>b.n?1:0)).map(o=>o.x);
}
function tpPlanMap(){const T=today(),r={};for(const k of Object.keys(docs))if(/^w\d/.test(k))for(const[s,a]of Object.entries(docs[k]?.days||{}))if(s>=T)for(const i of a||[])if(i.tp&&!i.done&&(!r[i.tp]||s<r[i.tp].s))r[i.tp]={s,at:i.at};return r}
function addTopics(cls,names){
 const have=new Set(topics().filter(x=>x.cls===cls).map(x=>x.t.toLowerCase())),add2=[];
 for(const raw of names){const t=String(raw).replace(/^\s*(?:[-*•–]|\d+[.)])\s+/,'').trim().slice(0,80);if(t&&!have.has(t.toLowerCase())){have.add(t.toLowerCase());add2.push({id:uid(),cls,t,log:[]})}}
 if(add2.length)mutate('tp',{list:[]},d=>{d.list.push(...add2)});
 return add2.length;
}
function tpRate(id,c){
 const x=topics().find(z=>z.id===id);if(!x||!TPC[c])return;const T=today(),log=(x.log||[]).filter(e=>e.d!==T).concat({d:T,c}).slice(-20),n=tpNext({log});
 withUndo('tp',`${x.t}: ${TPC[c][0].toLowerCase()}.${n<=MAX?` It comes back ${fD(n)}.`:''}`,d=>{const y=d.list.find(z=>z.id===id);if(y)y.log=log},{list:[]});
}
function tpPlan(id){
 const x=topics().find(z=>z.id===id);if(!x)return;const T=today(),len=30;
 for(let s=T,i=0;i<14&&s<=MAX;i++,s=add(s,1)){
  if(tasks(s).filter(z=>z.tp&&!z.done).length>=3)continue;
  let from=Math.max(freeFrom(s),HS()*60);if(s===T)from=Math.max(from,nowMin()+15);const t=slotFrom(s,from,len);if(t==null)continue;
  const it={t:`Revise ${x.t}`,at:hm(t),dur:len,done:false,tp:x.id};if(clsOf(x.cls))it.cls=x.cls;
  withUndo(wk(s),`Planned "${x.t}" for ${relL(s)} at ${fT(t)}`,d=>{d.days||(d.days={});(d.days[s]||(d.days[s]=[])).push(it)},{days:{},top:[]});return;
 }
 toast('No free time found in the next 2 weeks.');
}
const tpBtns=x=>{const cur=tpCur(x);return `<div class="tpb" role="group" aria-label="How well you know ${esc(x.t)}">${[1,2,3].map(c=>`<button data-a="tprate" data-id="${esc(x.id)}" data-c="${c}" aria-pressed="${cur===c}" aria-label="${TPC[c][0]}" title="${TPC[c][0]}" style="--t:${TPC[c][2]}">${TPC[c][1]}</button>`).join('')}</div>`};
function tpRow(x,pm,due){
 const l=tpLast(x),n=tpNext(x),p=pm[x.id],c=clsOf(x.cls),T=today();
 const when=!l?'Not rated yet':`Revised ${relL(l.d)}${p?'':n<=T?'':n<=MAX?` · back ${relL(n)}`:''}`;
 return `<div class="tpr"><div class="tpm"><button class="tt" data-a="tpedit" data-id="${esc(x.id)}">${esc(x.t)}</button><div class="meta">${due&&c?`<span class="pill" style="--b:${col(c.color)}">${esc(c.name)}</span>`:''}<span>${when}</span>${p?`<span class="pln">Planned ${relL(p.s)}${tm(p.at)!=null?' '+fT(tm(p.at)):''}</span>`:due?`<button class="ghost sm" data-a="tpplan" data-id="${esc(x.id)}">Plan 30 min</button>`:n&&n<=T?'<span class="late">Time to revise</span>':''}</div></div>${tpBtns(x)}</div>`;
}
function tpCard(){
 const L=tpDueList();if(!L.length)return '';const pm=tpPlanMap();
 return `<section class="card otp"><h3>Revise next</h3><p class="muted">Rate each one after you've gone over it.</p>${L.slice(0,3).map(x=>tpRow(x,pm,true)).join('')}<button class="ghost" data-a="tab" data-v="topics" style="margin-top:12px">${L.length>3?`See all ${L.length} due`:'All topics'}</button></section>`;
}
/* after ticking off a session planned from a topic, ask how it went (unless it was already rated today) */
function tpAsk(id){
 const x=topics().find(z=>z.id===id);if(!x||tpLast(x)?.d===today())return;
 openDlg(`<h3>How did it go?</h3><p style="margin:0">How well do you know <b>${esc(x.t)}</b> now?</p><div class="tpq" role="radiogroup" aria-label="How well you know it">${[1,2,3].map(c=>`<label style="--t:${TPC[c][2]}"><input type="radio" name="c" value="${c}"${tpCur(x)===c?' checked':''}><i aria-hidden="true">${TPC[c][1]}</i>${TPC[c][0]}</label>`).join('')}</div>`,
 f=>{if(!+f.c){toast('Pick how well you know it');return false}tpRate(id,+f.c)},null,'Save');
}
function tpDlg(id){
 const x=topics().find(z=>z.id===id);if(!x)return;const l=(x.log||[]).slice(-8).reverse(),known=!!clsOf(x.cls);
 openDlg(`<h3>Edit topic</h3><label class="fld">Topic<input name="t" required maxlength="80" value="${esc(x.t)}"></label>
 <label class="fld">Subject<select name="cls">${known?'':'<option value="" selected>Other</option>'}${classes().map(c=>`<option value="${esc(c.id)}"${c.id===x.cls?' selected':''}>${esc(c.name)}</option>`).join('')}</select></label>
 <button type="button" class="ghost" data-x="plan">Plan a 30 min session</button>
 ${l.length?`<div><p class="ckh" style="margin-top:0">When you revised it</p>${ckList(l.map(e=>`<li>${fD(e.d)} · ${TPC[e.c]?.[0]||''}</li>`))}</div>`:'<p class="muted" style="margin:0">Rate it on the Topics page to start tracking it.</p>'}`,
 f=>{const t=(f.t||'').trim();if(!t)return false;mutate('tp',{list:[]},d=>{const y=d.list.find(z=>z.id===id);if(y){y.t=t;if(f.cls)y.cls=f.cls}})},
 ()=>withUndo('tp','Topic deleted',d=>{d.list=d.list.filter(z=>z.id!==id)},{list:[]}),'Save',{plan:()=>tpPlan(id)});
}
function tpListDlg(cls){
 const c=clsOf(cls);if(!c)return;
 openDlg(`<h3>Add a list of topics</h3><p class="muted" style="margin:0">One ${esc(c.name)} topic per line. You can paste them from your study design, textbook contents or class notes.</p><textarea name="l" rows="9" class="plain" required aria-label="Topics, one per line" placeholder="Topic 1&#10;Topic 2&#10;Topic 3"></textarea>`,
 f=>{const n=addTopics(cls,(f.l||'').split('\n').slice(0,100));if(!n){toast('No new topics in that list');return false}toast(`Added ${n} topic${n===1?'':'s'} to ${c.name}`)},null,'Add topics');
}
Object.assign(ACT,{
 tprate:b=>tpRate(b.dataset.id,+b.dataset.c),
 tpplan:b=>tpPlan(b.dataset.id),
 tpedit:b=>tpDlg(b.dataset.id),
 tplist:b=>{if(!ready){toast('Still loading your planner, one moment…');return}tpListDlg(b.dataset.c)},
});
V.topics=()=>{
 const cl=classes(),L=topics(),pm=tpPlanMap(),due=tpDueList();
 const head=`<div class="row head"><div><h2>Topics</h2><p>List what you're learning, then rate each topic every time you revise it. Shaky ones come back sooner.</p></div>${clsTabs('topics')}</div>`;
 if(!cl.length&&!L.length)return head+'<div class="card"><p class="empty">Add your subjects on the Timetable page first, then list the topics for each one here.</p><button class="pri" data-a="tab" data-v="timetable">Add subjects</button></div>';
 const groups=cl.map(c=>({c,l:L.filter(x=>x.cls===c.id)})),orph=L.filter(x=>!clsOf(x.cls));if(orph.length)groups.push({c:{id:'',name:'Other',color:'#6b6f86'},l:orph});
 const n=c=>L.filter(x=>tpCur(x)===c).length,un=L.length-n(1)-n(2)-n(3);
 return head+`<div class="tplg">${[1,2,3].map(c=>`<span style="--t:${TPC[c][2]}"><i aria-hidden="true">${TPC[c][1]}</i>${TPC[c][0]}${L.length?` · ${n(c)}`:''}</span>`).join('')}${un?`<span class="muted">${un} not rated yet</span>`:''}</div>
 ${L.length?`<section class="card tpd"><h3>Revise next</h3>${due.length?due.slice(0,8).map(x=>tpRow(x,pm,true)).join('')+(due.length>8?`<p class="muted" style="margin:10px 0 0">And ${due.length-8} more in the lists below.</p>`:''):`<p class="empty" style="margin-bottom:0">${un===L.length?'Rate a few topics below and the ones to go over show up here.':'Nothing to go over right now. Topics show up here when it\'s time to revise them again.'}</p>`}</section>`:''}
 <div class="gg">${groups.map(({c,l})=>{const k=[1,2,3].map(v=>l.filter(x=>tpCur(x)===v).length),e=tpExam(c.id),d=e?daysTo(e.date):0,id=esc(c.id);
  return `<section class="card tpc" style="--b:${col(c.color)}"><div class="gh"><h3>${esc(c.name)}</h3>${l.length?`<span class="gbig" aria-label="${k[2]} of ${l.length} topics marked got it">${k[2]}/${l.length}</span>`:''}</div>
  ${l.length?`<div class="tpbar" aria-hidden="true">${[3,2,1].map(v=>k[v-1]?`<i style="flex:${k[v-1]};background:${TPC[v][2]}"></i>`:'').join('')}${l.length-k[0]-k[1]-k[2]?`<i style="flex:${l.length-k[0]-k[1]-k[2]}"></i>`:''}</div>`:''}
  ${e?`<p class="gneed">${esc(e.t)} ${d?`in ${d} day${d===1?'':'s'}`:'is today'}</p>`:''}
  ${l.length?l.map(x=>tpRow(x,pm,false)).join(''):'<p class="empty">No topics yet.</p>'}
  ${c.id?`<form class="add" data-f="topic" data-c="${id}"><input id="tpin-${id}" name="t" maxlength="80" placeholder="Add a topic" aria-label="New ${esc(c.name)} topic" autocomplete="off"><button>Add</button></form><button class="lnk" data-a="tplist" data-c="${id}">Paste a whole list</button>`:''}</section>`}).join('')}</div>`;
};

/* recap: adds up a week or a month from what's already in the planner. st.rc = {k:'w'|'m', a:any date in it} */
const rcSpan=(k,a)=>k==='m'?[...Array(dim(+a.slice(0,4),+a.slice(5,7)-1))].map((_,i)=>a.slice(0,8)+pad(i+1)):weekDays(a);
const rcShift=(k,a,n)=>{if(k==='w')return add(monday(a),7*n);const d=pd(a.slice(0,8)+'01');d.setMonth(d.getMonth()+n);return ds(d)};
const rcId=(k,a)=>k+rcSpan(k,a)[0];
const sumV=o=>Object.values(o).reduce((a,b)=>a+b,0);
function rcData(all){
 const T=today(),days=all.filter(s=>s>=MIN&&s<=T&&s<=MAX),A=days[0]||'',Z=days[days.length-1]||'',o={days,by:studyBy(days),per:days.map(s=>sumV(studyBy([s])))};
 o.study=o.per.reduce((a,b)=>a+b,0);
 o.hab=habits().map(x=>{const sn=sinceOf(x),l=days.filter(s=>s>=sn),d=l.filter(s=>isDone(x.id,s)).length;let p=weekly(x)?Math.round(l.length/7*x.per):l.filter(s=>isDone(x.id,s)||(!isSkip(x.id,s)&&!offDay(x,s)&&s!==T)).length;if(!p)p=d;return p?{x,d,p,pct:Math.min(100,Math.round(d/p*100))}:null}).filter(Boolean);
 o.hd=o.hab.reduce((a,h)=>a+Math.min(h.d,h.p),0);o.hp=o.hab.reduce((a,h)=>a+h.p,0);o.hpct=o.hp?Math.round(o.hd/o.hp*100):null;
 const linked=new Set();let things=0;
 for(const s of days){for(const x of tasks(s))if(x.done){things++;if(x.td)linked.add(x.td)}things+=occ(s).filter(r=>repDone(r,s)).length}
 for(const s of days)things+=(docs[mk(s)]?.tdn||[]).filter(e=>e&&e.d===+s.slice(8)&&!linked.has(e.i)).length;
 o.things=things;
 o.md=days.map(s=>({s,v:moodOf(s),l:String(docs[mk(s)]?.ml?.[+s.slice(8)]||'').trim()}));
 const mv=o.md.filter(m=>m.v);o.mn=mv.length;o.mood=mv.length?mv.reduce((a,m)=>a+m.v,0)/mv.length:null;
 o.tpr=0;o.up=[];
 for(const x of topics()){const l=(x.log||[]).filter(e=>e.d>=A&&e.d<=Z);if(!l.length||!A)continue;o.tpr++;const b=(x.log||[]).filter(e=>e.d<A).pop()||l[0];if(l[l.length-1].c>b.c)o.up.push(x)}
 o.gr=A?(docs.grades?.list||[]).filter(g=>+g.of>0&&g.d>=A&&g.d<=Z).sort((a,b)=>a.d<b.d?-1:1):[];
 o.any=!!(o.study||o.hd||o.things||o.mn||o.tpr||o.gr.length||o.md.some(m=>m.l));
 return o;
}
const hrsS=m=>m<60?`${Math.round(m)} min`:`${(m/60).toFixed(1).replace(/\.0$/,'')} hr${m===60?'':'s'}`;
function rcWins(o,p,k){
 const w=[],dn=s=>k==='w'?WD[pd(s).getDay()]:fD(s);
 if(p&&o.study-p.study>=15&&p.study)w.push(`You studied ${durTxt(o.study-p.study)} more than ${k==='w'?'the week before':'the month before'}.`);
 if(o.study){const i=o.per.indexOf(Math.max(...o.per));w.push(`${dn(o.days[i])} was your biggest study day, with ${durTxt(o.per[i])}.`)}
 const h=o.hab.filter(h=>h.p>=3&&h.pct>=50).sort((a,b)=>b.pct-a.pct||b.d-a.d)[0];
 if(h)w.push(`${esc(h.x.name)} was your steadiest habit: ${h.d>=h.p&&weekly(h.x)?`${h.d} times`:`${h.d} of ${h.p} ${weekly(h.x)?'times':'days'}`}.`);
 if(o.up.length)w.push(`You know ${o.up.length===1?'a topic':o.up.length+' topics'} better than before: ${o.up.slice(0,3).map(x=>esc(x.t)).join(', ')}${o.up.length>3?` and ${o.up.length-3} more`:''}.`);
 const g=o.gr.slice().sort((a,b)=>b.sc/b.of-a.sc/a.of)[0];
 if(g)w.push(`Top result: ${Math.round(g.sc/g.of*100)}% for ${esc(g.t||'a result')}${clsOf(g.cls)?` in ${esc(clsOf(g.cls).name)}`:''}.`);
 const b=o.md.filter(m=>m.v>=4).sort((a,c)=>c.v-a.v||(c.l?1:0)-(a.l?1:0))[0];
 if(b)w.push(`${dn(b.s)} was ${b.v===5?'a great':'a good'} day${b.l?`: “${esc(b.l)}”`:'.'}`);
 if(!w.length&&o.things)w.push(`You ticked off ${o.things} thing${o.things===1?'':'s'}.`);
 return w.slice(0,5);
}
function rcTry(o,k){
 if(k==='w'){const g=classes().filter(c=>+c.sg&&(o.by[c.id]||0)<+c.sg/2).sort((a,b)=>(o.by[a.id]||0)/a.sg-(o.by[b.id]||0)/b.sg)[0];if(g)return `${esc(g.name)} got ${o.by[g.id]?durTxt(o.by[g.id]):'no time'} of its ${durTxt(+g.sg)} goal. Put one session in early next week.`}
 const r=tpDueList().filter(x=>tpCur(x)===1);if(r.length)return `${esc(r[0].t)} still needs work. One 30 minute session on it would help most.`;
 const h=o.hab.filter(h=>h.p>=4&&h.pct<50).sort((a,b)=>a.pct-b.pct)[0];if(h)return `${esc(h.x.name)} was hard to keep up. Make it smaller, or set it to a few days a week.`;
 if(!o.study&&classes().length)return 'No study time was logged. The focus timer on the Today page counts it for you.';
 if(o.mn<3)return 'Log your mood in the evening and the next recap can show your good days.';
 return 'Nothing to fix. Keep doing what you\'re doing.';
}
function rcSeen(id){const l=(lsGet('p27rc')||'').split(' ').filter(Boolean);if(!l.includes(id))lsSet('p27rc',[...l,id].slice(-12).join(' '))}
function recapNudge(){
 const T=today(),n=nowMin(),w=dow(T),dn=+T.slice(8),c=[],seen=(lsGet('p27rc')||'').split(' ');
 if(dn===rcSpan('m',T).length&&n>=17*60)c.push(['m',T]);else if(dn<=2)c.push(['m',add(T,-dn)]);
 if(w===6&&n>=17*60)c.push(['w',T]);else if(w===0)c.push(['w',add(T,-1)]);
 for(const[k,a]of c){if(a<MIN||seen.includes(rcId(k,a))||!rcData(rcSpan(k,a)).any)continue;
  return `<div class="ritual"><span><b>Your ${k==='m'?MN[+a.slice(5,7)-1]:'week'} recap is ready.</b> See how it went.</span><button class="pri" data-a="rcopen" data-k="${k}" data-d="${a}">See recap</button><button class="ghost" data-a="rcx" data-w="${rcId(k,a)}">Not now</button></div>`}
 return '';
}
V.recap=()=>{
 const T=today();if(!st.rc)st.rc={k:'w',a:clamp(dow(T)===0&&add(T,-1)>=MIN?add(T,-1):T)};
 const {k,a}=st.rc,all=rcSpan(k,a),end=all[all.length-1],o=rcData(all),full=end<T||(end===T&&nowMin()>=17*60),pv=rcSpan(k,rcShift(k,a,-1));
 if(end<=T)rcSeen(rcId(k,a));
 const pd0=pv[0]>=MIN?rcData(end<=T?pv:pv.slice(0,o.days.length)):null,p=pd0?.any?pd0:null,per=k==='w'?'week':'month',b=pd(all[0]),e=pd(end);
 const canP=rcShift(k,a,-1)>=(k==='w'?monday(MIN):MIN),canN=rcShift(k,a,1)<=T&&rcShift(k,a,1)<=MAX,recent=add(end,7)>=T;
 const name=k==='m'?MN[b.getMonth()]:`${MN[b.getMonth()].slice(0,3)} ${b.getDate()} – ${MN[e.getMonth()].slice(0,3)} ${e.getDate()}`;
 const head=`<div class="row head"><div class="dn"><button class="nb" data-a="rcgo" data-n="-1" aria-label="Previous ${per}"${canP?'':' disabled'}>‹</button><div><h2>${k==='m'?`Your ${name}`:'Your week'}</h2><p>${k==='m'?b.getFullYear():name}${full?'':' · so far'}</p></div><button class="nb" data-a="rcgo" data-n="1" aria-label="Next ${per}"${canN?'':' disabled'}>›</button></div>
 <div class="seg sp" role="group" aria-label="Recap for"><button data-a="rck" data-k="w" aria-pressed="${k==='w'}">Week</button><button data-a="rck" data-k="m" aria-pressed="${k==='m'}">Month</button></div></div>`;
 if(!o.any)return head+`<div class="card"><p class="empty" style="margin:0">Nothing logged ${full?`that ${per}`:`this ${per} yet`}. Tick off plans and habits, use the focus timer or log your mood, and it all adds up here.</p></div>`;
 const cmp=(c,q,f)=>q==null?'':c>q?`<small class="up">▲ up from ${f(q)}</small>`:`<small>${end<=T?`${per} before`:`same days last ${per}`}: ${f(q)}</small>`;
 const tile=(n,l,c)=>`<div class="stat card"><b>${n}</b><span>${l}</span>${c}</div>`;
 const wins=rcWins(o,p,k),mx=Math.max(1,...Object.values(o.by));
 const bars=k==='w'?all.map(s=>[WD7[dow(s)].slice(0,2),o.per[o.days.indexOf(s)]||0]):Object.values(o.days.reduce((r,s,i)=>{const m=monday(s);(r[m]||(r[m]=[pd(s).getDate()+' '+MN[b.getMonth()].slice(0,3),0]))[1]+=o.per[i];return r},{})),bm=Math.max(30,...bars.map(x=>x[1]));
 const notes=o.md.filter(m=>m.l),nl=notes.map(m=>`<li><b>${k==='w'?WD7[dow(m.s)]:fD(m.s)}</b> ${m.v?`<span aria-label="${MOODS[m.v-1][1]}">${MOODS[m.v-1][2]}</span> `:''}${esc(m.l)}</li>`);
 const w=docs[wk(all[0])]||{},rv=w.review||{},from=end<T?T:add(end,1),to=add(from,k==='w'?6:30);
 const up=recent?[...cds().filter(x=>isDate(x.date)&&x.date>=from&&x.date<=to).map(x=>[x.date,x.t]),...todos().filter(x=>!x.done&&isDate(x.due)&&x.due>=from&&x.due<=to).map(x=>[x.due,'Due: '+x.t])].sort((x,y)=>x[0]<y[0]?-1:1).slice(0,8):[];
 return head+`<div class="stats rcs">${tile(hrsS(o.study),'studied',cmp(o.study,p?.study,hrsS))}${o.hpct!=null?tile(o.hpct+'%','of habits kept',cmp(o.hpct,p?.hpct,x=>x+'%')):''}${tile(o.things,o.things===1?'thing done':'things done',cmp(o.things,p?.things,x=>x))}${o.mood!=null?tile(`<span class="rce" aria-hidden="true">${MOODS[Math.round(o.mood)-1][2]}</span>${o.mood.toFixed(1)}`,'average mood out of 5',cmp(+o.mood.toFixed(1),p?.mood==null?null:+p.mood.toFixed(1),x=>x.toFixed(1))):''}</div>
 <div class="cols">
 <section class="card"><h3>What went well</h3>${wins.length?`<ul class="rcw">${wins.map(x=>`<li>${x}</li>`).join('')}</ul>`:'<p class="empty">A quiet one. That\'s fine too.</p>'}
  ${recent?`<p class="rct"><b>One thing to try</b>${rcTry(o,k)}</p>`:''}</section>
 <section class="card"><h3>Study</h3>${o.study?`<div class="fdays" style="grid-template-columns:repeat(${bars.length},minmax(0,1fr))" aria-hidden="true">${bars.map(([l,v])=>`<div><span class="fb"><i style="height:${Math.round(v/bm*100)}%"></i></span><span>${l}</span></div>`).join('')}</div>
  ${k==='w'?studyRows(o.by,true):[...classes().filter(c=>o.by[c.id]).map(c=>[c.name,col(c.color),o.by[c.id]]),...(o.by['']?[['No subject','#6b6f86',o.by['']]]:[])].sort((x,y)=>y[2]-x[2]).map(([n,c,m])=>`<div class="sgr" style="--b:${c}"><div class="row"><span class="pill">${esc(n)}</span><span class="muted">${durTxt(m)}</span></div><div class="bar"><i style="width:${Math.round(m/mx*100)}%;background:var(--b)"></i></div></div>`).join('')}`:'<p class="empty">No study time logged. The focus timer and ticked-off study plans count here.</p>'}
  ${o.tpr?`<p class="gneed">${o.tpr} topic${o.tpr===1?'':'s'} revised${o.up.length?`, ${o.up.length} going better`:''}</p>`:''}</section>
 ${o.hab.length?`<section class="card"><h3>Habits</h3>${o.hab.slice().sort((x,y)=>y.pct-x.pct).map(h=>`<div class="rch" ${habOf(h.x)}><div class="row"><span>${esc(h.x.name)}</span><b>${h.d}/${h.p}${h.pct>=100?' ✓':''}</b></div><div class="bar"><i style="width:${h.pct}%;background:var(--h)"></i></div></div>`).join('')}</section>`:''}
 <section class="card"><h3>Mood</h3>${o.mn?(k==='w'?`<div class="rcm">${all.map(s=>{const v=moodOf(s);return `<div><span class="e"${v?` role="img" aria-label="${MOODS[v-1][1]}"`:' aria-label="Not logged"'}>${v?MOODS[v-1][2]:'·'}</span>${WD7[dow(s)].slice(0,2)}</div>`}).join('')}</div>`:MOODS.slice().reverse().map(([v,l,em,c])=>{const n=o.md.filter(m=>m.v===v).length;return n?`<div class="rch" style="--h:${c}"><div class="row"><span><span aria-hidden="true">${em}</span> ${l}</span><b>${n} day${n===1?'':'s'}</b></div><div class="bar"><i style="width:${Math.round(n/o.mn*100)}%;background:var(--h)"></i></div></div>`:''}).join('')):'<p class="empty">No moods logged.</p>'}
  ${nl.length?(nl.length>7?`<ul class="rcn">${nl.slice(-7).join('')}</ul><details><summary>Earlier days (${nl.length-7})</summary><ul class="rcn">${nl.slice(0,-7).join('')}</ul></details>`:`<ul class="rcn">${nl.join('')}</ul>`):''}</section>
 ${o.gr.length?`<section class="card"><h3>Results</h3>${o.gr.map(g=>`<div class="rcg"><span>${esc(g.t||'Result')}<small>${esc(clsOf(g.cls)?.name||'Other')} · ${fD(g.d)}</small></span><b>${Math.round(g.sc/g.of*100)}%</b></div>`).join('')}</section>`:''}
 <section class="card"><h3>Your words</h3>${k==='w'?`<label class="fld">What went well?<textarea id="rv-good" data-rv="good" data-wk="${all[0]}" rows="2">${esc(rv.good||'')}</textarea></label><label class="fld" style="margin-top:8px">What drained me?<textarea id="rv-drain" data-rv="drain" data-wk="${all[0]}" rows="2">${esc(rv.drain||'')}</textarea></label>`:`<label class="fld">Month notes<textarea id="mnotes" data-k="${mk(all[0])}" rows="5" placeholder="Wins, lessons, what to change next month">${esc(docs[mk(all[0])]?.notes||'')}</textarea></label>`}</section>
 ${recent?`<section class="card"><h3>Coming up</h3>${up.length?`<ul class="ckl">${up.map(([d,t])=>`<li><b>${rel(d)}</b> ${esc(t)}</li>`).join('')}</ul>`:`<p class="empty" style="margin-bottom:0">Nothing due in the next ${k==='w'?'week':'month'}.</p>`}${k==='w'&&add(all[0],7)<=MAX?'<button class="pri" data-a="rcplan" style="margin-top:14px">Plan next week</button>':''}</section>`:''}
 </div>`;
};
Object.assign(ACT,{
 rcopen:b=>{st.rc={k:b.dataset.k==='m'?'m':'w',a:b.dataset.d};go('recap')},
 rcx:b=>{rcSeen(b.dataset.w);render()},
 rck:b=>{const T=today(),k=b.dataset.k,l=rcSpan(st.rc.k,st.rc.a);if(k===st.rc.k)return;const z=l[l.length-1];st.rc={k,a:clamp(z>T?T:k==='m'&&l[0]<MIN?z:l[0]<MIN?MIN:k==='w'?z:l[0])};render()},
 rcgo:b=>{st.rc={k:st.rc.k,a:rcShift(st.rc.k,st.rc.a,+b.dataset.n)};render()},
 rcplan:()=>{const m=add(monday(st.rc.a),7);if(m>MAX)return;go('week');st.wk=m;refocus='top0';render();$('#top0')?.scrollIntoView({block:'center'})},
});
