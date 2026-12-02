// v5.76: 선박안전관리사 3급 개념 학습.
// 한 장을 한 흐름으로: 핵심 카드 읽기 → 형광펜 부분을 가리고 떠올리기 → 그 카드를 묻는 문제를 바로 풀기.
// 새 카드와 헷갈린(또는 문제를 틀린) 카드는 다음 날, 그 뒤로 맞힐 때마다 3·7·21·60일 뒤에 다시 나온다(간격 반복).
// '오늘의 개념 학습'은 여러 장의 복습 카드를 섞어서 먼저 내고, 이어서 다음 장을 새로 배운다.
// 카드 기록은 이 기기에만 저장한다. 틀린 문제는 기존 오답 노트에도 넣는다.
(function(global){
  'use strict';
  const W=()=>global.__mdSsmWritten;
  const KEY='md-ssm-cards-v576';
  const INTERVALS=[1,3,7,21,60];
  const REVIEW_LIMIT=30;
  const DAY=86400000;
  const today=()=>Math.floor((Date.now()-new Date().getTimezoneOffset()*60000)/DAY);
  const shuffle=list=>{const a=list.slice();for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};

  // ── 카드 기록 ──
  function load(){try{const v=JSON.parse(localStorage.getItem(KEY)||'{}');return v&&typeof v==='object'&&!Array.isArray(v)?v:{}}catch(error){return {}}}
  function save(map){try{localStorage.setItem(KEY,JSON.stringify(map))}catch(error){}}
  const cardKey=(n,part,i)=>`${n}:${part}:${i}`;
  function grade(ref,ok){
    const map=load(),k=cardKey(ref.n,ref.part,ref.i),old=map[k]||{box:-1,due:0,seen:0};
    const box=ok?Math.min(old.box+1,INTERVALS.length-1):0;
    map[k]={box,due:today()+(ok?INTERVALS[box]:1),seen:(old.seen||0)+1,last:today()};
    save(map);
  }
  function itemsOf(c){
    return [...(c.core||[]).map((item,i)=>({n:c.n,part:'core',i,item})),...(c.more||[]).map((item,i)=>({n:c.n,part:'more',i,item}))];
  }
  function learnedCount(c){const map=load();return itemsOf(c).filter(r=>(map[cardKey(r.n,r.part,r.i)]||{}).box>=1).length}
  function activeChapters(){
    const w=W(),skip=w.elective()==='항해'?'산업안전관리':null;
    return w.chapters().filter(c=>c.subject!==skip&&c.core);
  }
  function dueRefs(){
    const map=load(),t=today(),out=[];
    activeChapters().forEach(c=>itemsOf(c).forEach(r=>{const s=map[cardKey(r.n,r.part,r.i)];if(s&&s.due<=t)out.push(r)}));
    return out;
  }
  function nextChapter(){
    const map=load();
    return activeChapters().find(c=>itemsOf(c).some(r=>!map[cardKey(r.n,r.part,r.i)]))||null;
  }

  // ── 세션 ──
  // steps: {type:'card',ref,mode:'new'|'review'} 다음에 그 카드의 문제들 {type:'q',ref,num}, 장 끝 문제는 ref 없이.
  let S=null;
  function questionOf(n,num){
    const w=W(),p=w.examOf(n);if(!p)return null;
    const q=p.questions.find(x=>Number(x['번호'])===Number(num));
    if(!q||!w.usable(p,q))return null;
    return {...q,_year:p.meta.year,_short:p.meta.gradeShort,_session:n,'회차':n};
  }
  function cardSteps(ref,mode,questionLimit){
    const nums=(ref.item.q||[]).slice();
    const picked=questionLimit?shuffle(nums).slice(0,questionLimit):nums;
    return [{type:'card',ref,mode},...picked.map(num=>({type:'q',ref,n:ref.n,num}))];
  }
  function begin(steps,title,after){
    S={steps:steps.filter(s=>s.type!=='q'||questionOf(s.n,s.num)),idx:0,phase:'read',title,after,cards:{},answers:[],revealed:new Set()};
    if(!S.steps.length){showToast('학습할 카드가 없습니다.');W().renderHome();return}
    S.phase=S.steps[0].type==='card'&&S.steps[0].mode==='review'?'recall':'read';
    render();
  }
  async function chapterSession(n,onlyRefs){
    const w=W();if(!await w.loadData()){showToast('데이터를 불러오지 못했습니다.');return}
    const c=w.chapterOf(n);if(!c||!c.core){w.startChapter(n,'study');return}
    const refs=onlyRefs||itemsOf(c);
    const steps=[];refs.forEach(r=>steps.push(...cardSteps(r,'new')));
    if(!onlyRefs)(c.rest||[]).forEach(num=>steps.push({type:'q',ref:null,n:c.n,num}));
    begin(steps,`${c.label} ${c.title}`,{kind:'chapter',n});
  }
  async function todaySession(){
    const w=W();if(!await w.loadData()){showToast('데이터를 불러오지 못했습니다.');return}
    const due=shuffle(dueRefs()).slice(0,REVIEW_LIMIT);
    const next=nextChapter();
    const steps=[];
    due.forEach(r=>steps.push(...cardSteps(r,'review',1)));
    if(next){
      const map=load();
      itemsOf(next).filter(r=>!map[cardKey(r.n,r.part,r.i)]).forEach(r=>steps.push(...cardSteps(r,'new')));
      (next.rest||[]).forEach(num=>steps.push({type:'q',ref:null,n:next.n,num}));
    }
    if(!steps.length){showToast('오늘 할 카드가 없습니다. 장을 골라 다시 볼 수 있어요.');return}
    begin(steps,'오늘의 개념 학습',{kind:'today',n:next&&next.n});
  }

  // ── 화면 ──
  function ensureStyle(){
    W().ensureSummaryStyle();
    if(document.getElementById('ssm-concept-style'))return;
    const st=document.createElement('style');st.id='ssm-concept-style';
    st.textContent='.ssm-blank{display:inline-block;min-width:3.2em;padding:0 6px;margin:0 1px;border:0;border-bottom:2px solid #F59E0B;background:#FEF3C7;color:transparent;border-radius:3px;font:inherit;font-weight:800;cursor:pointer;line-height:1.4}'+
      '.ssm-blank.on{color:var(--text);background:linear-gradient(transparent 58%,#FDE68A 58%);border-bottom-color:transparent;cursor:default}'+
      '.ssm-hide .ssm-t{filter:blur(6px);user-select:none}'+
      '.ssm-tag{display:inline-block;font-size:11px;font-weight:800;padding:2px 8px;border-radius:999px;margin-bottom:8px}'+
      '.ssm-choice{display:block;width:100%;text-align:left;padding:12px 14px;margin:0 0 8px;border:2px solid #E5E7EB;border-radius:10px;background:#fff;font-size:15px;line-height:1.6;color:var(--text);cursor:pointer}'+
      '.ssm-choice.ok{background:#D1FAE5;border-color:#10B981;color:#065F46}.ssm-choice.no{background:#FEE2E2;border-color:#DC2626;color:#991B1B}';
    document.head.appendChild(st);
  }
  const step=()=>S&&S.steps[S.idx];
  const cardCount=()=>S.steps.filter(s=>s.type==='card').length;
  const cardIndex=()=>S.steps.slice(0,S.idx+1).filter(s=>s.type==='card').length;
  function header(){
    const w=W(),st=step(),c=w.chapterOf(st.n||(st.ref&&st.ref.n));
    const pct=Math.round(S.idx/S.steps.length*100);
    return `<div style="padding-top:24px;margin-bottom:14px">
      <button type="button" class="text-nav" onclick="mdSsmConceptQuit()">${icon('arrowLeft',14)} 3급 필기로</button>
      <div style="display:flex;justify-content:space-between;gap:8px;font-size:12px;color:var(--textDim);font-weight:700">
        <span>${w.esc(S.title)}</span><span>${cardCount()?`카드 ${Math.max(1,cardIndex())} / ${cardCount()}`:''}</span></div>
      <div style="font-size:12px;color:var(--textMuted);margin-top:2px">${c?`${w.esc(c.subject)}${S.title.includes(c.title)?'':` · ${w.esc(c.label)} ${w.esc(c.title)}`}`:''}</div>
      <div style="height:4px;background:#E5E7EB;border-radius:4px;margin-top:8px"><div style="height:4px;width:${pct}%;background:${w.color()};border-radius:4px"></div></div>
    </div>`;
  }
  // 형광펜(**…**) 부분을 빈칸으로. 형광펜이 없는 카드는 내용을 흐리게 가린다.
  function clozeLine(text,seen,k){
    const w=W();
    return String(text).split('**').map((part,i)=>{
      if(!(i%2))return w.withTerms(part,seen);
      const id=`${k}-${i}`;
      return S.revealed.has(id)?`<b class="ssm-hl">${w.esc(part)}</b>`:`<button type="button" class="ssm-blank" aria-label="빈칸 보기" onclick="mdSsmConceptReveal('${id}')">${w.esc(part)}</button>`;
    }).join('');
  }
  function cardHtml(ref,cloze){
    const w=W(),gColor=w.color(),seen=new Set(),item=ref.item;
    const hasBlanks=item.t.some(line=>line.includes('**'));
    const lines=item.t.map((line,k)=>`<li>${cloze&&hasBlanks?clozeLine(line,seen,k):w.richLine(line,seen)}</li>`).join('');
    const hidden=cloze&&!hasBlanks&&!S.revealed.has('all');
    const tag=ref.part==='core'?`<span class="ssm-tag" style="background:${gColor};color:#fff">꼭 외울 것</span>`:`<span class="ssm-tag" style="background:#E2E8F0;color:#475569">한 번 읽어 둘 것</span>`;
    return `<div class="card${hidden?' ssm-hide':''}" style="border-top:3px solid ${gColor}">${tag}
      <div class="ssm-h" style="font-size:18px">${w.richLine(item.h,seen)}${item.p?`<span class="ssm-pg">교재 ${w.esc(item.p)}쪽</span>`:''}</div>
      <ul class="ssm-t">${lines}</ul></div>`;
  }
  function blanksLeft(ref){
    let left=0;ref.item.t.forEach((line,k)=>String(line).split('**').forEach((part,i)=>{if(i%2&&!S.revealed.has(`${k}-${i}`))left++}));
    const hasBlanks=ref.item.t.some(line=>line.includes('**'));
    return hasBlanks?left:(S.revealed.has('all')?0:1);
  }
  function render(){
    ensureStyle();
    const w=W(),gColor=w.color(),st=step();
    if(!st){renderEnd();return}
    let body='';
    if(st.type==='card'&&S.phase==='read'){
      body=`${cardHtml(st.ref,false)}
        <p style="font-size:12px;color:var(--textDim);margin:-4px 2px 12px">읽었으면 가리고 떠올려 보세요. 형광펜 부분이 빈칸이 됩니다.</p>
        <button class="btn btn-accent" style="width:100%;border-color:${gColor};background:${gColor};padding:14px;font-size:15px;font-weight:800" onclick="mdSsmConceptPhase('recall')">가리고 떠올리기</button>`;
    }else if(st.type==='card'){
      const left=blanksLeft(st.ref);
      body=`<p style="font-size:13px;color:var(--textDim);margin:0 2px 8px;font-weight:700">${st.mode==='review'?'복습 — 먼저 떠올린 뒤 빈칸을 눌러 확인하세요':'빈칸에 들어갈 말을 떠올린 뒤 눌러서 확인하세요'}</p>
        ${cardHtml(st.ref,true)}
        ${left?`<button class="btn btn-outline" style="width:100%;border-color:${gColor};color:${gColor};padding:12px;font-size:14px;font-weight:800" onclick="mdSsmConceptReveal('*')">${st.ref.item.t.some(l=>l.includes('**'))?'빈칸 모두 보기':'내용 펼치기'}</button>`:
        `<div style="display:flex;gap:8px"><button class="btn btn-outline" style="flex:1;margin:0;padding:14px;font-size:15px;font-weight:800;border-color:#DC2626;color:#DC2626" onclick="mdSsmConceptGrade(false)">헷갈림</button>
        <button class="btn btn-accent" style="flex:1;margin:0;padding:14px;font-size:15px;font-weight:800;border-color:${gColor};background:${gColor}" onclick="mdSsmConceptGrade(true)">떠올림</button></div>`}`;
    }else{
      body=questionHtml(st);
    }
    app.innerHTML=header()+body+'<div style="height:24px"></div>';
    if(typeof window.scrollTo==='function')window.scrollTo(0,0);
  }
  function questionHtml(st){
    const w=W(),gColor=w.color(),q=questionOf(st.n,st.num);
    const rendered=s=>global.MDEnglishWordPopup?global.MDEnglishWordPopup.html(q,s):w.esc(s);
    const a=S.answers.find(x=>x.idx===S.idx);
    const markers=['①','②','③','④'];
    const choices=q['선택지'].map((opt,i)=>{
      let cls='';if(a){if(i===q['정답'])cls=' ok';else if(i===a.pick)cls=' no'}
      return `<button type="button" class="ssm-choice${cls}" ${a?'disabled':''} onclick="mdSsmConceptAnswer(${i})"><b style="margin-right:8px">${markers[i]}</b>${rendered(typeof pastChoiceText==='function'?pastChoiceText(opt):opt)}</button>`;
    }).join('');
    const ex=a&&global.MD_EXPLAIN&&global.MD_EXPLAIN[`${q._year}|${q._short}|${q['회차']}|${q['과목']}|${q['번호']}`];
    const label=st.ref?'방금 카드 확인 문제':'이 장 나머지 문제';
    return `<div class="card" style="border-left:3px solid ${gColor}">
        <div style="font-size:12px;font-weight:800;color:${gColor};margin-bottom:6px">${label}</div>
        <div style="font-size:16px;line-height:1.7;margin-bottom:14px;white-space:pre-wrap">${rendered(q['문제'])}</div>
        ${choices}
      </div>
      ${a?`<div class="card" style="background:${a.ok?'#F0FDF4':'#FEF2F2'}"><div style="font-weight:800;margin-bottom:6px;color:${a.ok?'#065F46':'#991B1B'}">${a.ok?'정답':'오답 — 오답 노트에 담았습니다'}</div>
        <div style="font-size:14px;line-height:1.7">${ex&&ex.html?ex.html:''}</div></div>
      <button class="btn btn-accent" style="width:100%;border-color:${gColor};background:${gColor};padding:14px;font-size:15px;font-weight:800" onclick="mdSsmConceptNext()">다음</button>`:''}`;
  }
  function phase(p){S.phase=p;render()}
  function reveal(id){
    const st=step();if(!st||st.type!=='card')return;
    if(id==='*'){st.ref.item.t.forEach((line,k)=>String(line).split('**').forEach((part,i)=>{if(i%2)S.revealed.add(`${k}-${i}`)}));S.revealed.add('all')}
    else S.revealed.add(id);
    render();
  }
  function cardResult(ref){const k=cardKey(ref.n,ref.part,ref.i);return S.cards[k]||(S.cards[k]={ref,recall:null,wrong:0})}
  function gradeCard(ok){
    const st=step();cardResult(st.ref).recall=ok;
    advance();
  }
  function answer(i){
    const st=step(),q=questionOf(st.n,st.num);if(!q||S.answers.some(x=>x.idx===S.idx))return;
    const ok=i===q['정답'];
    S.answers.push({idx:S.idx,ok,pick:i,step:st});
    if(st.ref&&!ok)cardResult(st.ref).wrong++;
    if(!ok&&typeof addPastWrong==='function'){try{addPastWrong(q,i)}catch(error){}}
    render();
  }
  // 카드의 마지막 단계가 끝나면 그 카드를 채점한다(떠올렸고 확인 문제도 다 맞혀야 통과).
  function settle(ref){
    if(!ref)return;
    const r=cardResult(ref);if(r.settled)return;
    r.settled=true;grade(ref,r.recall===true&&!r.wrong);
  }
  function advance(){
    const cur=step();
    S.idx++;S.revealed=new Set();
    const nxt=step();
    if(cur&&cur.ref&&(!nxt||nxt.type==='card'||nxt.ref!==cur.ref))settle(cur.ref);
    S.phase=nxt&&nxt.type==='card'&&nxt.mode==='review'?'recall':'read';
    render();
  }
  function renderEnd(){
    const w=W(),gColor=w.color();
    Object.values(S.cards).forEach(r=>settle(r.ref));
    const cards=Object.values(S.cards);
    const shaky=cards.filter(r=>!(r.recall===true&&!r.wrong));
    const qs=S.answers.length,right=S.answers.filter(a=>a.ok).length;
    const next=nextChapter();
    const after=S.after||{};
    global.__mdSsmConceptLast={shaky:shaky.map(r=>r.ref)};
    app.innerHTML=`
      <div style="padding-top:24px;margin-bottom:16px">
        <button type="button" class="text-nav" onclick="mdSsmConceptQuit()">${icon('arrowLeft',14)} 3급 필기로</button>
        <h1 style="font-size:21px;font-weight:800;margin:2px 0 4px;color:${gColor}">${w.esc(S.title)} 끝</h1>
        <p style="font-size:13px;color:var(--textDim)">카드 ${cards.length}장 중 바로 떠올린 카드 ${cards.length-shaky.length}장 · 문제 ${qs}개 중 ${right}개 정답</p>
      </div>
      ${shaky.length?`<div class="card" style="border-left:3px solid #DC2626">
        <div style="font-size:14px;font-weight:800;margin-bottom:8px">다시 볼 카드 ${shaky.length}장 <span style="font-size:12px;font-weight:600;color:var(--textDim)">· 내일 복습에 다시 나옵니다</span></div>
        <ul style="margin:0;padding-left:18px;font-size:14px;line-height:1.7">${shaky.map(r=>`<li>${w.esc(r.ref.item.h)}</li>`).join('')}</ul>
      </div>`:`<div class="card" style="border-left:3px solid #10B981;font-size:14px;font-weight:700">모든 카드를 떠올렸습니다. 복습 일정에 맞춰 다시 나옵니다.</div>`}
      <div style="display:flex;flex-direction:column;gap:8px">
        ${shaky.length?`<button class="btn btn-accent" style="width:100%;border-color:${gColor};background:${gColor};padding:14px;font-size:15px;font-weight:800" onclick="mdSsmConceptRetry()">헷갈린 카드만 지금 다시</button>`:''}
        ${next?`<button class="btn btn-outline" style="width:100%;border-color:${gColor};color:${gColor};padding:14px;font-size:15px;font-weight:800" onclick="mdSsmConceptChapter(${next.n})">다음 장: ${w.esc(next.label)} ${w.esc(next.title)}</button>`:''}
        ${after.kind==='chapter'?`<button class="btn btn-outline" style="width:100%;padding:12px;font-size:14px;font-weight:700;border-color:#94A3B8;color:#334155" onclick="mdSsmShowSummary(${after.n})">이 장 정리 한눈에 보기</button>`:''}
        <button class="btn btn-outline" style="width:100%;padding:12px;font-size:14px;font-weight:700;border-color:#94A3B8;color:#334155" onclick="mdSsmConceptQuit()">3급 필기로</button>
      </div><div style="height:24px"></div>`;
    S=null;
    if(typeof window.scrollTo==='function')window.scrollTo(0,0);
  }
  function retry(){
    const last=global.__mdSsmConceptLast;if(!last||!last.shaky.length)return;
    const steps=[];last.shaky.forEach(r=>steps.push(...cardSteps(r,'review')));
    begin(steps,'헷갈린 카드 다시',{kind:'retry'});
  }
  function quit(){
    if(S){Object.values(S.cards).forEach(r=>{if(r.recall!==null)settle(r.ref)});S=null}
    if(global.MDEnglishWordPopup)global.MDEnglishWordPopup.hide();
    W().renderHome();
  }

  // ── 첫 화면 카드 ──
  function homeCard(){
    const w=W(),gColor=w.color();
    const due=dueRefs().length,next=nextChapter();
    const map=load();
    const total=activeChapters().reduce((s,c)=>s+itemsOf(c).length,0);
    const learned=activeChapters().reduce((s,c)=>s+itemsOf(c).filter(r=>(map[cardKey(r.n,r.part,r.i)]||{}).box>=1).length,0);
    const plan=[due?`복습 카드 ${Math.min(due,REVIEW_LIMIT)}장(여러 장 섞어서)`:'',next?`새 장 ${w.esc(next.label)} ${w.esc(next.title)}`:''].filter(Boolean).join(' → ');
    return `<div class="card" style="border-left:3px solid ${gColor};background:#F8FBFF">
      <div style="font-size:15px;font-weight:800;margin-bottom:4px">오늘의 개념 학습</div>
      <div style="font-size:12px;color:var(--textDim);margin-bottom:10px;line-height:1.6">카드 읽기 → 가리고 떠올리기 → 바로 문제. 새로 배운 카드와 헷갈린 카드는 다음 날, 그 뒤로는 맞힐 때마다 3·7·21·60일 간격으로 다시 나옵니다.<br>익힌 카드 ${learned} / ${total}장</div>
      ${plan?`<div style="font-size:13px;font-weight:700;margin-bottom:10px">${plan}</div>`:''}
      <button class="btn btn-accent" style="width:100%;margin:0;border-color:${gColor};background:${gColor};padding:14px;font-size:15px;font-weight:800" onclick="mdSsmConceptToday()" ${plan?'':'disabled'}>${plan?'시작':'오늘 할 카드가 없습니다'}</button>
    </div>`;
  }

  global.__mdSsmConcept={homeCard,learnedCount,dueRefs,nextChapter,load,KEY,INTERVALS,today};
  global.mdSsmConceptChapter=n=>chapterSession(n);
  global.mdSsmConceptToday=todaySession;
  global.mdSsmConceptPhase=phase;
  global.mdSsmConceptReveal=reveal;
  global.mdSsmConceptGrade=gradeCard;
  global.mdSsmConceptAnswer=answer;
  global.mdSsmConceptNext=advance;
  global.mdSsmConceptRetry=retry;
  global.mdSsmConceptQuit=quit;
})(window);
