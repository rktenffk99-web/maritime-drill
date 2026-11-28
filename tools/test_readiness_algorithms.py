from pathlib import Path
import re
import sys as _sys, pathlib as _pl; _sys.path.insert(0, str(_pl.Path(__file__).resolve().parent)); from app_release import app_release as _app_release; APP_RELEASE=_app_release()

html=Path('index.html').read_text(encoding='utf-8-sig')
analytics=Path('predictive-analytics.js').read_text(encoding='utf-8')

# 1) Unanswered mock items must not become adaptive wrong answers.
m=re.search(r"window\.commitNavigatorPredictiveMockResult=function\(queue,answers\)\{(.*?)\n  \};",html,re.S)
assert m,'predictive result commit function missing'
body=m.group(1)
for needle in [
    'mock-unanswered-neutral-v1',
    "q._evaluationMock||!q._planKey",
    "const answer=answers&&answers[i];",
    "if(answer===null||answer===undefined)return;",
    "if(answer===q['정답'])",
]:
    assert needle in body,f'missing unanswered/evaluation guard: {needle}'
assert body.index("if(answer===null||answer===undefined)return;") < body.index("const r=ppProgressFor"), 'unanswered is touching progress before being skipped'
assert "if(!q._evaluationMock&&pastAnswers[i] === q['정답']) removePastWrong" in html

# 2) Unified scheduling behavior replaces the old two-stage balancing policy.
import subprocess
assert '// scheduler-v522-adapter:start' in html
assert 'function ppBalanceSingleGradeSubjects' not in html
assert "cp.subjectBalancePolicy!=='coverage-even-v2'" not in html, 'upgrade must preserve compatible saved homework'
subprocess.run(['node','tools/test_scheduler_v522.js'],check=True)

# 3) Same-day recheck gets a real spacing floor; tail questions move to next-day recall.
r=re.search(r"function ppScheduleSameDayRecheck\(q\)\{(.*?)\n  \}",html,re.S)
assert r,'same-day recheck function missing'
rb=r.group(1)
for needle in [
    'spaced-recheck-tail-v2',
    'const minimumGap=15;',
    'const remainingBase=',
    'if(!PP_SAME_DAY_RECHECK||remainingBase<minimumGap)',
    'rec.sameDayConfirmedDate=null;',
    'rec.lateSessionNextDayRecheck=true;rec.nextDayRecheckScheduledDate=today;',
    'rec.dueDate=ppReviewDueDate(today,1,ppExamDay(ppLoadPlan(),q._planGrade));',
    'const delay=30+Math.floor(Math.random()*21);',
    'const desiredGap=Math.max(minimumGap,Math.min(delay,remainingBase));',
]:
    assert needle in rb,f'missing recheck spacing marker: {needle}'
assert rb.index('if(!PP_SAME_DAY_RECHECK||remainingBase<minimumGap)') < rb.index('const delay=30+Math.floor(Math.random()*21);')

# 4) Evaluation mock is non-personalized and survives resume.
for needle in [
    "evaluation-mock-v1",
    "const PP_EVALUATION_EXPOSURE_KEY='md_evaluation_mock_exposure_v1'",
    'function ppEvaluationSelect(items,options)',
    'window.startNavigatorEvaluationMock=async function(gradeId)',
    "모의시험 시작",
    '개인 취약도와 무관하게 출제',
    'evaluation:pastQueue.every(q=>q._evaluationMock===true)',
    'if(meta.evaluation)restored.forEach(q=>{q._evaluationMock=true;q._predictiveMock=true});',
    'const isEvaluationMock = pastQueue.some(q=>q&&q._evaluationMock);',
    '평가용 모의고사 결과',
    "'새 평가 모의'",
]:
    assert needle in html,f'missing evaluation mock marker: {needle}'

# Evaluation selection must not inspect adaptive progress/weak-topic weights.
e=re.search(r"function ppEvaluationSelect\(items,options\)\{(.*?)\n  \}\n\n  window\.startNavigatorEvaluationMock",html,re.S)
assert e,'evaluation selector missing'
eb=e.group(1)
for forbidden in ['ppLoadProgress','ppWeakTopicBoost','ppPredictiveWeight','lastOutcome','mastered']:
    assert forbidden not in eb,f'evaluation selector is personalized by {forbidden}'

# Evaluation results may display analysis, but must not train the persistent weak profile.
assert "q&&(q._predictiveReview||q._evaluationMock)" in analytics

# Version bump makes clients refresh the changed runtime.
assert f"const APP_VERSION = '{APP_RELEASE}';" in html
assert f'<title>Maritime Drill v{APP_RELEASE} · Android</title>' in html

print('exam-readiness algorithm checks: PASS')

# v5.39: same-session rechecks are disabled; every first correct answer is checked on a later day.
assert 'const PP_SAME_DAY_RECHECK=false;' in html
