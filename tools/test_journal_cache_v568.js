'use strict';
// v5.68: immutable exam journal files are remembered across page loads and new
// ones are fetched in parallel, so a fresh page does not re-download every file.
const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict');
const {harness}=require('./test_exam_sessions_v530');
const clone=x=>JSON.parse(JSON.stringify(x));

// Minimal IndexedDB: one shared backing store survives "page loads".
function fakeIndexedDB(backing){
  const later=fn=>setTimeout(fn,0);
  return {open(){
    const request={};
    later(()=>{
      const fresh=!backing.created;backing.created=true;
      const db={createObjectStore(){backing.data||=new Map()},
        transaction(){const tx={};let pending=0;
          const req=fn=>{const r={};pending++;later(()=>{r.result=fn();if(--pending===0)later(()=>tx.oncomplete&&tx.oncomplete())});return r};
          tx.objectStore=()=>({getAllKeys:()=>req(()=>[...backing.data.keys()]),getAll:()=>req(()=>[...backing.data.values()].map(clone)),
            put:(value,key)=>req(()=>{backing.data.set(key,clone(value))}),delete:key=>req(()=>{backing.data.delete(key)})});
          return tx;}};
      request.result=db;
      if(fresh&&request.onupgradeneeded)request.onupgradeneeded();
      request.onsuccess&&request.onsuccess();
    });
    return request;
  }};
}
function setup(files,backing,stats){
  const {s}=harness();
  Object.assign(s,{URLSearchParams,BACKUP_SCHEMA_VERSION:1,APP_VERSION:'5.68',setTimeout,
    indexedDB:backing?fakeIndexedDB(backing):undefined,
    driveSyncFindRemoteFile:async()=>({id:'aggregate'}),
    driveSyncDownloadPayload:async id=>{
      stats.downloads++;stats.active++;stats.peak=Math.max(stats.peak,stats.active);
      await new Promise(r=>setTimeout(r,5));stats.active--;
      return clone(files.get(id));
    },
    driveSyncCreateRemote:async()=>'aggregate',driveSyncUploadRemote:async()=>({}),
    driveSyncFetch:async(url,options={})=>{
      if(options.method==='POST')throw new Error('not used');
      stats.lists++;const all=[...files.keys()].filter(id=>id!=='aggregate');
      return {json:async()=>({files:all.map(id=>({id}))})};
    }});
  vm.runInContext(fs.readFileSync('drive-exam-journal.js','utf8'),s);
  return s;
}
(async()=>{
  // 14 journal files, each one exam version, written by another device.
  const files=new Map();const writer=harness().s;
  for(let i=0;i<14;i++){
    writer.pastAnswers[0]=i%4;writer.savePastProgress();
    const items=writer.__mdExamSessions.liveItems(),key=Object.keys(items)[0];
    files.set('journal-'+i,{app:'Maritime Drill',items:{[key]:items[key]}});
  }
  const backing={},first={downloads:0,active:0,peak:0,lists:0};
  const a=setup(files,backing,first);await a.driveSyncFindRemoteFile();
  assert.equal(first.downloads,14);
  assert.ok(first.peak>1&&first.peak<=6,'parallel, at most six at a time (peak '+first.peak+')');
  console.log('PASS a first page load fetches all journal files, up to six at a time');
  await new Promise(r=>setTimeout(r,20));
  const second={downloads:0,active:0,peak:0,lists:0};
  const b=setup(files,backing,second);await b.driveSyncFindRemoteFile();
  assert.equal(second.downloads,0,'remembered files are not downloaded again');
  assert.equal(second.lists,1,'one listing request for all files');
  const ka=await a.__mdDriveExamJournal.snapshot(),kb=await b.__mdDriveExamJournal.snapshot();
  assert.deepEqual(JSON.parse(JSON.stringify(kb)),JSON.parse(JSON.stringify(ka)),'same exam versions either way');
  console.log('PASS a later page load reads remembered files and downloads none');
  files.set('journal-new',files.get('journal-0'));
  const third={downloads:0,active:0,peak:0,lists:0};
  const c=setup(files,backing,third);await c.driveSyncFindRemoteFile();
  assert.equal(third.downloads,1);
  console.log('PASS only a newly added file is downloaded');
  await new Promise(r=>setTimeout(r,20));
  backing.data.set('journal-3',{app:'Maritime Drill',items:{md_exam_session_v3_x:'{broken'}});
  files.delete('journal-5');
  const fourth={downloads:0,active:0,peak:0,lists:0};
  const d=setup(files,backing,fourth);await d.driveSyncFindRemoteFile();
  assert.equal(fourth.downloads,1,'the damaged remembered copy is fetched again');
  await new Promise(r=>setTimeout(r,20));
  assert.deepEqual(backing.data.get('journal-3'),files.get('journal-3'));
  assert.equal(backing.data.has('journal-5'),false,'a file gone from Drive is forgotten');
  console.log('PASS a damaged remembered copy is replaced and files gone from Drive are forgotten');
  const plain={downloads:0,active:0,peak:0,lists:0};
  const e=setup(files,null,plain);await e.driveSyncFindRemoteFile();
  assert.equal(plain.downloads,files.size-0,'without IndexedDB every file is fetched, as before');
  console.log('PASS without IndexedDB the journal still works from Drive alone');
  console.log('journal cache v5.68: PASS (5 cases)');
})().catch(error=>{console.error(error);process.exit(1)});
