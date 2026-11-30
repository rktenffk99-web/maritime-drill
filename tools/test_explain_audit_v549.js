'use strict';
// v5.49 navigator explanation audit: one answer-key fix, rewrites, wording, figure exclusions.
const fs=require('fs'),vm=require('vm'),zlib=require('zlib'),assert=require('node:assert/strict');
const html=fs.readFileSync('index.html','utf8');
function bundle(id){const m=html.match(new RegExp(`<script type="application/gzip" id="md-bundle-${id}_js">([^<]+)</script>`));assert.ok(m,id);return zlib.gunzipSync(Buffer.from(m[1],'base64')).toString('utf8');}
const s={};s.window=s;vm.createContext(s);
for(const y of [2020,2021,2022,2023,2024,2025,2026])vm.runInContext(bundle('past-explain-'+y),s);
vm.runInContext(bundle('past-2020-navi2-2'),s);
const text=k=>s.MD_EXPLAIN[k].html.replace(/<[^>]+>/g,'').replace(/㉴/g,'㉰').replace(/㉵/g,'㉱');
// 1. answer key: 선적항 (시행규칙 제16조), same as 2021-navi2-3 and 2024-navi2-4
const q=s.MD_PAST['2020-navi2-2'].questions.find(r=>r['과목']==='법규'&&r['번호']===5);
assert.equal(q['선택지'][q['정답']],'선박의 선적항');
assert.match(text('2020|navi2|2|법규|5'),/정답은 ㉯이다/);
// 2. rewrites argue for the data answer
assert.match(text('2026|navi2|2|운용|12'),/북고남저형이고[\s\S]*정답은 ㉮이다/);
assert.doesNotMatch(text('2026|navi2|2|운용|12'),/서고 ?동저형에 해당합니다/);
assert.match(text('2023|navi2|3|운용|10'),/복원력 소실각[\s\S]*정답은 ㉯이다/);
assert.doesNotMatch(text('2023|navi2|3|운용|10'),/위험 횡요각\(危險橫搖角, Angle of Vanishing Stability\)/);
assert.match(text('2024|navi2|3|운용|11'),/57\.3° 위치의 ③[\s\S]*정답은 ㉰이다/);
// 3. the answer bullet no longer calls the answer "오답"
const M='㉮㉯㉰㉱';
for(const k of ['2024|navi2|1|운용|13','2024|navi3|4|상선전문|22','2023|navi2|3|법규|24','2023|navi3|4|법규|2','2025|navi3|1|법규|5']){
  const [y,g,ses,sub,n]=k.split('|');vm.runInContext(bundle(`past-${y}-${g}-${ses}`),s);
  const a=s.MD_PAST[`${y}-${g}-${ses}`].questions.find(r=>r['과목']===sub&&String(r['번호'])===n)['정답'];
  const line=text(k).split('•').find(x=>x.trim().startsWith(M[a]));
  assert.ok(line,k);assert.doesNotMatch(line,/오답(?!\s*(?:이\s*)?아님)/,k);assert.match(line,/정답/,k);
}
// 4. figure questions whose picture was not extracted are excluded
const li={localStorage:{getItem(){return null},setItem(){}}};li.window=li;vm.createContext(li);
vm.runInContext(fs.readFileSync('learning-integrity.js','utf8'),li);
const F=li.__mdLearningIntegrity.figureMissing;
assert.ok(F('다음의 정적 복원력 곡선에서 GM은?'));
assert.ok(F('In the following figure, which sentence expresses the position of No.1 buoy according to IMO SMCP?'));
assert.ok(!F('정적 복원력 곡선에서 위험 횡요각에 대한 설명으로옳지 않은 것은?'));
assert.ok(!F('"전단력 곡선에서 전단력의 극대값은 ( )이 ( )과교차하는 모든 점에서 나타난다."'));
// 5. the four pictures now come from the official booklets, so they are usable again
const fig={};fig.window=fig;vm.createContext(fig);vm.runInContext(fs.readFileSync('figure-images-data.js','utf8'),fig);
for(const k of ['2024-navi2-3|운용|11','2024-navi2e-3|운용|11','2020-navi3-4|영어|4','2020-navi3-4|영어|5','2022-navi3-4|영어|4','2022-navi3e-4|영어|4'])
  assert.match(fig.__MD_FIGURE_IMAGE_DATA[k].src,/^data:image\/webp;base64,/,k);
