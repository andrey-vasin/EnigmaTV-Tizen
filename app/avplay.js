/* Keep Enigma's controller and archive timeline. Convert seconds and normalized
 * rectangles only at the AVPlay boundary. AVPlay is a single global player. */
(function (T) {
  'use strict';
  T.createVideo = function () {
    var surface = document.getElementById('video');
    var player = window.webapis && window.webapis.avplay;
    var state = 'NONE', sequence = 0, url = '', time = 0, pendingSeek = null;
    var rect = [0, 0, 1920, 1080], method = 'PLAYER_DISPLAY_MODE_LETTER_BOX';
    var video = { style: surface.style, volume: 1 };
    var idleTimer = null;
    function cancelIdle() {
      if (idleTimer !== null) clearTimeout(idleTimer);
      idleTimer = null;
    }
    // Called only for a new live selection. Automatic retries, seeks and
    // archive playback keep the normal timeout. Never interrupt buffering.
    video.retryIdle = function () {
      cancelIdle();
      if (!player || !url || video.error || state !== 'PREPARING') return;
      var id = sequence;
      idleTimer = setTimeout(function () {
        idleTimer = null;
        if (sequence !== id || video.paused || video.error || video.readyState || state !== 'PREPARING' || document.hidden) return;
        try { if (player.getState() !== 'IDLE') return; } catch (_) { return; }
        video.src = url;
        video.play();
      }, 5000);
    };

    function reset() {
      time = 0;
      pendingSeek = null;
      video.readyState = 0;
      video.videoWidth = video.videoHeight = video.duration = 0;
      video.paused = true;
      video.error = null;
      video.seekable = { length: 0 };
      video.audioTracks = [];
      video.textTracks = [];
    }
    function close() {
      cancelIdle();
      ++sequence;
      if (state !== 'NONE' && player) {
        try { player.stop(); } catch (_) {}
        try { player.close(); } catch (_) {}
      }
      state = 'NONE';
      url = '';
      reset();
    }
    function onError(id) {
      if (id !== sequence || video.error) return;
      cancelIdle();
      video.error = true;
      video.readyState = 0;
      if (video.onerror) video.onerror();
    }
    function display() {
      if (!player || state === 'NONE' || state === 'PREPARING') return;
      try { player.setDisplayRect(rect[0], rect[1], rect[2], rect[3]); } catch (_) {}
      try { player.setDisplayMethod(method); } catch (_) {}
    }
    video.position = function (x, y, w, h, fit) {
      var next = [Math.round(x * 1920), Math.round(y * 1080),
        Math.max(1, Math.round(w * 1920)), Math.max(1, Math.round(h * 1080))];
      var type = fit === 'fill' ? 'PLAYER_DISPLAY_MODE_FULL_SCREEN' :
        fit === 'cover' ? 'PLAYER_DISPLAY_MODE_CROPPED_FULL' : 'PLAYER_DISPLAY_MODE_LETTER_BOX';
      if (method === type && String(rect) === String(next)) return;
      rect = next;
      method = type;
      display();
    };
    function extra(track) {
      try { return JSON.parse(track.extra_info || '{}') || {}; } catch (_) { return {}; }
    }
    function makeTrack(record, selected) {
      var audio = record.type === 'AUDIO', info = extra(record);
      var track = { language: info.track_lang || info.language || '', label: info.fourCC || '' };
      Object.defineProperty(track, audio ? 'enabled' : 'mode', {
        get: function () { return audio ? selected : selected ? 'showing' : 'disabled'; },
        set: function (value) {
          var enable = audio ? !!value : value === 'showing';
          if (enable === selected) return;
          // The controller deselects tracks in index order. Only mute text if
          // this is the last selected track, never after selecting a new one.
          if (!enable) {
            selected = false;
            if (!audio && !video.textTracks.some(function (t) { return t.mode === 'showing'; })) {
              try { player.setSilentSubtitle(true); } catch (_) {}
            }
            return;
          }
          try {
            player.setSelectTrack(record.type, record.index);
            if (!audio) player.setSilentSubtitle(false);
            selected = true;
          } catch (_) {}
        }
      });
      return track;
    }
    function metadata() {
      var active = {}, all = [];
      try { video.duration = Math.max(0, player.getDuration() / 1000); } catch (_) {}
      video.seekable.length = video.duration > 0 ? 1 : 0;
      try {
        player.getCurrentStreamInfo().forEach(function (item) {
          var info = extra(item);
          active[item.type] = item.index;
          if (item.type === 'VIDEO') {
            video.videoWidth = Number(info.Width || info.width) || 0;
            video.videoHeight = Number(info.Height || info.height) || 0;
            T.videoCodec = info.fourCC || null;
            T.fps = parseFloat(info.frame_rate || info.FrameRate) || 0;
          }
          if (item.type === 'AUDIO') {
            T.audioCodec = info.fourCC || null;
            T.channelCount = Number(info.channels) || 0;
          }
        });
      } catch (_) {}
      try { all = player.getTotalTrackInfo(); } catch (_) {}
      video.audioTracks = [];
      video.textTracks = [];
      all.forEach(function (item) {
        if (item.type === 'AUDIO' || item.type === 'TEXT') {
          var dest = item.type === 'AUDIO' ? video.audioTracks : video.textTracks;
          dest.push(makeTrack(item, active[item.type] === item.index));
        }
      });
      if (video.onloadedmetadata) video.onloadedmetadata();
    }
    function seek(seconds) {
      if (!isFinite(seconds)) return;
      var ms = Math.max(0, Math.round(seconds * 1000));
      if (state !== 'PLAYING' && state !== 'PAUSED') { pendingSeek = ms; return; }
      try { player.seekTo(ms); time = ms / 1000; } catch (_) {}
    }
    function run(id) {
      if (sequence !== id || video.paused || video.error) return;
      cancelIdle();
      try {
        player.play();
        state = 'PLAYING';
        video.readyState = 4;
        metadata();
        if (pendingSeek !== null) { seek(pendingSeek / 1000); pendingSeek = null; }
        if (video.onplaying) video.onplaying();
      } catch (_) { onError(id); }
    }
    function listener(id) {
      return {
        onbufferingstart: function () { if (id === sequence) video.readyState = 1; },
        onbufferingprogress: function () {},
        onbufferingcomplete: function () {
          if (id === sequence && state === 'PLAYING') video.readyState = 4;
        },
        oncurrentplaytime: function (ms) {
          if (id !== sequence || video.error) return;
          time = ms / 1000;
          if (state === 'PLAYING') video.readyState = 4;
        },
        onstreamcompleted: function () {
          if (id === sequence && video.onended) video.onended();
        },
        onerror: function () { onError(id); },
        onevent: function () {},
        onsubtitlechange: function () {},
        ondrmevent: function () {}
      };
    }
    video.play = function () {
      var id = sequence;
      if (!url || video.error) return;
      video.paused = false;
      if (state === 'PREPARING' || state === 'PLAYING') return;
      if (state === 'PAUSED' || state === 'READY') return run(id);
      try {
        player.open(url);
        state = 'IDLE';
        player.setListener(listener(id));
        display();
        state = 'PREPARING';
        player.prepareAsync(function () {
          if (id !== sequence || video.error) return;
          state = 'READY';
          run(id);
        }, function () { onError(id); });
      } catch (_) { onError(id); }
    };
    video.pause = function () {
      cancelIdle();
      video.paused = true;
      if (state === 'PLAYING') {
        try { player.pause(); state = 'PAUSED'; } catch (_) { video.error = true; }
      }
    };
    video.removeAttribute = function (name) { if (name === 'src') close(); };
    video.load = function () {};
    Object.defineProperty(video, 'src', {
      get: function () { return url; },
      set: function (value) { close(); url = value; }
    });
    Object.defineProperty(video, 'currentTime', { get: function () { return time; }, set: seek });
    window.addEventListener('pagehide', close);
    reset();
    return video;
  };
})(TV);
