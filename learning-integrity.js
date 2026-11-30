// Shared learning invariants. Question IDs and canonical answer indexes stay unchanged.
(function(global){
  'use strict';
  const COUNTERS=['attempts','correct','wrong','unsure','masteryReviews'];
  const count=v=>Math.max(0,Number.isFinite(Number(v))?Number(v):0);
  function normalizedCounts(value){
    const out={};for(const k of COUNTERS)out[k]=count(value&&value[k]);
    out.attempts=Math.max(out.attempts,out.correct+out.wrong);
    return out;
  }
  let counterDeviceId=null;
  function deviceId(){
    if(counterDeviceId)return counterDeviceId;
    const key='maritime_counter_device_id'; // Device-local; intentionally not backed up or synced.
    try{counterDeviceId=global.localStorage.getItem(key)}catch(e){}
    if(!counterDeviceId){
      counterDeviceId=global.crypto&&typeof global.crypto.randomUUID==='function'?global.crypto.randomUUID():Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
      try{global.localStorage.setItem(key,counterDeviceId)}catch(e){}
    }
    return counterDeviceId;
  }
  function initializeCounters(record){
    if(record._counterVersion===1&&record._counterBase&&record._counterComponents)return;
    record._counterVersion=1;record._counterBase=normalizedCounts(record);record._counterComponents={};
  }
  function recount(record){
    if(record._counterVersion!==1||!record._counterBase||!record._counterComponents)return record;
    const totals=normalizedCounts(record._counterBase);
    for(const c of Object.values(record._counterComponents)){
      if(!c||typeof c!=='object')continue;
      const right=count(c.correct),wrong=count(c.wrong);
      totals.attempts+=right+wrong;totals.correct+=right;totals.wrong+=wrong;
      totals.unsure+=count(c.unsure);totals.masteryReviews+=count(c.masteryReviews);
    }
    Object.assign(record,totals);return record;
  }
  function appendOutcome(record,outcome,masteryReview){
    initializeCounters(record);
    const id=deviceId(),c=record._counterComponents[id]||{correct:0,wrong:0,unsure:0,masteryReviews:0};
    c[outcome==='wrong'?'wrong':'correct']++;
    if(outcome==='unsure')c.unsure++;
    if(masteryReview)c.masteryReviews++;
    record._counterComponents[id]=c;return recount(record);
  }
  function mergeCounters(local,remote,merged){
    if(!local||!remote||!merged)return merged;
    if(Array.isArray(local.homeworkCommitIds)||Array.isArray(remote.homeworkCommitIds)){
      const ids=new Set([...(Array.isArray(local.homeworkCommitIds)?local.homeworkCommitIds:[]),...(Array.isArray(remote.homeworkCommitIds)?remote.homeworkCommitIds:[])].filter(id=>typeof id==='string'));
      const time=id=>Number(id.split('|')[1])||0;
      merged.homeworkCommitIds=[...ids].sort((a,b)=>time(a)-time(b)||(a===b?0:a>b?1:-1)).slice(-64);
    }
    if(local._counterVersion===1||remote._counterVersion===1){
      const base={};
      const lb=local._counterVersion===1?normalizedCounts(local._counterBase):normalizedCounts(local);
      const rb=remote._counterVersion===1?normalizedCounts(remote._counterBase):normalizedCounts(remote);
      // Legacy clients cannot distinguish already-seen contributions. Preserve
      // their extra totals as a lower bound without double-counting known work.
      const modern=local._counterVersion===1?local:remote;
      const modernTotals=recount(JSON.parse(JSON.stringify(modern)));
      for(const k of COUNTERS){
        if(local._counterVersion===1&&remote._counterVersion===1)base[k]=Math.max(lb[k],rb[k]);
        else {const legacy=local._counterVersion===1?rb:lb;base[k]=count(modern._counterBase[k])+Math.max(0,legacy[k]-count(modernTotals[k]));}
      }
      merged._counterVersion=1;merged._counterBase=normalizedCounts(base);
      const components={};
      for(const source of [local._counterComponents||{},remote._counterComponents||{}])for(const [id,c] of Object.entries(source)){
        if(!components[id])components[id]={correct:0,wrong:0,unsure:0,masteryReviews:0};
        for(const k of ['correct','wrong','unsure','masteryReviews'])components[id][k]=Math.max(components[id][k],count(c&&c[k]));
      }
      merged._counterComponents=components;return recount(merged);
    }
    // Historic snapshots lack attempt identities. Do not invent missing events;
    // at least keep the visible totals internally consistent.
    if(typeof merged.attempts==='number'&&typeof merged.correct==='number'&&typeof merged.wrong==='number')
      merged.attempts=Math.max(merged.attempts,merged.correct+merged.wrong);
    return merged;
  }
  function contentIssue(q){
    const text=String(q&&(q['문제']||q.question)||'');
    if(/\bunderlined\b|밑줄\s*(?:친|부분)/i.test(text)&&!q._underlineText&&!/\[(?:밑줄|대상)\s*:/.test(text))return '밑줄 위치 확인 필요';
    if(figureMissing(text)&&!q._figureText&&!q._figureImage&&!/\[그림\s*:[^\]]+\]/.test(text))return '그림 원문 확인 필요';
    // v5.61: two identical choices (e.g. 2026 2급 2회 상선전문 12 ㉮=㉯) cannot be graded.
    const choices=Array.isArray(q&&q['선택지'])?q['선택지'].map(c=>String(c==null?'':c).replace(/^\s*[㉮㉯㉰㉱㉴㉵]\s*/,'').replace(/\s+/g,'')).filter(Boolean):[];
    if(new Set(choices).size<choices.length)return '보기 원문 확인 필요';
    const key=text.normalize('NFKC').toLowerCase().replace(/[^a-z0-9가-힣]/g,'');
    if(DISPUTED.some(([stem,answer])=>key.startsWith(stem)&&Array.isArray(q['선택지'])&&String(q['선택지'][q['정답']]||'').toLowerCase().includes(answer)))return '출제 오류 의심';
    return '';
  }
  // v5.61: official answer conflicts with the quoted source text. 2020 2급 3회 영어 24:
  // MIA 1906 s.1 says "indemnify the assured", the official key is "underwriter".
  const DISPUTED=Object.freeze([
    ['choosethemostproperwordstofilltheblanksacontractofmarineinsuranceisacontractwherebytheinsurerundertakestoindemnifythe','underwriter']
  ]);
  // figure-missing-v540: PDF text extraction dropped pictures (chart symbols,
  // circuits, graphs, shapes). Such questions cannot be answered from text alone.
  const FIGURE_PATTERNS=[
    /(?:다음|아래)의?\s*그림|그림과\s*같|그림에서|그림의\s*(?:등화|선박|항로표지)|\[\s*그림\s*문제\s*\]/,
    // "<보기>의 해도도식의 의미는? <보기>" — the <보기> box itself was a picture.
    /[<〈＜]\s*보\s*기\s*[>〉＞]\s*$/,
    // "다음 회로에서…", "다음과 같은 블록선도에서…", "다음 그래프의…"
    /(?:다음|아래)(?![^?.]{0,25}?보\s*기)[^?.]{0,25}?(?:회로(?!시험기)(?!\s*중)|파형|그래프|블록\s*선도|[가-힣A-Za-z-]*선도(?:에서|의\s*명칭|\s*중\s*[A-Za-z-]+\s*선도)|결선도|도형)/,
    /(?:다음|아래)(?:과|와)\s*같은\s*(?:기호|형상물?|표지|도식|해도도식|진리표|오실로스코프|계측기|측정기|화면|영상)/,
    // "다음 해도 도식의 의미는?", "해도도식 중  의 의미는?" — the symbol itself is missing.
    /(?:다음|아래)의?\s*(?:해도\s*)?도\s*식(?:의|이|에서|은|는)\s*(?:의미|뜻|나타내|명칭)/,
    /도식\s*(?:중|에서)?\s+(?:의|이|가)\s+(?:의미|뜻|나타내)/,
    /(?:다음|아래)(?:과|와)\s*같이\s*[^?.]{0,20}(?:극점|회로)/,
    // v5.49: "In the following figure, ..." (English) and "다음의 정적 복원력 곡선에서 GM은?"
    // with ①~④ marked on a curve that was not extracted.
    /following figure/i,
    /(?:다음|아래)의?\s*[^?.]{0,15}곡선에서/
  ];
  function figureMissing(text){
    const value=String(text||'').trim();
    return FIGURE_PATTERNS.some(re=>re.test(value));
  }
  function optionOrder(key,seed,index){
    let n=2166136261;for(const c of String(key)+'|'+seed+'|'+index)n=Math.imul(n^c.charCodeAt(0),16777619)>>>0;
    const out=[0,1,2,3];for(let i=3;i>0;i--){n=(Math.imul(n,1664525)+1013904223)>>>0;const j=n%(i+1);[out[i],out[j]]=[out[j],out[i]];}
    return out;
  }
  function remapExplanation(html,order){
    if(!Array.isArray(order)||order.length!==4)return html;
    const labels='㉮㉯㉰㉱';return String(html).replace(/[㉮㉯㉰㉱㉴㉵]/g,c=>labels[order.indexOf(c==='㉴'?2:c==='㉵'?3:labels.indexOf(c))]);
  }
  global.__mdLearningIntegrity={initializeCounters,appendOutcome,recount,mergeCounters,getDeviceId:deviceId,contentIssue,figureMissing,optionOrder,remapExplanation};
})(window);
