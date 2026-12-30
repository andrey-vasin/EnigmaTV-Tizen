/* Fail fast if an upstream integration point moves. No edits to the webOS repo. */
'use strict'
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const babel=require('@babel/standalone'),acorn=require('acorn')
const files=JSON.parse(fs.readFileSync(0,'utf8'))
function patch(name,pattern,value) {
  const next=files[name].replace(pattern,value)
  assert.notEqual(next,files[name],name+': missing '+pattern)
  files[name]=next
}
const bundle=path.dirname(require.resolve('core-js-bundle'))
files['runtime/es5.js']=fs.readFileSync(path.join(bundle,'minified.js'),'utf8').replace(/\/\/# sourceMappingURL=.*/,'')
files['runtime/LICENSE.core-js']=fs.readFileSync(path.join(bundle,'LICENSE'),'utf8')
files['runtime/LICENSE.babel']=fs.readFileSync(path.join(path.dirname(require.resolve('@babel/standalone')),'LICENSE'),'utf8')

patch('index.html',/<meta http-equiv="Content-Security-Policy"[^>]+>/,
  '<script type="text/javascript" src="$WEBAPIS/webapis/webapis.js"></script>')
patch('index.html',/<video [^>]+><\/video>/,'<object id="video" type="application/avplayer"></object>')
patch('index.html','<script src="runtime/catalog.js">',
  '<script src="runtime/es5.js"></script>\n<script src="font.js"></script>\n<script src="runtime/catalog.js">')
patch('index.html','<script src="webos.js"></script>',
  '<script src="controller.js"></script>\n<script src="platform.js"></script>')
patch('index.html','<script src="player.js">','<script src="avplay.js"></script>\n<script src="player.js">')
patch('index.html','<script src="data.js">','<script src="provider-xhr.js"></script>\n<script src="data.js">')
patch('index.html','<script src="portal.js"></script>','')
patch('style.css',/video,#black/,'#video,#black')
patch('style.css',/video\{background:#000;object-fit:contain\}/,'#video{background:transparent;pointer-events:none}')
patch('style.css','overflow:hidden;background:#000;','overflow:hidden;background:transparent;')
patch('style.css','transform:translate(-50%,-50%)','-webkit-transform:translate(-50%,-50%);transform:translate(-50%,-50%)')
files['style.css']+='\n[hidden]{display:none!important}\n'

patch('webos.js','const alias={8:461', 'const alias={10009:461,458:85,8:461')
patch('webos.js','if(e.keyCode===461||e.keyCode===27)', 'if(e.keyCode===10009||e.keyCode===461||e.keyCode===27||e.keyCode===65385)')
patch('webos.js','if(!dialog.hidden){if(e.keyCode===10009',
  'if(!dialog.hidden){if(e.keyCode===65376){e.preventDefault();dialog.onsubmit(e);return}if(e.keyCode===10009')
patch('webos.js','{passive:false}','false')
// A startup exception used to leave a transparent canvas after ten seconds.
patch('webos.js','setTimeout(T.hideSplash,10000)',
  'setTimeout(function(){if(T.status&&(T.status.screen||T.status.channels))T.hideSplash()},10000)')
files['controller.js']=files['webos.js']
delete files['webos.js']
patch('clock.js','k===461||k===27','k===10009||k===461||k===27')
patch('clock.js','root.style.transform=', 'root.style.webkitTransform=root.style.transform=')
patch('clock.css','transform-origin:0 0','-webkit-transform-origin:0 0;transform-origin:0 0')
patch('clock.css','transform:translateX(-50%)','-webkit-transform:translateX(-50%);transform:translateX(-50%)')

patch('player.js',"T.video=document.getElementById('video')",'T.video=T.createVideo()')
patch('player.js','T.trouble(null);tune()','T.trouble(null);tune();if(live&&!portal)v.retryIdle()')
patch('player.js',":'contain'\n}",":'contain'\n v.position(x,y,w,h,s.objectFit)\n}")
patch('graphics.js',/const font=new FontFace[\s\S]+?font\.load\(\)\.then/,'loadTVFont(id,path).then')
patch('graphics.js','img.onerror=function(){img.failed=true}',
  'img.onerror=function(){const mirror=!skin&&T.publicMirror(url);'+
  'if(mirror){img.onerror=function(){img.failed=true};img.src=mirror}else img.failed=true}')
patch('data.js',/function fetchRows[\s\S]+?(?=function decode)/,
  'function fetchRows(url,guide,emit,done,reserve,agent){\n'+
  ' const stop=T.fetchRows(url,guide,emit,err=>{active=active.filter(x=>x!==stop);done(err)},reserve,agent||networkUA)\n'+
  ' active.push(stop);return stop\n}\n')
patch('data.js',/try\{return new TextDecoder[\s\S]+?(?=\n\})/,'return T.decodePlaylist(bytes)')
patch('compress.js',"importScripts(","importScripts('runtime/es5.js',")
patch('epg-worker.js',"importScripts(","importScripts('runtime/es5.js',")
let flags=0
// Samsung 2015 WebKit corrupts Kotlin map probes with native imul after warm-up.
// Keep multiplication exact modulo 2^32 inside the Kotlin runtime only.
patch('runtime/enigma.js','I_=Math.imul,',
  'I_=function(a,b){var al=a&65535,bl=b&65535;return (al*bl+(((a>>>16)*bl+al*(b>>>16))<<16))|0},')
// On the JU6510, the nested helper can return shift 33 for a 16-slot map
// after warming up on EXTINF attributes. Use the actual size at both sites.
patch('runtime/enigma.js','this.hashShift_1=Ue(0,We(this))',
  'this.hashShift_1=(1+Math.clz32(n.length))')
patch('runtime/enigma.js','t.hashShift_1=Ue(0,_)',
  't.hashShift_1=(1+Math.clz32(_))')
patch('runtime/enigma.js',/"gu(i?)"/g,(_,i)=>{flags++;return '"g'+i+'"'})
assert.equal(flags,5,'unexpected Kotlin regex flags')
for(const name of Object.keys(files)) {
  if(!name.endsWith('.js'))continue
  if(!name.startsWith('runtime/')){
    files[name]=babel.transform(files[name],{sourceType:'script',compact:true,comments:false,
      presets:[['env',{modules:false,targets:{ie:'11'},useBuiltIns:false}]]}).code
  }
  acorn.parse(files[name],{ecmaVersion:5})
  assert.doesNotMatch(files[name],/luna:\/\/|PalmServiceBridge|WebOSServiceBridge/)
}
for(const match of files['index.html'].matchAll(/<script [^>]*src="([^"]+)"/g)){
  if(match[1].startsWith('$WEBAPIS/'))continue
  assert(files[match[1]],match[1])
}
console.error('ES5 parsing OK for '+Object.keys(files).filter(name=>name.endsWith('.js')).length+' scripts')
process.stdout.write(JSON.stringify(files))
