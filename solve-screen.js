// v5.83: 문제 풀이 화면(기출·모의·합격 플랜 숙제)의 배치 편의.
// · 이전·다음 줄을 화면 아래에 고정한다 — 답하면 해설이 길게 펼쳐져도 스크롤 없이 바로 다음으로.
// · 맨 위 머리 줄 아래에 진행 막대를 둔다.
// · 풀이 중에는 앱 위쪽 동기화 줄을 접고 설정은 작은 아이콘으로 남기며, '문제 신고' 버튼을 작게 한다.
// 각 화면이 그리는 내용과 동작(버튼·키보드·저장)은 그대로 두고, 그려진 뒤 배치만 바꾼다.
(function(global){
  'use strict';
  const MODES=new Set(['past','pass-plan-session']);
  const NAV_TEXT=/(이전|다음|제출|결과 보기)/;
  function ensureStyle(){
    if(document.getElementById('md-solve-style'))return;
    const st=document.createElement('style');st.id='md-solve-style';
    const pad=w=>`max(16px,calc((100vw - ${w}px) / 2))`;
    st.textContent=[
      // 위쪽 줄은 높이를 없애고 설정 버튼만 오른쪽 위 작은 아이콘으로 남긴다(풀이 중 글자 크기·읽기 설정용).
      'body.md-solving #md-app-toolbar{height:0;padding-top:0!important;padding-bottom:0!important;position:relative;overflow:visible;z-index:5}',
      'body.md-solving #md-sync-summary{display:none}',
      'body.md-solving #md-settings-button{position:absolute;right:16px;top:6px;min-height:0!important;padding:6px 9px!important;font-size:12px}',
      'body.md-solving #app>div:first-child{padding-right:72px}',
      '@media(max-width:480px){body.md-solving #md-settings-button{font-size:0!important;padding:6px!important}body.md-solving #app>div:first-child{padding-right:38px}}',
      'body.md-solving #app{padding-bottom:calc(100px + env(safe-area-inset-bottom))}',
      `.md-solve-nav{position:fixed!important;left:0;right:0;bottom:0;z-index:40;margin:0!important;padding:10px ${pad(688)} calc(10px + env(safe-area-inset-bottom))!important;background:rgba(248,250,252,.97);border-top:1px solid #D8E1EC;box-sizing:border-box}`,
      `html.md-view-compact .md-solve-nav{padding-left:${pad(456)}!important;padding-right:${pad(456)}!important}`,
      `html.md-view-wide .md-solve-nav{padding-left:${pad(932)}!important;padding-right:${pad(932)}!important}`,
      '@media(max-width:480px){.md-solve-nav{padding-left:12px!important;padding-right:12px!important}}',
      '.md-solve-prog{height:6px;border-radius:6px;background:#D7E0EB;overflow:hidden;margin:2px 0 12px}',
      '.md-solve-prog i{display:block;height:100%;border-radius:6px;background:var(--md-solve-c,#2563EB);transition:width .2s}',
      'body.md-solving #md-report-btn,body.md-solving #md-report-list-btn{min-height:0!important;padding:5px 10px!important;font-size:12px!important}',
    ].join('\n');
    document.head.appendChild(st);
  }
  // 질문 카드 뒤에 오는, 이전·다음(제출·결과 보기) 버튼만 든 줄.
  function navRow(app){
    let afterCard=false;
    for(const el of app.children){
      if(el.classList&&el.classList.contains('card')){afterCard=true;continue}
      if(!afterCard||el.tagName!=='DIV')continue;
      const buttons=[...el.children].filter(x=>x.tagName==='BUTTON');
      if(buttons.length&&buttons.every(b=>NAV_TEXT.test(b.textContent))&&buttons.some(b=>/(다음|제출|결과 보기)/.test(b.textContent)))return el;
    }
    return null;
  }
  function position(app){
    if(currentMode==='past'&&typeof pastQueue!=='undefined'&&Array.isArray(pastQueue)&&pastQueue.length)return [pastIdx+1,pastQueue.length];
    const m=(app.textContent||'').match(/문제\s*(\d+)\s*\/\s*(\d+)/);
    return m?[Number(m[1]),Number(m[2])]:null;
  }
  function headRow(app){
    for(const el of app.children){
      if(el.tagName!=='DIV')continue;
      if([...el.querySelectorAll('button')].some(b=>/(저장하고 나가기|그만)/.test(b.textContent)))return el;
    }
    return null;
  }
  let busy=false;
  function apply(){
    if(busy)return;
    const app=document.getElementById('app');if(!app||!document.body)return;
    const on=typeof currentMode!=='undefined'&&MODES.has(currentMode);
    document.body.classList.toggle('md-solving',on);
    if(!on)return;
    ensureStyle();
    busy=true;
    try{
      const row=navRow(app);
      if(row&&!row.classList.contains('md-solve-nav')){
        row.classList.add('md-solve-nav');
        const next=[...row.children].find(b=>/(다음|제출|결과 보기)/.test(b.textContent)&&!b.disabled);
        if(next){const bg=getComputedStyle(next).backgroundColor;if(bg&&!/rgba?\(0, 0, 0, 0\)|transparent/.test(bg))app.style.setProperty('--md-solve-c',bg)}
      }
      const pos=position(app),head=headRow(app);
      let bar=app.querySelector(':scope > .md-solve-prog');
      if(pos&&head){
        const pct=Math.max(0,Math.min(100,Math.round(pos[0]/pos[1]*100)));
        if(!bar){bar=document.createElement('div');bar.className='md-solve-prog';bar.setAttribute('role','progressbar');bar.setAttribute('aria-label','진행');bar.setAttribute('aria-valuemin','0');bar.setAttribute('aria-valuemax','100');bar.innerHTML='<i></i>';head.insertAdjacentElement('afterend',bar)}
        bar.setAttribute('aria-valuenow',String(pct));bar.firstElementChild.style.width=pct+'%';
      }
    }finally{busy=false}
  }
  const app=document.getElementById('app');
  if(app&&typeof MutationObserver!=='undefined')new MutationObserver(apply).observe(app,{childList:true});
  global.__mdSolveScreen={apply,navRow};
})(window);
