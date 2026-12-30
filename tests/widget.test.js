'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),zlib=require('node:zlib')
const {chromium}=require('playwright')
const read=name=>fs.readFileSync(name,'utf8')
function time(seconds){return new Date(Date.now()+seconds*1000).toISOString().replace(/\D/g,'').slice(0,14)+' +0000'}
function xml(n) {
  const title='Один &amp; два &#x1F310;'
  return '<tv><channel id="01"><display-name>ТВ</display-name></channel>'+
    '<programme channel="01" start="'+time(-7800)+'" stop="'+time(-2100)+'"><title>До</title></programme>'+
    ('<programme start="'+time(-2100)+'" stop="'+time(1500)+'" channel="01"><title lang="ru">'+title+
      '</title><desc><![CDATA[Описание <и> текст]]></desc></programme>').repeat(n)+
    '<programme channel="01" start="'+time(1500)+'" stop="'+time(3400)+'"><title>После</title></programme></tv>'
}
function guide(data,reserve) {
  const rows=[],context=vm.createContext({Uint8Array,ArrayBuffer})
  context.self=context
  context.postMessage=event=>rows.push(event)
  context.importScripts=(...names)=>names.forEach(name=>vm.runInContext(read(name),context))
  vm.runInContext(read('epg-worker.js'),context)
  context.onmessage({data:{data,reserve}})
  return JSON.parse(JSON.stringify(rows))
}
test('XMLTV UTF-8, gzip, chunk boundaries, history, reserve and errors',()=>{
  const text=xml(890)
  for(const payload of [Buffer.from(text),zlib.gzipSync(text)]){
    for(const reserve of [false,true]){
      const batches=guide(payload,reserve)
      assert.deepEqual(batches.pop(),{done:true})
      const rows=batches.flatMap(b=>b.rows)
      assert.deepEqual(rows[0],['01','ТВ'])
      assert.equal(rows.length,reserve?892:893)
      assert.equal(rows.at(-2)[3],'Один & два 🌐')
      assert.equal(rows.at(-2)[4],'Описание <и> текст')
      assert.equal(rows.at(-1)[3],'После')
      assert.equal(rows.at(-2)[2]-rows.at(-2)[1],3600)
    }
  }
  assert.equal(guide(Buffer.from('<tv>')).pop().error,'XMLTV')
})
test('AVPlay cancels stale callbacks, handles pause, archive seek and preview coordinates',()=>{
  const calls=[],ready=[],listeners=[],select=[]
  const api={
    open(url){calls.push(url)},play(){calls.push('play')},pause(){calls.push('pause')},stop(){},close(){},
    prepareAsync(cb){ready.push(cb)},setListener(l){listeners.push(l)},
    setDisplayRect(...xy){calls.push(xy)},setDisplayMethod(type){calls.push(type)},
    getDuration(){return 120000},seekTo(ms){calls.push(ms)},setSelectTrack(type,i){select.push([type,i])},
    getCurrentStreamInfo(){return [{type:'VIDEO',index:0,extra_info:'{"Width":1920,"Height":1080}'},{type:'AUDIO',index:1}]},
    getTotalTrackInfo(){return [{type:'AUDIO',index:1},{type:'AUDIO',index:4}]}
  }
  const TV={}
  vm.runInNewContext(read('avplay.js'),{TV,document:{getElementById(){return {style:{}}}},
    window:{webapis:{avplay:api},addEventListener(){}}})
  const v=TV.createVideo()
  v.src='https://video.invalid/old';v.play()
  v.src='https://video.invalid/now';v.play()
  ready.shift()();listeners[0].onerror()
  assert(!calls.includes('play'));assert.equal(v.error,null)
  v.pause();ready.shift()();assert(!calls.includes('play'))
  v.currentTime=14.75;v.play();assert.equal(calls.at(-1),14750)
  listeners[1].oncurrentplaytime(44000);assert.equal(v.currentTime,44)
  assert.equal(v.videoWidth,1920);assert.equal(v.duration,120)
  v.position(.5,0,.5,.5,'fill');assert.deepEqual(calls.at(-2),[960,0,960,540])
  v.audioTracks[1].enabled=true;assert.deepEqual(select,[['AUDIO',4]])
  v.removeAttribute('src');listeners[1].onerror();assert.equal(v.error,null);assert.equal(v.readyState,0)
})
test('legacy UTF-8 keeps Cyrillic and split four-byte characters in iLook XMLTV',()=>{
  const suffix='<programme start="'+time(-1800)+'" stop="'+time(2100)+'" channel="146"><title>'
  const before='<tv>'+' '.repeat(65535-Buffer.byteLength(suffix)-4)+suffix
  const rows=guide(Buffer.from(before+'🌐 Тест &amp; эфир</title></programme></tv>'))
  assert.equal(rows[0].rows[0][0],'146')
  assert.equal(rows[0].rows[0][3],'🌐 Тест & эфир')
  assert.equal(rows.at(-1).done,true)
})
test('retry an idle tune once, never during buffering, pause, or after a switch',()=>{
  let state='IDLE',opens=0,timer
  const api={open(){opens++},stop(){},close(){},getState(){return state},
    setListener(l){this.l=l},prepareAsync(){},setDisplayRect(){},setDisplayMethod(){}}
  const TV={}
  vm.runInNewContext(read('avplay.js'),{TV,document:{getElementById(){return {style:{}}}},
    window:{webapis:{avplay:api},addEventListener(){}},
    setTimeout(cb,ms){assert.equal(ms,5000);timer=cb;return 1},clearTimeout(){timer=null}})
  const v=TV.createVideo()
  function tune(){v.src='https://video.invalid/live';v.play();v.retryIdle();return timer}
  const first=tune()
  first();first();assert.equal(opens,2)
  const loading=tune();api.l.onbufferingstart();loading();assert.equal(opens,3)
  const paused=tune();v.pause();paused();assert.equal(opens,4)
  const old=tune();const current=tune();old();assert.equal(opens,6)
  state='READY';current();assert.equal(opens,6)
})
test('public mirror is bounded to static assets and cannot redirect key substitution',()=>{
  const requests=[],result=[],TV={decodePlaylist:b=>Buffer.from(b).toString()}
  class Xhr {
    open(_,url){this.url=url}
    send(){requests.push(this)}
    abort(){}
  }
  vm.runInNewContext(read('provider-xhr.js'),{TV,XMLHttpRequest:Xhr,setTimeout,clearTimeout,btoa,Uint8Array})
  const base='https://cdn.epg.one/'
  for(const path of ['img/983.png','epg.xml.gz','edem_epg_ico3.m3u8'])
    assert.equal(TV.publicMirror(base+path),'http://cdn.epg.one/'+path)
  for(const url of [base+'img/983.png?token=private',base+'img/../private.png',base+'a.m3u8',
    'https://other.invalid/img/983.png','https://cdn.epg.one@other.invalid/epg.xml.gz'])
    assert.equal(TV.publicMirror(url),'')
  for(const bad of [false,true]){
    TV.fetchRows(base+'edem_epg_ico3.m3u8',false,()=>result.push('rows'),err=>result.push(err||'done'))
    requests.at(-1).onerror()
    const r=requests.at(-1)
    assert.equal(r.url,'http://cdn.epg.one/edem_epg_ico3.m3u8')
    r.status=200
    r.response=Buffer.from('#EXTM3U\n#EXTINF:0,ТВ\nhttp://'+(bad?'other.invalid':'localhost')+'/iptv/00000000000000/1/index.m3u8\n')
    r.onload()
  }
  assert.deepEqual(result,['rows','done','data'])
})
test('unpacked widget, first run, remote, direct M3U and real XMLTV worker',async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true})
  const errors=[],requests=[]
  try {
    const page=await browser.newPage({viewport:{width:1920,height:1080}})
    page.setDefaultTimeout(7500)
    page.on('pageerror',e=>{errors.push(e.message);console.error(String(e.stack).slice(0,280))})
    page.on('console',m=>{if(m.type()==='error'&&!m.text().includes('Failed to load resource'))errors.push(m.text().slice(0,180))})
    const mocks='window.calls=[];window.keys=[];window.tizen={tvinputdevice:{registerKey:k=>keys.push(k)},application:{getCurrentApplication:()=>({exit:()=>calls.push("exit")})}};'+
      'window.webapis={avplay:{open:s=>calls.push(s),play:()=>calls.push("play"),pause:()=>calls.push("pause"),stop:()=>{},close:()=>{},'+
      'setListener:l=>window.listener=l,setDisplayRect:()=>{},setDisplayMethod:()=>{},prepareAsync:cb=>setTimeout(cb,5),getDuration:()=>120000,'+
      'getCurrentStreamInfo:()=>[],getTotalTrackInfo:()=>[],seekTo:s=>calls.push(s)}}'
    const list='#EXTM3U x-tvg-url="https://feed.invalid/epg"\n#EXTINF:0 tvg-id="01" tvg-rec="7" group-title="Тест",ТВ\nhttps://video.invalid/live\n'
    await page.route('**/*',r=>{
      const u=new URL(r.request().url()),file=path.resolve('.'+decodeURIComponent(u.pathname))
      requests.push(u.href)
      if(u.host==='test.invalid'&&u.pathname==='/$WEBAPIS/webapis/webapis.js')
        return r.fulfill({body:mocks,contentType:'text/javascript'})
      if(u.host==='test.invalid'&&file.startsWith(process.cwd()+path.sep)&&fs.existsSync(file)){
        if(u.pathname==='/index.html')return r.fulfill({path:file,headers:{'Content-Security-Policy':read('config.xml').match(/<tizen:content-security-policy>(.+)<\/tizen:content-security-policy>/)[1]}})
        return r.fulfill({path:file})
      }
      if(u.host==='feed.invalid')return r.fulfill({body:u.pathname==='/list'?list:zlib.gzipSync(xml(1)),headers:{'Access-Control-Allow-Origin':'*'}})
      return r.abort()
    })
    await page.addInitScript(()=>{
      // Simulate a broken native 32-bit multiplication for Kotlin's hash salt.
      const imul=Math.imul
      Math.imul=function(a,b){return b===-1640531527 ? (a*b)|0 : imul(a,b)}
      window.FontFace=undefined
      window.TextDecoder=undefined
      Object.defineProperty(document,'fonts',{value:undefined})
      delete Object.assign;delete Array.from;delete String.prototype.startsWith;delete String.prototype.includes
      const delay=window.setTimeout
      window.setTimeout=function(f,ms,...a){return delay(f,ms===20000?1:ms,...a)}
    })
    async function until(fn,label) {
      for(let i=0;i<100;i++){
        if(await page.evaluate(fn))return
        await page.waitForTimeout(80)
      }
      assert.fail(label+JSON.stringify(await page.evaluate(()=>[window.TV&&TV.status,window.TV&&TV.guideStatus,window.calls])).slice(0,600)+JSON.stringify(errors.slice(0,3))+JSON.stringify(requests.slice(-5)))
    }
    // The local widget permits both HTTP and HTTPS sources. Use an intercepted
    // HTTP origin so Chrome does not block the bundled HTTP guide before routing.
    await page.goto('http://test.invalid/index.html')
    await until(()=>window.TV&&TV.status&&TV.status.screen==='ChoiceBox','first run')
    await until(()=>document.getElementById('splash').className==='done'&&
      TV.ctx.getImageData(500,500,1,1).data[3]>0,'provider menu pixels')
    assert(await page.evaluate(()=>document.getElementById('logo').naturalWidth===1000&&
      document.getElementById('title').naturalWidth===900))
    assert(await page.evaluate(()=>keys.includes('ColorF0Red')&&keys.includes('MediaRewind')&&!keys.includes('VolumeUp')))
    await page.keyboard.press('Enter');await page.keyboard.press('Enter')
    await until(()=>TV.status.screen==='Setup','setup')
    await page.evaluate(()=>document.dispatchEvent(new KeyboardEvent('keydown',{keyCode:10009})))
    await until(()=>TV.status.screen!=='Setup','back')
    assert(await page.evaluate(()=>Array.from(document.querySelectorAll('style')).some(s=>s.textContent.includes('@font-face'))))
    assert.equal(await page.evaluate(()=>TV.decodePlaylist(new Uint8Array([0xd2,0xc2]))),'ТВ')
    assert.equal(await page.evaluate(()=>new Promise(resolve=>{const stop=TV.fetchRows('https://feed.invalid/list',false,()=>resolve('unexpected'),resolve);stop()})),'cancel')
    // The test transport rejects the public list and every real stream.
    // Select iLook via the actual form and require the complete offline list.
    const runtime=read('runtime/enigma.js')
    assert.doesNotMatch(runtime,/hashShift_1=Ue\(/)
    assert.equal(runtime.split('hashShift_1=(1+Math.clz32(').length-1,2)
    const bundled=read('edem0.txt').match(/^#EXTINF:/gm).length
    assert(bundled>=3200)
    await page.evaluate(()=>localStorage.clear())
    await page.reload()
    await until(()=>window.TV&&TV.status&&TV.status.screen==='ChoiceBox','provider menu')
    for(let i=0;i<4;i++)await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await until(()=>TV.status.screen==='Setup','iLook form')
    await page.keyboard.press('Enter')
    assert.equal(await page.locator('#entry').getAttribute('type'),'password')
    await page.locator('#entry').fill('00000000000001')
    await page.locator('#dialog button').first().click()
    for(let i=0;i<3;i++)await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await page.waitForFunction(count=>window.TV&&TV.status&&TV.status.channels===count,bundled,{timeout:15000})
    assert(requests.includes('https://cdn.epg.one/edem_epg_ico3.m3u8'))
    assert(requests.includes('http://test.invalid/edem0.txt'))
    assert(await page.evaluate(()=>TV.sourceId()==='edem'&&TV.profileField('edem','edemKey')==='00000000000001'))
    await page.reload()
    await page.waitForFunction(count=>window.TV&&TV.status&&TV.status.channels===count,bundled,{timeout:15000})
    assert(await page.evaluate(()=>TV.sourceId()==='edem'&&TV.profileField('edem','edemKey')==='00000000000001'))
    await page.evaluate(()=>{localStorage.e2tv=JSON.stringify({provider:'M3U',playlist:'https://feed.invalid/list',group:'Тест'})})
    await page.reload()
    await until(()=>window.TV&&TV.status&&TV.status.channels===1&&calls.includes('play'),'playlist')
    await until(()=>TV.status.events>0,'guide')
    assert(await page.evaluate(()=>calls.includes('https://video.invalid/live')))
    await page.keyboard.press('Enter')
    await until(()=>TV.status.screen==='ChannelSelection','channels')
    await page.evaluate(()=>document.dispatchEvent(new KeyboardEvent('keydown',{keyCode:403})))
    await until(()=>TV.status.screen==='EPGSelection','red')
    await page.keyboard.press('Enter')
    await until(()=>TV.status.archive&&calls.filter(s=>s==='play').length>1,'archive')
    assert(await page.evaluate(()=>calls.some(s=>typeof s==='string'&&s.startsWith('https://video.invalid/live?'))))
    await page.evaluate(()=>TV.editClock())
    assert(await page.evaluate(()=>document.body.classList.contains('clockEdit')))
    await page.evaluate(()=>document.dispatchEvent(new KeyboardEvent('keydown',{keyCode:10009})))
    assert(!(await page.evaluate(()=>document.body.classList.contains('clockEdit'))))
    await page.evaluate(()=>TV.exit())
    assert(await page.evaluate(()=>calls.includes('exit')))
    assert.deepEqual(errors,[])
  } finally {await browser.close()}
})