const issue=li.__mdLearningIntegrity.contentIssue;
assert.equal(issue({'문제':'다음의 정적 복원력 곡선에서 GM은?','선택지':['①','②','③','④'],'정답':2,_figureImage:'data:image/webp;base64,AA'}),'');
// 6. 2026 grade-3 session-3 law 20 is rebuilt to match 해상교통안전법 제77조 ⑤ and usable again
{
  const c={};c.window=c;vm.createContext(c);vm.runInContext(bundle('past-2026-navi3-3'),c);
  const q20=c.MD_PAST['2026-navi3-3'].questions.find(r=>r['과목']==='법규'&&r['번호']===20);
  assert.match(q20['문제'],/서로 시계 안에 있지 아니한/);
  assert.match(q20['선택지'][q20['정답']],/정횡 앞쪽에 있는 선박.*우현 쪽으로/);
  assert.equal(issue({...q20}),'');
  assert.match(text('2026|navi3|3|법규|20'),/제77조[\s\S]*정답은 ㉰이다/);
}
// 7. SMCP bonding-wire question: answer matches SMCP B3/1.3.1.6 and the fishing copy
{
  const c={};c.window=c;vm.createContext(c);vm.runInContext(bundle('past-2021-navi2-1'),c);vm.runInContext(bundle('past-2021-navi2e-1'),c);
  const m=c.MD_PAST['2021-navi2-1'].questions.find(r=>r['과목']==='영어'&&r['번호']===8);
  const f=c.MD_PAST['2021-navi2e-1'].questions.find(r=>r['과목']==='영어'&&r['번호']===8);
  assert.equal(m['선택지'][m['정답']],'Make bonding wire and report.');assert.equal(m['정답'],f['정답']);
  assert.match(text('2021|navi2|1|영어|8'),/Fit bonding wire and report[\s\S]*정답은 ㉮이다/);// from v543 source a11.txt
}
// 8. v5.61: "How is the cable growing?" = direction; 2023 now matches the identical 2025 question
{
  const c={};c.window=c;vm.createContext(c);
  for(const b of ['past-2023-navi3-2','past-2023-navi3e-2','past-2025-navi3-1'])vm.runInContext(bundle(b),c);
  const pick=id=>c.MD_PAST[id].questions.find(r=>r['과목']==='영어'&&/How is the cable growing/.test(r['문제']));
  for(const id of ['2023-navi3-2','2023-navi3e-2','2025-navi3-1']){const q=pick(id);assert.equal(q['선택지'][q['정답']],'앵커 체인의 방향은 어떠한가?',id);}
  assert.match(text('2023|navi3|2|영어|9'),/정답은 ㉯이다/);
}
// 9. v5.61: identical choices and the disputed MIA 1906 key are kept out of practice and mocks
{
  const c={};c.window=c;vm.createContext(c);vm.runInContext(bundle('past-2026-navi2-2'),c);vm.runInContext(bundle('past-2020-navi2-3'),c);
  const dup=c.MD_PAST['2026-navi2-2'].questions.find(r=>r['과목']==='상선전문'&&r['번호']===12);
  assert.equal(issue({...dup}),'보기 원문 확인 필요');
  const mia=c.MD_PAST['2020-navi2-3'].questions.find(r=>r['과목']==='영어'&&r['번호']===24);
  assert.equal(issue({...mia}),'출제 오류 의심');
  assert.equal(issue({'문제':'단위는?','선택지':['D/d','d/D','πD/d','πd/D'],'정답':0}),'','case matters');
  assert.equal(issue({'문제':'그림 보기','선택지':['','','',''],'정답':0}),'','empty picture choices are not duplicates');
}
console.log('explain audit v549: PASS');
