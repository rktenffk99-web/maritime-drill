// v5.76~5.78: 선박안전관리사 3급 개념 학습 — 한 흐름으로 배우고, 조금 뒤에 떠올리고, 다르게 다시 묻는다.
// · 새 카드: 읽고 '다음'. 카드 2~3장마다 확인 문제 하나. 새 카드를 다 읽은 뒤(항해 새 문제를 사이에 두고)
//   방금 배운 카드를 빈칸으로 떠올린다 — 읽자마자 묻지 않아야 떠올리기가 연습이 된다.
// · 복습(다음 날부터): 빈칸 떠올리기 + 숫자를 바꾼 O·X(숫자가 없으면 아직 안 푼 문제), 헷갈리는 숫자,
//   틀렸던 항해 문제를 섞는다.
// · 보기 가리기는 답이 짧아 떠올릴 수 있는 문제에만. '아닌 것' 문제는 긍정 판정 질문으로 보기마다 O/X.
// · 화면: 위는 닫기 + 진행 막대 + 남은 개수, 아래는 같은 자리의 버튼 한 줄. PC는 키보드로도 푼다.
// 하루 분량(짧게·보통·길게)과 기록은 이 기기에만 저장하고, 틀린 문제는 기존 오답 노트에도 넣는다.
(function(global){
  'use strict';
  const W=()=>global.__mdSsmWritten;
  // v5.81: 'md_'로 시작해야 Drive 동기화·백업에 들어간다(옛 이름 기록은 ssm-written.js가 옮긴다).
  const KEY='md_ssm_cards_v1';
  const PLAN_KEY='md_ssm_daily_v1';
  const INTERVALS=[1,3,7,21,60];
  const PLANS={
    short:{label:'짧게',review:8,num:4,navDue:4,navNew:3,cards:4},
    normal:{label:'보통',review:16,num:8,navDue:8,navNew:5,cards:8},
    long:{label:'길게',review:30,num:12,navDue:15,navNew:10,cards:14},
  };
  // 한 단계에 걸리는 대략의 시간(초) — 첫 화면의 '약 N분'.
  const SEC={read:20,recall:10,follow:12,num:10,check:30,nav:30};
  const DAY=86400000;
  const today=()=>Math.floor((Date.now()-new Date().getTimezoneOffset()*60000)/DAY);
  const shuffle=list=>{const a=list.slice();for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
  const MARKERS=['①','②','③','④'];
  // 판정 질문이 따로 없는 문제(항해 기출 등): 보기가 문장이고 '옳은/옳지 않은 것'을 물으면 '~으로 맞는가?'로 판정.
  const STMT_NEG=/\s*(?:으로|로)?\s*(?:옳지\s*않은|틀린|적절하지\s*않은|맞지\s*않는|바르지\s*않은|잘못된)\s*것은\s*\??\s*$/;
  const STMT_POS=/\s*(?:으로|로)?\s*(?:옳은|맞는|바른|적절한)\s*것은\s*\??\s*$/;
  // 보기 없이 떠올릴 수 없는 물음(여럿 중 고르기)은 보기를 가리지 않는다.
  const NO_HIDE=/(해당하는 것|해당되는 것|옳은 것|맞는 것|바른 것|적절한 것|가장 적절|가장 알맞|연결|고른 것|짝지|아닌 것|않은 것|틀린 것|먼 것|포함되는 것|속하는 것|순서)/;

  // ── 기록(카드·숫자·항해·본 문제) ──
  function load(){try{const v=JSON.parse(localStorage.getItem(KEY)||'{}');return v&&typeof v==='object'&&!Array.isArray(v)?v:{}}catch(error){return {}}}
  function save(map){try{localStorage.setItem(KEY,JSON.stringify(map))}catch(error){}}
  const cardKey=(n,part,i)=>`${n}:${part}:${i}`;
  const refKey=ref=>cardKey(ref.n,ref.part,ref.i);
  const factKey=f=>`f:${f.n}:${f.part}:${f.i}:${f.k}:${f.j}`;
  const navKey=q=>`nav:${typeof pqid==='function'?pqid(q):[q._year,q._short,q['회차'],q['과목'],q['번호']].join('|')}`;
  function gradeKey(k,ok){
    const map=load(),old=map[k],prev=old||{box:-1,due:0,seen:0};
    const box=ok?Math.min(prev.box+1,INTERVALS.length-1):0;
    const rec={box,due:today()+(ok?INTERVALS[box]:1),seen:(prev.seen||0)+1,last:today()};
    const first=old?old.first:today();if(first!=null)rec.first=first;
    // v5.81: 헷갈린(틀린) 횟수 — '자주 헷갈린 카드'로 모아 다시 본다.
    const miss=(Number(prev.miss)||0)+(ok?0:1);if(miss)rec.miss=miss;
    map[k]=rec;save(map);
  }
  function markSeen(n,num){const map=load();map[`qs:${n}:${num}`]=today();save(map)}
  // 오늘 처음 배운 개수(하루 분량에서 뺀다).
  function firstToday(test){const map=load(),t=today();return Object.keys(map).filter(k=>test(k)&&map[k]&&map[k].first===t).length}
  function itemsOf(c){
    return [...(c.core||[]).map((item,i)=>({n:c.n,part:'core',i,item})),...(c.more||[]).map((item,i)=>({n:c.n,part:'more',i,item}))];
  }
  const factsOf=c=>(c.facts||[]).map(f=>({...f,n:c.n}));
  function learnedCount(c){const map=load();return itemsOf(c).filter(r=>(map[refKey(r)]||{}).box>=1).length}
  function activeChapters(){
    const w=W(),skip=w.elective()==='항해'?'산업안전관리':null;
    return w.chapters().filter(c=>c.subject!==skip&&c.core);
  }
  function dueRefs(){
    const map=load(),t=today(),out=[];
    activeChapters().forEach(c=>itemsOf(c).forEach(r=>{const s=map[refKey(r)];if(s&&s.due<=t)out.push(r)}));
    return out;
  }
  // 복습할 카드: 기한이 가장 많이 지난 것부터.
  function reviewRefs(limit){
    const map=load();
    return dueRefs().map((r,k)=>({r,k,due:map[refKey(r)].due})).sort((a,b)=>a.due-b.due||a.k-b.k).slice(0,limit).map(x=>x.r);
  }
  function unseenRefs(limit){
    const map=load(),out=[];
    for(const c of activeChapters())for(const r of itemsOf(c)){if(out.length>=limit)return out;if(!map[refKey(r)])out.push(r)}
    return out;
  }
  function nextChapter(){
    const map=load();
    return activeChapters().find(c=>itemsOf(c).some(r=>!map[refKey(r)]))||null;
  }
  // 숫자 기준: 이미 배운 카드의 것만. 기한이 된 것 먼저, 새것은 하루 몫만큼.
  function pickFacts(limit,freshAllow,skip){
    const map=load(),t=today(),due=[],fresh=[];
    activeChapters().forEach(c=>factsOf(c).forEach(f=>{
      const ck=cardKey(f.n,f.part,f.i);
      if(!map[ck]||(skip&&skip.has(ck)))return;
      const s=map[factKey(f)];
      if(!s)fresh.push(f);else if(s.due<=t)due.push(f);
    }));
    const out=shuffle(due).slice(0,limit);
    return out.concat(shuffle(fresh).slice(0,Math.max(0,Math.min(limit-out.length,freshAllow))));
  }
  const dailyFacts=()=>pickFacts(PLANS.normal.num,PLANS.normal.num);
  const navDueCount=()=>{const map=load(),t=today();return Object.keys(map).filter(k=>k.startsWith('nav:')&&map[k].due<=t).length};

  // ── 하루 분량 ──
  function planKey(){try{const v=localStorage.getItem(PLAN_KEY);if(PLANS[v])return v}catch(error){}return 'normal'}
  function setPlan(k){if(!PLANS[k])return;try{localStorage.setItem(PLAN_KEY,k)}catch(error){}W().renderHome()}
  function todayPlan(extra){
    const P=PLANS[planKey()],isCard=k=>/^\d+:/.test(k);
    const cardsLeft=extra?P.cards:Math.max(0,P.cards-firstToday(isCard));
    const factsLeft=extra?P.num:Math.max(0,P.num-firstToday(k=>k.startsWith('f:')));
    const navNewLeft=extra?P.navNew:Math.max(0,P.navNew-firstToday(k=>k.startsWith('nav:')));
    const nav=W().elective()==='항해';
    // 오늘 복습하는 카드의 숫자는 그 카드의 변형 O·X로 묻으므로 '헷갈리는 숫자'에서는 뺀다.
    const reviews=reviewRefs(P.review);
    return {
      review:reviews.length,
      reviews,
      facts:pickFacts(P.num,factsLeft,new Set(reviews.map(refKey))),
      navDue:nav?Math.min(navDueCount(),P.navDue):0,
      navNew:nav?navNewLeft:0,
      cards:unseenRefs(cardsLeft).length,
      cardLimit:cardsLeft,
    };
  }
  function minutesOf(T){
    const s=T.review*(SEC.recall+SEC.follow)+T.facts.length*SEC.num+(T.navDue+T.navNew)*SEC.nav+T.cards*(SEC.read+SEC.recall+SEC.check/2);
    return Math.max(1,Math.round(s/60));
  }

  // ── 숫자 바꾸기(변형 O·X, 헷갈리는 숫자) ──
  const numValue=s=>parseFloat(String(s).replace(/,/g,''));
  function fmtNum(v,like){
    const r=Math.round(v*10)/10;
    const txt=Number.isInteger(r)?String(r):r.toFixed(1);
    return /,/.test(like)&&r>=1000?Number(r).toLocaleString('en-US'):txt;
  }
  function unitPool(unit){
    const pool=[];
    W().chapters().forEach(c=>(c.facts||[]).forEach(f=>{if(f.unit===unit)pool.push({num:f.num,n:c.n,f:{...f,n:c.n}})}));
    return pool;
  }
  // 바꿔 넣을 숫자: 같은 단위의 다른 장 기준 먼저(어디서 나온 숫자인지 src로 기억 — 해설에 쓴다),
  // 모자라면 만든 숫자(src 없음).
  // 크기가 가까운 숫자일수록 헷갈린다: 다른 장의 같은 단위 숫자 가운데 크기가 가까운 것들에서 고른다.
  function altPicks(fact,count){
    const v=numValue(fact.num),seen=new Set([v]),out=[];
    const gap=x=>fact.unit==='연도'?Math.abs(x-v):Math.abs(Math.log(Math.max(x,1e-6))-Math.log(Math.max(v,1e-6)));
    const uniq=[],took=new Set([v]);
    shuffle(unitPool(fact.unit)).sort((a,b)=>(a.n===fact.n)-(b.n===fact.n)).forEach(p=>{const x=numValue(p.num);if(!took.has(x)&&x>0){took.add(x);uniq.push({p,x})}});
    const close=uniq.sort((a,b)=>(a.p.n===fact.n)-(b.p.n===fact.n)||gap(a.x)-gap(b.x)).slice(0,Math.max(count*2,6));
    shuffle(close).forEach(({p,x})=>{if(out.length<count&&!seen.has(x)){seen.add(x);out.push({num:p.num,src:p.f})}});
    const synth=fact.unit==='연도'?[v+10,v-10,v+4,v-4,v+20]:[v*2,v/2,v*3,v+1,v-1,v*10,v+2];
    shuffle(synth).forEach(x=>{if(out.length<count&&x>0&&!seen.has(x)){seen.add(x);out.push({num:fmtNum(x,fact.num),src:null})}});
    return out.slice(0,count);
  }
  const altNums=(fact,count)=>altPicks(fact,count).map(p=>p.num);
  const swapNum=(fact,num)=>fact.ans.replace(fact.num,num);
  function lineWith(fact,replacement){
    const c=W().chapterOf(fact.n),item=(c[fact.part]||[])[fact.i],segs=String(item.t[fact.k]).split('**');
    segs[fact.j]=replacement;return {item,segs};
  }

  // ── 문제 모양: 판정(O/X)·보기 가리기 ──
  const choiceTexts=q=>q['선택지'].map(o=>String(typeof pastChoiceText==='function'?pastChoiceText(o):o));
  function withRo(text){
    const ch=text.charCodeAt(text.length-1);
    if(ch<0xAC00||ch>0xD7A3)return text+'(으)로';
    const jong=(ch-0xAC00)%28;
    return text+(jong===0||jong===8?'로':'으로');
  }
  // {prompt, neg}: neg면 답이 아닌 세 보기가 O(답은 X), 아니면 답 하나만 O.
  function judgeSpec(q){
    if(q['판정'])return {prompt:q['판정'],neg:true};
    const texts=choiceTexts(q),avg=texts.reduce((s,t)=>s+t.length,0)/texts.length;
    if(avg<12)return null;
    const stem=String(q['문제']).trim();
    for(const [re,neg] of [[STMT_NEG,true],[STMT_POS,false]]){
      if(!re.test(stem))continue;
      const head=stem.replace(re,'').replace(/^다음\s*중\s*/,'').trim();
      return {prompt:head.length>=4?`${withRo(head)} 맞는가?`:'맞는 설명인가?',neg};
    }
    return null;
  }
  const truthOf=(q,spec,i)=>spec.neg?i!==q['정답']:i===q['정답'];
  function hideable(q){
    if(judgeSpec(q))return false;
    return Math.max(...choiceTexts(q).map(t=>t.length))<=14&&!NO_HIDE.test(String(q['문제']));
  }

  // ── 세션 만들기 ──
  let S=null,ended=false,lastAfter=null;
  function ssmQuestion(n,num){
    const w=W(),p=w.examOf(n);if(!p)return null;
    const q=p.questions.find(x=>Number(x['번호'])===Number(num));
    if(!q||!w.usable(p,q))return null;
    return {...q,_year:p.meta.year,_short:p.meta.gradeShort,_session:n,'회차':n};
  }
  const qOfStep=st=>st.type==='nav'?st.q:ssmQuestion(st.n,st.num);
  // 카드에 걸린 문제 하나: 아직 안 푼 것 먼저, 없으면 가장 오래전에 푼 것.
  function pickQuestion(refs,used,map){
    const cands=[];
    refs.forEach(r=>(r.item.q||[]).forEach(num=>{const id=`${r.n}:${num}`;if(!used.has(id)&&ssmQuestion(r.n,num))cands.push({r,num,id,seen:map[`qs:${id}`]})}));
    if(!cands.length)return null;
    const fresh=cands.filter(c=>c.seen==null);
    const pick=fresh.length?fresh[Math.floor(Math.random()*fresh.length)]:cands.sort((a,b)=>a.seen-b.seen)[0];
    used.add(pick.id);
    return {type:'q',ref:pick.r,n:pick.r.n,num:pick.num};
  }
  // 복습 카드의 두 번째 물음: 숫자가 있으면 숫자를 바꾼 O·X, 없으면 아직 안 푼 문제(보기 순서 섞음).
  function reviewFollowUp(ref){
    const c=W().chapterOf(ref.n);
    const facts=factsOf(c).filter(f=>f.part===ref.part&&f.i===ref.i);
    if(facts.length){
      const fact=facts[Math.floor(Math.random()*facts.length)];
      const truth=Math.random()<0.5,alt=truth?null:altPicks(fact,1)[0];
      if(truth||alt)return [{type:'ox',ref,fact,truth,alt,shown:truth?fact.ans:swapNum(fact,alt.num)}];
    }
    const q=pickQuestion([ref],new Set(),load());
    return q?[{...q,kind:'review',shuffled:true}]:[];
  }
  // 복습 순서: 카드 4장씩 떠올리고, 그 카드의 변형 물음은 한 묶음 뒤에 낸다(떠올린 직후면 너무 쉽다).
  // 헷갈리는 숫자·항해 복습은 묶음 사이사이에.
  function reviewSteps(refs,extras){
    const B=4,steps=[],rest=shuffle(extras),follow=new Map(refs.map(r=>[refKey(r),reviewFollowUp(r)]));
    const later=chunk=>chunk.flatMap(r=>follow.get(refKey(r)));
    let prev=[];
    for(let i=0;i<refs.length;i+=B){
      const chunk=refs.slice(i,i+B);
      chunk.forEach(r=>steps.push({type:'recall',ref:r,mode:'review'}));
      steps.push(...later(prev),...rest.splice(0,2));
      prev=chunk;
    }
    steps.push(...rest,...later(prev));
    return steps;
  }
  // 새 카드 묶음: 장마다 카드 2장(마지막은 3장까지)마다 확인 문제 하나 → 사이 문제(항해) → 모두 떠올리기.
  function newBlock(refs,filler){
    const steps=[],used=new Set(),map=load(),groups=[];
    refs.forEach(r=>{let g=groups.find(x=>x.n===r.n);if(!g){g={n:r.n,refs:[]};groups.push(g)}g.refs.push(r)});
    groups.forEach(g=>{
      const chunks=[];for(let i=0;i<g.refs.length;i+=2)chunks.push(g.refs.slice(i,i+2));
      if(chunks.length>1&&chunks[chunks.length-1].length===1)chunks[chunks.length-2].push(...chunks.pop());
      chunks.forEach(chunk=>{
        chunk.forEach(r=>steps.push({type:'read',ref:r}));
        const check=pickQuestion(chunk,used,map);
        if(check)steps.push({...check,kind:'check'});
      });
    });
    steps.push(...filler);
    refs.forEach((r,k)=>steps.push({type:'recall',ref:r,mode:'new',k:k+1,of:refs.length}));
    return steps;
  }
  function numStep(fact){
    const picks=altPicks(fact,3);if(picks.length<3)return null;
    const opts=shuffle([{text:fact.ans,pick:null},...picks.map(p=>({text:swapNum(fact,p.num),pick:p}))]);
    return {type:'num',fact,choices:opts.map(o=>o.text),picks:opts.map(o=>o.pick),answer:opts.findIndex(o=>!o.pick)};
  }
  async function loadNavigation(){
    if(W().elective()!=='항해'||typeof ensurePastDataForSubject!=='function')return [];
    try{await ensurePastDataForSubject('navi3')}catch(error){showToast('항해 문제를 불러오지 못해 이번에는 빼고 진행합니다.');return []}
    const seen=new Set(),out=[];
    getPastExamsForSubject('navi3').sort((a,b)=>(a.meta.gradeShort==='navi3'?0:1)-(b.meta.gradeShort==='navi3'?0:1)).forEach(p=>p.questions.forEach(q=>{
      if(q['과목']!=='항해'||(typeof mdSourceQuestionUsable==='function'&&!mdSourceQuestionUsable(p,q)))return;
      const sig=String(q['문제']).replace(/\s+/g,'');if(seen.has(sig))return;seen.add(sig);
      out.push({...q,_year:p.meta.year,_short:p.meta.gradeShort,_session:p.meta.session,'회차':p.meta.session});
    }));
    return out;
  }
  async function navigationSteps(dueLimit,newLimit){
    if(!dueLimit&&!newLimit)return {due:[],fresh:[]};
    const all=await loadNavigation();if(!all.length)return {due:[],fresh:[]};
    const map=load(),t=today();
    const due=shuffle(all.filter(q=>{const s=map[navKey(q)];return s&&s.due<=t})).slice(0,dueLimit);
    const fresh=shuffle(all.filter(q=>!map[navKey(q)])).slice(0,newLimit);
    const years=[...new Set([...due,...fresh].map(q=>q._year))];
    if(years.length&&typeof ensurePastExplainForYears==='function'){try{await ensurePastExplainForYears(years)}catch(error){}}
    return {due:due.map(q=>({type:'nav',q,review:true,shuffled:true})),fresh:fresh.map(q=>({type:'nav',q}))};
  }
  // ── v5.81: 하던 학습 저장 — 단계를 넘길 때마다 저장하고, 닫았다가 같은 날 '이어서 하기'로 같은 자리부터.
  // 진행 중인 한 판은 이 기기에만 둔다(이름이 md_로 시작하지 않아 동기화하지 않음). 카드·문제 기록은 바로 동기화된다.
  const SESSION_KEY='md-ssm-session-v581';
  const refOut=r=>r?{n:r.n,part:r.part,i:r.i}:null;
  const factOut=f=>f?{n:f.n,part:f.part,i:f.i,k:f.k,j:f.j}:null;
  function packStep(st){
    const o={type:st.type};
    ['mode','k','of','kind','shuffled','order','n','num','truth','shown','choices','answer','review'].forEach(x=>{if(st[x]!==undefined)o[x]=st[x]});
    if(st.ref)o.ref=refOut(st.ref);
    if(st.fact)o.fact=factOut(st.fact);
    if(st.alt)o.alt={num:st.alt.num,src:factOut(st.alt.src)};
    if(st.picks)o.picks=st.picks.map(p=>p?{num:p.num,src:factOut(p.src)}:null);
    if(st.type==='nav')o.nav=navKey(st.q);
    return o;
  }
  function refIn(o){if(!o)return null;const c=W().chapterOf(o.n),item=c&&(c[o.part]||[])[o.i];return item?{n:o.n,part:o.part,i:o.i,item}:null}
  function factIn(o){if(!o)return null;const c=W().chapterOf(o.n),f=c&&(c.facts||[]).find(x=>x.part===o.part&&x.i===o.i&&x.k===o.k&&x.j===o.j);return f?{...f,n:o.n}:null}
  function saveSession(){
    if(!S)return;
    const cur=S.steps[S.idx],idx=cur&&S.answers[S.idx]?S.idx+1:S.idx;
    if(idx>=S.steps.length){clearSession();return}
    const cards={};Object.entries(S.cards).forEach(([k,r])=>{cards[k]={recall:r.recall,wrong:r.wrong,settled:!!r.settled}});
    const answers={};Object.entries(S.answers).forEach(([k,a])=>{answers[k]={ok:!!a.ok}});
    try{localStorage.setItem(SESSION_KEY,JSON.stringify({v:1,day:today(),after:S.after,idx,steps:S.steps.map(packStep),cards,answers}))}catch(error){}
  }
  function clearSession(){try{localStorage.removeItem(SESSION_KEY)}catch(error){}}
  function savedSession(){
    try{
      const v=JSON.parse(localStorage.getItem(SESSION_KEY)||'null');
      if(!v||v.v!==1||!Array.isArray(v.steps)||typeof v.idx!=='number')return null;
      if(v.day!==today()){clearSession();return null}
      return v.idx<v.steps.length?v:null;
    }catch(error){return null}
  }
  async function resumeSession(){
    const w=W(),saved=savedSession();
    if(!saved){showToast('이어서 할 학습이 없습니다.');w.renderHome();return}
    if(!await w.loadData()){showToast('데이터를 불러오지 못했습니다.');return}
    let navMap=new Map();
    if(saved.steps.some(o=>o.type==='nav')){
      if(typeof renderPastLoading==='function')renderPastLoading('하던 학습을 불러오는 중입니다');
      const all=await loadNavigation();all.forEach(q=>navMap.set(navKey(q),q));
      const years=[...new Set(saved.steps.filter(o=>o.type==='nav').map(o=>(navMap.get(o.nav)||{})._year).filter(Boolean))];
      if(years.length&&typeof ensurePastExplainForYears==='function'){try{await ensurePastExplainForYears(years)}catch(error){}}
    }
    const steps=[];
    for(const o of saved.steps){
      const st={...o};delete st.nav;
      if(o.ref&&!(st.ref=refIn(o.ref)))return broken();
      if(o.fact&&!(st.fact=factIn(o.fact)))return broken();
      if(o.alt)st.alt={num:o.alt.num,src:factIn(o.alt.src)};
      if(o.picks)st.picks=o.picks.map(p=>p?{num:p.num,src:factIn(p.src)}:null);
      if(o.type==='nav'&&!(st.q=navMap.get(o.nav)))return broken();
      if(o.type==='q'&&!qOfStep(st))return broken();
      steps.push(st);
    }
    const last={};steps.forEach((st,i)=>{if(st.ref)last[refKey(st.ref)]=i});
    const cards={};Object.entries(saved.cards||{}).forEach(([k,r])=>{const st=steps.find(x=>x.ref&&refKey(x.ref)===k);if(st)cards[k]={ref:st.ref,recall:r.recall,wrong:r.wrong||0,settled:!!r.settled}});
    const answers={};Object.entries(saved.answers||{}).forEach(([k,a])=>{answers[k]={ok:!!a.ok,marks:[]}});
    S={steps,idx:saved.idx,after:saved.after,last,cards,answers,revealed:new Set(),open:false,marks:[],cursor:0};
    ended=false;lastAfter=saved.after;
    render();
    function broken(){clearSession();showToast('하던 학습을 다시 만들 수 없어 새로 시작합니다.');w.renderHome()}
  }
  function begin(steps,after){
    steps=steps.filter(s=>!(s.type==='q'||s.type==='nav')||qOfStep(s));
    if(!steps.length){showToast('학습할 내용이 없습니다.');W().renderHome();return}
    const last={};steps.forEach((s,i)=>{if(s.ref)last[refKey(s.ref)]=i});
    S={steps,idx:0,after,last,cards:{},answers:{},revealed:new Set(),open:false,marks:[],cursor:0};
    ended=false;lastAfter=after;
    saveSession();
    render();
  }
  async function chapterSession(n){
    const w=W();if(!await w.loadData()){showToast('데이터를 불러오지 못했습니다.');return}
    const c=w.chapterOf(n);if(!c||!c.core){w.startChapter(n,'study');return}
    begin(newBlock(itemsOf(c),[]),{kind:'chapter',n,title:`${c.label} ${c.title}`});
  }
  async function todaySession(extra){
    const w=W();if(!await w.loadData()){showToast('데이터를 불러오지 못했습니다.');return}
    extra=extra===true;
    if(typeof renderPastLoading==='function')renderPastLoading('오늘의 개념 학습을 준비하는 중입니다');
    const T=todayPlan(extra);
    const nav=await navigationSteps(T.navDue,T.navNew);
    // 복습(카드 떠올리기 → 한 묶음 뒤 변형 물음, 헷갈리는 숫자, 항해 복습) 먼저, 새 카드는 그 뒤에.
    const steps=reviewSteps(shuffle(T.reviews),[...T.facts.map(numStep).filter(Boolean),...nav.due]);
    const refs=unseenRefs(T.cardLimit);
    steps.push(...(refs.length?newBlock(refs,nav.fresh):nav.fresh));
    if(!steps.length){showToast('오늘 할 것이 없습니다. 장을 골라 다시 볼 수 있어요.');w.renderHome();return}
    begin(steps,{kind:'today',title:'오늘의 개념 학습'});
  }

  // ── 화면 ──
  function ensureStyle(){
    W().ensureSummaryStyle();
    if(document.getElementById('ssm-concept-style'))return;
    const st=document.createElement('style');st.id='ssm-concept-style';
    st.textContent=[
      // 학습 중에는 앱 위쪽 상태 줄과 자동 신고 줄을 숨기고, 위·아래 고정 막대만 둔다.
      'body.md-ssm-session #md-app-toolbar{display:none}',
      'body.md-ssm-session #md-report-row,body.md-ssm-session #md-report-btn,body.md-ssm-session #md-report-list-btn{display:none!important}',
      'body.md-ssm-session #app{padding-top:0;padding-bottom:calc(104px + env(safe-area-inset-bottom))}',
      '.ssm-top{position:sticky;top:0;z-index:40;display:flex;align-items:center;gap:12px;height:60px;margin:0 0 6px;background:#EAF0F7;box-shadow:0 1px 0 #D8E1EC}',
      '.ssm-close{flex:none;display:inline-flex;align-items:center;gap:4px;height:40px;padding:0 12px;border:1px solid #CBD5E1;border-radius:10px;background:#fff;font:inherit;font-size:14px;font-weight:800;color:#334155;cursor:pointer}',
      '.ssm-prog{flex:1;height:8px;border-radius:8px;background:#D7E0EB;overflow:hidden}.ssm-prog i{display:block;height:100%;border-radius:8px;background:var(--ssm-c);transition:width .2s}',
      '.ssm-left{flex:none;min-width:56px;text-align:right;font-size:13px;font-weight:800;color:#475569}',
      '.ssm-bar{position:fixed;left:0;right:0;bottom:0;z-index:40;background:rgba(248,250,252,.97);border-top:1px solid #D8E1EC;padding:10px 16px calc(10px + env(safe-area-inset-bottom))}',
      '.ssm-bar-in{max-width:688px;margin:0 auto;display:flex;gap:8px}',
      'html.md-view-compact .ssm-bar-in{max-width:456px}html.md-view-wide .ssm-bar-in{max-width:932px}',
      '@media(max-width:480px){.ssm-bar{padding-left:12px;padding-right:12px}}',
      '.ssm-btn{flex:1;min-height:52px;border-radius:12px;border:2px solid var(--ssm-c);background:var(--ssm-c);color:#fff;font:inherit;font-size:16px;font-weight:800;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:8px}',
      '.ssm-btn.line{background:#fff;color:var(--ssm-c)}.ssm-btn.red{background:#fff;border-color:#DC2626;color:#DC2626}.ssm-btn.green{background:#fff;border-color:#059669;color:#059669}',
      '.ssm-btn[disabled]{background:#E2E8F0;border-color:#E2E8F0;color:#64748B;cursor:default}',
      '.ssm-btn.big{font-size:22px;font-weight:900}',
      '.ssm-kbd{display:none;font-size:11px;font-weight:700;padding:1px 6px;border-radius:5px;border:1px solid currentColor;opacity:.75}',
      '@media (hover:hover) and (pointer:fine){.ssm-kbd{display:inline-block}}',
      '.ssm-step{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:4px 2px 10px;font-size:12px;color:#64748B;font-weight:700}',
      '.ssm-chip{display:inline-block;font-size:12px;font-weight:800;padding:3px 10px;border-radius:999px;color:#fff;background:var(--ssm-c)}',
      '.ssm-chip.soft{background:#E0F2FE;color:#075985}.ssm-chip.amber{background:#FEF3C7;color:#92400E}.ssm-chip.slate{background:#E2E8F0;color:#334155}',
      '.ssm-guide{font-size:13px;color:#475569;margin:2px 2px 10px;line-height:1.6}',
      '.ssm-blank{display:inline-block;min-width:3.2em;padding:0 6px;margin:0 1px;border:0;border-bottom:2px solid #F59E0B;background:#FEF3C7;color:transparent;border-radius:3px;font:inherit;font-weight:800;cursor:pointer;line-height:1.4}',
      '.ssm-blank.gap{cursor:default;color:transparent}',
      '.ssm-hide .ssm-t{filter:blur(6px);user-select:none}',
      '.ssm-tag{display:inline-block;font-size:11px;font-weight:800;padding:2px 8px;border-radius:999px;margin-bottom:8px}',
      '.ssm-stem{font-size:17px;line-height:1.7;white-space:pre-wrap;word-break:keep-all;overflow-wrap:anywhere}',
      '.ssm-prompt{font-size:17px;font-weight:800;line-height:1.6;margin:2px 0 4px;word-break:keep-all}',
      '.ssm-sub{font-size:12px;color:#64748B;margin-bottom:12px;line-height:1.6}',
      '.ssm-choice{display:flex;gap:8px;width:100%;text-align:left;padding:13px 14px;margin:0 0 8px;border:2px solid #E5E7EB;border-radius:12px;background:#fff;font:inherit;font-size:15px;line-height:1.6;color:var(--text);cursor:pointer}',
      '.ssm-choice b{flex:none}.ssm-choice.ok{background:#D1FAE5;border-color:#10B981;color:#065F46}.ssm-choice.no{background:#FEE2E2;border-color:#DC2626;color:#991B1B}',
      '.ssm-cover{padding:18px 14px;border:2px dashed #CBD5E1;border-radius:12px;color:#64748B;font-size:14px;text-align:center;line-height:1.6}',
      '.ssm-judge{display:flex;gap:8px;align-items:center;padding:10px 12px;margin:0 0 8px;border:2px solid #E5E7EB;border-radius:12px;background:#fff}',
      '.ssm-judge .tx{flex:1;font-size:15px;line-height:1.6;min-width:0;word-break:keep-all;overflow-wrap:anywhere}',
      '.ssm-judge.ok{background:#F0FDF4;border-color:#10B981}.ssm-judge.no{background:#FEF2F2;border-color:#DC2626}',
      '@media (hover:hover) and (pointer:fine){.ssm-judge.cur{border-color:#94A3B8;box-shadow:0 0 0 2px #E2E8F0}}',
      '.ssm-ox{flex:none;width:48px;height:44px;border-radius:10px;border:2px solid #CBD5E1;background:#fff;font:inherit;font-weight:900;font-size:17px;cursor:pointer;color:#475569}',
      '.ssm-ox.on{border-color:var(--ox);background:var(--ox);color:#fff}.ssm-ox[disabled]{cursor:default}',
      '.ssm-verdict{font-size:12px;font-weight:800;margin-top:3px}',
      '.ssm-fb{border-radius:14px}.ssm-fb .hd{font-weight:900;font-size:15px;margin-bottom:6px}',
      '.ssm-why{font-size:14px;line-height:1.7;color:#1F2937}.ssm-why-k{font-size:12px;font-weight:900;color:#475569;margin:10px 0 3px}.ssm-why-k:first-child{margin-top:2px}.ssm-why-k span{font-weight:700;color:#64748B;margin-left:4px}',
      '.ssm-why-line{font-size:14px;line-height:1.7}.ssm-why-list{margin:0;padding-left:18px}.ssm-why-list li{margin:4px 0}.ssm-why-list .ssm-why-line{font-size:13px;color:#475569}',
      '.ssm-why-num{font-weight:900;color:#0F172A}',
      '.ssm-rel{margin-top:10px;border-top:1px dashed #CBD5E1;padding-top:8px}.ssm-rel summary{cursor:pointer;font-size:13px;font-weight:800;color:#334155}',
      '.ssm-report{display:block;margin:10px 0 0 auto;border:0;background:transparent;color:#64748B;font:inherit;font-size:12px;text-decoration:underline;cursor:pointer}',
      // 첫 화면 '오늘 할 것'
      '.ssm-today-hd{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:15px;font-weight:800;margin-bottom:12px}',
      '.ssm-segs{display:inline-flex;background:#EEF2F7;border-radius:10px;padding:3px}',
      '.ssm-seg{border:0;background:transparent;font:inherit;font-size:13px;font-weight:800;color:#475569;padding:6px 12px;border-radius:8px;cursor:pointer;min-height:34px}',
      '.ssm-seg.on{background:#fff;color:#0F172A;box-shadow:0 1px 2px rgba(15,23,42,.18)}',
      '.ssm-today-min{font-size:30px;font-weight:900;line-height:1.2;color:#0F172A}',
      '.ssm-today-counts{font-size:15px;color:#334155;margin:6px 0 14px}.ssm-today-counts .dot{margin:0 8px;color:#94A3B8}',
      '.ssm-start{width:100%;margin:0;padding:15px;font-size:17px;font-weight:900}',
      '.ssm-learned{margin-top:14px;font-size:12px;color:#64748B;font-weight:700}',
      '.ssm-learned-bar{height:6px;background:#E2E8F0;border-radius:6px;margin-top:6px;overflow:hidden}.ssm-learned-bar i{display:block;height:6px}',
      '.ssm-learned b{color:#0F172A}.ssm-learned-note{font-size:11px;color:#94A3B8;font-weight:600;margin-top:5px}',
      '.ssm-record{margin-top:8px;font-size:13px;color:#334155;font-weight:700;display:flex;flex-wrap:wrap;align-items:center;gap:2px}.ssm-record .dot{margin:0 8px;color:#94A3B8}',
      '.ssm-linkbtn{display:block;margin:10px auto 0;border:0;background:transparent;font:inherit;font-size:13px;font-weight:700;color:#475569;text-decoration:underline;cursor:pointer}',
      '.ssm-linkbtn.inline{display:inline;margin:0;padding:0;color:#B45309;font-size:13px}',
    ].join('');
    document.head.appendChild(st);
  }
  function setChrome(on){
    document.body.classList.toggle('md-ssm-session',on);
    if(on)currentMode='ssm-concept';
    app.style.setProperty('--ssm-c',W().color());
  }
  const step=()=>S&&S.steps[S.idx];
  function topBar(done){
    const total=S?S.steps.length:1,left=done?0:total-S.idx,pct=done?100:Math.round(S.idx/total*100);
    return `<div class="ssm-top"><button type="button" class="ssm-close" onclick="mdSsmConceptQuit()" aria-label="학습 닫기">${icon('close',14)} 닫기</button>
      <div class="ssm-prog" role="progressbar" aria-label="진행" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><i style="width:${pct}%"></i></div>
      <span class="ssm-left">${done?'끝':`남은 ${left}`}</span></div>`;
  }
  const kbd=label=>`<span class="ssm-kbd">${label}</span>`;
  const btn=(label,action,cls='',key='')=>`<button type="button" class="ssm-btn ${cls}" onclick="${action}">${label}${key?kbd(key):''}</button>`;
  const waitBtn=(label,key='')=>`<button type="button" class="ssm-btn" disabled>${label}${key?kbd(key):''}</button>`;
  function where(n){const c=n&&W().chapterOf(n);return c?`${W().esc(c.subject)} · ${W().esc(c.label)} ${W().esc(c.title)}`:''}
  function stepLine(chip,cls,place){return `<div class="ssm-step"><span class="ssm-chip ${cls}">${chip}</span>${place?`<span>${place}</span>`:''}</div>`}
  function clozeLine(text,seen,k){
    const w=W();
    return String(text).split('**').map((part,i)=>{
      if(!(i%2))return w.withTerms(part,seen);
      const id=`${k}-${i}`;
      return S.revealed.has(id)?`<b class="ssm-hl">${w.esc(part)}</b>`:`<button type="button" class="ssm-blank" aria-label="빈칸 보기" onclick="mdSsmConceptReveal('${id}')">${w.esc(part)}</button>`;
    }).join('');
  }
  function tagHtml(part){
    return part==='core'?`<span class="ssm-tag" style="background:var(--ssm-c);color:#fff">꼭 외울 것</span>`:`<span class="ssm-tag" style="background:#E2E8F0;color:#475569">한 번 읽어 둘 것</span>`;
  }
  const hasBlanks=ref=>ref.item.t.some(line=>line.includes('**'));
  function cardHtml(ref,cloze){
    const w=W(),seen=new Set(),item=ref.item;
    const blanks=hasBlanks(ref);
    const lines=item.t.map((line,k)=>`<li>${cloze&&blanks?clozeLine(line,seen,k):w.richLine(line,seen)}</li>`).join('');
    const hidden=cloze&&!blanks&&!S.revealed.has('all');
    return `<div class="card${hidden?' ssm-hide':''}" style="border-top:3px solid var(--ssm-c)">${tagHtml(ref.part)}
      <div class="ssm-h" style="font-size:18px">${w.richLine(item.h,seen)}${item.p?`<span class="ssm-pg">교재 ${w.esc(item.p)}쪽</span>`:''}</div>
      <ul class="ssm-t">${lines}</ul></div>`;
  }
  function blanksLeft(ref){
    if(!hasBlanks(ref))return S.revealed.has('all')?0:1;
    let left=0;ref.item.t.forEach((line,k)=>String(line).split('**').forEach((part,i)=>{if(i%2&&!S.revealed.has(`${k}-${i}`))left++}));
    return left;
  }
  // 한 단계의 화면: {body, bar, keys}. keys는 PC 키보드가 부르는 동작.
  function view(st){
    if(st.type==='read'){
      return {body:stepLine('새 카드','',where(st.ref.n))+cardHtml(st.ref,false),
        bar:btn('다음','mdSsmConceptNext()','','Space'),keys:{next:advance}};
    }
    if(st.type==='recall'){
      const left=blanksLeft(st.ref);
      const chip=st.mode==='review'?'복습 · 떠올리기':`떠올리기 ${st.k} / ${st.of}`;
      const guide=left?(hasBlanks(st.ref)?'빈칸에 들어갈 말을 떠올린 뒤 확인하세요. 빈칸을 하나씩 눌러도 됩니다.':'내용을 떠올린 뒤 확인하세요.'):'떠올렸나요? 솔직하게 고르면 다시 볼 때를 맞춰 드립니다.';
      return {body:stepLine(chip,st.mode==='review'?'soft':'',where(st.ref.n))+`<p class="ssm-guide">${guide}</p>`+cardHtml(st.ref,true),
        bar:left?btn('확인',"mdSsmConceptReveal('*')",'','Space'):btn('헷갈림','mdSsmConceptGrade(false)','red','X')+btn('떠올림','mdSsmConceptGrade(true)','','O'),
        keys:left?{next:()=>reveal('*')}:{o:()=>gradeCard(true),x:()=>gradeCard(false)}};
    }
    if(st.type==='ox')return oxView(st);
    if(st.type==='num')return numView(st);
    return questionView(st);
  }
  function render(){
    ensureStyle();setChrome(true);
    const st=step();
    if(!st){renderEnd();return}
    const v=view(st);S.keys=v.keys||{};
    app.innerHTML=topBar(false)+`<div class="ssm-main">${v.body}</div><div class="ssm-bar"><div class="ssm-bar-in">${v.bar}</div></div>`;
    if(typeof window.scrollTo==='function')window.scrollTo(0,0);
  }

  // 문제(3급·항해 공통)
  function explainHtml(q){
    if(q._short==='ssm'){
      const e=global.MD_EXPLAIN&&global.MD_EXPLAIN[`${q._year}|${q._short}|${q['회차']}|${q['과목']}|${q['번호']}`];
      return e&&e.html?`<div style="font-size:14px;line-height:1.7">${e.html}</div>`:'';
    }
    return typeof renderExplainBlock==='function'?renderExplainBlock(q,{compact:true}):'';
  }
  function orderOf(st,q){
    if(!st.order)st.order=st.shuffled?shuffle(q['선택지'].map((_,i)=>i)):q['선택지'].map((_,i)=>i);
    return st.order;
  }
  function questionView(st){
    const w=W(),q=qOfStep(st);
    const text=s=>global.MDEnglishWordPopup?global.MDEnglishWordPopup.html(q,s):w.esc(s);
    const choiceText=o=>text(typeof pastChoiceText==='function'?pastChoiceText(o):o);
    const a=S.answers[S.idx],order=orderOf(st,q),spec=judgeSpec(q);
    const chip=st.type==='nav'?(st.review?'항해 복습':'항해'):st.kind==='review'?'복습 문제':st.kind==='check'?'확인 문제':'문제';
    const place=st.type==='nav'?`3급 항해사 기출 ${w.esc(q._year)}년 ${w.esc(q['회차'])}회`:where(st.n);
    const fig=global.__mdFigureImages&&q._short!=='ssm'?global.__mdFigureImages.html(q):'';
    let main='',bar='',keys={};
    if(spec){
      const marks=a?a.marks:S.marks,done=q['선택지'].filter((_,i)=>typeof marks[i]==='boolean').length;
      if(!a&&(S.cursor==null||typeof S.marks[order[S.cursor]]==='boolean')){const free=order.findIndex(i=>typeof S.marks[i]!=='boolean');S.cursor=free<0?S.cursor:free}
      const rows=order.map((i,d)=>{
        const mark=marks[i],truth=truthOf(q,spec,i);
        const cls=a?(mark===truth?' ok':' no'):(d===S.cursor?' cur':'');
        const ox=(v,l,color)=>`<button type="button" class="ssm-ox${mark===v?' on':''}" style="--ox:${color}" ${a?'disabled':''} aria-label="${MARKERS[d]} ${l}" onclick="mdSsmConceptMark(${i},${v})">${l}</button>`;
        const verdict=a?`<div class="ssm-verdict" style="color:${truth?'#047857':'#B91C1C'}">${truth?'O — 맞음':'X — 아님'}${mark===truth?'':' · 내 판정이 틀림'}</div>`:'';
        return `<div class="ssm-judge${cls}"><div class="tx"><b style="margin-right:6px">${MARKERS[d]}</b>${choiceText(q['선택지'][i])}${verdict}</div>${ox(true,'O','#059669')}${ox(false,'X','#DC2626')}</div>`;
      }).join('');
      // 원래 문제('~아닌 것은?')는 판정을 마친 뒤에만 보여 준다 — 부정이 겹치지 않게.
      const original=`<div class="ssm-sub" style="margin:4px 0 0">원래 문제: ${text(q['문제'])}</div>`;
      main=`<div class="card" style="border-left:3px solid var(--ssm-c)">
          <div class="ssm-sub" style="margin:0 0 2px">보기마다 O/X로 판정하세요</div>
          <div class="ssm-prompt">${text(spec.prompt)}</div>${fig}
          <div style="height:8px"></div>${rows}${a?original:''}</div>`;
      if(a){bar=btn('다음','mdSsmConceptNext()','','Space');keys={next:advance}}
      else{
        bar=done<4?waitBtn(`네 보기를 O/X로 판정 (${done}/4)`,'O · X'):btn('확인','mdSsmConceptJudge()','','Space');
        keys={next:done<4?null:judge,o:()=>markCursor(true),x:()=>markCursor(false),row:d=>{S.cursor=d;render()}};
      }
    }else{
      const hide=hideable(q)&&!S.open&&!a;
      const choices=hide?`<div class="ssm-cover">보기를 가렸습니다. 답을 먼저 떠올려 보세요.</div>`:order.map((i,d)=>{
        let cls='';if(a){if(i===q['정답'])cls=' ok';else if(i===a.pick)cls=' no'}
        return `<button type="button" class="ssm-choice${cls}" ${a?'disabled':''} onclick="mdSsmConceptAnswer(${i})"><b>${MARKERS[d]}</b><span>${choiceText(q['선택지'][i])}</span></button>`;
      }).join('');
      main=`<div class="card" style="border-left:3px solid var(--ssm-c)">
          <div class="ssm-stem" style="margin-bottom:14px">${text(q['문제'])}</div>${fig}${choices}</div>`;
      if(a){bar=btn('다음','mdSsmConceptNext()','','Space');keys={next:advance}}
      else if(hide){bar=btn('보기 열기','mdSsmConceptOpen()','','Space');keys={next:openChoices}}
      else{bar=waitBtn('보기를 고르세요','1~4');keys={choose:d=>answer(order[d])}}
    }
    const fb=a?`<div class="card ssm-fb" style="background:${a.ok?'#F0FDF4':'#FEF2F2'}"><div class="hd" style="color:${a.ok?'#065F46':'#991B1B'}">${a.ok?(spec?'네 보기 모두 맞게 판정했습니다':'정답'):(spec?`판정 ${a.miss}개가 틀렸습니다 — 오답 노트에 담았습니다`:'오답 — 오답 노트에 담았습니다')}</div>${explainHtml(q)}
      <button type="button" class="ssm-report" onclick="mdSsmConceptReport()">문제 신고</button></div>`:'';
    return {body:stepLine(chip,st.type==='nav'?'slate':st.kind==='review'?'soft':'',place)+main+fb,bar,keys};
  }
  // ── 숫자 문제 해설: 이 카드의 기준(원문·교재 쪽), 다른 숫자가 실제로 나오는 곳, 관련 문제 해설 ──
  function factSource(f){
    const w=W(),c=f&&w.chapterOf(f.n),item=c&&(c[f.part]||[])[f.i];
    return item?{c,item,line:w.richLine(item.t[f.k],new Set())}:null;
  }
  function plainText(html){return String(html||'').replace(/<[^>]+>/g,' ').replace(/&nbsp;/g,' ').replace(/\s+/g,' ')}
  function relatedExplain(fact){
    const src=factSource(fact);if(!src||!global.MD_EXPLAIN)return '';
    const keys=[`${fact.num}${fact.unit}`,`${fact.num} ${fact.unit}`,fact.ans];
    for(const num of src.item.q||[]){
      const q=ssmQuestion(fact.n,num);if(!q)continue;
      const e=global.MD_EXPLAIN[`${q._year}|${q._short}|${q['회차']}|${q['과목']}|${q['번호']}`];
      if(!e||!e.html)continue;
      const text=plainText(`${q['문제']} ${q['선택지'].join(' ')} ${e.html}`);
      if(fact.unit!=='연도'&&!keys.some(k=>text.includes(k)))continue;
      if(fact.unit==='연도'&&!text.includes(fact.num))continue;
      return `<details class="ssm-rel"><summary>이 기준이 나오는 문제의 해설</summary>
        <div class="ssm-sub" style="margin:8px 0 6px">${W().esc(q['문제'])}</div><div style="font-size:14px;line-height:1.7">${e.html}</div></details>`;
    }
    return '';
  }
  const unitLabel=unit=>unit==='연도'?'년':unit;
  function placeOf(src){return `${W().esc(src.c.subject)} · ${W().esc(src.c.label)} ${W().esc(src.c.title)}`}
  function ruleHtml(fact){
    const src=factSource(fact);if(!src)return '';
    return `<div class="ssm-why-k">이 카드의 기준${src.item.p?` <span>교재 ${W().esc(src.item.p)}쪽</span>`:''}</div>
      <div class="ssm-why-line"><b>${W().richLine(src.item.h,new Set())}</b> — ${src.line}</div>`;
  }
  function originHtml(num,unit,pick){
    const w=W(),label=`<b class="ssm-why-num">${w.esc(num)}${w.esc(unitLabel(unit))}</b>`;
    const src=pick&&pick.src&&factSource(pick.src);
    if(!src)return `<li>${label} — 교재 카드에 없는, 헷갈리게 바꿔 넣은 숫자입니다.</li>`;
    return `<li>${label} — ${placeOf(src)}<div class="ssm-why-line">${w.richLine(src.item.h,new Set())}: ${src.line}</div></li>`;
  }
  function oxWhy(st){
    const f=st.fact,parts=[ruleHtml(f)];
    if(!st.truth&&st.alt){
      parts.push(`<div class="ssm-why-k">문장에 들어간 숫자</div><ul class="ssm-why-list">${originHtml(st.alt.num,f.unit,st.alt)}</ul>`);
    }else{
      const v=numValue(f.num),near=altPicks(f,6).filter(p=>p.src&&p.src.n!==f.n).sort((a,b)=>Math.abs(numValue(a.num)-v)-Math.abs(numValue(b.num)-v)).slice(0,2);
      if(near.length)parts.push(`<div class="ssm-why-k">같은 단위라 헷갈리기 쉬운 다른 기준</div><ul class="ssm-why-list">${near.map(p=>originHtml(p.num,f.unit,p)).join('')}</ul>`);
    }
    parts.push(relatedExplain(f));
    return `<div class="ssm-why">${parts.join('')}</div>`;
  }
  function numWhy(st,a){
    const f=st.fact,rows=(st.picks||[]).map(p=>p?originHtml(p.num,f.unit,p):'').join('');
    return `<div class="ssm-why">${ruleHtml(f)}<div class="ssm-why-k">다른 보기의 숫자가 나오는 곳</div><ul class="ssm-why-list">${rows}</ul>${relatedExplain(f)}</div>`;
  }
  function oxView(st){
    const w=W(),a=S.answers[S.idx],seen=new Set();
    const {item,segs}=lineWith(st.fact,st.shown);
    const line=w.richLine(segs.join('**'),seen);
    const body=stepLine('복습 · 숫자 바꾼 O·X','amber',where(st.ref.n))+`<div class="card" style="border-top:3px solid var(--ssm-c)">${tagHtml(st.ref.part)}
        <div class="ssm-h" style="font-size:16px">${w.richLine(item.h,seen)}</div>
        <div style="font-size:17px;line-height:1.7;margin:6px 0 4px">${line}</div>
        <div class="ssm-sub" style="margin:0">이 문장이 맞으면 O, 틀리면 X</div></div>
      ${a?`<div class="card ssm-fb" style="background:${a.ok?'#F0FDF4':'#FEF2F2'}"><div class="hd" style="color:${a.ok?'#065F46':'#991B1B'}">${a.ok?'정답':'오답'} — 이 문장은 ${st.truth?'맞습니다':`틀렸습니다 (${w.esc(st.alt?st.alt.num+unitLabel(st.fact.unit):'')} → ${w.esc(st.fact.num+unitLabel(st.fact.unit))})`}</div>
        ${oxWhy(st)}</div>`:''}`;
    if(a)return {body,bar:btn('다음','mdSsmConceptNext()','','Space'),keys:{next:advance}};
    return {body,bar:btn('O','mdSsmConceptOx(true)','green big','O')+btn('X','mdSsmConceptOx(false)','red big','X'),keys:{o:()=>ox(true),x:()=>ox(false)}};
  }
  function numView(st){
    const w=W(),a=S.answers[S.idx];
    const {item,segs}=lineWith(st.fact,'\u0000');
    const line=w.richLine(segs.join('**'),new Set()).replace(/<b class="ssm-hl">\u0000<\/b>/,`<span class="ssm-blank gap">${w.esc(st.fact.ans)}</span>`);
    const hide=!S.open&&!a;
    const choices=hide?`<div class="ssm-cover">보기를 가렸습니다. 숫자를 먼저 떠올려 보세요.</div>`:st.choices.map((ch,i)=>{
      let cls='';if(a){if(i===st.answer)cls=' ok';else if(i===a.pick)cls=' no'}
      return `<button type="button" class="ssm-choice${cls}" ${a?'disabled':''} onclick="mdSsmConceptAnswer(${i})"><b>${MARKERS[i]}</b><span>${w.esc(ch)}</span></button>`;
    }).join('');
    const body=stepLine('헷갈리는 숫자','amber',where(st.fact.n))+`<div class="card" style="border-top:3px solid var(--ssm-c)">
        <div class="ssm-h" style="font-size:16px">${w.richLine(item.h,new Set())}</div>
        <div style="font-size:17px;line-height:1.7;margin:6px 0 2px">${line}</div>
        <div class="ssm-sub">빈칸에 들어갈 기준은? 비슷한 숫자가 다른 장에도 나옵니다.</div>${choices}</div>
      ${a?`<div class="card ssm-fb" style="background:${a.ok?'#F0FDF4':'#FEF2F2'}"><div class="hd" style="color:${a.ok?'#065F46':'#991B1B'}">${a.ok?'정답':'오답'} — ${w.esc(st.fact.ans)}</div>${numWhy(st,a)}</div>`:''}`;
    if(a)return {body,bar:btn('다음','mdSsmConceptNext()','','Space'),keys:{next:advance}};
    if(hide)return {body,bar:btn('보기 열기','mdSsmConceptOpen()','','Space'),keys:{next:openChoices}};
    return {body,bar:waitBtn('보기를 고르세요','1~4'),keys:{choose:d=>answer(d)}};
  }

  // ── 동작 ──
  function reveal(id){
    if(!S)return;const st=step();if(!st||st.type!=='recall')return;
    if(id==='*'){st.ref.item.t.forEach((line,k)=>String(line).split('**').forEach((part,i)=>{if(i%2)S.revealed.add(`${k}-${i}`)}));S.revealed.add('all')}
    else S.revealed.add(id);
    render();
  }
  function openChoices(){if(!S)return;S.open=true;render()}
  function mark(i,v){
    if(!S||S.answers[S.idx])return;
    S.marks[i]=v;
    const st=step(),q=st&&qOfStep(st);
    if(q){const order=orderOf(st,q),free=order.findIndex(k=>typeof S.marks[k]!=='boolean');S.cursor=free<0?order.indexOf(i):free}
    render();
  }
  function markCursor(v){const st=step(),q=st&&qOfStep(st);if(!q)return;const order=orderOf(st,q);mark(order[Math.max(0,S.cursor||0)],v)}
  function cardResult(ref){const k=refKey(ref);return S.cards[k]||(S.cards[k]={ref,recall:null,wrong:0})}
  function gradeCard(ok){if(!S)return;const st=step();if(!st||st.type!=='recall'||blanksLeft(st.ref))return;cardResult(st.ref).recall=ok;advance()}
  // 한 문제의 결과를 기록: 카드·숫자·항해의 다음 복습일, 오답 노트, 본 문제.
  function settleAnswer(st,ok,pick,extra){
    S.answers[S.idx]={ok,pick,marks:S.marks.slice(),...extra};
    if(st.ref&&!ok)cardResult(st.ref).wrong++;
    if(st.type==='q'||st.type==='nav'){
      const q=qOfStep(st);
      if(st.type==='q')markSeen(st.n,st.num);
      if(st.type==='nav')gradeKey(navKey(q),ok);
      if(!ok&&typeof addPastWrong==='function'){try{addPastWrong(q,pick)}catch(error){}}
    }
    if(st.type==='ox'||st.type==='num')gradeKey(factKey(st.fact),ok);
    render();
  }
  function answer(i){
    if(!S)return;const st=step();if(!st||S.answers[S.idx])return;
    if(st.type==='num'){if(!S.open)return;settleAnswer(st,i===st.answer,i);return}
    const q=qOfStep(st);if(!q||judgeSpec(q))return;
    if(hideable(q)&&!S.open)return;
    settleAnswer(st,i===q['정답'],i);
  }
  function judge(){
    if(!S)return;const st=step(),q=st&&qOfStep(st),spec=q&&judgeSpec(q);if(!spec||S.answers[S.idx])return;
    if(q['선택지'].some((_,i)=>typeof S.marks[i]!=='boolean')){showToast('네 보기를 모두 O/X로 판정해 주세요.');return}
    const miss=q['선택지'].filter((_,i)=>S.marks[i]!==truthOf(q,spec,i)).length;
    const odd=q['선택지'].map((_,i)=>i).filter(i=>spec.neg?S.marks[i]===false:S.marks[i]===true);
    settleAnswer(st,miss===0,odd.length===1?odd[0]:-1,{miss});
  }
  function ox(v){if(!S)return;const st=step();if(!st||st.type!=='ox'||S.answers[S.idx])return;settleAnswer(st,v===st.truth,v?0:1)}
  function settle(ref){
    if(!ref)return;
    const r=cardResult(ref);if(r.settled||r.recall===null)return;
    r.settled=true;gradeKey(refKey(ref),r.recall===true&&!r.wrong);
  }
  function advance(){
    if(!S)return;
    const cur=step(),i=S.idx;
    if(cur&&cur.type!=='read'&&!(cur.type==='recall')&&!S.answers[i])return;
    if(cur&&cur.ref&&S.last[refKey(cur.ref)]===i)settle(cur.ref);
    S.idx++;S.revealed=new Set();S.open=false;S.marks=[];S.cursor=0;
    saveSession();
    render();
  }
  function renderEnd(){
    const w=W();
    Object.values(S.cards).forEach(r=>settle(r.ref));
    const cards=Object.values(S.cards).filter(r=>r.recall!==null);
    const shaky=cards.filter(r=>!(r.recall===true&&!r.wrong));
    const answers=Object.entries(S.answers).map(([idx,a])=>({...a,st:S.steps[idx]}));
    const count=type=>answers.filter(a=>a.st.type===type);
    const stat=(name,list)=>list.length?`<li>${name} <b>${list.filter(a=>a.ok).length}</b> / ${list.length}</li>`:'';
    const lines=[cards.length?`<li>떠올린 카드 <b>${cards.length-shaky.length}</b> / ${cards.length}</li>`:'',stat('문제',count('q')),stat('숫자 바꾼 O·X',count('ox')),stat('헷갈리는 숫자',count('num')),stat('항해',count('nav'))].join('');
    const next=nextChapter(),after=S.after||{};
    global.__mdSsmConceptLast={shaky:shaky.map(r=>r.ref)};
    const outline='width:100%;margin:0;padding:13px;font-size:15px;font-weight:800;border-color:#94A3B8;color:#334155';
    const body=`<div class="card" style="border-top:3px solid var(--ssm-c)">
        <div style="font-size:19px;font-weight:900;margin-bottom:6px">${w.esc(after.title||'개념 학습')} 끝</div>
        <ul style="margin:0;padding-left:18px;font-size:14px;line-height:1.9">${lines||'<li>기록할 결과가 없습니다</li>'}</ul></div>
      ${shaky.length?`<div class="card" style="border-left:3px solid #DC2626">
        <div style="font-size:14px;font-weight:800;margin-bottom:8px">다시 볼 카드 ${shaky.length}장 <span style="font-size:12px;font-weight:600;color:var(--textDim)">· 내일 복습에 다시 나옵니다</span></div>
        <ul style="margin:0;padding-left:18px;font-size:14px;line-height:1.7">${shaky.map(r=>`<li>${w.esc(r.ref.item.h)}</li>`).join('')}</ul></div>`:cards.length?`<div class="card" style="border-left:3px solid #10B981;font-size:14px;font-weight:700">모든 카드를 떠올렸습니다. 간격을 두고 다시 나옵니다.</div>`:''}
      <div style="display:flex;flex-direction:column;gap:8px">
        ${shaky.length?`<button type="button" class="btn btn-outline" style="${outline}" onclick="mdSsmConceptRetry()">헷갈린 카드만 지금 다시</button>`:''}
        ${after.kind==='chapter'&&next?`<button type="button" class="btn btn-outline" style="${outline}" onclick="mdSsmConceptChapter(${next.n})">다음 장: ${w.esc(next.label)} ${w.esc(next.title)}</button>`:''}
        ${after.kind==='chapter'?`<button type="button" class="btn btn-outline" style="${outline}" onclick="mdSsmShowSummary(${after.n})">이 장 핵심 정리 보기</button>`:''}
      </div>`;
    app.innerHTML=topBar(true)+`<div class="ssm-main">${body}</div><div class="ssm-bar"><div class="ssm-bar-in">${btn('마치기','mdSsmConceptQuit()','','Enter')}</div></div>`;
    S=null;ended=true;clearSession();
    if(typeof window.scrollTo==='function')window.scrollTo(0,0);
  }
  function retry(){
    const last=global.__mdSsmConceptLast;if(!last||!last.shaky.length)return;
    begin(reviewSteps(last.shaky,[]),{kind:'retry',title:'헷갈린 카드 다시'});
  }
  // 닫기·마치기: 장 목록에서 들어온 장 학습이면 장 목록(그 장 자리)으로, 아니면 3급 첫 화면으로.
  function quit(){
    if(S){Object.values(S.cards).forEach(r=>settle(r.ref));saveSession();S=null}
    ended=false;
    if(global.MDEnglishWordPopup)global.MDEnglishWordPopup.hide();
    const after=lastAfter||{};lastAfter=null;
    if(after.kind==='chapter'&&typeof W().renderChapters==='function'){W().renderChapters(after.n);return}
    W().renderHome();
  }
  // 문제 신고: 앱 공통 신고 창을 쓰되, 신고 내용은 이 화면의 문제에서 만든다.
  function reportSnapshot(){
    if(!S||typeof currentMode==='undefined'||currentMode!=='ssm-concept')return null;
    const st=step();if(!st)return null;
    const q=st.type==='q'||st.type==='nav'?qOfStep(st):null;
    const counter=`개념 학습 ${S.idx+1}/${S.steps.length}`;
    if(!q)return {counter,tags:['선박안전관리사 3급','개념 카드'],question:st.ref?st.ref.item.h:''};
    const tags=q._short==='ssm'?['선박안전관리사 3급',(W().chapterOf(q['회차'])||{}).label||`${q['회차']}장`,q['과목'],`${q['번호']}번`]:[`${q._year}년`,`${q['회차']}회`,q['과목'],`${q['번호']}번`];
    return {counter,tags,question:`${q['문제']}${q['판정']?` [판정: ${q['판정']}]`:''}`};
  }
  global.__mdReportSnapshot=reportSnapshot;
  function report(){if(typeof global.mdOpenProblemReport==='function')global.mdOpenProblemReport();else showToast('문제 신고를 열 수 없습니다.')}

  // ── PC 키보드: 스페이스·엔터=다음/확인, 1~4=보기, O/X=판정 ──
  const CHOICE_KEYS={Digit1:0,Numpad1:0,Digit2:1,Numpad2:1,Digit3:2,Numpad3:2,Digit4:3,Numpad4:3};
  document.addEventListener('keydown',event=>{
    if(typeof currentMode==='undefined'||currentMode!=='ssm-concept'||!(S||ended))return;
    if(event.defaultPrevented||event.ctrlKey||event.metaKey||event.altKey)return;
    const t=event.target,tag=(t&&t.tagName||'').toLowerCase();
    if(tag==='input'||tag==='textarea'||tag==='select'||(t&&t.isContentEditable))return;
    if(['md-modal-wrap','_confirmDialog','md-report-modal','md-report-list-modal'].some(id=>document.getElementById(id)))return;
    const isNext=event.code==='Space'||event.key===' '||event.key==='Enter'||event.code==='NumpadEnter'||event.code==='ArrowRight';
    let act=null;
    if(!S){if(isNext)act=quit}
    else{
      const k=S.keys||{};
      if(isNext&&k.next)act=k.next;
      else if(event.code==='KeyO'&&k.o)act=k.o;
      else if(event.code==='KeyX'&&k.x)act=k.x;
      else if(event.code in CHOICE_KEYS){const d=CHOICE_KEYS[event.code];if(k.choose)act=()=>k.choose(d);else if(k.row)act=()=>k.row(d)}
    }
    if(!act)return;
    event.preventDefault();event.stopPropagation();
    if(!event.repeat)act();
  });
  // 다른 화면으로 나가면 학습 화면 모양을 거둔다.
  if(typeof MutationObserver!=='undefined'&&typeof app!=='undefined'&&app)new MutationObserver(()=>{
    if(typeof currentMode!=='undefined'&&currentMode!=='ssm-concept'&&document.body.classList.contains('md-ssm-session'))document.body.classList.remove('md-ssm-session');
  }).observe(app,{childList:true});

  // ── 첫 화면: 오늘 할 것 ──
  // v5.81: 공부한 기록을 보이게 — 배운 카드(한 번이라도 본 것)와 익힌 카드(다음 날 이후 복습까지 맞힌 것),
  // 내일 복습할 양, 자주 헷갈린 카드(두 번 이상 헷갈림·틀림).
  const studiedCount=c=>{const map=load();return itemsOf(c).filter(r=>map[refKey(r)]).length};
  const dueCountOf=c=>{const map=load(),t=today();return itemsOf(c).filter(r=>{const x=map[refKey(r)];return x&&x.due<=t}).length};
  function weakRefs(){
    const map=load(),out=[];
    activeChapters().forEach(c=>itemsOf(c).forEach(r=>{const x=map[refKey(r)];if(x&&(Number(x.miss)||0)>=2)out.push({r,miss:Number(x.miss)||0,box:x.box})}));
    return out.sort((a,b)=>b.miss-a.miss||a.box-b.box).map(x=>x.r);
  }
  async function weakSession(){
    const w=W();if(!await w.loadData()){showToast('데이터를 불러오지 못했습니다.');return}
    const refs=weakRefs().slice(0,12);
    if(!refs.length){showToast('자주 헷갈린 카드가 없습니다.');w.renderHome();return}
    begin(reviewSteps(refs,[]),{kind:'weak',title:'자주 헷갈린 카드'});
  }
  function recordStats(){
    const map=load(),t=today();let total=0,studied=0,learned=0,tomorrow=0;
    activeChapters().forEach(c=>itemsOf(c).forEach(r=>{
      total++;const x=map[refKey(r)];if(!x)return;
      studied++;if(x.box>=1)learned++;if(x.due===t+1)tomorrow++;
    }));
    return {total,studied,learned,tomorrow,weak:weakRefs().length};
  }
  function homeCard(){
    ensureStyle();
    const w=W(),key=planKey();
    const T=todayPlan(false),review=T.review+T.facts.length,nav=T.navDue+T.navNew;
    const R=recordStats(),saved=savedSession();
    const pctS=R.total?R.studied/R.total*100:0,pctL=R.total?R.learned/R.total*100:0;
    const any=review||nav||T.cards;
    const seg=Object.entries(PLANS).map(([k,p])=>`<button type="button" class="ssm-seg${k===key?' on':''}" aria-pressed="${k===key}" onclick="mdSsmConceptPlan('${k}')">${p.label}</button>`).join('');
    const counts=[`복습 <b>${review}</b>`,`새 카드 <b>${T.cards}</b>`,w.elective()==='항해'?`항해 <b>${nav}</b>`:''].filter(Boolean).join('<span class="dot">·</span>');
    let main;
    if(saved){
      const left=saved.steps.length-saved.idx;
      main=`<div class="ssm-today-min" style="font-size:22px">하던 학습이 있습니다</div><div class="ssm-today-counts">${w.esc((saved.after&&saved.after.title)||'개념 학습')} · 남은 ${left}단계</div>
        <button type="button" class="btn btn-accent ssm-start" style="background:${w.color()};border-color:${w.color()}" onclick="mdSsmConceptResume()">이어서 하기</button>
        <button type="button" class="ssm-linkbtn" onclick="mdSsmConceptDiscard()">이어서 하지 않고 오늘 할 것 새로 시작</button>`;
    }else if(any){
      main=`<div class="ssm-today-min">약 ${minutesOf(T)}분</div><div class="ssm-today-counts">${counts}</div>
        <button type="button" class="btn btn-accent ssm-start" style="background:${w.color()};border-color:${w.color()}" onclick="mdSsmConceptToday()">시작</button>`;
    }else{
      main=`<div class="ssm-today-min" style="font-size:20px">오늘 분량을 다 했습니다</div><div class="ssm-today-counts">${R.tomorrow?`내일 복습 ${R.tomorrow}장이 준비돼 있습니다.`:'내일 복습이 준비되면 여기에 나옵니다.'}</div>
        <button type="button" class="btn btn-outline ssm-start" style="border-color:${w.color()};color:${w.color()}" onclick="mdSsmConceptToday(true)">조금 더 하기</button>`;
    }
    const record=[R.tomorrow?`내일 복습 ${R.tomorrow}장`:'',R.weak?`<button type="button" class="ssm-linkbtn inline" onclick="mdSsmConceptWeak()">자주 헷갈린 카드 ${R.weak}장 모아 보기</button>`:''].filter(Boolean).join('<span class="dot">·</span>');
    return `<div class="card ssm-today" style="border-top:3px solid ${w.color()}">
      <div class="ssm-today-hd"><span>오늘 할 것</span><div class="ssm-segs" role="group" aria-label="하루 분량">${seg}</div></div>
      ${main}
      <div class="ssm-learned"><span>배운 카드 <b>${R.studied}</b> / ${R.total}장 · 익힌 카드 <b>${R.learned}</b>장</span>
        <div class="ssm-learned-bar"><i style="width:${pctS}%;background:${w.color()};opacity:.35"></i><i style="width:${pctL}%;background:${w.color()};margin-top:-6px"></i></div>
        <div class="ssm-learned-note">익힌 카드 = 다음 날 이후 복습에서도 떠올린 카드</div>
        ${record?`<div class="ssm-record">${record}</div>`:''}</div>
    </div>`;
  }

  // ── v5.82: 모의시험 ↔ 개념 학습 ──
  // 모의에서 틀린(또는 안 푼) 문제의 카드는 내일 복습으로 당기고 '헷갈림'을 하나 더한다. 아직 안 배운 카드는
  // 새 카드로 그대로 둔다. 모의에서 본 문제는 '본 문제'로 표시해 확인 문제로 바로 다시 내지 않는다.
  let qIndex=null;
  function cardOfQuestion(n,num){
    if(!qIndex){qIndex=new Map();W().chapters().forEach(c=>{if(c.core)itemsOf(c).forEach(r=>(r.item.q||[]).forEach(x=>qIndex.set(`${c.n}:${x}`,r)))})}
    return qIndex.get(`${n}:${num}`)||null;
  }
  function applyMockResult(items,store){
    const map=load(),t=today(),touched=new Set();let review=0,unseen=0;
    items.forEach(it=>{
      map[`qs:${it.n}:${it.num}`]=t;
      if(it.ok)return;
      const r=cardOfQuestion(it.n,it.num);if(!r)return;
      const k=refKey(r);if(touched.has(k))return;touched.add(k);
      const rec=map[k];
      if(!rec){unseen++;return}
      map[k]={...rec,box:0,due:Math.min(Number(rec.due)||t+1,t+1),miss:(Number(rec.miss)||0)+1};
      review++;
    });
    const json=JSON.stringify(map);
    if(typeof store==='function')store(KEY,json,'3급 학습 기록');else save(map);
    return {review,unseen,cards:[...touched]};
  }
  async function reviewCards(keys,title){
    const w=W();if(!await w.loadData()){showToast('데이터를 불러오지 못했습니다.');return}
    const refs=(keys||[]).map(k=>{const [n,part,i]=String(k).split(':');return refIn({n:Number(n),part,i:Number(i)})}).filter(Boolean);
    if(!refs.length){showToast('복습할 카드가 없습니다.');return}
    // 배운 카드는 떠올리기 + 변형 물음, 아직 안 배운 카드는 읽기부터.
    // 한 번에 너무 길지 않게: 배운 카드 12장 + 안 배운 카드 4장까지(나머지는 내일 복습·새 카드로 남는다).
    const map=load(),seen=refs.filter(r=>map[refKey(r)]).slice(0,12),fresh=refs.filter(r=>!map[refKey(r)]).slice(0,4);
    begin([...reviewSteps(seen,[]),...(fresh.length?newBlock(fresh,[]):[])],{kind:'retry',title:title||'카드 복습'});
  }

  global.__mdSsmConcept={session:()=>S,cardOfQuestion,applyMockResult,reviewCards,homeCard,learnedCount,studiedCount,dueCountOf,weakRefs,recordStats,savedSession,SESSION_KEY,dueRefs,dailyFacts,pickFacts,nextChapter,unseenRefs,todayPlan,minutesOf,load,KEY,PLAN_KEY,PLANS,INTERVALS,today,altNums,judgeSpec,truthOf,hideable};
  global.mdSsmConceptChapter=n=>chapterSession(n);
  global.mdSsmConceptToday=extra=>todaySession(extra===true);
  global.mdSsmConceptPlan=setPlan;
  global.mdSsmConceptResume=()=>resumeSession();
  global.mdSsmConceptDiscard=()=>{clearSession();todaySession(false)};
  global.mdSsmConceptWeak=()=>weakSession();
  global.mdSsmConceptReveal=reveal;
  global.mdSsmConceptGrade=gradeCard;
  global.mdSsmConceptOpen=openChoices;
  global.mdSsmConceptMark=mark;
  global.mdSsmConceptJudge=judge;
  global.mdSsmConceptAnswer=answer;
  global.mdSsmConceptOx=ox;
  global.mdSsmConceptNext=advance;
  global.mdSsmConceptRetry=retry;
  global.mdSsmConceptQuit=quit;
  global.mdSsmConceptReport=report;
})(window);
