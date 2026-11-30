'use strict';
// v5.62: Korean navigator questions show meanings for borrowed key terms and for
// English words (lexicon basic sense, or the navigator glossary for abbreviations).
const fs=require('fs'),vm=require('vm'),zlib=require('zlib'),assert=require('node:assert/strict');
const c={console,document:{readyState:'complete',addEventListener(){},getElementById(){return null}},addEventListener(){},matchMedia:()=>({matches:false})};c.window=c;vm.createContext(c);
for(const f of ['navi-term-glossary.js','english-study-glossary.js','english-word-study.js','english-word-popup.js'])vm.runInContext(fs.readFileSync(f,'utf8'),c,{filename:f});
const P=c.MDEnglishWordPopup,G=c.MDNaviTermGlossary;
assert.ok(G.english.iamsar&&G.english.tcpa&&G.english.racon,'navigator abbreviations');
const q={_year:2023,_short:'navi3',_session:2,'과목':'항해','번호':2};
// English words in a Korean question: lexicon or glossary meaning, wrapped as data-mdw
const out=P.html(q,'IAMSAR manual상 TCPA와 Gyrocompass error');
for(const w of ['iamsar','tcpa','gyrocompass','error'])assert.ok(out.includes(`data-mdw="${w}"`),w+' wrapped: '+out);
assert.match(P.lookupAny(q,'IAMSAR').basic,/수색구조/);
assert.equal(P.lookupAny(q,'zzqx'),null);
assert.ok(!/data-mdw="a"/.test(P.html(q,'A 선박')),'single letters stay plain');
// escaping unchanged
const raw='<b>ECDIS</b> & "TCPA"';const plain=P.html(q,raw).replace(/<span class="mdw" data-md[wt]="[^"]*">([^<]*)<\/span>/g,'$1');
assert.equal(plain,raw.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'));
// English subject and other grades keep their own behaviour
assert.ok(!P.html({...q,_short:'engi3'},'TCPA').includes('mdw'));
// borrowed terms: a question gets terms listed in other questions' explanations
const html=fs.readFileSync('index.html','utf8');const s={};s.window=s;vm.createContext(s);
for(const m of html.matchAll(/id="md-bundle-past-(2024-navi3-2)_js">([^<]+)</g))vm.runInContext(zlib.gunzipSync(Buffer.from(m[2],'base64')).toString(),s);
const q12=s.MD_PAST['2024-navi3-2'].questions.find(r=>r['과목']==='운용'&&r['번호']===12);
const names=P.termList({...q12,_year:2024,_short:'navi3',_session:2}).map(([n])=>n);
assert.ok(names.includes('주묘')&&names.length>=4,names.join(','));
// no definition reveals an answer marker; common words are not tooltips
for(const [t,d] of G.terms)assert.doesNotMatch(d,/정답|오답|㉮|㉯|㉰|㉱/,t);
for(const n of ['선박','항해','화물','레이더'])assert.ok(!G.terms.some(([t])=>t===n),n);
// fishing copies have their own keys (numbering can differ from the merchant paper)
assert.ok(Object.keys(G.keys).some(k=>/\|navi2e\|/.test(k)));
console.log(`navi term popup v5.62: ${G.terms.length} terms, ${Object.keys(G.keys).length} questions, ${Object.keys(G.english).length} English words`);
