// Use the original local font on TVs without the Font Loading API.
function loadTVFont(id,path){
 var src='url("'+path+'")'
 if(typeof FontFace==='function'&&document.fonts&&document.fonts.add){
  var face=new FontFace(id,src)
  document.fonts.add(face)
  return face.load()
 }
 var css=document.createElement('style')
 css.textContent='@font-face{font-family:'+id+';src:'+src+'}'
 document.head.appendChild(css)
 return new Promise(function(resolve){
  var probe=document.createElement('span')
  probe.style.cssText='position:absolute;visibility:hidden;white-space:nowrap;font:40px monospace'
  probe.textContent='WWWiii 012345 Тест'
  document.body.appendChild(probe)
  var old=probe.offsetWidth,tries=0
  probe.style.fontFamily=id+',monospace'
  function ready(){
   if(probe.offsetWidth===old&&++tries<40)return setTimeout(ready,50)
   document.body.removeChild(probe)
   resolve()
  }
  ready()
 })
}
