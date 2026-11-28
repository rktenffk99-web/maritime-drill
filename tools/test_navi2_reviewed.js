// Runtime regressions for the final generated app, after recall/audit generators.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const html = fs.readFileSync('index.html', 'utf8');
const reviewSource = fs.readFileSync('navi2-reviewed-content.js', 'utf8');
const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)]
  .map(m => ({name: (m[1].match(/data-bundled-src="([^"]+)"/) || [])[1], text:m[2]}))
  .filter(s => s.name && /^(data-|concepts-|audit-navi\.js$|navi2-reviewed-content\.js$)/.test(s.name));
const bundled = scripts.filter(s => s.name === 'navi2-reviewed-content.js');
assert.equal(bundled.length, 1, 'review must be bundled once');
assert.equal(bundled[0].text.trim(), reviewSource.trim(), 'bundled review must match maintained source');
assert(scripts.findIndex(s => s.name === 'navi2-reviewed-content.js') >
  scripts.findIndex(s => s.name === 'audit-navi.js'), 'review must run after generic official metadata');

function load(includeReview) {
  const context = vm.createContext({window:{}, console});
  for(const s of scripts) {
    if(!includeReview && s.name === 'navi2-reviewed-content.js') continue;
    vm.runInContext(s.text, context, {filename:s.name});
  }
  return context;
}
const snapshot = value => JSON.parse(JSON.stringify(value));
const before = load(false), after = load(true);
const data = after.window.MD_DATA, concepts = after.window.MD_CONCEPTS;
const questions = data.navi2.QUESTIONS;
const byId = new Map(questions.map(q => [q.id,q]));
const survivingIds = Array.from({length:111},(_,i)=>i+1).filter(id=>id<31 || id>45);
assert.equal(questions.length, 96, 'remove exactly the 15 fishing questions');
assert.equal(byId.size, 96);
assert.equal(questions.map(q => q.id).join(','), survivingIds.join(','), 'surviving IDs must not be renumbered');
assert.equal(before.window.MD_DATA.navi2.QUESTIONS.length, 96, 'remove from the stored data, not just a UI filter');
assert(questions.every(q=>q.category !== '어선전문'));
for(let id=31;id<=45;id++) {
  assert.equal(byId.get(id), undefined);
  assert.equal(concepts.navi2[id], undefined, 'removed question has an orphan concept');
  assert.equal(data.navi2.IMP[id], undefined, 'removed question has an orphan priority');
}
assert.match(data.navi2.meta.description, /^96문제/);
assert.equal(data.navi2.AUDIT_INFO.matchedQuestions, 96);
assert.equal(data.navi2.AUDIT_INFO.expectedQuestions, 96);
assert.equal(data.navi2.AUDIT_INFO.removedCount, 15);

for(const key of Object.keys(before.window.MD_DATA)) {
  if(key !== 'navi2') assert.deepEqual(snapshot(data[key]), snapshot(before.window.MD_DATA[key]), key+' data changed');
}
for(const key of Object.keys(before.window.MD_CONCEPTS)) {
  if(key !== 'navi2') assert.deepEqual(snapshot(concepts[key]), snapshot(before.window.MD_CONCEPTS[key]), key+' concepts changed');
}
const normal = new Set([5,22,26,28,46,49,51,53,54,60,76,77,83,84,85]);
for(const q of before.window.MD_DATA.navi2.QUESTIONS) {
  if(normal.has(q.id)) {
    assert.deepEqual(snapshot(byId.get(q.id)), snapshot(q), 'normal question changed: '+q.id);
    assert.deepEqual(snapshot(concepts.navi2[q.id]), snapshot(before.window.MD_CONCEPTS.navi2[q.id]));
  }
}
// v5.49: 93·94·96은 교과서 기준 일반 답변으로 채움(원문 미확보 표시는 유지).
// v5.60: 71은 선회 경사 이론으로 확정, 107은 York-Antwerp Rules로 답하고 질문 해석을 밝힘,
// 108~111은 실제 지문이 없어 대표 예문(원문+해석)으로 채우되 '원문 미확보'를 계속 표시.
for(const q of questions) {
  for(const field of ['q','hint1','hint2','answer']) assert.equal(typeof q[field], 'string');
  assert.doesNotMatch(q.oralAnswer || q.answer, /정답 미확정|추가 자료 필요/, 'pending answer left: '+q.id);
  if(q.id >= 91) {
    assert.equal(q.source, '2026 최근 복기');
    assert.match(q.audit.questionStatus, /원문 미확보/);
    assert.doesNotMatch(q.audit.answerStatus, /2023년 공식 답변/);
  }
  if(q.id >= 108) {
    assert.match(q.q, /원문 미확보/);
    assert.doesNotMatch(q.q, /"[A-Za-z]/, 'question text must not pretend to be the exam passage');
    assert.match(q.answer, /^\[대표 예문 — 실제 출제 지문은 아직 확보하지 못했습니다/);
    assert.ok((q.answer.match(/\n→ /g) || []).length >= 3, 'three passages with translations: '+q.id);
    assert.match(q.audit.answerStatus, /대표 예문/);
    assert.ok(q.audit.sourceUrl.startsWith('https://'));
  }
}
const q71 = byId.get(71), q107 = byId.get(107);
assert.match(q71.answer, /속력 감소/); assert.match(q71.answer, /V²\/R/); assert.equal(q71.audit.answerGrade, 'B+');
assert.match(q107.answer, /Rule I\)/); assert.match(q107.answer, /Rule XII\)/); assert.match(q107.answer, /복기 문구가 불명확/);
const completed = [71,91,92,93,94,95,96,97,98,99,100,101,102,103,104,105,106];
for(const id of completed) {
  assert(concepts.navi2[id].terms.trim());
  assert(concepts.navi2[id].explanation.trim());
}
const once = JSON.stringify(after.window);
vm.runInContext(reviewSource, after);
assert.equal(JSON.stringify(after.window), once, 'review must be idempotent');
console.log('navi2 reviewed content: PASS (96 stable IDs, 15 fishing removed, no pending answers, 17 concepts, provenance, repeat-safe)');
