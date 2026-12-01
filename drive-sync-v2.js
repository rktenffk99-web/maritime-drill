// ── v5.09: Google Drive cross-device merge sync ──
// v5.08 compared one whole-browser timestamp and replaced the complete snapshot.
// This patch keeps per-field modification metadata and merges JSON objects recursively,
// so independent progress made on a notebook and a phone converges instead of overwriting.
(function(){
  'use strict';
  if(typeof driveSyncOnce!=='function' || typeof driveSyncLoadState!=='function' || typeof isManagedStorageKey!=='function') return;

  const SYNC_V2_MAX_FIELD_META=30000;
  const EXAM_DELETE_PREFIX='maritime-drill:deleted-exam:v3:';

  // v5.65: status text and enabled checks need only the header. Decoding every
  // key's field clocks took ~50 ms per read on a large record (several per answer).
  function mdSyncHeader(){
    const codec=window.__mdDriveStateCodec;
    return codec&&typeof codec.loadHeader==='function'?codec.loadHeader():driveSyncLoadState();
  }
  window.mdDriveSyncHeader=mdSyncHeader;
  function mdSyncIsPlainObject(value){
    return !!value && typeof value==='object' && !Array.isArray(value);
  }
  function mdSyncParse(raw){
    if(typeof raw!=='string') return {json:false,value:raw};
    try{return {json:true,value:JSON.parse(raw)}}catch(e){return {json:false,value:raw}}
  }
  function mdSyncStable(value){
    if(value===undefined) return 'undefined';
    if(value===null || typeof value!=='object') return JSON.stringify(value);
    if(Array.isArray(value)) return '['+value.map(mdSyncStable).join(',')+']';
    return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+mdSyncStable(value[k])).join(',')+'}';
  }
  function mdSyncSame(a,b){
    if(a===b) return true;
    return mdSyncStable(a)===mdSyncStable(b);
  }
  function mdSyncPath(parts){
    return parts.map(part=>encodeURIComponent(String(part))).join('/');
  }
  function mdSyncRecordTime(record,fallback){
    const raw=record&&record.updatedAt;
    const n=Date.parse(raw||fallback||'');
    return Number.isFinite(n)?n:0;
  }
  function mdSyncNewRecord(now,deleted){
    return {updatedAt:now,deleted:!!deleted};
  }
  function mdSyncNormalizeKeyMeta(meta){
    const result=mdSyncIsPlainObject(meta)?Object.assign({},meta):{};
    result.fields=mdSyncIsPlainObject(result.fields)?Object.assign({},result.fields):{};
    result.history=mdSyncIsPlainObject(result.history)?Object.assign({},result.history):{};
    return result;
  }
  function mdSyncGeneration(meta){
    const generation=meta&&meta.generation;
    return mdSyncIsPlainObject(generation)&&typeof generation.id==='string'&&mdSyncRecordTime(generation)>0?generation:null;
  }
  function mdSyncCompareGenerations(localMeta,remoteMeta){
    const local=mdSyncGeneration(localMeta),remote=mdSyncGeneration(remoteMeta);
    if(!local&&!remote)return 0;
    if(!local)return -1;
    if(!remote)return 1;
    const delta=mdSyncRecordTime(local)-mdSyncRecordTime(remote);
    if(delta)return delta>0?1:-1;
    const left=mdSyncStable(local),right=mdSyncStable(remote);
    return left===right?0:left>right?1:-1;
  }
  function mdSyncNewGeneration(now,previousMeta){
    const id=typeof driveSyncNewDeviceId==='function'?driveSyncNewDeviceId():
      Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
    const previous=mdSyncRecordTime(mdSyncGeneration(previousMeta));
    return {updatedAt:new Date(Math.max(Date.parse(now)||0,previous+1)).toISOString(),id};
  }
  function mdSyncIsFocusHistoryKey(key){return /^md_focus_history_/.test(key)}
  function mdSyncHistorySessionId(entry){
    if(!mdSyncIsPlainObject(entry))return 'legacy:'+mdSyncStable(entry);
    if(typeof entry.sessionId==='string'&&entry.sessionId)return entry.sessionId;
    // Old records have no immutable ID. Timestamp, subject and question IDs
    // distinguish independent sets without relying on conflicting Day numbers.
    const ids=Array.isArray(entry.ids)?entry.ids.map(String).sort():[];
    return 'legacy:'+mdSyncStable([entry.ts,entry.subjectId||'',ids]);
  }
  function mdSyncHistoryId(entry){return 'session:'+mdSyncHistorySessionId(entry)}
  function mdSyncNormalizeHistoryWrite(key,oldRaw,newRaw){
    if(!mdSyncIsFocusHistoryKey(key)||driveSyncApplyingRemote)return newRaw;
    const oldParsed=mdSyncParse(oldRaw),nextParsed=mdSyncParse(newRaw);
    if(!nextParsed.json||!Array.isArray(nextParsed.value))return newRaw;
    const previous=Array.isArray(oldParsed.value)?oldParsed.value:[];
    let changed=false;
    const entries=nextParsed.value.map(entry=>{
      if(!mdSyncIsPlainObject(entry)||typeof entry.sessionId==='string'&&entry.sessionId)return entry;
      const ids=mdSyncStable(Array.isArray(entry.ids)?entry.ids.map(String).sort():[]);
      // A legacy replay updates ts but retains Day and the original question
      // set. Promote that existing identity instead of creating a second set.
      const candidates=previous.filter(candidate=>mdSyncIsPlainObject(candidate)&&
        (candidate.subjectId||'')===(entry.subjectId||'')&&
        mdSyncStable(Array.isArray(candidate.ids)?candidate.ids.map(String).sort():[])===ids);
      const exact=candidates.find(candidate=>candidate.ts===entry.ts);
      const replay=entry.dayNum===undefined?[]:candidates.filter(candidate=>candidate.dayNum===entry.dayNum);
      // Different devices can independently use the same Day number and
      // question set. Preserve unchanged timestamps first, and only infer a
      // replay identity when the old session is unambiguous.
      const prior=exact||(replay.length===1?replay[0]:null);
      changed=true;return Object.assign({},entry,{sessionId:mdSyncHistorySessionId(prior||entry)});
    });
    return changed?JSON.stringify(entries):newRaw;
  }
  function mdSyncTouchHistory(oldValue,newValue,meta,now){
    if(!Array.isArray(newValue))return;
    const previous=new Map((Array.isArray(oldValue)?oldValue:[]).map(entry=>[mdSyncHistoryId(entry),entry]));
    const next=new Map(newValue.map(entry=>[mdSyncHistoryId(entry),entry]));
    for(const id of previous.keys())if(!next.has(id))meta.history[id]=mdSyncNewRecord(now,true);
    for(const [id,entry] of next)if(!previous.has(id)||!mdSyncSame(previous.get(id),entry))meta.history[id]=mdSyncNewRecord(now,false);
    meta.history=mdSyncTrimFields(meta.history);
  }
  function mdSyncTrimFields(fields){
    const keys=Object.keys(fields||{});
    if(keys.length<=SYNC_V2_MAX_FIELD_META) return fields||{};
    keys.sort((a,b)=>mdSyncRecordTime(fields[b])-mdSyncRecordTime(fields[a]));
    const kept={};
    // The root clock is the baseline for unchanged leaves. Dropping it makes
    // an unrelated newer answer look like a rewrite of every old question.
    const root=Object.prototype.hasOwnProperty.call(fields,'');
    if(root)kept['']=fields[''];
    for(const key of keys.filter(key=>!root||key!=='').slice(0,SYNC_V2_MAX_FIELD_META-(root?1:0))) kept[key]=fields[key];
    return kept;
  }
  function mdSyncDiff(oldValue,newValue,path,fields,now){
    if(mdSyncSame(oldValue,newValue)) return;
    const oldObj=mdSyncIsPlainObject(oldValue),newObj=mdSyncIsPlainObject(newValue);
    if(oldObj&&newObj){
      const keys=new Set([...Object.keys(oldValue),...Object.keys(newValue)]);
      for(const key of keys){
        const child=path.concat(key),p=mdSyncPath(child);
        const oldHas=Object.prototype.hasOwnProperty.call(oldValue,key);
        const newHas=Object.prototype.hasOwnProperty.call(newValue,key);
        if(!newHas){ fields[p]=mdSyncNewRecord(now,true); continue; }
        if(!oldHas){
          if(mdSyncIsPlainObject(newValue[key])) mdSyncDiff({},newValue[key],child,fields,now);
          else fields[p]=mdSyncNewRecord(now,false);
          continue;
        }
        mdSyncDiff(oldValue[key],newValue[key],child,fields,now);
      }
      return;
    }
    fields[mdSyncPath(path)]=mdSyncNewRecord(now,false);
  }
  function mdSyncIsExamKey(key){
    return !!window.__mdExamSessions&&key.startsWith(window.__mdExamSessions.PREFIX);
  }
  function mdSyncExamDeletionKey(key){
    if(!mdSyncIsExamKey(key))return null;
    const id=key.slice(window.__mdExamSessions.PREFIX.length);
    return /^[a-zA-Z0-9_-]{1,100}$/.test(id)?EXAM_DELETE_PREFIX+id:null;
  }
  function mdSyncHasExamDeletion(key){
    const marker=mdSyncExamDeletionKey(key);
    return marker!==null&&localStorage.getItem(marker)!==null;
  }
  function mdSyncLocalExamDeletions(){
    const exams=window.__mdExamSessions,deleted={};if(!exams)return deleted;
    for(let i=0;i<localStorage.length;i++){
      const key=localStorage.key(i);if(!key?.startsWith(EXAM_DELETE_PREFIX))continue;
      const id=key.slice(EXAM_DELETE_PREFIX.length);if(!/^[a-zA-Z0-9_-]{1,100}$/.test(id))continue;
      const raw=localStorage.getItem(key);
      deleted[exams.PREFIX+id]={updatedAt:Number.isFinite(Date.parse(raw))?raw:new Date(0).toISOString(),deleted:true,fields:{},history:{}};
    }
    return deleted;
  }
  function mdSyncRememberExamDeletion(key,meta){
    const marker=mdSyncExamDeletionKey(key);if(!marker)throw new Error('시험 삭제 식별 정보가 올바르지 않습니다.');
    if(localStorage.getItem(marker)!==null)return;
    const now=Number.isFinite(Date.parse(meta?.updatedAt))?meta.updatedAt:driveSyncNowIso();
    // This per-ID marker is the deletion commit. Ordinary answer/state writes
    // and full managed snapshots never replace it. Do not remove it on retry.
    driveSyncOriginalSetItem.call(localStorage,marker,now);
    if(localStorage.getItem(marker)===null)throw new Error('시험 삭제 상태를 저장하지 못했습니다.');
  }
  function mdSyncDeletedExamError(){
    const error=new Error('다른 탭 또는 기기에서 삭제된 시험입니다. 시험 목록에서 새 시험을 시작해 주세요.');
    error.mdDeletedExam=true;return error;
  }
  function mdSyncDeleteExam(key){
    const raw=localStorage.getItem(key);
    mdSyncRememberExamDeletion(key,{updatedAt:driveSyncNowIso()});
    // Once the marker is durable the logical deletion is complete. Cleanup or
    // the shared metadata mirror cannot undo it; snapshot reads use the marker.
    try{driveSyncOriginalRemoveItem.call(localStorage,key)}catch(error){console.warn('[sync-v2] deleted exam cleanup',error)}
    try{mdSyncTouchKey(key,raw,null,true)}catch(error){console.warn('[sync-v2] deletion metadata mirror',error)}
    return true;
  }
  function mdSyncTouchKey(key,oldRaw,newRaw,deleted){
    const examKey=mdSyncIsExamKey(key);
    if(driveSyncApplyingRemote&&!examKey) return;
    const codec=window.__mdDriveStateCodec;
    const perKey=codec&&typeof codec.loadForKey==='function'&&typeof codec.saveForKey==='function';
    const state=perKey?codec.loadForKey(key):driveSyncLoadState();
    const now=driveSyncNowIso();
    const itemMeta=mdSyncIsPlainObject(state.itemMeta)?Object.assign({},state.itemMeta):{};
    const keyMeta=mdSyncNormalizeKeyMeta(itemMeta[key]);
    // A different tab can delete this attempt after its checkpoint was read.
    // Recheck at the storage boundary and never turn its terminal tombstone
    // back into an ordinary update, including an identical-value write.
    if(examKey&&!deleted&&(keyMeta.deleted===true||mdSyncHasExamDeletion(key)))throw mdSyncDeletedExamError();
    if(driveSyncApplyingRemote||!deleted&&oldRaw===newRaw)return;
    if(!deleted&&oldRaw!==null&&!Object.prototype.hasOwnProperty.call(keyMeta.fields,'')){
      // A legacy/imported key may have no per-field clocks yet. Retain its
      // pre-edit baseline before this answer advances the key's timestamp.
      const baseline=keyMeta.updatedAt||state.lastSyncedAt||state.localUpdatedAt||new Date(0).toISOString();
      keyMeta.fields['']=mdSyncNewRecord(baseline,false);
    }
    keyMeta.updatedAt=now;
    keyMeta.deleted=!!deleted;
    if(deleted){
      keyMeta.fields={};
    }else{
      const oldParsed=mdSyncParse(oldRaw),newParsed=mdSyncParse(newRaw);
      if(mdSyncIsFocusHistoryKey(key)&&newParsed.json)mdSyncTouchHistory(oldParsed.value,newParsed.value,keyMeta,now);
      if(oldParsed.json&&newParsed.json){
        mdSyncDiff(oldParsed.value,newParsed.value,[],keyMeta.fields,now);
      }else if(oldRaw!==newRaw){
        keyMeta.fields['']=mdSyncNewRecord(now,false);
      }
      keyMeta.fields=mdSyncTrimFields(keyMeta.fields);
    }
    itemMeta[key]=keyMeta;
    state.itemMeta=itemMeta;
    state.localUpdatedAt=now;
    state.revision=(Number(state.revision)||0)+1;
    const saved=perKey?codec.saveForKey(state,key):driveSyncSaveState(state);
    if(saved===false)throw new Error('학습 변경 시각을 저장하지 못했습니다. 저장 공간을 확인하고 다시 시도하세요.');
    // A deletion may commit after the metadata read but before this save. Its
    // independent marker survives that stale state write and wins immediately.
    if(examKey&&!deleted&&mdSyncHasExamDeletion(key))throw mdSyncDeletedExamError();
    // A display failure must not turn a completed storage transaction into a
    // value rollback with already committed metadata.
    try{driveSyncRefreshPanel()}catch(error){console.warn('[sync-v2] panel refresh failed',error)}
    // Debounce cloud uploads only after the local write and its field clocks are durable.
    try{window.__mdDriveLocalChanged?.()}catch(error){console.warn('[sync-v2] local change notification',error)}
  }
  function mdSyncResetKey(key,value,label){
    const k=String(key),raw=String(value);
    if(!isManagedStorageKey(k))return false;
    const before=driveSyncLoadState(),state=Object.assign({},before),now=driveSyncNowIso();
    state.itemMeta=Object.assign({},before.itemMeta||{});
    state.itemMeta[k]={updatedAt:now,deleted:false,generation:mdSyncNewGeneration(now,state.itemMeta[k]),fields:{'':mdSyncNewRecord(now,false)},history:{}};
    state.localUpdatedAt=now;state.revision=(Number(state.revision)||0)+1;
    // Save the reset generation first. A failed metadata write must leave the
    // old learning records intact. Neither write yields to this tab's sync loop.
    if(!driveSyncSaveState(state)){
      if(typeof showStorageWarning==='function')showStorageWarning(label||'학습 진도 초기화',new Error('초기화 상태를 저장하지 못했습니다.'));
      return false;
    }
    try{
      const set=driveSyncOriginalSetItem||Storage.prototype.setItem;
      set.call(localStorage,k,raw);
    }catch(error){
      driveSyncSaveState(before);
      if(typeof showStorageWarning==='function')showStorageWarning(label||'학습 진도 초기화',error);
      return false;
    }
    driveSyncRefreshPanel();
    try{window.__mdDriveLocalChanged?.()}catch(error){console.warn('[sync-v2] reset notification',error)}
    return true;
  }

  // Replace the v5.08 hooks before driveSyncInit() runs.
  driveSyncInstallStorageHooks=function(){
    if(driveSyncOriginalSetItem) return;
    driveSyncOriginalSetItem=Storage.prototype.setItem;
    driveSyncOriginalRemoveItem=Storage.prototype.removeItem;
    Storage.prototype.setItem=function(key,value){
      const k=String(key);
      let oldValue=null;
      try{if(this===localStorage) oldValue=this.getItem(k);}catch(e){}
      const nextValue=this===localStorage?mdSyncNormalizeHistoryWrite(k,oldValue,String(value)):value;
      const result=driveSyncOriginalSetItem.call(this,key,nextValue);
      try{
        if(this===localStorage && k!==DRIVE_SYNC_STATE_KEY && isManagedStorageKey(k) && (oldValue!==String(nextValue)||mdSyncIsExamKey(k))){
          mdSyncTouchKey(k,oldValue,String(nextValue),false);
        }
      }catch(error){
        // Saving the value without its clock lets a stale cloud field win.
        // Roll back and let the caller's existing save-failure UI handle retry.
        // A stale pre-delete value is not a rollback target for a deleted
        // attempt. Leave its tombstone intact and discard the stale write.
        if(error.mdDeletedExam||oldValue===null)driveSyncOriginalRemoveItem.call(this,k);
        else driveSyncOriginalSetItem.call(this,k,oldValue);
        throw error;
      }
      return result;
    };
    Storage.prototype.removeItem=function(key){
      const k=String(key);
      let oldValue=null;
      try{if(this===localStorage) oldValue=this.getItem(k);}catch(e){}
      const result=driveSyncOriginalRemoveItem.call(this,key);
      try{
        if(this===localStorage && k!==DRIVE_SYNC_STATE_KEY && isManagedStorageKey(k) && oldValue!==null){
          mdSyncTouchKey(k,oldValue,null,true);
        }
      }catch(error){
        if(oldValue!==null)driveSyncOriginalSetItem.call(this,k,oldValue);
        throw error;
      }
      return result;
    };
  };

  function mdSyncMergeRecord(localRecord,remoteRecord,localFallback,remoteFallback){
    if(!localRecord) return remoteRecord?Object.assign({},remoteRecord):null;
    if(!remoteRecord) return Object.assign({},localRecord);
    const lt=mdSyncRecordTime(localRecord,localFallback),rt=mdSyncRecordTime(remoteRecord,remoteFallback);
    if(lt>rt) return Object.assign({},localRecord);
    if(rt>lt) return Object.assign({},remoteRecord);
    return mdSyncStable(localRecord)>=mdSyncStable(remoteRecord)?Object.assign({},localRecord):Object.assign({},remoteRecord);
  }
  function mdSyncPathRecord(meta,path){
    return meta&&meta.fields&&meta.fields[path]||null;
  }
  function mdSyncPathTime(meta,path,fallback){
    // Atomic checkpoints and scalar keys compare the whole-key clock; the
    // root field clock below is only a baseline for unchanged descendants.
    if(path==='')return mdSyncRecordTime(meta,fallback);
    const record=mdSyncPathRecord(meta,path);
    if(record) return mdSyncRecordTime(record,fallback);
    const ancestors=path.split('/');
    while(ancestors.length){
      ancestors.pop();const parent=mdSyncPathRecord(meta,ancestors.join('/'));
      if(parent&&!parent.deleted)return mdSyncRecordTime(parent,fallback);
    }
    return mdSyncRecordTime(meta,fallback);
  }
  function mdSyncBranchTime(meta,path,value,fallback){
    let latest=0;
    for(const [field,record] of Object.entries(meta&&meta.fields||{})){
      // A branch clock includes its own changes, never a later edit to a
      // different question stored under the same localStorage key.
      if(field===path||field.startsWith(path+'/'))latest=Math.max(latest,mdSyncRecordTime(record));
    }
    if(latest)return latest;
    const ancestors=path.split('/');
    while(ancestors.length){
      ancestors.pop();const record=mdSyncPathRecord(meta,ancestors.join('/'));
      if(record&&!record.deleted)return mdSyncRecordTime(record,fallback);
    }
    const valueTime=mdSyncValueTimestamp(value,null);
    if(valueTime)return valueTime;
    // Once individual fields are tracked, an unrelated field's clock cannot
    // supply a timestamp for this unmodified legacy branch.
    return Object.keys(meta&&meta.fields||{}).length?0:mdSyncValueTimestamp(value,fallback);
  }
  function mdSyncValueTimestamp(value,fallback){
    let best=0,found=false;
    if(mdSyncIsPlainObject(value)){
      const candidates=['updatedAt','savedAt','at','lastStudied','lastDate','lastSureDate','lastWrongDate','sameDayConfirmedDate','todayWrongReviewDate','lastRecoveryDate','recoveryStartDate','firstPassDate','firstStudied','revision'];
      for(const key of candidates){
        const raw=value[key];
        if(raw===null||raw===undefined||raw==='legacy') continue;
        let n=0;
        if(typeof raw==='number'&&Number.isFinite(raw)) n=raw>1e12?raw:(raw>1e9?raw*1000:0);
        else{const parsed=Date.parse(String(raw));if(Number.isFinite(parsed)) n=parsed}
        if(n>0){found=true;if(n>best) best=n}
      }
    }
    if(found) return best;
    const fallbackTime=Date.parse(fallback||'');
    return Number.isFinite(fallbackTime)?fallbackTime:0;
  }
  const MD_SYNC_MONOTONIC_NUMBERS=new Set(['attempts','correct','wrong','unsure','masteryReviews','tries']);
  function mdSyncCounterNumber(value){
    if(typeof value!=='number'&&typeof value!=='string')return null;
    if(typeof value==='string'&&(!value.trim()||!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value.trim())))return null;
    const n=Number(value);return Number.isSafeInteger(n)&&n>=0?n:null;
  }
  function mdSyncChoose(localValue,remoteValue,path,localMeta,remoteMeta,localFallback,remoteFallback,pathParts){
    const leaf=pathParts&&pathParts.length?String(pathParts[pathParts.length-1]):'';
    if(MD_SYNC_MONOTONIC_NUMBERS.has(leaf)){
      const local=mdSyncCounterNumber(localValue),remote=mdSyncCounterNumber(remoteValue);
      if(local!==null||remote!==null)return Math.max(local===null?0:local,remote===null?0:remote);
    }
    const lt=mdSyncPathTime(localMeta,path,localFallback),rt=mdSyncPathTime(remoteMeta,path,remoteFallback);
    if(lt>rt) return localValue;
    if(rt>lt) return remoteValue;
    return mdSyncStable(localValue)>=mdSyncStable(remoteValue)?localValue:remoteValue;
  }
  function mdSyncMergeRecentOutcomes(local,remote,preferred){
    const id=entry=>mdSyncIsPlainObject(entry)&&typeof entry.evidenceId==='string'&&entry.evidenceId?entry.evidenceId:null;
    const time=entry=>{
      const parsed=Date.parse(entry&&(entry.at||entry.date)||'');
      return Number.isFinite(parsed)?parsed:0;
    };
    const events=new Map();
    for(const source of [local,remote])for(const entry of source){
      const key=id(entry);if(!key)continue;
      const prior=events.get(key);
      if(!prior||time(entry)>time(prior)||(time(entry)===time(prior)&&mdSyncStable(entry)>mdSyncStable(prior)))events.set(key,entry);
    }
    if(!events.size)return preferred;
    // Legacy entries have no immutable event identity. Keep the preferred
    // snapshot's legacy sequence rather than inventing/deduplicating attempts.
    const rows=(Array.isArray(preferred)?preferred:[]).filter(entry=>!id(entry)).map((entry,index)=>({entry,key:'legacy:'+String(index).padStart(12,'0')}));
    for(const [key,entry] of events)rows.push({entry,key:'event:'+key});
    rows.sort((a,b)=>time(a.entry)-time(b.entry)||(a.key===b.key?0:a.key>b.key?1:-1));
    return rows.slice(-20).map(row=>row.entry);
  }
  function mdSyncMergeScoreHistory(local,remote){
    const rows=new Map();
    const time=row=>mdSyncValueTimestamp(row,null);
    for(const row of [...local,...remote]){
      const id=mdSyncIsPlainObject(row)&&row.id!==undefined&&row.id!==null&&String(row.id)
        ?'run:'+String(row.id):'legacy:'+mdSyncStable(row);
      const previous=rows.get(id);
      if(!rows.has(id)||time(row)>time(previous)||(time(row)===time(previous)&&mdSyncStable(row)>mdSyncStable(previous)))rows.set(id,row);
    }
    // The UI retains ten runs per grade/subject scope. Merge immutable run IDs
    // before applying that bound so one device cannot erase the other's scores.
    return [...rows.values()].sort((a,b)=>time(b)-time(a)||(mdSyncStable(a)>mdSyncStable(b)?-1:mdSyncStable(a)<mdSyncStable(b)?1:0)).slice(0,10);
  }
  function mdSyncMergeReports(local,remote){
    const rows=new Map();
    for(const report of [...local,...remote]){
      // Older reports have no ID. Equal full contents identify the same saved
      // entry; different notes at the same timestamp must both be retained.
      const id=mdSyncStable(report);
      if(!rows.has(id))rows.set(id,report);
    }
    const time=report=>{
      const value=report&&report.createdAt,n=typeof value==='number'?value:Date.parse(value||'');
      return Number.isFinite(n)?n:0;
    };
    // The reporting UI stores oldest first. Its input limit is not permission
    // to truncate distinct reports received from another device.
    return [...rows.entries()].sort(([a,left],[b,right])=>time(left)-time(right)||(a<b?-1:a>b?1:0)).map(([id])=>JSON.parse(id));
  }
  function mdSyncMergeNode(localValue,remoteValue,pathParts,localMeta,remoteMeta,localFallback,remoteFallback,storageKey){
    if(mdSyncSame(localValue,remoteValue)) return localValue;
    const path=mdSyncPath(pathParts);
    const localDeletion=mdSyncPathRecord(localMeta,path),remoteDeletion=mdSyncPathRecord(remoteMeta,path);
    // An object deleted and then recreated has a new subtree. Do not union
    // fields or lifetime counters from a snapshot preceding that deletion.
    if(localDeletion&&localDeletion.deleted&&mdSyncRecordTime(localDeletion)>mdSyncBranchTime(remoteMeta,path,remoteValue,remoteFallback))return localValue;
    if(remoteDeletion&&remoteDeletion.deleted&&mdSyncRecordTime(remoteDeletion)>mdSyncBranchTime(localMeta,path,localValue,localFallback))return remoteValue;
    if(storageKey==='md_evaluation_score_history_v1'&&pathParts.length===1&&Array.isArray(localValue)&&Array.isArray(remoteValue)){
      return mdSyncMergeScoreHistory(localValue,remoteValue);
    }
    if(storageKey==='md_past_history_v1'&&pathParts.length===1&&mdSyncIsPlainObject(localValue)&&mdSyncIsPlainObject(remoteValue)){
      // This correct/total pair describes the latest sitting, not cumulative
      // learning counters. Keep the sitting intact, including a lower score.
      const lt=mdSyncValueTimestamp(localValue,null),rt=mdSyncValueTimestamp(remoteValue,null);
      const latest=lt!==rt?(lt>rt?localValue:remoteValue):mdSyncChoose(localValue,remoteValue,path,localMeta,remoteMeta,localFallback,remoteFallback,pathParts);
      const result={...latest};
      const best=[localValue.best,remoteValue.best].filter(v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=1);
      const tries=[mdSyncCounterNumber(localValue.tries),mdSyncCounterNumber(remoteValue.tries)].filter(v=>v!==null);
      if(best.length)result.best=Math.max(...best);
      if(tries.length)result.tries=Math.max(...tries);
      return result;
    }
    if(pathParts[pathParts.length-1]==='recentOutcomes'&&Array.isArray(localValue)&&Array.isArray(remoteValue)){
      return mdSyncMergeRecentOutcomes(localValue,remoteValue,mdSyncChoose(localValue,remoteValue,path,localMeta,remoteMeta,localFallback,remoteFallback,pathParts));
    }
    if(mdSyncIsPlainObject(localValue)&&mdSyncIsPlainObject(remoteValue)){
      const out={};
      const localObjectFallback=new Date(mdSyncValueTimestamp(localValue,localFallback)||0).toISOString();
      const remoteObjectFallback=new Date(mdSyncValueTimestamp(remoteValue,remoteFallback)||0).toISOString();
      const keys=new Set([...Object.keys(localValue),...Object.keys(remoteValue)]);
      for(const key of keys){
        const childParts=pathParts.concat(key),childPath=mdSyncPath(childParts);
        const localHas=Object.prototype.hasOwnProperty.call(localValue,key);
        const remoteHas=Object.prototype.hasOwnProperty.call(remoteValue,key);
        const lr=mdSyncPathRecord(localMeta,childPath),rr=mdSyncPathRecord(remoteMeta,childPath);
        if(localHas&&remoteHas){
          out[key]=mdSyncMergeNode(localValue[key],remoteValue[key],childParts,localMeta,remoteMeta,localObjectFallback,remoteObjectFallback,storageKey);
        }else if(localHas){
          if(rr&&rr.deleted&&mdSyncRecordTime(rr,remoteObjectFallback)>=mdSyncBranchTime(localMeta,childPath,localValue[key],localObjectFallback)) continue;
          out[key]=localValue[key];
        }else if(remoteHas){
          if(lr&&lr.deleted&&mdSyncRecordTime(lr,localObjectFallback)>=mdSyncBranchTime(remoteMeta,childPath,remoteValue[key],remoteObjectFallback)) continue;
          out[key]=remoteValue[key];
        }
      }
      if(window.__mdLearningIntegrity)window.__mdLearningIntegrity.mergeCounters(localValue,remoteValue,out);
      return out;
    }
    return mdSyncChoose(localValue,remoteValue,path,localMeta,remoteMeta,localFallback,remoteFallback,pathParts);
  }
  function mdSyncMergeKeyMeta(localMeta,remoteMeta,localFallback,remoteFallback){
    const l=mdSyncNormalizeKeyMeta(localMeta),r=mdSyncNormalizeKeyMeta(remoteMeta);
    const out=mdSyncMergeRecord(l,r,localFallback,remoteFallback)||{};
    out.fields={};
    const paths=new Set([...Object.keys(l.fields||{}),...Object.keys(r.fields||{})]);
    for(const path of paths){
      const rec=mdSyncMergeRecord(l.fields[path],r.fields[path],localFallback,remoteFallback);
      if(rec) out.fields[path]=rec;
    }
    out.fields=mdSyncTrimFields(out.fields);
    out.history={};
    for(const id of new Set([...Object.keys(l.history),...Object.keys(r.history)])){
      const record=mdSyncMergeRecord(l.history[id],r.history[id],localFallback,remoteFallback);
      if(record)out.history[id]=record;
    }
    out.history=mdSyncTrimFields(out.history);
    const generation=mdSyncGeneration(l)||mdSyncGeneration(r);
    if(generation)out.generation=Object.assign({},generation);
    return out;
  }
  function mdSyncMergeHistory(local,remote,localMeta,remoteMeta,mergedMeta){
    const entries=new Map();
    const time=(entry,meta)=>mdSyncRecordTime(meta.history[mdSyncHistoryId(entry)],null)||Number(entry&&entry.ts)||0;
    for(const [source,meta] of [[local,localMeta],[remote,remoteMeta]])for(const entry of source){
      const id=mdSyncHistoryId(entry),updatedAt=time(entry,meta),deleted=mergedMeta.history[id];
      if(deleted&&deleted.deleted&&mdSyncRecordTime(deleted)>=updatedAt)continue;
      const current=entries.get(id);
      if(!current||updatedAt>current.updatedAt||(updatedAt===current.updatedAt&&mdSyncStable(entry)>mdSyncStable(current.entry)))entries.set(id,{entry,updatedAt});
    }
    return [...entries.values()].sort((a,b)=>{
      const delta=(Number(b.entry&&b.entry.ts)||0)-(Number(a.entry&&a.entry.ts)||0);
      if(delta)return delta;
      const left=mdSyncStable(a.entry),right=mdSyncStable(b.entry);
      return left===right?0:left>right?-1:1;
    }).slice(0,100).map(item=>item.entry);
  }
  function mdSyncMergeSnapshots(localItems,remoteItems,localMetaMap,remoteMetaMap,localFallback,remoteFallback){
    if(window.__mdDailyStorage){
      localItems=window.__mdDailyStorage.compactItems(localItems);
      remoteItems=window.__mdDailyStorage.compactItems(remoteItems);
    }
    // Sparse local records omit known false/zero/null defaults. Restore those
    // values before comparing fields so an older remote true/stage cannot be
    // mistaken for a missing local value and resurrected.
    if(window.__mdPassProgressStorage){
      localItems=window.__mdPassProgressStorage.hydrateItems(localItems);
      remoteItems=window.__mdPassProgressStorage.hydrateItems(remoteItems);
    }
    const items={},itemMeta={};
    const keys=new Set([
      ...Object.keys(localItems||{}),...Object.keys(remoteItems||{}),
      ...Object.keys(localMetaMap||{}),...Object.keys(remoteMetaMap||{})
    ]);
    for(const key of keys){
      if(!isManagedStorageKey(key)) continue;
      const localHas=Object.prototype.hasOwnProperty.call(localItems||{},key);
      const remoteHas=Object.prototype.hasOwnProperty.call(remoteItems||{},key);
      const lm=mdSyncNormalizeKeyMeta((localMetaMap||{})[key]);
      const rm=mdSyncNormalizeKeyMeta((remoteMetaMap||{})[key]);
      // Attempt UUIDs are never reused. Explicit deletion is terminal, even
      // against an offline writer or an immutable journal with a newer clock.
      const examKey=window.__mdExamSessions&&key.startsWith(window.__mdExamSessions.PREFIX);
      if(examKey&&(lm.deleted===true||rm.deleted===true)){
        itemMeta[key]=lm.deleted&&rm.deleted?mdSyncMergeKeyMeta(lm,rm,localFallback,remoteFallback):lm.deleted?lm:rm;
        continue;
      }
      const generationOrder=mdSyncCompareGenerations(lm,rm);
      if(generationOrder){
        // An offline old-generation client may keep editing, but its clocks
        // cannot undo a later explicit reset or reintroduce old counters.
        const newer=generationOrder>0?lm:rm,has=generationOrder>0?localHas:remoteHas;
        itemMeta[key]=newer;
        if(has)items[key]=generationOrder>0?localItems[key]:remoteItems[key];
        continue;
      }
      // Exam envelopes have immutable papers and causal, whole-answer heads.
      // Generic recursive field merging would splice papers/answer versions.
      const exams=window.__mdExamSessions;
      if(exams&&key.startsWith(exams.PREFIX)){
        const left=localHas?JSON.parse(localItems[key]):null,right=remoteHas?JSON.parse(remoteItems[key]):null;
        if(left&&!exams.valid(left)||right&&!exams.valid(right))throw new Error('시험 저장본 검증 실패');
        if(left||right)items[key]=JSON.stringify(left&&right?exams.merge(left,right):exams.compact(left||right));
        itemMeta[key]=mdSyncMergeKeyMeta(lm,rm,localFallback,remoteFallback);
        continue;
      }
      const mergedMeta=mdSyncMergeKeyMeta(lm,rm,localFallback,remoteFallback);
      itemMeta[key]=mergedMeta;
      if(localHas&&remoteHas){
        if(['md_pass_plan_session_checkpoint_v2','md_past_progress_v1','md_past_progress_meta_v1','md_past_checkpoint_v2'].includes(key)){
          items[key]=mdSyncChoose(localItems[key],remoteItems[key],'',lm,rm,localFallback,remoteFallback,[]);continue;
        }
        if(localItems[key]===remoteItems[key]){items[key]=localItems[key];continue}
        const lp=mdSyncParse(localItems[key]),rp=mdSyncParse(remoteItems[key]);
        if(mdSyncIsFocusHistoryKey(key)&&lp.json&&rp.json&&Array.isArray(lp.value)&&Array.isArray(rp.value)){
          items[key]=JSON.stringify(mdSyncMergeHistory(lp.value,rp.value,lm,rm,mergedMeta));
        }else if(key==='md_problem_reports_v1'&&lp.json&&rp.json&&Array.isArray(lp.value)&&Array.isArray(rp.value)){
          items[key]=JSON.stringify(mdSyncMergeReports(lp.value,rp.value));
        }else if(lp.json&&rp.json&&mdSyncIsPlainObject(lp.value)&&mdSyncIsPlainObject(rp.value)){
          const merged=mdSyncMergeNode(lp.value,rp.value,[],lm,rm,localFallback,remoteFallback,key);
          items[key]=JSON.stringify(merged);
        }else{
          items[key]=mdSyncChoose(localItems[key],remoteItems[key],'',lm,rm,localFallback,remoteFallback,[]);
        }
        continue;
      }
      if(localHas){
        const remoteDeleted=rm.deleted===true;
        if(remoteDeleted&&mdSyncRecordTime(rm,remoteFallback)>mdSyncRecordTime(lm,localFallback)) continue;
        items[key]=localItems[key];
        continue;
      }
      if(remoteHas){
        const localDeleted=lm.deleted===true;
        if(localDeleted&&mdSyncRecordTime(lm,localFallback)>mdSyncRecordTime(rm,remoteFallback)) continue;
        items[key]=remoteItems[key];
      }
    }
    for(const key of Object.keys(itemMeta)){
      const meta=itemMeta[key];
      if(!Object.prototype.hasOwnProperty.call(items,key) && !meta.deleted && !Object.keys(meta.fields||{}).some(p=>meta.fields[p]?.deleted)) delete itemMeta[key];
    }
    // Unioning two cache histories may exceed the per-device retention bound.
    const compacted=window.__mdDailyStorage?window.__mdDailyStorage.compactItems(items):window.__mdPassProgressStorage?window.__mdPassProgressStorage.compactItems(items):items;
    return {items:compacted,itemMeta};
  }
  function mdSyncContentSignature(items,itemMeta){
    return mdSyncStable({items:items||{},itemMeta:itemMeta||{}});
  }
  function mdSyncApplyMerged(merged,state){
    const before=collectBackupItems();
    if(!createAutomaticRestorePoint('before-drive-merge-sync')){
      throw new Error('현재 학습 기록의 복구 지점을 저장하지 못해 병합을 중단했습니다.');
    }
    driveSyncApplyingRemote=true;
    try{
      applyBackupSnapshot(Object.entries(merged.items),'Drive 병합 동기화');
      if(mdSyncStable(collectBackupItems())!==mdSyncStable(merged.items)){
        throw new Error('병합 저장에 실패했습니다. 자동 복구 지점을 확인하세요.');
      }
      // Values and their clocks are one transaction. Do not leave new remote
      // values in a live UI whose metadata and in-memory state are still old.
      if(!driveSyncSaveState(state))throw new Error('동기화 상태를 저장하지 못했습니다.');
    }catch(error){
      let restored=false;
      try{
        applyBackupSnapshot(Object.entries(before),'Drive 병합 실패 복구');
        restored=mdSyncStable(collectBackupItems())===mdSyncStable(before);
      }catch(rollbackError){console.warn('[sync-v2] rollback failed',rollbackError)}
      if(!restored)throw new Error('동기화 실패 후 일부 기록을 복구하지 못했습니다. 자동 복구 지점을 확인하세요. '+((error&&error.message)||error));
      throw error;
    }finally{driveSyncApplyingRemote=false}
  }

  // v5.10: capture only AFTER downloads, and never apply a stale snapshot
  // after upload/create awaits. Incoming data is deferred during active study
  // so a reload cannot interrupt an unsaved answer or stale in-memory session.
  function mdSyncReadLocal(){
    const state=driveSyncLoadState(),items=collectBackupItems();
    const itemMeta={...(mdSyncIsPlainObject(state.itemMeta)?state.itemMeta:{}),...mdSyncLocalExamDeletions()};
    for(const key of Object.keys(itemMeta))if(mdSyncIsExamKey(key)&&itemMeta[key]?.deleted===true)delete items[key];
    state.itemMeta=itemMeta;
    return {state,items,itemMeta,signature:mdSyncContentSignature(items,itemMeta)};
  }
  function mdSyncStudyActive(){
    return typeof currentMode==='string' &&
      ['study','mock','focus','past','past-loading','review','visual','pass-plan-session'].includes(currentMode);
  }
  function mdSyncConnectionVersion(){
    return typeof window.__mdDriveAuthGeneration==='function'?window.__mdDriveAuthGeneration():0;
  }
  function mdSyncFinish(local,merged,fileId,remoteUpdatedAt,revision,showNotice,message,connectionVersion){
    const latest=mdSyncReadLocal(),current=latest.state;
    // A disconnect during a network request must not be undone by this result.
    if(!current.enabled||connectionVersion!==mdSyncConnectionVersion())return;
    const changedDuringRequest=latest.signature!==local.signature ||
      Number(current.revision)!==Number(local.state.revision);
    const itemsChanged=mdSyncStable(latest.items)!==mdSyncStable(merged.items);
    const pending=changedDuringRequest || (itemsChanged&&mdSyncStudyActive());
    window.__mdDriveSyncDeferred=!!pending;
    if(!pending){
      // Persist accepted remote deletions independently before replacing the
      // shared state. A stale tab cannot erase a downloaded tombstone either.
      for(const [key,meta] of Object.entries(merged.itemMeta||{})){
        if(mdSyncIsExamKey(key)&&meta?.deleted===true)mdSyncRememberExamDeletion(key,meta);
      }
      current.itemMeta=merged.itemMeta;
      current.lastSyncedAt=driveSyncNowIso();
      current.localUpdatedAt=remoteUpdatedAt||current.localUpdatedAt;
    }
    // When pending, keep the LIVE local timestamps, field metadata and values.
    // The existing polling loop will merge them on the next sync.
    // v5.58: Drive was reached and this device's merge was saved there, even
    // when applying incoming records waits until the learner leaves a quiz.
    current.lastCheckedAt=driveSyncNowIso();
    current.remoteFileId=fileId;
    current.remoteUpdatedAt=remoteUpdatedAt||current.remoteUpdatedAt;
    current.revision=Math.max(Number(current.revision)||0,Number(revision)||0);
    if(itemsChanged&&!pending)mdSyncApplyMerged(merged,current);
    else if(!driveSyncSaveState(current))throw new Error('동기화 상태를 저장하지 못했습니다.');
    if(showNotice)backupNotice(pending
      ?'새 학습 기록 또는 진행 중인 학습을 유지했습니다. 다음 동기화에서 병합을 다시 확인합니다.'
      :message);
    // No delayed reload: no 250 ms window in which a new answer can be lost.
    // Metadata-only merges do not need to reload the application.
    if(itemsChanged&&!pending){
      // v5.48: this merge was uploaded with every local answer; the reload is
      // not leaving answers behind, so it must not trigger the leave warning.
      try{window.__mdDriveClearUnsynced?.()}catch(error){}
      location.reload();
    }
  }
  function mdSyncBuildV2Payload(state,items,itemMeta,updatedAt,revision){
    return {
      app:'Maritime Drill',
      schemaVersion:BACKUP_SCHEMA_VERSION,
      syncSchemaVersion:2,
      appVersion:APP_VERSION,
      updatedAt,
      revision:Number(revision)||0,
      deviceId:state.deviceId,
      items:items||collectBackupItems(),
      itemMeta:itemMeta||state.itemMeta||{}
    };
  }

  function mdSyncValidateRemote(payload){
    if(!payload||payload.app!=='Maritime Drill'||!mdSyncIsPlainObject(payload.items))throw new Error('Drive의 동기화 파일 형식이 올바르지 않습니다.');
    const entries=Object.entries(payload.items).filter(([key])=>isManagedStorageKey(key));
    if(entries.some(([,raw])=>typeof raw!=='string'))throw new Error('Drive 저장 항목 형식이 올바르지 않습니다.');
    // Use the same structured-record checks as file imports before either a
    // remote upload or local replacement. Malformed data is not an empty backup.
    const normalized=typeof validateImportedBackupEntries==='function'
      ?validateImportedBackupEntries(entries,collectBackupItems()):entries;
    const items=Object.fromEntries(normalized),exams=window.__mdExamSessions;
    if(exams)for(const [key,raw] of Object.entries(items))if(key.startsWith(exams.PREFIX)){
      const record=JSON.parse(raw);
      if(!exams.valid(record)||key!==exams.PREFIX+record.meta.id)throw new Error('Drive 시험 저장본의 식별 정보가 올바르지 않습니다.');
    }
    return {...payload,items};
  }
  function mdSyncRemoteMetadata(payload,file){
    const metadata={...payload.itemMeta},fallback=payload.updatedAt||file.modifiedTime;
    // Different duplicate files have different legacy clocks. Preserve each
    // source's fallback per key instead of assigning the newest file's time.
    if(fallback)for(const key of Object.keys(payload.items)){
      if(!metadata[key]?.updatedAt)metadata[key]={...mdSyncNormalizeKeyMeta(metadata[key]),updatedAt:fallback};
    }
    return metadata;
  }
  async function mdSyncMergeRemoteCandidates(file,primary,connectionVersion){
    file.downloaded=new Map([[file.id,primary]]);
    const candidates=Array.isArray(file.candidates)?file.candidates:[];
    const extras=candidates.filter(candidate=>candidate.id!==file.id&&candidate.size!=='0'&&candidate.size!==0);
    if(!extras.length)return primary;
    let merged={items:primary.items,itemMeta:mdSyncRemoteMetadata(primary,file)},revision=Number(primary.revision)||0;
    const seen=new Set([file.id]);
    for(const candidate of extras){
      if(seen.has(candidate.id))continue;seen.add(candidate.id);
      if(!mdSyncHeader().enabled||connectionVersion!==mdSyncConnectionVersion())throw new Error('Google 연결이 변경되어 동기화를 중단했습니다.');
      let payload;
      try{payload=await driveSyncDownloadPayload(candidate.id)}
      catch(error){if(error&&error.status===404)continue;throw error}
      if(!mdSyncHeader().enabled||connectionVersion!==mdSyncConnectionVersion())throw new Error('Google 연결이 변경되어 동기화를 중단했습니다.');
      payload=mdSyncValidateRemote(payload);file.downloaded.set(candidate.id,payload);
      merged=mdSyncMergeSnapshots(merged.items,payload.items,merged.itemMeta,mdSyncRemoteMetadata(payload,candidate),null,null);
      revision=Math.max(revision,Number(payload.revision)||0);
    }
    return {...primary,...merged,revision};
  }

  function mdSyncCheckConnection(version){
    if(!mdSyncHeader().enabled||version!==mdSyncConnectionVersion())throw new Error('Google 연결이 변경되어 동기화를 중단했습니다.');
  }
  async function mdSyncPreserveDevice(payload,file,connectionVersion){
    const protocol=window.__mdDriveDeviceSnapshots;if(!protocol)return;
    const deviceId=payload.deviceId;
    if(typeof deviceId!=='string'||!deviceId)throw new Error('이 기기의 동기화 식별 정보를 확인하지 못했습니다.');
    mdSyncCheckConnection(connectionVersion);
    const own=protocol.files.find(candidate=>candidate.appProperties?.deviceId===deviceId);
    if(own){
      let previous=file?.downloaded?.get(own.id);
      if(!previous)previous=mdSyncValidateRemote(await driveSyncDownloadPayload(own.id));
      mdSyncCheckConnection(connectionVersion);
      if(mdSyncContentSignature(previous.items,previous.itemMeta)===mdSyncContentSignature(payload.items,payload.itemMeta))return;
      // Only this device can write this file. A Web Lock serializes its tabs.
      // v5.67: gzip when the transport is available (see drive-state-codec.js).
      const transport=window.__mdDriveTransport;
      const encoded=transport?await transport.encode(payload):{body:JSON.stringify(payload),type:'application/json;charset=UTF-8'};
      await driveSyncFetch('https://www.googleapis.com/upload/drive/v3/files/'+encodeURIComponent(own.id)+'?uploadType=media&fields=id',{
        method:'PATCH',headers:{'Content-Type':encoded.type},body:encoded.body
      });
    }else{
      const metadata={name:'maritime-drill-device-'+deviceId+'.json',parents:['appDataFolder'],mimeType:'application/json',appProperties:{kind:protocol.kind,deviceId}};
      const transport=window.__mdDriveTransport;let request;
      if(transport)request=transport.multipart(JSON.stringify(metadata),await transport.encode(payload));
      else{
        const content=JSON.stringify(payload);let boundary;
        do{boundary='md_device_'+Date.now().toString(36)+'_'+Math.random().toString(36).slice(2)}while(content.includes(boundary));
        request={type:'multipart/related; boundary='+boundary,body:['--'+boundary,'Content-Type: application/json; charset=UTF-8','',JSON.stringify(metadata),
          '--'+boundary,'Content-Type: application/json; charset=UTF-8','',content,'--'+boundary+'--',''].join('\r\n')};
      }
      const response=await driveSyncFetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id',{
        method:'POST',headers:{'Content-Type':request.type},body:request.body
      });
      const created=await response.json();if(!created.id)throw new Error('기기별 Drive 기록 저장에 실패했습니다.');
    }
    mdSyncCheckConnection(connectionVersion);
  }

  async function mdSyncRecreateAggregate(connectionVersion,showNotice,message){
    // The aggregate is only a cache. Journals discovered by findRemoteFile may
    // be the only surviving remote copy, including terminal deletion markers.
    const journal=window.__mdDriveExamJournal;
    const recovered=journal&&typeof journal.snapshot==='function'?journal.snapshot():{items:{},itemMeta:{}};
    const local=mdSyncReadLocal();
    if(!local.state.enabled||connectionVersion!==mdSyncConnectionVersion())return;
    const merged=mdSyncMergeSnapshots(local.items,recovered.items,local.itemMeta,recovered.itemMeta,
      local.state.localUpdatedAt||local.state.lastSyncedAt||null,null);
    const now=driveSyncNowIso(),revision=Math.max(1,(Number(local.state.revision)||0)+1);
    if(window.__mdDriveDeviceSnapshots)merged.itemMeta=mdSyncRemoteMetadata({...merged,updatedAt:now},{});
    const payload=mdSyncBuildV2Payload(local.state,merged.items,merged.itemMeta,now,revision);
    await mdSyncPreserveDevice(payload,null,connectionVersion);
    const fileId=await driveSyncCreateRemote(payload);
    mdSyncFinish(local,merged,fileId,now,revision,showNotice,
      Object.keys(recovered.items).length||Object.keys(recovered.itemMeta).length
        ?'Drive에 남아 있던 시험 기록과 삭제 상태를 복원해 동기화했습니다.':message,connectionVersion);
  }

  // Show the latest successful contact with Drive, not only the last local apply.
  function mdSyncLastLabel(){
    const s=mdSyncHeader(),a=Date.parse(s.lastSyncedAt||'')||0,b=Date.parse(s.lastCheckedAt||'')||0;
    return '마지막 동기화: '+driveSyncFormat(b>a?s.lastCheckedAt:s.lastSyncedAt);
  }
  if(typeof driveSyncRefreshPanel==='function'){
    const original=driveSyncRefreshPanel;
    driveSyncRefreshPanel=function(){
      original.apply(this,arguments);
      const el=typeof document!=='undefined'&&document.getElementById&&document.getElementById('md-drive-sync-last');
      if(el)el.textContent=mdSyncLastLabel();
    };
  }
  if(typeof driveSyncPanelHTML==='function'&&typeof escapeHTML==='function'){
    const original=driveSyncPanelHTML;
    driveSyncPanelHTML=function(){
      return String(original.apply(this,arguments)).replace(/마지막 동기화: [^<]*/,()=>escapeHTML(mdSyncLastLabel()));
    };
  }
  const MD_SYNC_LOCK='maritime-drill-drive-sync',MD_SYNC_LOCK_WAIT_MS=15000,MD_SYNC_RUN_LIMIT_MS=150000;
  function mdSyncStage(name){window.__mdDriveSyncStage=name}
  // Timers may be missing in minimal hosts (and tests): then nothing is bounded.
  const mdSyncLater=(fn,ms)=>typeof setTimeout==='function'?setTimeout(fn,ms):null;
  const mdSyncCancel=id=>{if(id!=null&&typeof clearTimeout==='function')clearTimeout(id)};
  driveSyncOnce=async function({interactive=false,showNotice=false}={}){
    if(driveSyncBusy) return;
    const state=driveSyncLoadState();
    if(!state.enabled&&!interactive) return;
    if(!navigator.onLine){
      driveSyncLastError='';driveSyncRefreshPanel();
      if(showNotice) backupNotice('인터넷이 없어 로컬에 저장했습니다. 연결되면 다시 동기화할 수 있습니다.');
      return;
    }
    driveSyncBusy=true;driveSyncLastError='';driveSyncRefreshPanel();
    try{
      const waitingVersion=mdSyncConnectionVersion();
      const run=async()=>{
      if(waitingVersion!==mdSyncConnectionVersion()||!mdSyncHeader().enabled&&!interactive)return;
      if(!driveSyncHasToken()){
        // v5.63: the relay fetches a token without any click, even in the background.
        const relay=typeof window.__mdDriveRelayConfigured==='function'&&window.__mdDriveRelayConfigured();
        if(!interactive&&!relay) throw new Error('Google Drive 연결 갱신이 필요합니다.');
        mdSyncStage(relay?'자동 연결(중계기)':'Google 로그인');
        await driveSyncRequestToken(!relay);
      }
      if(interactive&&!state.enabled){
        const connected=driveSyncLoadState();connected.enabled=true;
        if(!driveSyncSaveState(connected))throw new Error('동기화 상태를 저장하지 못했습니다.');
      }
      const connectionVersion=mdSyncConnectionVersion();
      mdSyncStage('Drive 파일 찾기');
      let file=await driveSyncFindRemoteFile();
      if(!mdSyncHeader().enabled||connectionVersion!==mdSyncConnectionVersion())return;
      if(!file){
        await mdSyncRecreateAggregate(connectionVersion,showNotice,'현재 학습 진도를 Google Drive에 처음 저장했습니다.');
        return;
      }

      let remote;
      mdSyncStage('Drive 기록 내려받기');
      try{remote=await driveSyncDownloadPayload(file.id)}
      catch(error){
        // Recreate only a confirmed missing aggregate or an explicitly empty
        // legacy file. Auth failures, malformed JSON and network errors must
        // never be mistaken for permission to replace another device's data.
        const missing=error&&error.status===404;
        const empty=error&&error.mdEmptyDriveFile===true&&(file.size==='0'||file.size===0);
        if(!missing&&!empty)throw error;
        // A different device may have completed or created a full file while
        // this download was in flight. Prefer its data and use the normal
        // merge path; never hide an already visible full snapshot by recovery.
        const candidate=await driveSyncFindRemoteFile();
        if(!mdSyncHeader().enabled||connectionVersion!==mdSyncConnectionVersion())return;
        if(candidate&&candidate.size!=='0'&&candidate.size!==0){
          file=candidate;
          remote=await driveSyncDownloadPayload(file.id);
        }else{
          // The fresh discovery above may contain records absent from the
          // local device. Merge them before creating and applying the cache.
          await mdSyncRecreateAggregate(connectionVersion,showNotice,missing
            ?'없어진 Drive 동기화 파일을 복구하고 현재 학습 진도를 새 파일에 저장했습니다.'
            :'비어 있던 Drive 동기화 파일을 복구하고 현재 학습 진도를 새 파일에 저장했습니다.');
          return;
        }
      }
      const canonicalRemote=mdSyncValidateRemote(remote);
      mdSyncStage('기기별 기록 병합');
      remote=await mdSyncMergeRemoteCandidates(file,canonicalRemote,connectionVersion);
      // Do not use a snapshot taken before this await: the learner may have
      // answered more questions while the download was in flight.
      const local=mdSyncReadLocal();
      if(!local.state.enabled||connectionVersion!==mdSyncConnectionVersion())return;
      const remoteItems=remote.items||{};
      const remoteMeta=mdSyncIsPlainObject(remote.itemMeta)?remote.itemMeta:{};
      const localFallback=local.state.localUpdatedAt||local.state.lastSyncedAt||null;
      const remoteFallback=remote.updatedAt||file.modifiedTime||null;
      const merged=mdSyncMergeSnapshots(local.items,remoteItems,local.itemMeta,remoteMeta,localFallback,remoteFallback);
      if(window.__mdDriveDeviceSnapshots)merged.itemMeta=mdSyncRemoteMetadata({...merged,updatedAt:remoteFallback||localFallback},{});
      const localChanged=local.signature!==mdSyncContentSignature(merged.items,merged.itemMeta);
      const remoteChanged=mdSyncContentSignature(canonicalRemote.items,canonicalRemote.itemMeta)!==mdSyncContentSignature(merged.items,merged.itemMeta);
      let revision=Math.max(Number(local.state.revision)||0,Number(remote.revision)||0);
      let remoteUpdatedAt=remote.updatedAt||file.modifiedTime||local.state.remoteUpdatedAt||null;
      let aggregateFileId=window.__mdDriveDeviceSnapshots?file.aggregateFileId:file.id;
      const now=driveSyncNowIso();if(remoteChanged||!aggregateFileId)revision++;
      const payload=mdSyncBuildV2Payload(local.state,merged.items,merged.itemMeta,now,revision);
      // A shared aggregate PATCH can race with another device. Preserve this
      // complete merge in one stable file per device before reporting success.
      mdSyncStage('이 기기 기록 저장');
      await mdSyncPreserveDevice(payload,file,connectionVersion);
      if(!aggregateFileId){
        aggregateFileId=await driveSyncCreateRemote(payload);remoteUpdatedAt=now;
      }else if(remoteChanged){
        const meta=await driveSyncUploadRemote(aggregateFileId,payload);
        remoteUpdatedAt=(meta&&meta.modifiedTime)||now;
      }
      // Applying incoming data BEFORE uploading would leave the running UI
      // holding stale objects while the user continues studying. Apply last,
      // only if both local content and modification metadata still match.
      const message=localChanged&&remoteChanged
        ?'노트북·휴대폰의 변경 내용을 병합해 Google Drive에 저장했습니다.'
        :localChanged?'다른 기기의 변경 내용을 이 기기에 병합했습니다.'
        :remoteChanged?'이 기기의 변경 내용을 Google Drive에 병합했습니다.'
        :'Google Drive와 진도가 이미 같습니다.';
      mdSyncFinish(local,merged,aggregateFileId,remoteUpdatedAt,revision,showNotice,message,connectionVersion);
      };
      // v5.58: a sync must always end. The cross-tab lock used to be awaited with
      // no limit, so one stuck tab (or one stuck request) left every tab showing
      // "동기화 중…" forever. Bound the wait for the lock and the run itself.
      const guarded=async()=>{
        const started=Date.now();
        if(typeof setTimeout!=='function'){mdSyncStage('시작');return run()}
        mdSyncStage('시작');
        let timer;
        const limit=new Promise((_,reject)=>{timer=mdSyncLater(()=>reject(new Error(
          `동기화가 ${Math.round(MD_SYNC_RUN_LIMIT_MS/1000)}초 안에 끝나지 않아 중단했습니다(단계: ${window.__mdDriveSyncStage||'알 수 없음'}). 잠시 후 자동으로 다시 시도합니다.`)),MD_SYNC_RUN_LIMIT_MS)});
        try{await Promise.race([run(),limit])}
        finally{mdSyncCancel(timer);window.__mdDriveSyncLastRunMs=Date.now()-started}
      };
      if(window.__mdDriveDeviceSnapshots){
        if(!navigator.locks||typeof navigator.locks.request!=='function')throw new Error('이 브라우저는 안전한 기기간 동기화를 지원하지 않습니다. 최신 Chrome 또는 Firefox에서 연결하세요. 기기 내 저장은 유지됩니다.');
        mdSyncStage('다른 탭의 동기화 대기');
        if(typeof setTimeout!=='function'){await navigator.locks.request(MD_SYNC_LOCK,guarded)}else{
        // (name, callback) form for the normal path; a queued request that gave
        // up waiting becomes a no-op when it is finally granted.
        let given=false,gaveUp=false,waitTimer;
        const held=navigator.locks.request(MD_SYNC_LOCK,async()=>{if(gaveUp)return;given=true;mdSyncCancel(waitTimer);await guarded()});
        held.catch(()=>{});
        let waited;
        try{
          waited=await Promise.race([
            held.then(()=>false),
            new Promise(resolve=>{waitTimer=mdSyncLater(()=>resolve(!given),MD_SYNC_LOCK_WAIT_MS)})
          ]);
        }finally{if(!waited)mdSyncCancel(waitTimer)}
        if(waited){
          gaveUp=true;
          // Another tab holds the lock past any reasonable sync. A button press
          // takes it over (the merge is safe to repeat); background checks retry later.
          if(!interactive)throw new Error('다른 탭에서 동기화가 끝나지 않아 잠시 후 다시 확인합니다. 앱이 열린 다른 탭이 있으면 닫아주세요.');
          mdSyncStage('멈춘 동기화 이어받기');
          await navigator.locks.request(MD_SYNC_LOCK,{steal:true},guarded);
        }else{mdSyncCancel(waitTimer);await held}
        }
      }else await guarded();
    }catch(error){
      const msg=(error&&error.message)||String(error);
      driveSyncLastError=msg;
      // driveSyncFetch invalidates only the credential that actually failed.
      // Clearing here could erase a newer token obtained by another tab.
      console.warn('[v5.10] Drive 병합 동기화 실패',error);
      if(showNotice) alert('Google Drive 동기화 실패: '+msg);
    }finally{
      driveSyncBusy=false;driveSyncRefreshPanel();
    }
  };

  window.__mdDriveSyncV2={mergeSnapshots:mdSyncMergeSnapshots,diff:mdSyncDiff,stable:mdSyncStable,resetKey:mdSyncResetKey,historySessionId:mdSyncHistorySessionId,
    deleteExam:mdSyncDeleteExam,isExamDeleted:mdSyncHasExamDeletion,localExamDeletions:mdSyncLocalExamDeletions};
})();
