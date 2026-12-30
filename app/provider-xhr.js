/* Browser transport for Enigma TV. Never send provider credentials to a relay. */
(function (T) {
  'use strict';
  // Mirror the original request contract. A web app cannot override the browser UA.
  T.fetchRows = function (url, guide, emit, done, reserve, agent) {
    var request, worker, finished = false, watchdog, limit = (guide ? 96 : 32) * 1024 * 1024;
    function finish(err) {
      if (finished) return;
      finished = true;
      clearTimeout(watchdog);
      if (worker) worker.terminate();
      if (request && request.readyState !== 4) try { request.abort(); } catch (_) {}
      if (guide && !reserve && T.guideStatus && err) {
        T.guideStatus.failure = err === 'cancel' || err === 'timeout' ? err : 'other';
        T.guideStatus.code = /^HTTP /.test(err) ? +err.slice(5) : 0;
      }
      done(err);
    }
    function stop() { finish('cancel'); }
    function timeout() { finish('timeout'); }
    function arm() {
      clearTimeout(watchdog);
      watchdog = setTimeout(timeout, guide ? 120000 : 45000);
    }
    function receive(event) {
      if (finished) return;
      var data = event.data;
      if (data.error || data.done) return finish(data.error);
      arm();
      try { emit(data.rows); } catch (_) { finish('data'); }
    }
    function loaded() {
      if (finished) return;
      if (request.status < 200 || request.status >= 300) return finish('HTTP ' + request.status);
      var buffer = request.response;
      if (!buffer || !buffer.byteLength) return finish('data');
      if (buffer.byteLength > limit) return finish('size');
      try {
        if (guide) {
          worker = new Worker('epg-worker.js');
          worker.onmessage = receive;
          worker.onerror = function () { finish('decode'); };
          arm();
          worker.postMessage({ data: buffer, reserve: !!reserve }, [buffer]);
          return;
        }
        var bytes = new Uint8Array(buffer);
        for (var i = 0; i < bytes.length && !finished; i += 12288) {
          emit([btoa(String.fromCharCode.apply(null, bytes.subarray(i, i + 12288)))]);
        }
      } catch (_) { return finish('data'); }
      finish();
    }
    try {
      if (!/^https?:\/\/[^/?#\\\s]+/i.test(url)) throw Error('source');
      request = new XMLHttpRequest();
      request.open('GET', url, true);
      request.responseType = 'arraybuffer';
      request.onprogress = function (event) {
        if (finished) return;
        if (event.loaded > limit || event.total > limit) return finish('size');
        arm();
      };
      request.onload = loaded;
      request.onerror = function () { finish('network'); };
      request.onabort = stop;
      request.ontimeout = timeout;
      arm();
      request.send();
    } catch (_) { setTimeout(function () { finish('network'); }, 0); }
    return stop;
  };
})(TV);
