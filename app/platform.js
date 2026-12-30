/* 2015 TVs support individual key registration, not registerKeyBatch. */
(function (T) {
  'use strict';
  T.exit = function () {
    if (window.tizen && tizen.application) tizen.application.getCurrentApplication().exit();
    else window.close();
  };
  window.addEventListener('load', function () {
    if (!window.tizen || !tizen.tvinputdevice) return;
    var keys = ('0 1 2 3 4 5 6 7 8 9 ColorF0Red ColorF1Green ColorF2Yellow ColorF3Blue ' +
      'ChannelUp ChannelDown Info Guide MediaPlay MediaPause MediaPlayPause MediaStop ' +
      'MediaRewind MediaFastForward MediaTrackPrevious MediaTrackNext').split(' ');
    keys.forEach(function (name) {
      try { tizen.tvinputdevice.registerKey(name); } catch (_) { /* Optional key */ }
    });
  });
  // An ordinary browser cannot install a Stalker MAC cookie for another origin.
  T.portalPlaylist = T.portalResolve = function () {
    var task = Promise.reject(Error('Портал Stalker недоступен на Tizen'));
    task.cancel = function () {};
    return task;
  };
  T.decodePlaylist = function (bytes) {
    if (typeof TextDecoder === 'function') {
      try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch (_) {}
      try { return new TextDecoder('windows-1251').decode(bytes); } catch (_) {}
    }
    // fflate uses its own decoder if the web engine has no Encoding API.
    var first = bytes[0] === 239 && bytes[1] === 187 && bytes[2] === 191 ? 3 : 0;
    var utf = bytes.subarray(first);
    try {
      var text = fflate.strFromU8(utf), check = fflate.strToU8(text), i;
      for (i = 0; i < utf.length && check[i] === utf[i]; i++) {}
      if (i === utf.length && i === check.length) return text;
    } catch (_) {}
    var cp = 'ЂЃ‚ѓ„…†‡€‰Љ‹ЊЌЋЏђ‘’“”•–—�™љ›њќћџ\u00a0ЎўЈ¤Ґ¦§Ё©Є«¬\u00ad®Ї°±Ііґµ¶·ё№є»јЅѕї';
    var output = [];
    for (var n = 0; n < bytes.length; n += 8192) {
      var part = '';
      for (var j = n; j < bytes.length && j < n + 8192; j++) {
        var b = bytes[j];
        part += b < 128 ? String.fromCharCode(b) : b < 192 ? cp.charAt(b - 128) : String.fromCharCode(1040 + b - 192);
      }
      output.push(part);
    }
    return output.join('');
  };
})(TV);
