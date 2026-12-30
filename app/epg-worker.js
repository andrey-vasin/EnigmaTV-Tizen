/* XMLTV on a worker. Keep the compressed response and at most one unfinished record. */
'use strict';
importScripts('runtime/fflate.js');

function stamp(value) {
  var a = /^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)?\s*(?:([+-])(\d\d):?(\d\d))?/.exec(value);
  if (!a) return 0;
  return Date.UTC(+a[1], a[2] - 1, +a[3], +a[4], +a[5], +(a[6] || 0)) / 1000 -
    (a[7] === '-' ? -1 : 1) * ((+a[8] || 0) * 3600 + (+a[9] || 0) * 60);
}
function xml(value) {
  var entities = { amp: '&', lt: '<', gt: '>', apos: "'", quot: '"' };
  return value.trim().replace(/<!\[CDATA\[([\s\S]*?)\]\]>|&(amp|lt|gt|apos|quot|#\d+|#x[\da-fA-F]+);/g, function (match, raw, key) {
    if (raw !== undefined) return raw;
    if (key.charAt(0) !== '#') return entities[key];
    var n = key.charAt(1) === 'x' ? parseInt(key.slice(2), 16) : +key.slice(1);
    if (n > 0x10ffff) return match;
    if (n <= 65535) return String.fromCharCode(n);
    n -= 65536;
    return String.fromCharCode(0xd800 + (n >> 10), 0xdc00 + (n & 1023));
  });
}
function attribute(head, key) {
  var pair = new RegExp('\\s' + key + '\\s*=\\s*(["\\x27])([^"\\x27]*)\\1').exec(head);
  return pair ? xml(pair[2]) : '';
}
function field(record, name, limit) {
  var i = record.indexOf('<' + name);
  if (i < 0) return '';
  var begin = record.indexOf('>', i), end = record.indexOf('</' + name + '>', begin);
  return begin < 0 || end <= begin ? '' : xml(record.slice(begin + 1, end)).slice(0, limit);
}
function readGuide(data, reserve) {
  var now = Date.now() / 1000, first = reserve ? now : now - 5 * 86400;
  var last = now + (reserve ? 1 : 3) * 86400, batch = [], pending = '', total = 0, closed = false;
  function flush() {
    if (batch.length) self.postMessage({ rows: batch });
    batch = [];
  }
  function record(tag, head, body) {
    var id, label;
    if (tag === 'channel') {
      id = attribute(head, 'id');
      var names = /<display-name(?:\s[^>]*)?>([\s\S]*?)<\/display-name>/g;
      while (id && (label = names.exec(body))) batch.push([id, xml(label[1]).slice(0, 512)]);
    } else {
      var stop = stamp(attribute(head, 'stop'));
      if (stop <= first) return;
      var start = stamp(attribute(head, 'start'));
      if (!start || start >= last || start >= stop) return;
      id = attribute(head, 'channel');
      var title = field(body, 'title', 720);
      if (id && title) batch.push([id, start, stop, title, field(body, 'desc', 600)]);
    }
    if (batch.length >= 192) flush();
  }
  function parse(chunk) {
    pending += chunk;
    var tags = /<(channel|programme)(?=\s|>)[^>]*>|<\/tv\s*>/g, cursor = 0, match;
    while ((match = tags.exec(pending))) {
      if (!match[1]) { closed = true; pending = ''; return; }
      if (/\/>$/.test(match[0])) { cursor = tags.lastIndex; continue; }
      var tail = '</' + match[1] + '>', end = pending.indexOf(tail, tags.lastIndex);
      if (end < 0) { cursor = match.index; break; }
      record(match[1], match[0], pending.slice(tags.lastIndex, end));
      tags.lastIndex = cursor = end + tail.length;
    }
    pending = pending.slice(cursor);
    if (pending.length > 1024 * 1024) throw Error('XMLTV');
  }
  var decoder = new fflate.DecodeUTF8(parse);
  function decode(bytes, final) {
    total += bytes.length;
    if (total > 768 * 1024 * 1024) throw Error('size');
    decoder.push(bytes, final);
  }
  var source = new Uint8Array(data);
  var gzip = source[0] === 31 && source[1] === 139 ? new fflate.Gunzip(decode) : null;
  var chunk = gzip ? 4096 : 65536;
  for (var i = 0; i < source.length; i += chunk) {
    var part = source.subarray(i, i + chunk), final = i + chunk >= source.length;
    if (gzip) gzip.push(part, final);
    else decode(part, final);
  }
  if (!closed) throw Error('XMLTV');
  flush();
}
self.onmessage = function (event) {
  try {
    readGuide(event.data.data, event.data.reserve);
    self.postMessage({ done: true });
  } catch (e) {
    self.postMessage({ error: e.message === 'size' || e.message === 'XMLTV' ? e.message : 'decode' });
  }
};
