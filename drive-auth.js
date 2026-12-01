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
  const originalManaged=isManagedStorageKey;
  // Network checks are much less frequent when there are no new answers.
  // Local answers still persist synchronously; only their Drive transfer is debounced.
  const REMOTE_CHECK_MS=120000,EDIT_DEBOUNCE_MS=4500,EDIT_MAX_WAIT_MS=45000;
  const RETRY_BASE_MS=30000,RETRY_MAX_MS=300000;
  // v5.66: a full sync moves several MB and merges on the main thread. While a
  // learner is answering, send changes at most every few minutes and skip the
  // periodic remote check; sync at once when they leave the study screen or the tab.
  const STUDY_SYNC_MS=3*60*1000;let wasStudying=false;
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
  // v5.63: personal relay. A tiny Apps Script web app deployed in the learner's own
  // Google account hands out its Drive app-data token on request, so this browser
  // never needs a Google window or a click to stay connected. Device-local config
  // (outside md_: never backed up or synced): {url, key}.
  const RELAY_KEY='maritime-drill:drive-relay:v1',RELAY_PENDING_KEY='maritime-drill:drive-relay-pending:v1';
  const RELAY_URL=/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]{20,}\/exec$/;
  const RELAY_DEFAULT_SECONDS=20*60,RELAY_REFRESH_BEFORE_MS=5*60*1000;
  let relayPromise=null,relayError='';
  function relayConfig(){
    const r=read(localStorage,RELAY_KEY);
    return r&&typeof r.url==='string'&&RELAY_URL.test(r.url)&&typeof r.key==='string'&&/^[A-Za-z0-9_-]{24,}$/.test(r.key)?r:null;
  }
  function relayCode(cfg){
    const json=JSON.stringify({u:cfg.url,k:cfg.key});
    return 'MDRELAY1:'+btoa(unescape(encodeURIComponent(json))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  }
  function parseRelayInput(text){
    const value=String(text||'').trim();
    if(value.startsWith('MDRELAY1:')){
      try{
        const b=value.slice(9).replace(/-/g,'+').replace(/_/g,'/');
        const o=JSON.parse(decodeURIComponent(escape(atob(b+'==='.slice((b.length+3)%4)))));
        return {url:String(o.u||''),key:String(o.k||'')};
      }catch(e){return null}
    }
    // A bare web-app URL pairs with the key generated on this device for the script.
    if(RELAY_URL.test(value)){const key=pendingRelayKey(false);return key?{url:value,key}:null}
    return null;
  }
  function pendingRelayKey(create=true){
    let key='';try{key=localStorage.getItem(RELAY_PENDING_KEY)||''}catch(e){}
    if(!key&&create){
      const bytes=new Uint8Array(24);(globalThis.crypto||window.crypto).getRandomValues(bytes);
      key=Array.from(bytes,b=>'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'[b&63]).join('');
      try{localStorage.setItem(RELAY_PENDING_KEY,key)}catch(e){}
    }
    return key;
  }
  function relayScript(key){
    return [
      '// 해기사앱 Drive 자동 연결 중계기 (본인 계정 전용)',
      '// 이 스크립트는 앱 전용 숨김 저장 공간(drive.appdata) 권한만 가지며,',
      '// 아래 비밀키를 아는 기기에만 연결 정보를 내어 줍니다.',
      "const KEY = '"+key+"';",
      'function doGet(e) {',
      '  var ok = e && e.parameter && e.parameter.key === KEY;',
      "  var body = ok ? { ok: true, token: ScriptApp.getOAuthToken() } : { ok: false, error: 'key' };",
      '  return ContentService.createTextOutput(JSON.stringify(body)).setMimeType(ContentService.MimeType.JSON);',
      '}'
    ].join('\n');
  }
  const RELAY_MANIFEST=JSON.stringify({timeZone:'Asia/Seoul',runtimeVersion:'V8',exceptionLogging:'STACKDRIVER',
    oauthScopes:['https://www.googleapis.com/auth/drive.appdata'],
    webapp:{executeAs:'USER_DEPLOYING',access:'ANYONE_ANONYMOUS'},dependencies:{enabledAdvancedServices:[{userSymbol:'Drive',version:'v3',serviceId:'drive'}]}},null,2);
  function fetchRelayToken(config){
    const cfg=config||relayConfig();
    if(!cfg)return Promise.reject(new Error('자동 연결(중계기) 설정이 없습니다.'));
    if(relayPromise&&!config)return relayPromise;
    const pending=(async()=>{
      const controller=new AbortController();
      const timer=setTimeout(()=>controller.abort(),20000);
      try{
        const res=await fetch(cfg.url+'?key='+encodeURIComponent(cfg.key)+'&t='+Date.now(),{signal:controller.signal,cache:'no-store',credentials:'omit'});
        if(!res.ok)throw new Error('중계기 응답 오류('+res.status+'). 스크립트 배포 상태를 확인하세요.');
        let data=null;try{data=await res.json()}catch(e){throw new Error('중계기 응답을 읽지 못했습니다. 배포의 액세스 권한이 “모든 사용자”인지 확인하세요.')}
        if(!data||data.ok!==true||typeof data.token!=='string'||!data.token)
          throw new Error(data&&data.error==='key'?'중계기 비밀키가 맞지 않습니다. 연결 코드를 다시 넣어 주세요.':'중계기에서 연결 정보를 받지 못했습니다.');
        // How long this token still lives (best effort); never trust it past its expiry.
        let seconds=0;
        try{
          const info=await (await fetch('https://oauth2.googleapis.com/tokeninfo?access_token='+encodeURIComponent(data.token),{signal:controller.signal,credentials:'omit'})).json();
          if(info&&info.scope&&!String(info.scope).split(' ').includes(DRIVE_SYNC_SCOPE))
            throw Object.assign(new Error('중계기 권한에 Drive 앱 데이터가 없습니다. appsscript.json을 확인하고 다시 배포하세요.'),{relayScope:true});
          seconds=Number(info&&info.expires_in)||0;
        }catch(e){if(e&&e.relayScope)throw e}
        seconds=seconds?Math.max(60,Math.min(seconds-60,3600)):RELAY_DEFAULT_SECONDS;
        return {token:data.token,seconds};
      }catch(e){
        throw new Error(e&&e.name==='AbortError'?'중계기 응답이 늦어 중단했습니다. 잠시 후 다시 시도합니다.':(e&&e.message)||'중계기 연결에 실패했습니다.');
      }finally{clearTimeout(timer)}
    })();
    if(config)return pending;
    relayPromise=pending.then(r=>{
      driveSyncSaveSessionToken({access_token:r.token,expires_in:r.seconds});relayError='';driveSyncLastError='';
      return r.token;
    },e=>{relayError=e.message;throw e}).finally(()=>{relayPromise=null;driveSyncRefreshPanel()});
    return relayPromise;
  }
  window.__mdDriveRelayConfigured=()=>!!relayConfig();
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
    // v5.63: with the relay, no Google window and no click are ever needed.
    if(relayConfig())return fetchRelayToken();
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
          // v5.64: a relay script's own project needs the Drive API turned on.
          if(/has not been used in project|is disabled|accessNotConfigured|SERVICE_DISABLED/i.test(detail))detail=relayConfig()?'중계기 스크립트에 Drive API가 켜져 있지 않습니다. Apps Script 왼쪽 “서비스 +”에서 Drive API를 추가한 뒤 몇 분 후 다시 동기화하세요.':'Google Drive API가 꺼져 있습니다. 잠시 후 다시 시도하세요.';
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
    driveSyncClearSessionToken();clearAccountHint();remove(localStorage,RELAY_KEY);relayError='';driveSyncLastError='';
    if(editTimer!==null)clearTimeout(editTimer);
    editTimer=null;editPending=false;editBurstStartedAt=0;activeAutoKind=null;nextCheckAt=0;retryAfter=0;failures=0;
    driveSyncRefreshPanel();
    // Pausing this browser must not revoke the phone's grant as a side effect.
    backupNotice('이 브라우저의 자동 동기화를 껐습니다. 다른 기기와 Drive 기록은 유지합니다.');
  };
  // v5.65: same rules as index.html's status, from the header only (no field clocks).
  function baseStatus(state){
    if(driveSyncBusy)return {label:'동기화 중…',tone:'#2563EB'};
    if(driveSyncLastError)return {label:'오류 · '+driveSyncLastError,tone:'#DC2626'};
    if(!state.enabled)return {label:'사용 안 함',tone:'#64748B'};
    if(!navigator.onLine)return {label:'오프라인 · 로컬 저장 중',tone:'#D97706'};
    if(!driveSyncHasToken())return {label:'연결 갱신 필요',tone:'#D97706'};
    return {label:'자동 동기화 켜짐',tone:'#059669'};
  }
  driveSyncPanelStatus=function(){
    if(authPromise)return {label:'Google 연결 확인 중…',tone:'#2563EB'};
    const state=authState();
    if(state.enabled&&!navigator.onLine)return {label:'오프라인 · 동기화 대기',tone:'#D97706'};
    if(state.enabled&&relayConfig()&&!driveSyncHasToken())
      return relayPromise?{label:'자동 연결(중계기) 확인 중…',tone:'#2563EB'}:relayError?{label:'중계기 연결 실패 · '+relayError,tone:'#DC2626'}:{label:'자동 연결 대기',tone:'#64748B'};
    if(state.enabled&&!driveSyncHasToken())return {label:'연결 갱신 필요 · 동기화 일시 중지',tone:'#D97706'};
    if(driveSyncLastError)return baseStatus(state);
    if(driveSyncBusy&&activeAutoKind==='check')return {label:'Drive 최신 기록 확인 중…',tone:'#64748B'};
    if(driveSyncBusy&&activeAutoKind==='change')return {label:'Drive 변경 기록 전송 중…',tone:'#2563EB'};
    if(state.enabled&&editPending)return {label:'기기에 저장됨 · Drive 전송 대기',tone:'#D97706'};
    if(state.enabled&&window.__mdDriveSyncDeferred)return {label:'기기에 저장됨 · Drive 병합 대기',tone:'#D97706'};
    return baseStatus(state);
  };
  function refreshBanner(){
    if(!document.body)return;
    let banner=document.getElementById('md-drive-auth-banner');
    const enabled=authState().enabled,hasToken=driveSyncHasToken(),pending=unsynced();
    // v5.48: also warn when answers are stuck locally because syncing keeps failing.
    const relay=!!relayConfig();
    // With the relay a missing token is fetched silently; warn only when that fails.
    // v5.66: no banner while studying, and none with the relay: it reconnects and
    // retries by itself; the home status line shows any problem.
    const needed=enabled&&navigator.onLine&&!relay&&!studyActive()&&(!hasToken||pending&&!!driveSyncLastError);
    if(!needed){if(banner)banner.remove();return}
    if(!banner){
      banner=document.createElement('div');banner.id='md-drive-auth-banner';
      banner.setAttribute('role','status');
      const text=document.createElement('span');text.style.flex='1';
      const button=document.createElement('button');button.type='button';button.className='btn btn-accent';
      button.style.cssText='width:auto;flex-shrink:0';
      button.onclick=()=>driveSyncHasToken()||relayConfig()?driveSyncOnce({interactive:true,showNotice:true}):connectGoogleDriveSync();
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
    const label=authPromise||relayPromise?'Google 확인 중…':hasToken||relay?'지금 동기화':'연결 갱신';
    if(button.textContent!==label)button.textContent=label;
  }
  // v5.63: settings section for the relay.
  function relaySectionHTML(){
    const cfg=relayConfig();
    const box='border:1px solid var(--border);border-radius:12px;padding:12px;margin-top:12px;font-size:12px;line-height:1.6;color:var(--textDim)';
    if(cfg)return `<div id="md-drive-relay" data-on="1" style="${box}">
      <div style="font-weight:800;color:#047857">✓ 자동 연결(중계기) 사용 중</div>
      <div>Google 창이나 클릭 없이 연결을 유지합니다. 다른 기기에서도 켜려면 아래 연결 코드를 그 기기 설정에 붙여 넣으세요.</div>
      <div class="data-tools-actions" style="margin-top:8px">
        <button type="button" class="btn btn-outline" onclick="mdDriveRelayCopyCode()">다른 기기용 연결 코드 복사</button>
        <button type="button" class="btn btn-outline" onclick="mdDriveRelayDisable()">자동 연결 끄기</button>
      </div>
      <textarea id="md-drive-relay-code" readonly rows="2" style="display:none;width:100%;margin-top:8px;font-size:11px"></textarea>
    </div>`;
    const key=pendingRelayKey(true);
    const ta='width:100%;font-family:monospace;font-size:11px;margin:4px 0 6px';
    return `<div id="md-drive-relay" data-on="0" style="${box}">
      <details><summary style="font-weight:800;color:var(--text);cursor:pointer">자동 연결(중계기) 켜기 — Google 연결이 자주 끊길 때</summary>
      <div style="margin-top:8px">본인 구글 계정에 작은 스크립트를 두면, 앱이 그 스크립트에서 연결 정보를 받아 와 다시 연결할 필요가 없어집니다. 스크립트는 이 앱의 숨김 저장 공간 권한만 가집니다.</div>
      <ol style="padding-left:18px;margin:8px 0">
        <li><a href="https://script.google.com/home/projects/create" target="_blank" rel="noopener">script.google.com 새 프로젝트</a>를 엽니다.</li>
        <li>Code.gs 내용을 모두 지우고 아래 코드를 붙여 넣습니다. <button type="button" class="btn btn-outline" style="width:auto;padding:2px 8px" onclick="mdDriveRelayCopy('md-drive-relay-script')">코드 복사</button>
          <textarea id="md-drive-relay-script" readonly rows="6" style="${ta}">${escapeHTML(relayScript(key))}</textarea></li>
        <li>왼쪽 톱니(프로젝트 설정)에서 “편집기에서 appsscript.json 매니페스트 파일 표시”를 켜고, appsscript.json 내용을 아래로 바꿉니다. <button type="button" class="btn btn-outline" style="width:auto;padding:2px 8px" onclick="mdDriveRelayCopy('md-drive-relay-manifest')">매니페스트 복사</button>
          <textarea id="md-drive-relay-manifest" readonly rows="6" style="${ta}">${escapeHTML(RELAY_MANIFEST)}</textarea></li>
        <li>왼쪽 “서비스 +” → Drive API(v3) → 추가. (이 프로젝트에서 Drive API를 켜는 단계로, 빠뜨리면 연결은 되지만 동기화가 거부됩니다.)</li>
        <li>저장 → 배포 → 새 배포 → 유형 “웹 앱”, 실행: 나, 액세스 권한: 모든 사용자 → 배포 → 권한 허용(“고급 → 안전하지 않음으로 이동”은 본인 스크립트라 괜찮습니다).</li>
        <li>나온 웹 앱 URL(…/exec)을 아래 칸에 붙여 넣고 연결을 누릅니다. 다른 기기는 이 기기에서 만든 “연결 코드”를 넣습니다.</li>
      </ol>
      <input id="md-drive-relay-input" type="text" placeholder="웹 앱 URL 또는 MDRELAY1: 연결 코드" style="width:100%;padding:8px;border:1px solid var(--border);border-radius:8px">
      <div class="data-tools-actions" style="margin-top:8px"><button type="button" class="btn btn-accent" onclick="mdDriveRelayActivate(document.getElementById('md-drive-relay-input').value)">자동 연결 켜기</button></div>
      </details>
    </div>`;
  }
  function renderRelaySection(){
    const actions=document.getElementById('md-drive-sync-actions');if(!actions)return;
    const existing=document.getElementById('md-drive-relay'),on=relayConfig()?'1':'0';
    if(existing&&existing.getAttribute('data-on')===on)return; // keep what is being typed
    if(existing)existing.remove();
    actions.insertAdjacentHTML('afterend',relaySectionHTML());
  }
  window.mdDriveRelayCopy=function(id){
    const el=document.getElementById(id);if(!el)return;
    el.style.display='';el.select();
    const done=()=>backupNotice('복사했습니다.');
    if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(el.value).then(done,()=>backupNotice('복사가 막혔습니다. 칸의 내용을 길게 눌러 복사하세요.'));
    else backupNotice('칸의 내용을 길게 눌러 복사하세요.');
  };
  window.mdDriveRelayCopyCode=function(){
    const cfg=relayConfig(),el=document.getElementById('md-drive-relay-code');if(!cfg||!el)return;
    el.value=relayCode(cfg);window.mdDriveRelayCopy('md-drive-relay-code');
  };
  window.mdDriveRelayActivate=async function(text){
    const cfg=parseRelayInput(text);
    if(!cfg){
      backupNotice(RELAY_URL.test(String(text||'').trim())
        ?'이 기기에서 만든 비밀키가 없습니다. 중계기를 만든 기기의 “다른 기기용 연결 코드”를 넣어 주세요.'
        :'웹 앱 URL(…/exec) 또는 MDRELAY1: 연결 코드를 넣어 주세요.');
      return;
    }
    try{
      // Bring this device up to date with the old connection first, if it still works.
      if(!relayConfig()&&authState().enabled&&driveSyncHasToken()){try{await driveSyncOnce({interactive:false})}catch(e){}}
      const first=await fetchRelayToken(cfg); // proves the URL and key before saving
      generation++;if(cancelAuth)cancelAuth();
      try{localStorage.setItem(RELAY_KEY,JSON.stringify({url:cfg.url,key:cfg.key}))}
      catch(e){throw new Error('자동 연결 설정을 저장하지 못했습니다. 저장 공간을 확인하세요.')}
      remove(localStorage,RELAY_PENDING_KEY);
      driveSyncClearSessionToken();
      driveSyncSaveSessionToken({access_token:first.token,expires_in:first.seconds});
      relayError='';driveSyncLastError='';
      const state=driveSyncLoadState();state.enabled=true;
      if(!driveSyncSaveState(state))throw new Error('동기화 설정을 저장하지 못했습니다.');
      failures=0;retryAfter=0;nextCheckAt=0;
      await driveSyncOnce({interactive:false,showNotice:true});
      if(!driveSyncLastError)backupNotice('자동 연결을 켰습니다. 이제 Google 창 없이 동기화합니다.');
    }catch(error){
      backupNotice((error&&error.message)||'자동 연결을 켜지 못했습니다.');
    }finally{driveSyncRefreshPanel()}
  };
  window.mdDriveRelayDisable=function(){
    remove(localStorage,RELAY_KEY);relayError='';generation++;
    driveSyncClearSessionToken();driveSyncRefreshPanel();
    backupNotice('자동 연결을 껐습니다. 계속 동기화하려면 Google Drive를 다시 연결하세요.');
  };
  driveSyncRefreshPanel=function(){
    originalRefresh();
    const button=document.getElementById('md-drive-connect-btn');
    if(button){
      button.disabled=!!authPromise||!!relayPromise;
      if(authPromise||relayPromise)button.textContent='Google 확인 중…';
      else if(relayConfig()&&authState().enabled)button.textContent='지금 동기화';
    }
    try{renderRelaySection()}catch(e){}
    refreshBanner();
  };
  function canAutoSync(){
    return document.visibilityState==='visible'&&canBackgroundSync();
  }
  function canBackgroundSync(){
    return authState().enabled&&(driveSyncHasToken()||!!relayConfig())&&navigator.onLine;
  }
  // v5.48: Google tokens last about an hour and cannot be renewed in the
  // background (the Google window needs a click). Renew on an ordinary click
  // shortly before or after expiry, so long sessions keep syncing.
  // v5.62: 20 minutes ahead, and keyboard answers (1~4, Enter) count like clicks,
  // so a session driven by shortcuts keeps its connection too.
  const RENEW_BEFORE_MS=20*60*1000,RENEW_RETRY_MS=5*60*1000;let lastRenewAt=0;
  function renewOnClick(event){
    if(relayConfig())return; // the relay renews by itself (see tick)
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
    const wait=studyActive()?lastAutoAt+STUDY_SYNC_MS-Date.now():0;
    if(wait>0){editTimer=setTimeout(flushLocalChange,wait);return}
    startAutoSync(true);
  }
  function scheduleLocalChange(){
    if(!editPending)editBurstStartedAt=Date.now();
    editPending=true;
    if(editTimer!==null)clearTimeout(editTimer);
    // Continuous rapid answers must still reach Drive at least once per burst window.
    const remaining=Math.max(0,EDIT_MAX_WAIT_MS-(Date.now()-editBurstStartedAt));
    const studyWait=studyActive()?Math.max(0,lastAutoAt+STUDY_SYNC_MS-Date.now()):0;
    editTimer=setTimeout(flushLocalChange,Math.max(studyWait,Math.min(EDIT_DEBOUNCE_MS,remaining)));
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
  function startAutoSync(force=false,background=false){
    if(!(background?canBackgroundSync():canAutoSync())||driveSyncBusy||Date.now()<retryAfter)return;
    if(!force&&!editPending&&Date.now()<nextCheckAt)return;
    if(!force&&studyActive()&&(!editPending||Date.now()-lastAutoAt<STUDY_SYNC_MS))return;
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
  function refreshRelayAhead(){
    if(!relayConfig()||!authState().enabled||!navigator.onLine||relayPromise||driveSyncBusy)return;
    const token=driveSyncLoadSessionToken();
    if(token&&Number(token.expiresAt)-Date.now()>RELAY_REFRESH_BEFORE_MS)return;
    if(Date.now()<retryAfter&&relayError)return;
    fetchRelayToken().then(()=>{failures=0;retryAfter=0;startAutoSync()},()=>{failures++;retryAfter=Date.now()+Math.min(RETRY_MAX_MS,RETRY_BASE_MS*2**Math.min(failures,4))});
  }
  function tick(){
    refreshRelayAhead();
    const studying=studyActive();
    // Leaving the study screen sends what was answered and picks up other devices.
    if(wasStudying&&!studying){nextCheckAt=0;if(editPending&&editTimer!==null){clearTimeout(editTimer);editTimer=null}}
    wasStudying=studying;
    driveSyncRefreshPanel();
    if(window.__mdDriveSyncDeferred&&!studying)nextCheckAt=0;
    startAutoSync();
  }
  // Switching apps or closing the tab: send pending answers now (the browser may
  // still finish the request in the background; otherwise the next visit does).
  function flushOnLeave(){
    if(!editPending&&!unsynced())return;
    if(editTimer!==null){clearTimeout(editTimer);editTimer=null}
    if(!editPending)editPending=true;
    startAutoSync(true,true);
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
    document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')wake();else flushOnLeave()});
    window.addEventListener('pagehide',flushOnLeave);
    tick();
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
