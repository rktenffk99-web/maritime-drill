// v5.83: 첫 화면 '오늘 할 것' 바로가기 — 매일 하는 공부로 한 번에 들어간다.
// · 2·3급 항해사 합격 플랜(시험일을 정해 둔 경우): 오늘 숙제 남은 문제·시험까지 D-day → 합격 플랜으로.
// · 선박안전관리사 3급 필기(공부 기록이 있는 경우): 하던 학습 이어서 / 오늘 복습할 카드 → 3급 필기로.
// 큰 배너는 한 줄로 줄인다. 저장된 기록만 읽어 첫 화면을 느리게 하지 않는다.
(function(global){
  'use strict';
  const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const DAY=86400000;
  const localDay=()=>Math.floor((Date.now()-new Date().getTimezoneOffset()*60000)/DAY);
  function ensureStyle(){
    if(document.getElementById('md-home-today-style'))return;
    const st=document.createElement('style');st.id='md-home-today-style';
    st.textContent=[
      // 배너를 한 줄로
      'body.md-home-compact .hero-banner{padding:14px 18px!important;margin:6px 0 14px!important;text-align:left;border-radius:16px}',
      'body.md-home-compact .hero-banner .emblem,body.md-home-compact .hero-banner .emblem-stars,body.md-home-compact .hero-banner .hero-eyebrow-light,body.md-home-compact .hero-banner .bg-wave{display:none}',
      'body.md-home-compact .hero-banner .hero-title-light{font-size:20px!important;margin:0!important}',
      'body.md-home-compact .hero-banner .hero-sub-light{font-size:12px;margin:4px 0 0;opacity:.85}',
      '.md-today{padding:6px 0;margin-bottom:16px}',
      '.md-today-hd{font-size:13px;font-weight:900;color:#334155;padding:10px 16px 4px}',
      '.md-today-row{display:flex;align-items:center;gap:12px;width:100%;padding:12px 16px;border:0;border-top:1px solid #EEF2F7;background:transparent;font:inherit;text-align:left;color:var(--text);cursor:pointer}',
      '.md-today-row:first-of-type{border-top:0}.md-today-row:hover{background:#F8FAFC}',
      '.md-today-ic{flex:none;width:40px;height:40px;border-radius:12px;display:flex;align-items:center;justify-content:center;color:#fff}',
      '.md-today-tx{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px}',
      '.md-today-tx b{font-size:15px;font-weight:800}.md-today-tx span{font-size:13px;color:#334155;font-weight:700}',
      '.md-today-tx small{font-size:11px;color:#64748B;font-weight:600}',
      '.md-today-go{flex:none;font-size:13px;font-weight:900;padding:8px 12px;border-radius:10px;color:#fff;white-space:nowrap}',
    ].join('\n');
    document.head.appendChild(st);
  }
  function passPlanRow(){
    const sum=typeof global.mdPassPlanSummary==='function'?global.mdPassPlanSummary():null;
    if(!sum)return '';
    const exams=sum.exams.map(e=>`${esc(e.label.replace(' 항해사',''))} ${esc(e.ddayLabel)}`).join(' · ');
    const line=sum.resume?'하던 숙제가 있습니다':sum.left==null?'오늘 숙제를 받을 차례입니다':sum.left?`오늘 숙제 남은 ${sum.left}문제`:'오늘 숙제 완료';
    const go=sum.resume?'이어서':sum.left===0?'보기':'시작';
    return `<button type="button" class="md-today-row" data-today="pass-plan" onclick="mdHomeOpenPassPlan()">
      <span class="md-today-ic" style="background:#7C3AED">${typeof icon==='function'?icon('calendar',20):''}</span>
      <span class="md-today-tx"><b>2·3급 항해사 합격 플랜</b><span>${line}</span><small>시험까지 ${exams}</small></span>
      <span class="md-today-go" style="background:#7C3AED">${go}</span></button>`;
  }
  function ssmRow(){
    let cards={},session=null;
    try{cards=JSON.parse(localStorage.getItem('md_ssm_cards_v1')||'{}')||{}}catch(error){}
    try{session=JSON.parse(localStorage.getItem('md-ssm-session-v581')||'null')}catch(error){}
    const t=localDay(),keys=Object.keys(cards).filter(k=>/^\d+:/.test(k));
    const resume=session&&session.day===t&&Array.isArray(session.steps)&&session.idx<session.steps.length;
    if(!keys.length&&!resume)return '';
    const due=keys.filter(k=>cards[k]&&Number(cards[k].due)<=t).length;
    const line=resume?`하던 학습 이어서 · 남은 ${session.steps.length-session.idx}단계`:due?`오늘 복습 카드 ${due}장 + 새 카드`:'오늘 새 카드 배우기';
    return `<button type="button" class="md-today-row" data-today="ssm" onclick="mdHomeOpenSsm()">
      <span class="md-today-ic" style="background:#0369A1">${typeof icon==='function'?icon('book',20):''}</span>
      <span class="md-today-tx"><b>선박안전관리사 3급 필기</b><span>${line}</span><small>배운 카드 ${keys.length}장</small></span>
      <span class="md-today-go" style="background:#0369A1">${resume?'이어서':'시작'}</span></button>`;
  }
  function onMain(){return typeof currentMode!=='undefined'&&currentMode==='select'&&(typeof selectedGroup==='undefined'||!selectedGroup)}
  function apply(){
    const app=document.getElementById('app');if(!app||!document.body)return;
    const main=onMain()&&!!app.querySelector('.hero-banner');
    document.body.classList.toggle('md-home-compact',main);
    if(!main||app.querySelector('[data-home-today]'))return;
    ensureStyle();
    const rows=passPlanRow()+ssmRow();
    if(!rows)return;
    const card=document.createElement('section');
    card.className='card md-today';card.setAttribute('data-home-today','');
    card.innerHTML=`<div class="md-today-hd">오늘 할 것</div>${rows}`;
    app.querySelector('.hero-banner').insertAdjacentElement('afterend',card);
  }
  global.mdHomeOpenPassPlan=()=>{
    if(typeof global.renderNavigatorPassPlan==='function')global.renderNavigatorPassPlan('navi3');
    else if(typeof pickPrepType==='function')pickPrepType('navi3');
  };
  global.mdHomeOpenSsm=()=>{
    const resume=document.querySelector('[data-today="ssm"] .md-today-go')?.textContent==='이어서';
    // 이어서 하기는 3급 데이터를 직접 불러와 그 단계를 연다(실패하면 3급 첫 화면으로).
    if(resume&&typeof global.mdSsmConceptResume==='function'){global.mdSsmConceptResume();return}
    if(typeof global.mdSsmHome==='function')global.mdSsmHome();
  };
  const app=document.getElementById('app');
  if(app&&typeof MutationObserver!=='undefined')new MutationObserver(apply).observe(app,{childList:true});
  global.__mdHomeToday={apply,passPlanRow,ssmRow};
})(window);
