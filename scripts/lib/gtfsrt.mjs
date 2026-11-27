/**
 * Tiny GTFS-Realtime *alerts* decoder (protocol buffers, no dependencies).
 * Only the fields the dashboard needs are decoded; everything else is skipped.
 * Schema: https://gtfs.org/documentation/realtime/proto/
 */

class Reader {
  constructor(bytes) { this.b = bytes; this.p = 0; }
  get done() { return this.p >= this.b.length; }
  varint() {
    let result = 0n; let shift = 0n;
    for (;;) {
      if (this.p >= this.b.length) throw new Error('Truncated protobuf');
      const byte = this.b[this.p++];
      result |= BigInt(byte & 0x7f) << shift;
      if (!(byte & 0x80)) break;
      shift += 7n;
    }
    return Number(result);
  }
  /** Calls visit(fieldNumber, wireType, value) for every field in the message. */
  each(visit) {
    while (!this.done) {
      const key = this.varint();
      const field = key >>> 3; const wire = key & 7;
      if (wire === 0) visit(field, wire, this.varint());
      else if (wire === 2) { const len = this.varint(); visit(field, wire, this.b.subarray(this.p, this.p + len)); this.p += len; }
      else if (wire === 1) { this.p += 8; }
      else if (wire === 5) { this.p += 4; }
      else throw new Error(`Unsupported protobuf wire type ${wire}`);
    }
  }
}

const utf8 = new TextDecoder();
const str = (bytes) => utf8.decode(bytes);

function translated(bytes) {
  const out = [];
  new Reader(bytes).each((f, w, v) => {
    if (f !== 1 || w !== 2) return;
    const t = { text: '', language: '' };
    new Reader(v).each((ff, ww, vv) => {
      if (ff === 1 && ww === 2) t.text = str(vv);
      if (ff === 2 && ww === 2) t.language = str(vv);
    });
    out.push(t);
  });
  const en = out.find((t) => !t.language || t.language.toLowerCase().startsWith('en')) || out[0];
  return en ? en.text.trim() : '';
}

const CAUSES = { 1: 'UNKNOWN_CAUSE', 2: 'OTHER_CAUSE', 3: 'TECHNICAL_PROBLEM', 4: 'STRIKE', 5: 'DEMONSTRATION', 6: 'ACCIDENT', 7: 'HOLIDAY', 8: 'WEATHER', 9: 'MAINTENANCE', 10: 'CONSTRUCTION', 11: 'POLICE_ACTIVITY', 12: 'MEDICAL_EMERGENCY' };
const EFFECTS = { 1: 'NO_SERVICE', 2: 'REDUCED_SERVICE', 3: 'SIGNIFICANT_DELAYS', 4: 'DETOUR', 5: 'ADDITIONAL_SERVICE', 6: 'MODIFIED_SERVICE', 7: 'OTHER_EFFECT', 8: 'UNKNOWN_EFFECT', 9: 'STOP_MOVED', 10: 'NO_EFFECT', 11: 'ACCESSIBILITY_ISSUE' };

function alert(bytes) {
  const a = { periods: [], routes: [], stops: [], cause: '', effect: '', url: '', header: '', description: '' };
  new Reader(bytes).each((f, w, v) => {
    if (f === 1 && w === 2) {
      const period = { start: null, end: null };
      new Reader(v).each((ff, ww, vv) => { if (ff === 1) period.start = vv; if (ff === 2) period.end = vv; });
      a.periods.push(period);
    } else if (f === 5 && w === 2) {
      new Reader(v).each((ff, ww, vv) => {
        if (ff === 2 && ww === 2) a.routes.push(str(vv));
        if (ff === 5 && ww === 2) a.stops.push(str(vv));
      });
    } else if (f === 6 && w === 0) a.cause = CAUSES[v] || '';
    else if (f === 7 && w === 0) a.effect = EFFECTS[v] || '';
    else if (f === 8 && w === 2) a.url = translated(v);
    else if (f === 10 && w === 2) a.header = translated(v);
    else if (f === 11 && w === 2) a.description = translated(v);
  });
  a.routes = [...new Set(a.routes)];
  a.stops = [...new Set(a.stops)];
  return a;
}

/** @param {Uint8Array} bytes  @returns {{timestamp:number|null, alerts:object[]}} */
export function decodeAlerts(bytes) {
  const feed = { timestamp: null, alerts: [] };
  new Reader(bytes).each((f, w, v) => {
    if (f === 1 && w === 2) {
      new Reader(v).each((ff, ww, vv) => { if (ff === 3 && ww === 0) feed.timestamp = vv; });
    } else if (f === 2 && w === 2) {
      let id = ''; let body = null;
      new Reader(v).each((ff, ww, vv) => {
        if (ff === 1 && ww === 2) id = str(vv);
        if (ff === 5 && ww === 2) body = vv;
      });
      if (body) feed.alerts.push({ id, ...alert(body) });
    }
  });
  return feed;
}
