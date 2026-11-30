// v5.13: retain only unexpired Drive credentials across browser sessions.
// GIS token flow still requires a user gesture after Google's actual expiry.
(function(){
  'use strict';
  // Deliberately outside md_: even older clients must never back up this key.
  const TOKEN_KEY='maritime-drill:drive-auth:v1';
  // v5.48: a device-local marker survives reloads and browser restarts, so a
  // school PC whose Google connection lapsed still knows its answers never
  // reached Drive. Outside md_: never backed up or synced itself.
  const UNSYNCED_KEY='maritime-drill:drive-unsynced:v1';
  function unsynced(){try{return !!localStorage.getItem(UNSYNCED_KEY)}catch(e){return false}}
  function markUnsynced(){try{localStorage.setItem(UNSYNCED_KEY,String(Date.now()))}catch(e){}}
  function clearUnsynced(){try{localStorage.removeItem(UNSYNCED_KEY)}catch(e){}}
  // v5.62: remember which Google account this browser syncs with, so a renewal
  // goes straight through (login_hint) instead of stopping at the account chooser
  // on a PC signed in to several Google accounts. Device-local, never synced.
  const HINT_KEY='maritime-drill:drive-account-hint:v1';
  function accountHint(){try{return localStorage.getItem(HINT_KEY)||''}catch(e){return ''}}
  function clearAccountHint(){try{localStorage.removeItem(HINT_KEY)}catch(e){}}
  function rememberAccount(accessToken){
    if(typeof fetch!=='function')return;
    Promise.resolve().then(()=>fetch('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)',
      {headers:{Authorization:'Bearer '+accessToken}}))
      .then(r=>r&&r.ok?r.json():null)
      .then(about=>{const email=about&&about.user&&about.user.emailAddress;
        if(typeof email==='string'&&/^[^@\s]+@[^@\s]+$/.test(email)){try{localStorage.setItem(HINT_KEY,email)}catch(e){}}})
      .catch(()=>{});
  }
  window.__mdDriveAccountHint=accountHint;
  window.__mdDriveUnsynced=unsynced;
  window.__mdDriveClearUnsynced=clearUnsynced;
  let memoryToken=null,memoryOnly=false,gisPromise=null,authPromise=null,cancelAuth=null;
  // Login cancellation and credential replacement have different lifetimes:
  // a successful OAuth response must not cancel its own connect operation,
  // but it must invalidate every request started with the previous token.
  let generation=0,credentialGeneration=0,observedCredential=null,initialized=false;
  window.__mdDriveAuthGeneration=()=>{driveSyncLoadSessionToken();return generation+credentialGeneration;};
  const originalRefresh=driveSyncRefreshPanel;
  const originalStatus=driveSyncPanelStatus;
  const originalManaged=isManagedStorageKey;
  // Network checks are much less frequent when there are no new answers.
  // Local answers still persist synchronously; only their Drive transfer is debounced.
  const REMOTE_CHECK_MS=120000,EDIT_DEBOUNCE_MS=4500,EDIT_MAX_WAIT_MS=45000;
  const RETRY_BASE_MS=30000,RETRY_MAX_MS=300000;
  let nextCheckAt=0,retryAfter=0,failures=0,editTimer=null,editPending=false,editBurstStartedAt=0,activeAutoKind=null,lastAutoAt=0;
  function authState(){
    const codec=window.__mdDriveStateCodec;
    return codec&&typeof codec.loadHeader==='function'?codec.loadHeader():driveSyncLoadState();
  }
  isManagedStorageKey=function(key){
    return key!==TOKEN_KEY&&!String(key).startsWith('md_drive_sync_token')&&originalManaged(key);
  };
  function read(storage,key){try{return JSON.parse(storage.getItem(key)||'null')}catch(e){return null}}
  function remove(storage,key){try{storage.removeItem(key)}catch(e){}}
  function valid(token){
    return !!token&&typeof token.access_token==='string'&&token.access_token.length>0&&
      Number.isFinite(Number(token.expiresAt))&&Date.now()<Number(token.expiresAt);
  }
  function observeCredential(token){
    const credential=valid(token)?token.access_token:null;
    if(credential!==observedCredential){observedCredential=credential;credentialGeneration++;}
  }
  function persist(token){
    memoryToken=token;observeCredential(token);
    try{localStorage.setItem(TOKEN_KEY,JSON.stringify(token));memoryOnly=false;return true}catch(e){
      memoryOnly=true;
      try{sessionStorage.setItem(DRIVE_SYNC_SESSION_TOKEN_KEY,JSON.stringify(token))}catch(e){}
      return false;
    }
  }
  driveSyncLoadSessionToken=function(){
    const saved=read(localStorage,TOKEN_KEY);
    if(saved&&!valid(saved))remove(localStorage,TOKEN_KEY);
    if(valid(saved)&&(!memoryOnly||!valid(memoryToken)))memoryToken=saved;
    if(!valid(memoryToken))memoryToken=null;
    // Migrate the previous tab-only format without changing its expiry.
    const legacy=read(sessionStorage,DRIVE_SYNC_SESSION_TOKEN_KEY);
    if(!memoryToken&&valid(legacy))persist(legacy);
    if(valid(read(localStorage,TOKEN_KEY))||!valid(legacy))remove(sessionStorage,DRIVE_SYNC_SESSION_TOKEN_KEY);
    observeCredential(memoryToken);
    return memoryToken;
  };
  driveSyncSaveSessionToken=function(response){
    const seconds=Number(response&&response.expires_in);
    if(!response||!response.access_token||!Number.isFinite(seconds)||seconds<=0)
      throw new Error('Google 연결 유효기간을 확인하지 못했습니다. 다시 연결하세요.');
    if(persist({access_token:response.access_token,expiresAt:Date.now()+seconds*1000}))
      remove(sessionStorage,DRIVE_SYNC_SESSION_TOKEN_KEY);
  };
  driveSyncClearSessionToken=function(expectedToken){
    // A delayed 401 for an older request must not erase a newer connection.
    const current=driveSyncLoadSessionToken();
    if(expectedToken&&current&&current.access_token!==expectedToken)return;
    memoryToken=null;memoryOnly=false;
    remove(localStorage,TOKEN_KEY);
    remove(sessionStorage,DRIVE_SYNC_SESSION_TOKEN_KEY);
    observeCredential(null);
  };
  const gisReady=()=>!!(globalThis.google&&google.accounts&&google.accounts.oauth2);
  driveSyncLoadGIS=function(){
    if(gisReady())return Promise.resolve();
    if(gisPromise)return gisPromise;
    gisPromise=new Promise((resolve,reject)=>{
      let script=document.querySelector('script[data-md-gis="1"]');
      if(script)script.remove();
      script=document.createElement('script');
      script.src='https://accounts.google.com/gsi/client';
      script.async=true;script.dataset.mdGis='1';
      const timer=setTimeout(()=>finish(new Error('Google 연결 준비 시간이 초과되었습니다. 다시 누르세요.')),12000);
      function finish(error){
        clearTimeout(timer);script.onload=script.onerror=null;
        if(error){script.remove();reject(error)}else resolve();
      }
      script.onload=()=>finish(gisReady()?null:new Error('Google 로그인 모듈을 불러오지 못했습니다.'));
      script.onerror=()=>finish(new Error('Google 로그인 모듈을 불러오지 못했습니다. 인터넷 연결을 확인하세요.'));
      document.head.appendChild(script);
    }).finally(()=>{gisPromise=null});
    return gisPromise;
  };
  driveSyncRequestToken=function(interactive=true,renew=false){
    const existing=driveSyncLoadSessionToken();
    if(existing&&!renew)return Promise.resolve(existing.access_token);
    if(authPromise)return authPromise;
    if(!interactive)return Promise.reject(new Error('Google Drive 연결 갱신이 필요합니다.'));
    // Preload at startup; if it is still loading, preserve popup user activation.
    if(!gisReady())return driveSyncLoadGIS().then(()=>{
      throw new Error('Google 연결 준비가 끝났습니다. 연결 버튼을 한 번 더 눌러주세요.');
    });
    const epoch=generation;
    let resolveAuth,rejectAuth,settled=false;
    authPromise=new Promise((resolve,reject)=>{resolveAuth=resolve;rejectAuth=reject});
    const pending=authPromise;
    const timer=setTimeout(()=>finish(new Error('Google 연결 시간이 초과되었습니다. 다시 연결하세요.')),120000);
    function finish(error,response){
      if(settled)return;settled=true;clearTimeout(timer);cancelAuth=null;authPromise=null;
      if(!error&&epoch!==generation)error=new Error('Google 연결을 취소했습니다.');
      if(!error){
        try{
          if(!google.accounts.oauth2.hasGrantedAllScopes(response,DRIVE_SYNC_SCOPE))
            throw new Error('학습 기록을 동기화하려면 Drive 앱 데이터 권한이 필요합니다.');
          driveSyncSaveSessionToken(response);driveSyncLastError='';
          rememberAccount(response.access_token);
        }catch(e){error=e}
      }
      if(error)rejectAuth(error);else resolveAuth(response.access_token);
      driveSyncRefreshPanel();
    }
    cancelAuth=()=>finish(new Error('Google 연결을 취소했습니다.'));
    try{
      const hint=accountHint();
      driveSyncTokenClient=google.accounts.oauth2.initTokenClient(Object.assign({
        client_id:DRIVE_SYNC_CLIENT_ID,scope:DRIVE_SYNC_SCOPE,
        callback:response=>finish(response&&response.access_token?null:new Error('Google Drive 연결을 승인하지 못했습니다. 다시 연결하세요.'),response),
        error_callback:error=>finish(new Error(error&&error.type==='popup_failed_to_open'
          ?'Google 로그인 팝업이 차단되었습니다. 이 사이트의 팝업을 허용하고 다시 연결하세요.'
          :error&&error.type==='popup_closed'?'Google 로그인 창을 닫았습니다. 연결 버튼으로 다시 시도할 수 있습니다.'
          :'Google 로그인 창을 열지 못했습니다. 다시 연결하세요.'))
      },hint?{login_hint:hint}:{}));
      // No forced account chooser on every renewal. No background popup attempts.
      driveSyncTokenClient.requestAccessToken({prompt:''});
    }catch(error){finish(error)}
    driveSyncRefreshPanel();
    return pending;
  };
  driveSyncFetch=async function(url,options={}){
    const requestGeneration=window.__mdDriveAuthGeneration();
    {
      const token=driveSyncLoadSessionToken();
      if(!token)throw new Error('Google Drive 연결 갱신이 필요합니다.');
      const headers=new Headers(options.headers||{});
      headers.set('Authorization','Bearer '+token.access_token);
      const controller=new AbortController();
      let timedOut=false;
      const timeout=setTimeout(()=>{timedOut=true;controller.abort()},20000);
      const checkConnection=()=>{
        if(requestGeneration!==window.__mdDriveAuthGeneration()){
          controller.abort();
          throw new Error('Google 연결 정보가 변경되어 진행 중인 요청을 중단했습니다. 다시 동기화하세요.');
        }
      };
      try{
        checkConnection();
        const response=await fetch(url,Object.assign({},options,{headers,signal:controller.signal}));
        checkConnection();
        if(response.status===401){
          controller.abort();
          // A new token may belong to a different account. Never resend an old
          // account's file or payload with that token; restart discovery first.
          driveSyncClearSessionToken(token.access_token);driveSyncRefreshPanel();
          throw new Error('Google Drive 연결 갱신이 필요합니다.');
        }
        if(!response.ok){
          let detail='';try{detail=(await response.json())?.error?.message||''}catch(error){if(timedOut)throw error}
          const error=new Error(detail||`Google Drive 요청 실패 (${response.status})`);
          error.status=response.status;throw error;
        }
        // Headers can arrive before a stalled body. Finish receiving it within
        // the same deadline while leaving the original Response consumable.
        await response.clone().arrayBuffer();
        checkConnection();
        return response;
      }
      catch(error){
        if(timedOut||error&&error.name==='AbortError')throw new Error('Drive 응답이 늦어 중단했습니다. 연결되면 자동으로 다시 시도합니다.');
        throw error;
      }finally{clearTimeout(timeout)}
    }
  };
  window.connectGoogleDriveSync=async function(){
    const epoch=generation;
    try{
      await driveSyncRequestToken(true);
      if(epoch!==generation)return;
      // Read AFTER OAuth: studying in another tab may have changed the metadata.
      const state=driveSyncLoadState();state.enabled=true;
      if(!driveSyncSaveState(state))throw new Error('동기화 설정을 저장하지 못했습니다. 사이트 저장 공간을 확인하세요.');
      driveSyncLastError='';
      await driveSyncOnce({interactive:false,showNotice:true});
      if(!driveSyncLastError){failures=0;retryAfter=0;nextCheckAt=Date.now()+REMOTE_CHECK_MS;if(!editPending)clearUnsynced();}
    }catch(error){
      if(epoch!==generation)return;
      driveSyncLastError=(error&&error.message)||'Google Drive 연결에 실패했습니다.';
      backupNotice(driveSyncLastError);
    }finally{driveSyncRefreshPanel()}
  };
  window.disconnectGoogleDriveSync=function(){
    generation++;if(cancelAuth)cancelAuth();
    const state=driveSyncLoadState();state.enabled=false;
    if(!driveSyncSaveState(state)){
      driveSyncLastError='연결 해제 설정을 저장하지 못했습니다.';driveSyncRefreshPanel();return;
    }
    driveSyncClearSessionToken();clearAccountHint();driveSyncLastError='';
    if(editTimer!==null)clearTimeout(editTimer);
    editTimer=null;editPending=false;editBurstStartedAt=0;activeAutoKind=null;nextCheckAt=0;retryAfter=0;failures=0;
    driveSyncRefreshPanel();
    // Pausing this browser must not revoke the phone's grant as a side effect.
    backupNotice('이 브라우저의 자동 동기화를 껐습니다. 다른 기기와 Drive 기록은 유지합니다.');
  };
  driveSyncPanelStatus=function(){
    if(authPromise)return {label:'Google 연결 확인 중…',tone:'#2563EB'};
    const state=authState();
    if(state.enabled&&!navigator.onLine)return {label:'오프라인 · 동기화 대기',tone:'#D97706'};
    if(state.enabled&&!driveSyncHasToken())return {label:'연결 갱신 필요 · 동기화 일시 중지',tone:'#D97706'};
    if(driveSyncLastError)return originalStatus();
    if(driveSyncBusy&&activeAutoKind==='check')return {label:'Drive 최신 기록 확인 중…',tone:'#64748B'};
    if(driveSyncBusy&&activeAutoKind==='change')return {label:'Drive 변경 기록 전송 중…',tone:'#2563EB'};
    if(state.enabled&&editPending)return {label:'기기에 저장됨 · Drive 전송 대기',tone:'#D97706'};
    if(state.enabled&&window.__mdDriveSyncDeferred)return {label:'기기에 저장됨 · Drive 병합 대기',tone:'#D97706'};
    return originalStatus();
  };
  function refreshBanner(){
    if(!document.body)return;
    let banner=document.getElementById('md-drive-auth-banner');
    const enabled=authState().enabled,hasToken=driveSyncHasToken(),pending=unsynced();
    // v5.48: also warn when answers are stuck locally because syncing keeps failing.
    const needed=enabled&&navigator.onLine&&(!hasToken||pending&&!!driveSyncLastError);
    if(!needed){if(banner)banner.remove();return}
    if(!banner){
      banner=document.createElement('div');banner.id='md-drive-auth-banner';
      banner.setAttribute('role','status');
      const text=document.createElement('span');text.style.flex='1';
      const button=document.createElement('button');button.type='button';button.className='btn btn-accent';
      button.style.cssText='width:auto;flex-shrink:0';
      button.onclick=()=>driveSyncHasToken()?driveSyncOnce({interactive:true,showNotice:true}):connectGoogleDriveSync();
      banner.append(text,button);document.body.prepend(banner);
    }
    const strong=pending;
    const css=strong
      ?'position:sticky;top:0;z-index:1000;padding:12px 14px;background:#FEE2E2;color:#7F1D1D;border-bottom:2px solid #DC2626;font-size:13px;font-weight:700;display:flex;align-items:center;gap:10px;flex-wrap:wrap'
      :'position:sticky;top:0;z-index:1000;padding:10px 14px;background:#FEF3C7;color:#78350F;font-size:12px;display:flex;align-items:center;gap:10px;flex-wrap:wrap';
    if(banner.style.cssText!==css)banner.style.cssText=css;
    const message=strong
      ?(hasToken
        ?'이 기기에서 푼 기록이 아직 Google Drive에 올라가지 않았습니다. 다른 기기에서 이어 풀려면 지금 동기화를 눌러 주세요.'
        :'이 기기에서 푼 기록이 아직 Google Drive에 올라가지 않았습니다. Google 연결이 끊겼습니다. 다른 기기에서 이어 풀려면 연결 갱신을 눌러 주세요.')
      :'Drive 동기화가 일시 중지되었습니다. 연결을 갱신하면 기기에 저장된 기록을 동기화합니다.';
    const text=banner.querySelector('span');if(text.textContent!==message)text.textContent=message;
    const button=banner.querySelector('button');button.disabled=!!authPromise||driveSyncBusy;
    const label=authPromise?'Google 확인 중…':hasToken?'지금 동기화':'연결 갱신';
    if(button.textContent!==label)button.textContent=label;
  }
  driveSyncRefreshPanel=function(){
    originalRefresh();
    const button=document.getElementById('md-drive-connect-btn');
    if(button){button.disabled=!!authPromise;if(authPromise)button.textContent='Google 확인 중…'}
    refreshBanner();
  };
  function canAutoSync(){
    return document.visibilityState==='visible'&&authState().enabled&&driveSyncHasToken()&&navigator.onLine;
  }
  // v5.48: Google tokens last about an hour and cannot be renewed in the
  // background (the Google window needs a click). Renew on an ordinary click
  // shortly before or after expiry, so long sessions keep syncing.
  // v5.62: 20 minutes ahead, and keyboard answers (1~4, Enter) count like clicks,
  // so a session driven by shortcuts keeps its connection too.
  const RENEW_BEFORE_MS=20*60*1000,RENEW_RETRY_MS=5*60*1000;let lastRenewAt=0;
  function renewOnClick(event){
    if(!authState().enabled||!navigator.onLine||authPromise||!gisReady())return;
    if(event&&event.type==='keydown'&&(event.repeat||['Shift','Control','Alt','Meta','CapsLock','Tab'].includes(event.key)))return;
    const token=driveSyncLoadSessionToken();
    // Renewing mid-request would cancel it; an expired token cannot finish it anyway.
    if(token&&driveSyncBusy)return;
    if(token&&Number(token.expiresAt)-Date.now()>RENEW_BEFORE_MS)return;
    if(lastRenewAt&&Date.now()-lastRenewAt<RENEW_RETRY_MS)return;
    const target=event&&event.target;
    // The banner and settings buttons run their own connect flow.
    if(target&&target.closest&&target.closest('#md-drive-auth-banner,#md-drive-connect-btn'))return;
    lastRenewAt=Date.now();
    driveSyncRequestToken(true,!!token).then(()=>{
      driveSyncLastError='';failures=0;retryAfter=0;nextCheckAt=0;tick();
    },()=>{driveSyncRefreshPanel();});
  }
  // v5.48: closing the tab with answers that never reached Drive asks first.
  function warnBeforeLeaving(event){
    // A sync applying merged data reloads the page while still busy.
    if(driveSyncBusy||!authState().enabled||!navigator.onLine||!unsynced())return;
    event.preventDefault();event.returnValue='';
    return '';
  }
  function flushLocalChange(){
    editTimer=null;
    if(!canAutoSync())return; // Keep locally saved edits pending while offline or hidden.
    if(driveSyncBusy){
      // Never spin in a zero-delay loop while a long request is still active.
      editTimer=setTimeout(flushLocalChange,EDIT_DEBOUNCE_MS);
      return;
    }
    if(Date.now()<retryAfter)return; // Failed requests respect retry backoff.
    startAutoSync(true);
  }
  function scheduleLocalChange(){
    if(!editPending)editBurstStartedAt=Date.now();
    editPending=true;
    if(editTimer!==null)clearTimeout(editTimer);
    // Continuous rapid answers must still reach Drive at least once per burst window.
    const remaining=Math.max(0,EDIT_MAX_WAIT_MS-(Date.now()-editBurstStartedAt));
    editTimer=setTimeout(flushLocalChange,Math.min(EDIT_DEBOUNCE_MS,remaining));
    driveSyncRefreshPanel();
  }
  // Called only after a durable local metadata write, not on remote application.
  window.__mdDriveLocalChanged=function(){
    if(authState().enabled)markUnsynced();
    scheduleLocalChange();
  };
  function syncSettled(kind,error){
    activeAutoKind=null;
    if(error||driveSyncLastError){
      failures++;
      retryAfter=Date.now()+Math.min(RETRY_MAX_MS,RETRY_BASE_MS*Math.pow(2,Math.min(failures-1,4)));
      nextCheckAt=retryAfter;
      if(kind==='change'){
        if(!editPending)editBurstStartedAt=Date.now();
        editPending=true;
      }
    }else{
      failures=0;retryAfter=0;nextCheckAt=Date.now()+REMOTE_CHECK_MS;
      // The merged upload already carries every local answer. A newer answer
      // made during the request sets editPending again and keeps the marker.
      if(!editPending)clearUnsynced();
    }
    driveSyncRefreshPanel();
    if(editPending&&editTimer===null&&!driveSyncLastError)scheduleLocalChange();
  }
  function startAutoSync(force=false){
    if(!canAutoSync()||driveSyncBusy||Date.now()<retryAfter)return;
    if(!force&&!editPending&&Date.now()<nextCheckAt)return;
    const kind=force||editPending?'change':'check';
    editPending=false;editBurstStartedAt=0;activeAutoKind=kind;lastAutoAt=Date.now();
    nextCheckAt=lastAutoAt+REMOTE_CHECK_MS;
    try{
      Promise.resolve(driveSyncOnce({interactive:false})).then(
        ()=>syncSettled(kind,null),
        error=>syncSettled(kind,error)
      );
    }catch(error){syncSettled(kind,error);}
  }
  function studyActive(){
    return typeof currentMode==='string'&&
      ['study','mock','focus','past','past-loading','review','visual','pass-plan-session'].includes(currentMode);
  }
  function tick(){
    driveSyncRefreshPanel();
    if(window.__mdDriveSyncDeferred&&!studyActive())nextCheckAt=0;
    startAutoSync();
  }
  function wake(){
    // A tab restored after some time should promptly check edits from other devices.
    if(Date.now()-lastAutoAt>=15000)nextCheckAt=0;
    tick();
  }
  function init(){
    if(initialized)return;initialized=true;
    // Keep the light UI/credential poll, not a network request every 20 seconds.
    if(driveSyncTimer)clearInterval(driveSyncTimer);
    driveSyncTimer=setInterval(tick,DRIVE_SYNC_POLL_MS);
    driveSyncLoadSessionToken();
    driveSyncLoadGIS().catch(()=>{});
    window.addEventListener('storage',event=>{
      if(event.key===TOKEN_KEY||event.key===DRIVE_SYNC_STATE_KEY||event.key===null){
        if(event.key===DRIVE_SYNC_STATE_KEY){
          // Metadata can change on every answer. Only enabled toggles are auth events.
          try{if(!!JSON.parse(event.oldValue||'null')?.enabled===!!JSON.parse(event.newValue||'null')?.enabled)return}catch(e){}
        }
        if(event.key===TOKEN_KEY||event.key===null){memoryToken=null;memoryOnly=false;remove(sessionStorage,DRIVE_SYNC_SESSION_TOKEN_KEY)}
        if(!authState().enabled){generation++;if(cancelAuth)cancelAuth();}
        nextCheckAt=0;driveSyncLastError='';tick();
      }
    });
    window.addEventListener('pageshow',wake);
    document.addEventListener('click',renewOnClick,true);
    document.addEventListener('keydown',renewOnClick,true);
    window.addEventListener('beforeunload',warnBeforeLeaving);
    document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')wake()});
    tick();
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
