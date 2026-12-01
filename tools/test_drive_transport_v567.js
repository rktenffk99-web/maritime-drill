'use strict';
// v5.67: sync files travel gzip-compressed; older plain JSON files still read.
const fs=require('fs'),path=require('path'),vm=require('vm'),zlib=require('zlib'),assert=require('assert/strict');
const root=path.join(__dirname,'..'),html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const start=html.indexOf('const DRIVE_SYNC_CLIENT_ID='),end=html.indexOf("if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',driveSyncInit",start);
const managed=html.slice(html.indexOf('function isManagedStorageKey('),html.indexOf('function backupNotice('));
const base=html.slice(start,end),codec=fs.readFileSync(path.join(root,'drive-state-codec.js'),'utf8');
class Storage{constructor(){this.data=new Map()}get length(){return this.data.size}key(i){return [...this.data.keys()][i]??null}
  getItem(k){return this.data.get(k)??null}removeItem(k){this.data.delete(k)}setItem(k,v){this.data.set(k,String(v))}}
function harness({gzip=true,files={}}={}){
  const requests=[];
  const s={localStorage:new Storage(),sessionStorage:new Storage(),console:{warn(){}},Headers,AbortController,URLSearchParams,TextDecoder,
    Blob,Response,setTimeout,clearTimeout,document:{addEventListener(){},getElementById:()=>null},addEventListener(){},navigator:{onLine:true},
    RESTORE_POINT_KEY:'md_restore_point_v1',__mdDailyStorage:{migrateLocal(){}},backupNotice(){}};
  if(gzip){s.CompressionStream=CompressionStream;s.DecompressionStream=DecompressionStream;}
  s.window=s;vm.createContext(s);vm.runInContext(managed,s);vm.runInContext(base,s);
  s.driveSyncFetch=async(url,options={})=>{
    requests.push({url,options});
    if(url.includes('alt=media')){const id=decodeURIComponent(new URL(url).pathname.split('/').pop());return new Response(files[id]??'')}
    return new Response(JSON.stringify({id:'new-file',modifiedTime:'2026-12-01T00:00:00Z'}));
  };
  vm.runInContext(codec,s);
  return {s,requests};
}
const payload={app:'Maritime Drill',updatedAt:'2026-12-01T00:00:00Z',revision:3,items:{md_past_wrongs_v1:JSON.stringify({q:'항해 기록 '.repeat(2000)})},
  itemMeta:{md_past_wrongs_v1:{updatedAt:'2026-12-01T00:00:00Z',fields:Object.fromEntries(Array.from({length:3000},(_,i)=>['f'+i,{updatedAt:'2026-11-30T12:00:00.000Z',deleted:false}]))}}};
const bytesOf=async body=>Buffer.from(typeof body==='string'?body:await body.arrayBuffer?.()??body);
let count=0;async function test(name,fn){await fn();count++;console.log('PASS '+name)}
(async()=>{
  await test('updates upload gzip that decompresses to the exact payload, much smaller than JSON',async()=>{
    const h=harness();await h.s.driveSyncUploadRemote('file-1',payload);
    const req=h.requests.pop();assert.equal(req.options.method,'PATCH');assert.equal(req.options.headers['Content-Type'],'application/gzip');
    const raw=await bytesOf(req.options.body);assert.equal(raw[0],0x1f);assert.equal(raw[1],0x8b);
    assert.deepEqual(JSON.parse(zlib.gunzipSync(raw).toString('utf8')),payload);
    assert.ok(raw.length*8<JSON.stringify(payload).length,`compressed ${raw.length} vs ${JSON.stringify(payload).length}`);
  });
  await test('creation sends metadata and a gzip part in one multipart request',async()=>{
    const h=harness();assert.equal(await h.s.driveSyncCreateRemote(payload),'new-file');
    const req=h.requests.pop(),type=req.options.headers['Content-Type'],boundary=type.split('boundary=')[1];
    assert.match(req.url,/uploadType=multipart/);
    const raw=await bytesOf(req.options.body),text=raw.toString('latin1');
    const parts=text.split('--'+boundary).slice(1,-1);assert.equal(parts.length,2);
    const meta=JSON.parse(parts[0].split('\r\n\r\n')[1].trim());assert.equal(meta.name,vm.runInContext('DRIVE_SYNC_FILE',h.s));assert.deepEqual(meta.parents,['appDataFolder']);
    assert.match(parts[1],/Content-Type: application\/gzip/);
    const bodyStart=raw.indexOf(Buffer.from('\r\n\r\n',''),raw.indexOf(Buffer.from('application/gzip')))+4;
    const bodyEnd=raw.lastIndexOf(Buffer.from('\r\n--'+boundary+'--'));
    assert.deepEqual(JSON.parse(zlib.gunzipSync(raw.subarray(bodyStart,bodyEnd)).toString('utf8')),payload);
  });
  await test('downloads read gzip files and older plain JSON files alike',async()=>{
    const h=harness({files:{gz:zlib.gzipSync(JSON.stringify(payload)),plain:JSON.stringify(payload)}});
    assert.deepEqual(JSON.parse(JSON.stringify(await h.s.driveSyncDownloadPayload('gz'))),payload);
    assert.deepEqual(JSON.parse(JSON.stringify(await h.s.driveSyncDownloadPayload('plain'))),payload);
  });
  await test('an empty file is still reported as empty, and a foreign file is rejected',async()=>{
    const h=harness({files:{empty:'',other:zlib.gzipSync(JSON.stringify({app:'Other',items:{}}))}});
    await assert.rejects(h.s.driveSyncDownloadPayload('empty'),e=>e.mdEmptyDriveFile===true);
    await assert.rejects(h.s.driveSyncDownloadPayload('other'),/형식이 올바르지 않습니다/);
  });
  await test('a browser without compression streams uploads plain JSON as before',async()=>{
    const h=harness({gzip:false});await h.s.driveSyncUploadRemote('file-1',payload);
    const req=h.requests.pop();assert.equal(req.options.headers['Content-Type'],'application/json;charset=UTF-8');
    assert.deepEqual(JSON.parse(req.options.body),payload);
  });
  console.log(`drive transport v5.67: PASS (${count} cases)`);
})().catch(error=>{console.error(error);process.exit(1)});
