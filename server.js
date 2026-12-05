// tools/mesh-sim/server.js
// WorkBand Extended-Range Mesh Simulator
// Self-contained: single-file, all UI embedded in memory, no external file reads.
// Build exe: npx @yao-pkg/pkg tools/mesh-sim/server.js --targets node20-win-x64 --output tools/mesh-sim/dist/extended-range.exe
'use strict';
const http = require('http');
const { exec } = require('child_process');
const PORT = 3456;

// ─── Open browser helper ────────────────────────────────────────────────────
function openBrowser() {
  const url = 'http://localhost:' + PORT;
  if (process.platform === 'win32') exec('start "" "' + url + '"');
  else if (process.platform === 'darwin') exec('open "' + url + '"');
  else exec('xdg-open "' + url + '"');
}

// ─── Embedded UI (all in memory, pkg-safe) ──────────────────────────────────
const HTML = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>WorkBand Extended-Range Mesh Simulator</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
html,body{height:100%;background:#000000;color:#e2e8f0;font-family:'Consolas','Courier New',monospace;font-size:13px;overflow:hidden}
#app{display:flex;flex-direction:column;height:100vh}
#toolbar{display:flex;align-items:center;gap:6px;padding:6px 10px;background:#1e293b;border-bottom:1px solid #334155;flex-shrink:0;flex-wrap:wrap}
#toolbar button{padding:4px 10px;border:1px solid #475569;background:#0f172a;color:#e2e8f0;border-radius:4px;cursor:pointer;font-size:12px;white-space:nowrap}
#toolbar button:hover{background:#1e293b;border-color:#94a3b8}
#toolbar button.active{background:#1d4ed8;border-color:#3b82f6;color:#fff}
#toolbar button.danger{background:#7f1d1d;border-color:#ef4444}
#toolbar button.danger.active{background:#ef4444}
.sep{width:1px;height:22px;background:#334155;margin:0 4px}
#main{display:flex;flex:1;overflow:hidden}
#canvas-wrap{flex:1;position:relative;overflow:hidden}
canvas{display:block;cursor:crosshair}
#sidebar{width:300px;background:#1e293b;border-left:1px solid #334155;overflow-y:auto;padding:10px;flex-shrink:0;font-size:12px}
#sidebar h3{font-size:13px;color:#94a3b8;margin-bottom:8px;padding-bottom:4px;border-bottom:1px solid #334155}
.prop-row{display:flex;align-items:center;justify-content:space-between;margin-bottom:6px}
.prop-label{color:#94a3b8;white-space:nowrap;margin-right:8px}
.prop-row select,.prop-row input{background:#0f172a;color:#e2e8f0;border:1px solid #475569;border-radius:3px;padding:2px 4px;font-size:12px;font-family:inherit}
.kill-row{display:flex;gap:5px;margin-bottom:8px}
.kill-btn{padding:3px 8px;border-radius:3px;cursor:pointer;font-size:11px;border:1px solid #475569;background:#0f172a;color:#94a3b8;transition:all .15s}
.kill-btn.off{background:#7f1d1d;border-color:#ef4444;color:#fca5a5}
.ptt-row{display:flex;gap:6px;margin-bottom:8px}
#ptt-hold{padding:6px 14px;background:#1e3a5f;border:2px solid #3b82f6;border-radius:4px;cursor:pointer;color:#93c5fd;font-size:12px;user-select:none}
#ptt-hold.active{background:#1d4ed8;border-color:#60a5fa;color:#fff;box-shadow:0 0 10px #3b82f666}
#latch-tx{padding:6px 14px;background:#0f172a;border:2px solid #475569;border-radius:4px;cursor:pointer;color:#94a3b8;font-size:12px}
#latch-tx.active{background:#7c2d12;border-color:#f97316;color:#fdba74}
.stat-grid{display:grid;grid-template-columns:1fr 1fr;gap:4px;font-size:11px;margin-top:6px}
.stat-cell{background:#0f172a;border:1px solid #334155;border-radius:3px;padding:3px 6px}
.stat-cell span{color:#94a3b8;font-size:10px;display:block}
.stat-cell b{color:#e2e8f0;font-size:13px}
.route-info{margin-top:6px;background:#0f172a;border:1px solid #334155;border-radius:3px;padding:5px 8px;font-size:11px}
.route-info span{color:#94a3b8}
.route-info b{color:#fbbf24}
#bottom{display:flex;flex-direction:column;flex-shrink:0;border-top:1px solid #334155;max-height:220px}
#node-list{overflow-x:auto;overflow-y:auto;max-height:160px}
table{width:100%;border-collapse:collapse;white-space:nowrap}
th{background:#1e293b;padding:3px 6px;text-align:left;color:#64748b;font-weight:normal;font-size:11px;position:sticky;top:0;z-index:1;border-bottom:1px solid #334155}
td{padding:3px 5px;border-bottom:1px solid #1e293b;vertical-align:middle}
tr:hover td{background:#1e293b}
tr.selected-row td{background:#172554}
td select{background:#0f172a;color:#e2e8f0;border:1px solid #334155;border-radius:2px;padding:1px 3px;font-size:11px;font-family:inherit}
.ns-btn{padding:2px 7px;border-radius:3px;cursor:pointer;font-size:11px;border:1px solid #475569;background:#0f172a;color:#94a3b8}
.ns-btn.off{background:#7f1d1d;border-color:#ef4444;color:#fca5a5}
.ns-btn.ptt-active{background:#1d4ed8;border-color:#3b82f6;color:#fff}
.ns-btn.latch-active{background:#7c2d12;border-color:#f97316;color:#fdba74}
.stat-td{font-size:10px;color:#64748b;min-width:120px}
.stat-td .s-tx{color:#06b6d4}.stat-td .s-rx{color:#22c55e}.stat-td .s-rel{color:#a855f7}.stat-td .s-drp{color:#ef4444}
#log-panel{background:#0a0f1a;border-top:1px solid #1e293b;padding:3px 8px;height:46px;overflow-y:auto;font-size:10px;color:#475569;flex-shrink:0}
#log-panel .l-tx{color:#06b6d4}#log-panel .l-rx{color:#22c55e}#log-panel .l-sys{color:#64748b}#log-panel .l-warn{color:#f59e0b}
.node-name-td{font-weight:bold;color:#e2e8f0;min-width:80px}
.plat-icon{margin-right:3px}
</style>
</head>
<body>
<div id="app">
  <div id="toolbar">
    <button id="btn-hybrid" title="Load 2 iPhones + 2 Android Relays + 2 distant iPhones + 1 GW">📡 Hybrid Scenario</button>
    <button id="btn-relay" title="A Relay with WAN bridges 12 of 14 offline PRO users, 1 and 2 hops away; a FREE phone takes the overflow">🟡 Relay Gateway</button>
    <button id="btn-tiers" title="FREE on a PRO channel (quota), PRO without WAN carried by a FREE node, remote HQ">🎟 Tier Scenario</button>
    <button id="btn-addi">+ iOS</button>
    <button id="btn-adda">+ Android</button>
    <button id="btn-fit">⊙ Fit</button>
    <button id="btn-reset-stats">↺ Stats</button>
    <div class="sep"></div>
    <span style="color:#64748b;font-size:11px">Chaos:</span>
    <button id="btn-kill-wan" class="danger" title="Toggle WAN/Internet on all nodes">🌐 WAN</button>
    <button id="btn-kill-mc"  class="danger" title="Toggle WiFi/MC on all iOS nodes">📶 WiFi</button>
    <button id="btn-kill-ble" class="danger" title="Toggle BLE on all nodes">🔵 BLE</button>
    <button id="btn-restore"  title="Restore all kill switches">✓ Restore</button>
    <div class="sep"></div>
    <span style="color:#64748b;font-size:11px">Quota clock:</span>
    <select id="quota-clock" title="How fast FREE quota minutes burn (1x = real time)" style="background:#0f172a;color:#e2e8f0;border:1px solid #475569;border-radius:3px;font-size:11px">
      <option value="1">1×</option><option value="60">60×</option><option value="200">200×</option>
    </select>
    <div class="sep"></div>
    <span id="sim-status" style="color:#64748b;font-size:11px">● SIM RUNNING</span>
  </div>
  <div id="main">
    <div id="canvas-wrap">
      <canvas id="canvas"></canvas>
    </div>
    <div id="sidebar">
      <h3>Selected Node</h3>
      <div id="sb-empty" style="color:#475569;font-size:11px">Click a node on the canvas to select it.</div>
      <div id="sb-props" style="display:none">
        <div class="prop-row">
          <span class="prop-label">Name</span>
          <span id="sb-name" style="color:#fbbf24;font-weight:bold"></span>
        </div>
        <div class="prop-row">
          <span class="prop-label">Platform</span>
          <span id="sb-plat"></span>
        </div>
        <div class="prop-row">
          <span class="prop-label">Mode</span>
          <select id="sb-mode"><option>Auto</option><option>GW</option><option>P2P</option><option>Pure Relay</option></select>
        </div>
        <div class="prop-row">
          <span class="prop-label">Channel</span>
          <select id="sb-ch"><option value="CH_1">CH_1</option><option value="CH_2">CH_2</option><option value="CH_3">CH_3</option><option value="CH_4">CH_4</option><option value="CH_5">CH_5</option><option value="CH_6">CH_6</option><option value="CH_7">CH_7</option><option value="CH_8">CH_8</option><option value="Alpha">Alpha (free)</option><option value="Bravo">Bravo (free)</option><option value="Ops">Ops (PIN)</option><option value="">— (none)</option></select>
        </div>
        <div class="prop-row">
          <span class="prop-label">Tier</span>
          <select id="sb-tier"><option value="PRO">PRO (T2)</option><option value="FREE">FREE (T1)</option><option value="RELAY">RELAY (T0)</option></select>
        </div>
        <div class="prop-row" id="sb-quota-row">
          <span class="prop-label">WAN quota (min)</span>
          <span><input id="sb-quota" type="number" min="0" max="30" step="0.5" style="width:62px"> <button class="kill-btn" id="sb-quota-reset" title="New UTC day: 30 min">↺30</button></span>
        </div>
        <div class="prop-row">
          <span class="prop-label">Channel PIN</span>
          <input id="sb-pin" type="text" maxlength="8" placeholder="(none)" style="width:80px">
        </div>
        <div class="prop-row" id="sb-locked-row">
          <span class="prop-label">🔒 Locked/BG</span>
          <button class="kill-btn" id="sb-locked">OFF</button>
        </div>
        <div class="prop-row" id="sb-suspend-row">
          <span class="prop-label">💤 iOS Suspended</span>
          <button class="kill-btn" id="sb-suspend" title="App frozen in background: neighbours queue BLE frames (cap 12/link)">OFF</button>
        </div>
        <h3 style="margin-top:8px">Kill Switches</h3>
        <div class="kill-row">
          <button class="kill-btn" id="sb-wan">🌐 WAN</button>
          <button class="kill-btn" id="sb-mc">📶 WiFi/MC</button>
          <button class="kill-btn" id="sb-ble">🔵 BLE</button>
        </div>
        <h3>Push-To-Talk</h3>
        <div class="ptt-row">
          <button id="ptt-hold">📻 Hold PTT</button>
          <button id="latch-tx">🔁 Latch TX</button>
        </div>
        <h3 style="margin-top:8px">Stats</h3>
        <div class="stat-grid">
          <div class="stat-cell"><span>TX</span><b id="sb-tx">0</b></div>
          <div class="stat-cell"><span>RX&#9834; Played</span><b id="sb-rx" style="color:#22c55e">0</b></div>
          <div class="stat-cell"><span>RX? Ignored</span><b id="sb-rxign" style="color:#fbbf24">0</b></div>
          <div class="stat-cell"><span>Echo Suppr</span><b id="sb-rxecho" style="color:#8b5cf6">0</b></div>
          <div class="stat-cell"><span>Relayed</span><b id="sb-rel">0</b></div>
          <div class="stat-cell"><span>Q Dropped</span><b id="sb-drp" style="color:#ef4444">0</b></div>
        </div>
        <div class="route-info">
          <span>GW hops: </span><b id="sb-hops">255</b><br>
          <span>Best parent: </span><b id="sb-parent">—</b><br>
          <span>Peers: </span><b id="sb-peers">0</b><br>
          <span>Auth: </span><b id="sb-auth" style="color:#a3e635">—</b>
        </div>
        <div class="route-info" id="sb-bridge">
          <span>Role: </span><b id="sb-role">—</b><br>
          <span>LiveKit: </span><b id="sb-lk">—</b><br>
          <span>WAN proxy: </span><b id="sb-proxy">—</b><br>
          <span>STATUS heard: </span><b id="sb-status">0</b><br>
          <span>RX via WAN: </span><b id="sb-rxwan">0</b> <span>| BLE held: </span><b id="sb-held">0</b>
        </div>
        <div style="margin-top:6px">
          <button id="sb-auth-req" style="width:100%;padding:3px;background:#1e3a5f;border:1px solid #3b82f6;color:#93c5fd;border-radius:3px;cursor:pointer;font-size:11px">&#128273; Auth via GW (0x03)</button>
        </div>
        <div style="margin-top:8px">
          <button id="sb-delete" style="width:100%;padding:4px;background:#7f1d1d;border:1px solid #ef4444;color:#fca5a5;border-radius:3px;cursor:pointer;font-size:11px">🗑 Delete Node</button>
        </div>
      </div>
      <div id="sb-ch-section" style="margin-top:8px">
        <h3>Channel Participants</h3>
        <div id="sb-ch-counts" style="font-size:11px;color:#94a3b8;margin-top:4px"></div>
      </div>
    </div>
  </div>
  <div id="bottom">
    <div id="node-list"><table id="node-table">
      <thead><tr>
        <th>Node</th><th>Mode</th><th>Tier</th><th>Quota</th><th>Channel</th><th>Locked</th><th>💤</th>
        <th>WAN</th><th>WiFi</th><th>BLE</th>
        <th>Hold PTT</th><th>Latch TX</th>
        <th>TX | RX | ↩ | ✗</th><th>hops|parent</th>
      </tr></thead>
      <tbody id="node-tbody"></tbody>
    </table></div>
    <div id="log-panel"></div>
  </div>
</div>
<script>
// ═══════════════════════════════════════════════════════════════════════════
//  CONSTANTS (match MeshNearbyModule.swift / .kt exactly)
// ═══════════════════════════════════════════════════════════════════════════
var RANGE = { S8: 600, S2: 300, MC: 200, '1M': 100 };
var COLOR = { S8: '#f97316', S2: '#fbbf24', MC: '#a855f7', '1M': '#06b6d4', GW: '#22c55e' };
var MAX_TTL         = 8;
var PEER_TTL_MS     = 12000;   // 12 s peer expiry
var HELLO_MS        = 2500;    // hello every 2.5 s
var VOICE_MS        = 20;      // 50 pkt/s voice
var CTRL_GAP_MS     = 100;     // hello de-dup per link
var PID_RING        = 256;
var LINK_Q_MAX      = 10;      // per-link queue cap
var TRAVEL_BASE_MS  = 55;      // propagation base delay
var TRAVEL_PER_M    = 0.08;    // ms per meter

// ════ BEGIN SHARED TIER/WAN BLOCK ════════════════════════════════════════════
// Identical in server.js and stress-test.js (synced by tools: keep free of backticks, dollar-brace and backslashes).
// Mirrors Client 0e37197 + a89a520:
//   src/types/session.ts        RELAY / FREE / PRO tiers, Alpha+Bravo, 30-minute daily WAN quota
//   src/mesh/WanBridge.ts       STATUS, PRO gateway WAN sharing, T2-via-T1 proxy (PROXY_WAN_REQ/RES/PING/END)
//   src/utils/participants.ts   case-insensitive participant merge that folds GW:/P2P:/proxy- names
//   src/mesh/useMeshRelay.ts    a gateway without WAN runs as P2P; Android GW->P2P skips the 450 ms debounce
//   MeshNearbyModule.kt/.swift  in-place role switch (previousName, repeated hellos), per-link BLE tx queues
// Simulator rules for FREE (T1): Alpha/Bravo free of charge; a PRO (T2) channel heard over BLE (CHAN beacon: name +
// PIN tag, never the PIN) can be joined with the right PIN while the daily quota lasts; at 0 the node falls back to its Alpha/Bravo channel and keeps WAN + BLE.
// A PRO without WAN carried by a FREE/PRO device (T2-via-T1) is never billed to either side.
var FREE_CHANNELS = ['Alpha', 'Bravo'];
var FREE_WAN_MINUTES = 30;          // FREE_WAN_SEC = 1800 per UTC day
var STATUS_MS = 6000;
var STATUS_TTL_MS = 20000;          // WanBridge PEER_TTL_MS
var BRIDGE_TICK_MS = 1000;          // useWanBridge setInterval
var ASK_RETRY_MS = 3000;
var ASK_TRIES = 4;
var PING_MS = 12000;
var PROXY_SILENCE_MS = 40000;
var AVOID_MS = 60000;
var AVOID_SILENT_MS = 15000;
var AUTH_BLOCK_MS = 15000;
var MAX_PROXIES = 3;                // PRO users a phone carries at once
var MAX_RELAY_PROXIES = 12;         // PRO users a Relay node carries at once
var CARRIER_RANK = { relay: 0, free: 1, pro: 2 };   // Relay nodes are the preferred WAN carriers
var PROXY_CONNECT_MS = 400;         // POST /proxy-token + LiveKit connect
var WAN_LATENCY_MS = 40;            // LiveKit one-way (audio track or data packet)
var MAX_QUOTA_STEP_MS = 30000;      // useWanQuota MAX_STEP_SEC
var GW_DEMOTE_MS = { android: 1200, ios: 1950 };  // Android: NET_LOST_MS then immediate start(); iOS: probe + 450 ms
var GW_PROMOTE_MS = 450;            // useMeshRelay restart debounce
var ROLE_HELLO_REPEAT_MS = [200, 700];
var BLE_TXQ_MAX = { ios: 12, android: 10 };       // Swift txQueues cap / Kotlin LINK_Q_MAX
var VOICE_SAMPLE_RATE = 8000;
var FRAME_SAMPLES = 160;            // 20 ms at 8 kHz
var CAPTURE_RATE = { ios: 8000, android: 16000 };  // Android resamples its capture down to SAMPLE_RATE
var WIRE_MAX_CHARS = 24;
var FLAG_GW = 1;                    // packet header flags (MeshNearbyModule.kt)
var FLAG_WAN = 2;                   // frame injected from LiveKit: always flooded, never a radio neighbour
var FLAG_NO_WAN = 4;                // talker is in its own LiveKit room: gateways must not bridge it again
var FLAG_FLOOD = 8;                 // talker rides a T2-via-T1 proxy: always flooded, carrier uplinks it
var LIVEKIT_CONNECT_MS = 900;       // POST /token + room.connect until RoomEvent Connected
var HANDOFF_RETRY_MS = 10000;       // WAN back but room not connected: stay on the proxy, ask again this often

// BLE channel PIN tag (Client src/mesh/pinTag.ts): 32-bit FNV-1a of "channel:pin", 0 = no PIN.
// On the wire PIN-channel voice is type 0x04 (0x02 + 4-byte tag); the sim carries it as pkt.tag.
function pinTag(channel, pin) {
  var p = String(pin == null ? '' : pin).trim();
  if (!p) return 0;
  var s = normName(channel) + ':' + p, h = 0x811c9dc5;
  for (var i = 0; i < s.length; i++) {
    var c = s.charCodeAt(i);
    var bytes = c < 0x80 ? [c] : c < 0x800 ? [0xc0 | (c >> 6), 0x80 | (c & 63)]
              : [0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63)];
    for (var j = 0; j < bytes.length; j++) h = Math.imul(h ^ bytes[j], 0x01000193) >>> 0;
  }
  return h === 0 ? 1 : h;
}

function normName(s) { return String(s == null ? '' : s).trim().toLowerCase(); }
function bareName(s) { return String(s == null ? '' : s).replace(/^(GW|P2P):/, ''); }
function displayIdentity(id) { return String(id == null ? '' : id).replace(/^proxy-/i, ''); }
function isFreeChannel(ch) {
  var n = normName(ch);
  for (var i = 0; i < FREE_CHANNELS.length; i++) if (FREE_CHANNELS[i].toLowerCase() === n) return true;
  return false;
}
function sameChannel(a, b) { return !!a && !!b && normName(a) === normName(b); }
function matchesWire(raw, value, full) {
  return normName(value) === normName(full) ||
    (String(raw).length >= WIRE_MAX_CHARS && normName(full).indexOf(normName(value)) === 0);
}
function mergeNames(lists) {
  var out = {}, order = [];
  for (var i = 0; i < lists.length; i++) {
    for (var j = 0; j < lists[i].length; j++) {
      var raw = String(lists[i][j]), key = normName(raw);
      if (key && !Object.prototype.hasOwnProperty.call(out, key)) { out[key] = raw.trim(); order.push(key); }
    }
  }
  return order.map(function(k) { return out[k]; });
}
// participants.ts mergeParticipants: LiveKit + server roster + mesh peers tuned to the channel
function mergeParticipants(channel, liveKit, server, peers) {
  var known = mergeNames([liveKit, server]);
  var extra = [];
  for (var i = 0; i < peers.length; i++) {
    var p = peers[i];
    if (!p.channel || !matchesWire(p.channel, p.channel, channel)) continue;
    var bare = bareName(p.name), dup = false;
    for (var k = 0; k < known.length; k++) if (matchesWire(p.name, bare, known[k])) { dup = true; break; }
    if (!dup) extra.push(bare);
  }
  return mergeNames([known, extra]);
}

// ─── environment helpers (node.engine supplies now/nodes/nextPid/schedule/log/stats) ───
function envNow(n) { return n.engine.now(); }
function bump(env, key, d) { env.stats[key] = (env.stats[key] || 0) + (d == null ? 1 : d); }
function maxStat(env, key, v) { if (!(env.stats[key] >= v)) env.stats[key] = v; }
function simLog(n, dir, msg) { if (n.engine && n.engine.log) n.engine.log(dir, msg); }
function findNodeByName(env, name) {
  var k = normName(bareName(name)), list = env.nodes;
  for (var i = 0; i < list.length; i++) if (normName(list[i].name) === k) return list[i];
  return null;
}
function isSelf(n, sender) { return sender === n.endpointName || (!!n.previousName && sender === n.previousName); }
function aliasOf(sender) { return sender.indexOf('GW:') === 0 ? sender.slice(3) : 'GW:' + sender; }
// handlePacket peer-table update. The talker of a WAN frame is not a radio neighbour, and the same user
// after a GW<->P2P switch replaces its old entry instead of counting twice. Returns true if updated.
function notePeer(n, pkt, rssi, now) {
  if (!pkt.sender || isSelf(n, pkt.sender) || (pkt.flags & FLAG_WAN)) return false;
  var ex = n.peers[pkt.sender] || {};
  n.peers[pkt.sender] = {
    gwHops: pkt.gwHops,
    reportedParent: pkt.type === 0x01 ? (pkt.body || '') : (ex.reportedParent || ''),
    rssi: rssi, ts: now, ch: pkt.ch || ''
  };
  var alias = aliasOf(pkt.sender);
  if (n.peers[alias]) { delete n.peers[alias]; bump(n.engine, 'peerAliasReplaced'); }
  return true;
}
function lookupCi(map, key) {
  for (var k in map) if (normName(k) === normName(key)) return map[k];
  return '';
}
function channelPin(env, ch) { return lookupCi(env.channelPins || {}, ch); }
function pinOk(n, ch) { var need = channelPin(n.engine, ch); return !need || need === lookupCi(n.pins, ch); }
function hasWan(n) { return !n.wanOff && !n.suspended; }
// A Relay (no login, no channel): the RELAY tier, or the sim's Pure Relay mode.
function isRelayNode(n) { return n.tier === 'RELAY' || n.mode === 'Pure Relay'; }
function proxyCap(n) { return isRelayNode(n) ? MAX_RELAY_PROXIES : MAX_PROXIES; }
function bridgedCount(n) { var c = 0; for (var k in n.proxies) if (n.proxies[k].live) c++; return c; }
function t2Admitted(n, ch) {
  return n.tier === 'FREE' && n.t2Admitted && sameChannel(n.channel, ch) && n.wanQuotaMinutes > 0;
}
function channelAllowed(n, ch) {
  if (!ch || n.tier === 'RELAY') return false;
  if (n.tier === 'FREE') return isFreeChannel(ch) || t2Admitted(n, ch);
  return true;
}
// Would this node hold a LiveKit room for its active channel? PRO joins as a gateway (P2P-mode PRO models
// offline_p2p, as before); FREE always has WAN access on the channels its tier allows (rule 1).
function lkEligible(n) {
  var ch = n.activeChannel;
  if (!ch || !hasWan(n) || !channelAllowed(n, ch) || !pinOk(n, ch)) return false;
  return n.tier === 'FREE' || n.isGW;
}
// Room connection state, advanced every tick: a room counts only once connected (RoomEvent Connected),
// LIVEKIT_CONNECT_MS after the node became eligible. n.lkBlocked simulates a stalled connection.
function lkTick(n, now) {
  var want = lkEligible(n) ? normName(n.activeChannel) : '';
  if (want !== n.lkCh) { n.lkCh = want; n.lkAt = want ? (n.lkBlocked ? Infinity : now + LIVEKIT_CONNECT_MS) : 0; }
  else if (want && n.lkAt === Infinity && !n.lkBlocked) n.lkAt = now + LIVEKIT_CONNECT_MS;
  else if (want && n.lkBlocked && n.lkAt > now) n.lkAt = Infinity;
}
function inLiveKit(n, ch) {
  return !!n.lkCh && n.lkCh === normName(ch) && sameChannel(n.activeChannel, ch) && lkEligible(n) && envNow(n) >= n.lkAt;
}
// Our PIN tag for a channel: our own membership decides (also "no PIN"); otherwise a channel we carry uses
// the PIN the server accepted for that proxy.
function meshPinTag(n, ch) {
  if (sameChannel(n.channel, ch)) return pinTag(ch, lookupCi(n.pins, ch));
  for (var k in n.proxies) {
    var p = n.proxies[k];
    if (p.live && sameChannel(p.channel, ch)) return pinTag(ch, p.pin);
  }
  return 0;
}
// Receive-side PIN gate: the frame's tag must equal ours, so no PIN or a wrong PIN hears nothing.
function pinRejects(n, pkt) {
  if ((pkt.tag || 0) === meshPinTag(n, pkt.ch)) return false;
  n.rxPinDropCount = (n.rxPinDropCount || 0) + 1;
  bump(n.engine, 'pinDropped');
  return true;
}
// Native sendVoiceFrame: PIN tag of our channel + txFlags (noWan while our own room is live, flood on a proxy)
function decorateVoice(n, pkt) {
  pkt.tag = meshPinTag(n, n.activeChannel);
  if (n.request && n.request.on) pkt.flags |= FLAG_FLOOD;
  if (inLiveKit(n, n.activeChannel)) pkt.flags |= FLAG_NO_WAN;
  return pkt;
}
function liveProxies(n) {
  var out = [];
  if (!hasWan(n)) return out;
  for (var k in n.proxies) if (n.proxies[k].live) out.push(n.proxies[k]);
  return out;
}
function roomIdentities(env, ch) {
  var out = [], list = env.nodes;
  for (var i = 0; i < list.length; i++) {
    var n = list[i];
    if (inLiveKit(n, ch)) out.push(n.name);
    var ps = liveProxies(n);
    for (var j = 0; j < ps.length; j++) if (sameChannel(ps[j].channel, ch)) out.push('proxy-' + ps[j].t2);
  }
  return out;
}
function freshPeers(n) {
  var now = envNow(n), out = [];
  for (var nm in n.peers) {
    var p = n.peers[nm];
    if (now - p.ts <= PEER_TTL_MS) out.push({ name: nm, channel: p.ch || '', gateway: nm.indexOf('GW:') === 0 });
  }
  return out;
}
// What one device would show as the participant list of channel ch (deduplicated) and the raw entry count.
function channelView(n, ch) {
  var env = n.engine, room = roomIdentities(env, ch).map(displayIdentity);
  var liveKit = inLiveKit(n, ch) ? room : [];
  var server = hasWan(n) ? room : [];
  var self = sameChannel(n.activeChannel, ch) ? [n.name] : [];
  var peers = freshPeers(n), raw = self.length + liveKit.length + server.length;
  for (var i = 0; i < peers.length; i++) if (sameChannel(peers[i].channel, ch)) raw++;
  return { names: mergeParticipants(ch, self.concat(liveKit), server, peers), raw: raw };
}

// ─── tier state ───
function initTierState(n) {
  n.tier = 'PRO';               // servers before the tier system: every account was pro (parseTier)
  n.wanQuotaMinutes = null;     // null = not metered
  n.freeHome = FREE_CHANNELS[0];
  n.t2Admitted = false;
  n.pins = {};
  n.suspended = false;
  n.previousName = '';
  n.roleSwitches = 0;
  n.account = null;             // { tag, issuedAt, maxDevices }: account hash, sign-in time and limit from the lease
  n.siblings = {};              // other PRO devices of our account heard over BLE
  n.statuses = {};
  n.beacons = {};
  n.beaconAt = -1e12;
  n.proxies = {};
  n.request = null;
  n.avoid = {};
  n.askBlockedUntil = 0;
  n.statusSig = '';
  n.statusAt = -1e12;
  n.quotaAt = 0;
  n.bleHold = {};
  n.rxWanCount = 0;
  n.rxPinDropCount = 0;
  n.freeEvictions = 0;
  n.lkCh = '';
  n.lkAt = 0;
  n.lkBlocked = false;
  n.handoff = null;
  n._roleInit = false;
  n._lastEp = '';
  n._autoGwPromoteAt = 0;
}
function setNodeTier(n, tier) {
  if (tier !== 'RELAY' && tier !== 'FREE' && tier !== 'PRO') return false;
  n.tier = tier;
  n.wanQuotaMinutes = tier === 'FREE' ? FREE_WAN_MINUTES : null;
  n.t2Admitted = false;
  if (tier === 'FREE') {
    if (isFreeChannel(n.channel)) n.freeHome = n.channel;
    else if (n.channel) n.channel = n.freeHome;
  }
  simLog(n, 'SYS', n.name + ' tier -> ' + tier);
  return true;
}
// WanBridge.nearbyChannels: PIN tags (0 = open) of a PRO channel heard in CHAN beacons.
function heardTags(n, ch) {
  var now = envNow(n), out = [];
  for (var k in n.beacons) {
    var b = n.beacons[k];
    if (now - b.at < STATUS_TTL_MS && sameChannel(b.name, ch)) out.push(b.tag);
  }
  return out;
}
function t2Detected(n, ch) { return heardTags(n, ch).length > 0; }
// useMultiChannelLiveKit.joinChannel, mode 'join': the server decides when reachable, else the beacon tag.
// 'missing' means Join must not create it: that needs an explicit Create.
function joinCheck(n, ch, pin) {
  var tags = heardTags(n, ch), need = channelPin(n.engine, ch);
  if (hasWan(n) && need) return String(pin || '') === need ? 'ok' : 'invalid-pin';
  if (!tags.length) return hasWan(n) && roomIdentities(n.engine, ch).length ? 'ok' : 'missing';
  var locked = tags.filter(function(t) { return t !== 0; });
  return !locked.length || locked.indexOf(pinTag(ch, pin)) >= 0 ? 'ok' : 'invalid-pin';
}
// WanBridge.sendBeacons: a PRO advertises the custom channel it is verified in.
function sendBeacon(n, now) {
  var ch = n.activeChannel;
  if (n.tier !== 'PRO' || !ch || isFreeChannel(ch) || !pinOk(n, ch) || now - n.beaconAt < STATUS_MS) return;
  n.beaconAt = now;
  sendControl(n, { type: 'CHAN', n: ch, t: pinTag(ch, lookupCi(n.pins, ch)) });
}
// Channel change requested by the user (or a scenario). FREE may only take a PRO channel it hears over BLE.
function setNodeChannel(n, ch, pin) {
  ch = ch || '';
  if (n.tier !== 'FREE' || ch === '' || isFreeChannel(ch)) {
    n.channel = ch;
    n.t2Admitted = false;
    if (n.tier === 'FREE' && ch) n.freeHome = ch;
    return { ok: true };
  }
  var why = '';
  if (!(n.wanQuotaMinutes > 0)) why = 'no WAN minutes left today';
  else if (!t2Detected(n, ch)) why = ch + ' not detected over BLE';
  else if (joinCheck(n, ch, pin === undefined ? lookupCi(n.pins, ch) : pin) !== 'ok') why = 'invalid PIN';
  if (why) {
    bump(n.engine, 'freeJoinRefused');
    simLog(n, 'WARN', n.name + ' (FREE) cannot join ' + ch + ': ' + why);
    return { ok: false, reason: why };
  }
  n.channel = ch;
  if (pin !== undefined) n.pins[ch] = pin;
  n.t2Admitted = true;
  n.quotaAt = envNow(n);
  bump(n.engine, 'freeT2Joins');
  simLog(n, 'SYS', n.name + ' (FREE) joined PRO channel ' + ch + ' on quota (' + n.wanQuotaMinutes.toFixed(1) + ' min left)');
  return { ok: true };
}
function evictFree(n, why) {
  var from = n.channel;
  n.channel = n.freeHome || FREE_CHANNELS[0];
  n.t2Admitted = false;
  n.freeEvictions++;
  bump(n.engine, 'freeEvictions');
  simLog(n, 'WARN', n.name + ' (FREE) left ' + from + ' -> ' + n.channel + ': ' + why);
}

// ─── control messages (type 0x03, flooded) ───
function sendControl(n, body) {
  if (n.bleOff || n.suspended) return;
  var pid = n.engine.nextPid();
  n.markSeen(pid);
  var pkt = n.buildPacket(0x03, MAX_TTL, pid, body);
  n.floodPacket(pkt, null);
  bump(n.engine, 'ctrl_' + body.type);
}
function onControl(n, body, sender) {
  var who = bareName(sender), key = normName(who);
  if (body.type === 'CHAN') {
    n.beacons[normName(body.n) + '|' + body.t] = { name: String(body.n), tag: body.t, at: envNow(n) };
  } else if (body.type === 'STATUS') {
    if (isDuplicateAccount(n, body)) enforceDeviceLimit(n, body, key);
    if (!n.statuses[key]) delete n.avoid[key];   // back in range: worth another try
    n.statuses[key] = {
      name: who,
      tier: body.tier === 'free' || body.tier === 'pro' ? body.tier : 'relay',
      wan: body.wan === true,
      needsWanProxy: body.needsWanProxy === true,
      activeChannel: String(body.activeChannel || ''),
      at: envNow(n)
    };
  } else if (body.type === 'PROXY_WAN_REQ') {
    if (isForMe(n, body)) serveProxy(n, body, sender);
  } else if (body.type === 'PROXY_WAN_PING') {
    if (isForMe(n, body)) {
      var p = n.proxies[key];
      replyProxy(n, body.reqId, p && p.reqId === body.reqId && p.live ? null : { status: 0, error: 'Proxy gone' });
      bump(n.engine, 'proxyPingsAnswered');
    }
  } else if (body.type === 'PROXY_WAN_RES') {
    onProxyReply(n, body);
  } else if (body.type === 'PROXY_WAN_END') {
    if (n.request && n.request.id === body.reqId) n.request = null;
    var p2 = n.proxies[key];
    if (p2 && p2.reqId === body.reqId) closeProxy(n, key, 'released', false);
  }
}
function isDuplicateAccount(n, body) { return !!n.account && body.a === n.account.tag; }
// WanBridge.checkDuplicate: offline, once more devices of one account are heard than it allows, the oldest give up Pro.
function enforceDeviceLimit(n, body, key) {
  var now = envNow(n);
  if (body.tier === 'pro') n.siblings[key] = { issuedAt: body.i || 0, maxDevices: body.m || 0, at: now };
  else delete n.siblings[key];
  var others = [];
  for (var k in n.siblings) {
    if (now - n.siblings[k].at >= STATUS_TTL_MS) delete n.siblings[k];
    else others.push(n.siblings[k]);
  }
  if (hasWan(n) || n.tier !== 'PRO') return;
  var latest = others.reduce(function (a, b) { return b.issuedAt > a.issuedAt && b.maxDevices > 0 ? b : a; }, n.account);
  var older = others.filter(function (s) { return s.issuedAt < n.account.issuedAt; }).length;
  if (older < others.length + 1 - (latest.maxDevices || 1)) {
    bump(n.engine, 'duplicateStepDowns');
    setNodeTier(n, 'FREE');
  }
}
function isForMe(n, body) {
  var to = String(body.to || '');
  return to !== '' && matchesWire('P2P:' + to, to, n.name);
}

// ─── JS bridge tick (WanBridge.tick + useWanQuota tick), paused while iOS is suspended ───
function bridgeTick(n) {
  if (n.suspended) return;
  var now = envNow(n);
  for (var k in n.statuses) if (now - n.statuses[k].at >= STATUS_TTL_MS) delete n.statuses[k];
  var wd = 0;
  for (var pidKey in n.wanDelivered) { if (++wd > 4096) { n.wanDelivered = {}; break; } }  // BLE copy never came
  if (n.tier === 'FREE' && n.t2Admitted) {
    if (!sameChannel(n.channel, n.activeChannel)) n.t2Admitted = false;
    else {
      var step = Math.min(MAX_QUOTA_STEP_MS, Math.max(0, now - n.quotaAt));
      n.quotaAt = now;
      var scale = n.engine.quotaScale || 1;
      n.wanQuotaMinutes = Math.max(0, n.wanQuotaMinutes - step * scale / 60000);
      bump(n.engine, 'quotaChargedMs', step * scale);
      if (n.wanQuotaMinutes <= 0) { n.wanQuotaMinutes = 0; evictFree(n, 'daily WAN quota used up'); }
    }
  }
  var need = proxyNeed(n);
  sendStatus(n, now, need);
  sendBeacon(n, now);
  manageRequest(n, now, need);
  checkProxies(n, now);
}
function sendStatus(n, now, need) {
  // While a proxy still carries us we do not offer to carry others, and the carrier keeps carrying us.
  var body = { type: 'STATUS', tier: isRelayNode(n) ? 'relay' : n.tier.toLowerCase(), wan: hasWan(n) && need !== 'keep',
               needsWanProxy: need !== 'none', activeChannel: n.activeChannel };
  if (n.account) { body.a = n.account.tag; body.i = n.account.issuedAt; body.m = n.account.maxDevices || 1; }
  var sig = JSON.stringify(body);
  if (sig === n.statusSig && now - n.statusAt < STATUS_MS) return;
  n.statusSig = sig;
  n.statusAt = now;
  sendControl(n, body);
}

// ─── PRO without WAN: find a carrier (T2-via-T1) ───
// 'ask': find a carrier. 'keep': WAN is back, hold the working proxy until our own room is connected
// (make-before-break). The proxy goes only once inLiveKit (RoomEvent Connected).
function proxyNeed(n) {
  if (n.tier !== 'PRO' || !n.activeChannel || isFreeChannel(n.activeChannel)) return 'none';
  if (inLiveKit(n, n.activeChannel)) return 'none';
  if (hasWan(n) || n.isGW) {
    var r = n.request;
    // Keep until Connected. (sim only: a P2P-mode PRO never joins LiveKit, so there is nothing to wait for;
    // an Auto/GW-mode PRO joins once its role switch lands.)
    var willJoin = n.mode === 'GW' || n.mode === 'Auto';
    return r && r.on && sameChannel(r.channel, n.activeChannel) && willJoin ? 'keep' : 'none';
  }
  var peers = freshPeers(n);
  for (var i = 0; i < peers.length; i++) {
    if (peers[i].gateway && sameChannel(peers[i].channel, n.activeChannel)) return 'none';  // a gateway bridges us
  }
  return 'ask';
}
function keepAlive(n, cur, now) {
  // A missing STATUS is not a reason to leave: a carrier with its screen off still answers pings.
  var st = n.statuses[normName(cur.carrier)];
  if (now - cur.heardAt > PROXY_SILENCE_MS || (st && st.wan === false)) giveUp(n, now, cur.carrier, AVOID_MS);
  else if (now - cur.sentAt > PING_MS) {
    cur.sentAt = now;
    sendControl(n, { type: 'PROXY_WAN_PING', reqId: cur.id, to: cur.carrier });
  }
}
// WAN back while a proxy carries us: connect directly; if that stalls, stay on the proxy and try again.
function superviseHandoff(n, now, cur) {
  if (!n.handoff) {
    n.handoff = { since: now, askedAt: now };
    bump(n.engine, 'handoffs');
    simLog(n, 'SYS', n.name + ': WAN back, connecting ' + n.activeChannel + ' directly, staying on ' + cur.carrier);
  } else if (now - n.handoff.askedAt >= HANDOFF_RETRY_MS) {
    n.handoff.askedAt = now;
    bump(n.engine, 'handoffRetries');
    simLog(n, 'WARN', n.name + ': ' + n.activeChannel + ' not connected after ' +
           Math.round((now - n.handoff.since) / 1000) + 's, staying on ' + cur.carrier);
  }
}
function manageRequest(n, now, need) {
  var r = n.request;
  if (r && (need === 'none' || !sameChannel(r.channel, n.activeChannel))) {
    if (n.handoff && need === 'none') {
      bump(n.engine, 'handoffsCompleted');
      if (!inLiveKit(n, n.activeChannel)) bump(n.engine, 'proxyEndedBeforeConnected');
      simLog(n, 'SYS', n.name + ': ' + n.activeChannel + ' connected directly, releasing ' + r.carrier);
    }
    sendControl(n, { type: 'PROXY_WAN_END', reqId: r.id, to: r.carrier });
    n.request = null;
  }
  if (need !== 'keep') n.handoff = null;
  if (need === 'keep') {
    var kept = n.request;
    if (kept) { keepAlive(n, kept, now); if (n.request) superviseHandoff(n, now, kept); }
    return;
  }
  if (need === 'none' || now < n.askBlockedUntil) return;
  var cur = n.request;
  if (cur) {
    if (cur.on) {
      keepAlive(n, cur, now);
    } else if (now - cur.sentAt > ASK_RETRY_MS) {
      if (cur.tries >= ASK_TRIES) giveUp(n, now, cur.carrier, AVOID_SILENT_MS);
      else askCarrier(n, cur, now);
    }
    if (n.request) return;
  }
  var cands = [];
  for (var k in n.statuses) {
    var s = n.statuses[k];
    if (s.wan && now >= (n.avoid[k] || 0)) cands.push(s);
  }
  if (cands.length === 0) return;
  cands.sort(function(a, b) {
    return a.tier === b.tier ? (a.name < b.name ? -1 : 1) : CARRIER_RANK[a.tier] - CARRIER_RANK[b.tier];
  });
  n.request = { id: 'r' + n.id + '-' + n.engine.nextPid(), carrier: cands[0].name, channel: n.activeChannel,
                on: false, sentAt: 0, tries: 0, heardAt: now };
  askCarrier(n, n.request, now);
}
function askCarrier(n, r, now) {
  r.sentAt = now;
  r.tries++;
  simLog(n, 'SYS', n.name + ' asks ' + r.carrier + ' to carry ' + r.channel + ' (try ' + r.tries + ')');
  sendControl(n, { type: 'PROXY_WAN_REQ', reqId: r.id, to: r.carrier, t2AuthToken: 'pro:' + n.name,
                   channelName: r.channel, pin: lookupCi(n.pins, r.channel) });
}
function giveUp(n, now, carrier, avoidMs) {
  n.avoid[normName(carrier)] = now + avoidMs;
  n.request = null;
}
function onProxyReply(n, body) {
  var r = n.request;
  if (!r || r.id !== body.reqId) return;
  var now = envNow(n);
  if (body.ok === true) {
    if (!r.on) { simLog(n, 'SYS', r.carrier + ' carries ' + r.channel + ' for ' + n.name); bump(n.engine, 'proxyAccepted'); }
    r.on = true;
    r.heardAt = now;
    return;
  }
  simLog(n, 'WARN', n.name + ' proxy refused (' + body.status + ' ' + (body.error || '') + ')');
  bump(n.engine, 'proxyRefused_' + body.status);
  n.request = null;
  if (body.status === 401) n.askBlockedUntil = now + AUTH_BLOCK_MS;
  else if (body.status === 403 || body.status === 404) n.askBlockedUntil = now + AVOID_MS;  // no other carrier can help
  else giveUp(n, now, r.carrier, AVOID_MS);
}

// ─── Device with WAN: carry a PRO user's channel ───
function replyProxy(n, reqId, err) {
  sendControl(n, err ? { type: 'PROXY_WAN_RES', reqId: reqId, ok: false, status: err.status, error: err.error }
                     : { type: 'PROXY_WAN_RES', reqId: reqId, ok: true });
}
// Server side of POST /proxy-token
function proxyTokenCheck(env, token, ch, pin, sender) {
  var user = String(token).indexOf('pro:') === 0 ? findNodeByName(env, String(token).slice(4)) : null;
  if (!user || user.tier !== 'PRO') return { status: 401, error: 'Not a Pro session' };
  var need = channelPin(env, ch);
  if (need && need !== pin) return { status: 403, error: 'Wrong PIN' };
  if (!matchesWire(sender, bareName(sender), user.name)) return { status: 403, error: 'Token does not match sender' };
  return null;
}
function serveProxy(n, body, sender) {
  var ch = String(body.channelName || '');
  if (!hasWan(n) || !ch || typeof body.t2AuthToken !== 'string') return;
  var key = normName(bareName(sender)), cur = n.proxies[key];
  if (cur && sameChannel(cur.channel, ch)) {
    cur.reqId = String(body.reqId);   // a retry, or a new request for what we already carry
    if (cur.live) replyProxy(n, body.reqId, null);
    return;
  }
  if (cur) closeProxy(n, key, 'channel changed', false);
  var count = 0;
  for (var k in n.proxies) count++;
  if (count >= proxyCap(n)) { replyProxy(n, body.reqId, { status: 503, error: 'Busy' }); return; }
  // In this channel ourselves under another PIN: one tag per channel per phone, so we cannot carry it.
  if (!isRelayNode(n) && sameChannel(n.channel, ch) && pinTag(ch, lookupCi(n.pins, ch)) !== pinTag(ch, body.pin)) {
    replyProxy(n, body.reqId, { status: 409, error: 'In this channel with another PIN' });
    return;
  }
  var p = { t2: bareName(sender), channel: ch, pin: String(body.pin || ''), reqId: String(body.reqId), live: false, since: envNow(n) };
  n.proxies[key] = p;
  n.engine.schedule(PROXY_CONNECT_MS, function() {
    if (n.proxies[key] !== p) return;
    var err = hasWan(n) ? proxyTokenCheck(n.engine, body.t2AuthToken, ch, String(body.pin || ''), sender)
                        : { status: 0, error: 'Carrier lost WAN' };
    if (err) { delete n.proxies[key]; replyProxy(n, p.reqId, err); return; }
    p.live = true;
    p.since = envNow(n);
    bump(n.engine, 'proxiesOpened');
    simLog(n, 'SYS', n.name + ' carries ' + ch + ' for ' + p.t2 + ' (unmetered)');
    replyProxy(n, p.reqId, null);
  });
}
function checkProxies(n, now) {
  for (var key in n.proxies) {
    var p = n.proxies[key], s = n.statuses[key];
    if (!hasWan(n)) closeProxy(n, key, 'our WAN is gone', true);
    else if (!s) {
      // Native hellos continue while the other phone's screen is off and its STATUS timer sleeps.
      var near = false, peers = freshPeers(n);
      for (var i = 0; i < peers.length; i++) {
        if (!peers[i].gateway && matchesWire(peers[i].name, bareName(peers[i].name), p.t2) &&
            sameChannel(peers[i].channel, p.channel)) { near = true; break; }
      }
      if (!near && now - p.since > STATUS_TTL_MS) closeProxy(n, key, 'out of BLE range', true);
    }
    // Ignore a status older than the request, and never judge by the GW: name (a89a520).
    else if (s.at <= p.since) continue;
    else if (s.wan) closeProxy(n, key, 'has its own WAN', true);
    else if (!s.needsWanProxy || !sameChannel(s.activeChannel, p.channel)) closeProxy(n, key, 'no longer needed', true);
  }
}
function closeProxy(n, key, why, notify) {
  var p = n.proxies[key];
  if (!p) return;
  delete n.proxies[key];
  bump(n.engine, 'proxiesClosed');
  simLog(n, 'SYS', n.name + ' stopped carrying ' + p.channel + ' for ' + p.t2 + ': ' + why);
  if (notify) sendControl(n, { type: 'PROXY_WAN_END', reqId: p.reqId });
}

// ─── Voice across WAN (LiveKit). Mesh frames keep their pid, so the duplicate cache covers BLE and WAN ───
function bridgesChannel(n, ch) {
  if (n.tier !== 'PRO' || !n.isGW || !inLiveKit(n, ch)) return false;
  var peers = freshPeers(n);
  for (var i = 0; i < peers.length; i++) if (!peers[i].gateway && sameChannel(peers[i].channel, ch)) return true;
  return false;
}
// injectOne: buildPacket(0x02, MAX_TTL, pid, isGw=false, sender, channel, body, FLAG_WAN, pinTagOf(channel)).
// The LiveKit room checked the PIN, so the frame leaves with our tag for that channel.
function wanFrame(n, pkt) {
  return { type: pkt.type, ttl: MAX_TTL, pid: pkt.pid, flags: FLAG_WAN, gwHops: n.gwHops,
           sender: pkt.sender, ch: pkt.ch, body: pkt.body, tag: meshPinTag(n, pkt.ch) };
}
function checkFrame(env, pkt) {
  var b = pkt.body;
  if (!b || b.sr !== VOICE_SAMPLE_RATE || b.n !== FRAME_SAMPLES) bump(env, 'badFrames');
}
function playVoice(n, pkt, viaWan) {
  if (n.wanDelivered[pkt.pid]) {
    n.rxEchoCount++;
    delete n.wanDelivered[pkt.pid];
    bump(n.engine, 'echoSuppressed');
    return;
  }
  n.rxCount++;
  if (viaWan) n.rxWanCount++;
  checkFrame(n.engine, pkt);
  if (n.engine.recordDelivery) n.engine.recordDelivery(pkt.pid, n.id, n.activeChannel);
}
// MeshNearbyModule.injectWanVoice(data, channel, play, flood)
function injectWanVoice(n, pkt, play, flood) {
  if (n.suspended) return;
  if (!n.markSeen(pkt.pid)) { bump(n.engine, 'wanDupDropped'); return; }
  if (play && sameChannel(n.activeChannel, pkt.ch) && !isSelf(n, pkt.sender)) playVoice(n, pkt, true);
  if (flood) { bump(n.engine, 'wanInjected'); n.floodPacket(wanFrame(n, pkt), null); }
}
// TOPIC_UP: a mesh frame published to every member of the channel's LiveKit room
function wanUplink(from, pkt) {
  var env = from.engine;
  bump(env, 'wanUp');
  env.schedule(WAN_LATENCY_MS, function() {
    var list = env.nodes;
    for (var i = 0; i < list.length; i++) {
      var m = list[i];
      if (m === from) continue;
      if (inLiveKit(m, pkt.ch)) injectWanVoice(m, pkt, true, bridgesChannel(m, pkt.ch));
      var ps = liveProxies(m);
      for (var j = 0; j < ps.length; j++) {
        // Silent on the carrier unless it is in the channel itself (a89a520)
        if (sameChannel(ps[j].channel, pkt.ch)) injectWanVoice(m, pkt, sameChannel(m.activeChannel, pkt.ch), true);
      }
    }
  });
}
// Our own mic while in a LiveKit room: audio track to every member, TOPIC_DOWN data to those who asked
function wanTalk(n, pkt) {
  var ch = pkt.ch;
  if (!inLiveKit(n, ch)) return;
  var env = n.engine, list = env.nodes;
  for (var i = 0; i < list.length; i++) {
    var m = list[i];
    if (m !== n && inLiveKit(m, ch)) m.wanDelivered[pkt.pid] = true;   // BLE copy will be echo-suppressed
  }
  env.schedule(WAN_LATENCY_MS, function() {
    for (var i2 = 0; i2 < list.length; i2++) {
      var m2 = list[i2];
      if (m2 === n) continue;
      if (inLiveKit(m2, ch) && m2.wanDelivered[pkt.pid]) {
        delete m2.wanDelivered[pkt.pid];
        m2.rxCount++;
        m2.rxWanCount++;
        checkFrame(env, pkt);
        if (env.recordDelivery) env.recordDelivery(pkt.pid, m2.id, m2.activeChannel);
        m2.wanDelivered[pkt.pid] = true;
        if (bridgesChannel(m2, ch)) injectWanVoice(m2, pkt, false, true);   // relay, never play twice
      }
      var ps = liveProxies(m2);
      for (var j = 0; j < ps.length; j++) {
        if (sameChannel(ps[j].channel, ch)) injectWanVoice(m2, pkt, false, true);
      }
    }
  });
}
// MeshVoiceTap kind "mesh": a BLE frame heard for the first time that is not already on WAN (FLAG_WAN,
// FLAG_NO_WAN, or FLAG_GW unless the GW: talker still rides a proxy with FLAG_FLOOD) — no WAN -> BLE -> WAN
// loops — and that carries our PIN tag for the channel, so nobody without the PIN talks into a PIN room.
function wanTapMesh(n, pkt) {
  if (pkt.type !== 0x02 || !pkt.ch) return;
  if ((pkt.flags & (FLAG_WAN | FLAG_NO_WAN)) || ((pkt.flags & FLAG_GW) && !(pkt.flags & FLAG_FLOOD))) return;
  if ((pkt.tag || 0) !== meshPinTag(n, pkt.ch)) { bump(n.engine, 'pinTapRefused'); return; }
  if (bridgesChannel(n, pkt.ch)) wanUplink(n, pkt);
  // Anyone on a carried channel goes out once (a89a520): through their own proxy if they have one, else any.
  var ps = liveProxies(n);
  for (var i = 0; i < ps.length; i++) {
    if (sameChannel(ps[i].channel, pkt.ch)) { bump(n.engine, 'proxyUp'); wanUplink(n, pkt); return; }
  }
}

// ─── In-place GW <-> P2P role switch (a89a520) ───
function roleTick(n, now) {
  if (!n._roleInit) {
    n._roleInit = true;
    n._autoGwActive = !n.wanOff;
    n._wanWasOff = n.wanOff;
    n._lastEp = n.endpointName;
  }
  var gwMode = (n.mode === 'GW' || n.mode === 'Auto') && n.tier === 'PRO';
  if (!gwMode) {
    n._autoGwActive = !n.wanOff;
    n._autoGwDemoteAt = 0;
    n._autoGwPromoteAt = 0;
    n._wanWasOff = n.wanOff;
  } else if (!n.suspended) {
    if (n.wanOff && !n._wanWasOff) {
      n._autoGwDemoteAt = now + (GW_DEMOTE_MS[n.platform] || 1950);
      n._autoGwPromoteAt = 0;
      if (n.engine.event) n.engine.event('wan_cut', n.name);
    }
    if (!n.wanOff && n._wanWasOff) {
      n._autoGwDemoteAt = 0;
      n._autoGwPromoteAt = n._autoGwActive ? 0 : now + GW_PROMOTE_MS;
      if (n.engine.event) n.engine.event('wan_up', n.name);
    }
    if (n._autoGwDemoteAt > 0 && now >= n._autoGwDemoteAt) {
      n._autoGwActive = false;
      n._autoGwDemoteAt = 0;
      if (n.engine.event) n.engine.event('gw_demoted', n.name);
    }
    if (n._autoGwPromoteAt > 0 && now >= n._autoGwPromoteAt) {
      n._autoGwActive = true;
      n._autoGwPromoteAt = 0;
      if (n.engine.event) n.engine.event('gw_promoted', n.name);
    }
    n._wanWasOff = n.wanOff;
  }
  var ep = n.endpointName;
  if (ep !== n._lastEp) { onRoleSwitch(n, n._lastEp); n._lastEp = ep; }
  lkTick(n, now);
}
// startMeshNode with the same user: keep links, remember the old name, repeat hellos
function onRoleSwitch(n, prev) {
  n.previousName = prev;
  delete n.peers[n.endpointName];
  n.bestParent = '';
  n.gwHops = 255;
  n.roleSwitches++;
  bump(n.engine, 'roleSwitches');
  if (n.platform === 'android') bump(n.engine, 'radioRestarts');   // restartRadio("role switch"): GATT links kept
  simLog(n, 'SYS', n.name + ' role switch ' + prev + ' -> ' + n.endpointName + ' (links kept)');
  n.ctrlUntil = {};
  n.sendHello();
  for (var i = 0; i < ROLE_HELLO_REPEAT_MS.length; i++) {
    n.engine.schedule(ROLE_HELLO_REPEAT_MS[i], function() { n.ctrlUntil = {}; n.sendHello(); });
  }
}

// ─── iOS background suspension: frozen JS + native, neighbours buffer per-link BLE queues ───
function setSuspended(n, on) {
  if (n.platform !== 'ios') return false;
  on = !!on;
  if (n.suspended === on) return true;
  n.suspended = on;
  if (on) {
    bump(n.engine, 'suspensions');
    simLog(n, 'WARN', n.name + ' suspended in background (neighbours queue BLE frames)');
  } else {
    bump(n.engine, 'wakes');
    simLog(n, 'SYS', n.name + ' woke up, draining per-link BLE queues');
    drainHeld(n);
    n.sendHello();
  }
  return true;
}
function holdPacket(from, to, fp) {
  var q = from.bleHold[to.id] || (from.bleHold[to.id] = []);
  var cap = BLE_TXQ_MAX[from.platform] || 10;
  while (q.length >= cap) { q.shift(); bump(from.engine, 'bleHoldDrops'); }
  q.push(fp);
  bump(from.engine, 'bleHeld');
  maxStat(from.engine, 'bleHoldMaxDepth', q.length);
}
function drainHeld(n) {
  var env = n.engine, list = env.nodes;
  for (var i = 0; i < list.length; i++) {
    var o = list[i], q = o.bleHold[n.id];
    if (!q || q.length === 0) continue;
    delete o.bleHold[n.id];
    if (!getLinkInfo(o, n)) { bump(env, 'bleHoldLost', q.length); continue; }
    for (var j = 0; j < q.length; j++) env.requeue(q[j], o, n);
    bump(env, 'bleHoldDrained', q.length);
  }
}
function heldDepth(env) {
  var total = 0, list = env.nodes;
  for (var i = 0; i < list.length; i++) for (var k in list[i].bleHold) total += list[i].bleHold[k].length;
  return total;
}
// ════ END SHARED TIER/WAN BLOCK ══════════════════════════════════════════════

// ═══════════════════════════════════════════════════════════════════════════
//  STATE
// ═══════════════════════════════════════════════════════════════════════════
var nodes = [];
var inFlight = [];        // in-transit animated packets
var selectedId = null;
var pktCounter = 0;
var nodeIdCounter = 1;
var helloTimers = {};     // nodeId -> lastMs
var voiceTimers = {};     // nodeId -> lastMs
var logLines = [];
var domUpdateTimer = null;
var domDirty = false;

// Canvas view state
var viewOffX = 0, viewOffY = 0, viewScale = 1.0;
var isDragging = false, dragNodeId = null, dragOffX = 0, dragOffY = 0;
var isPanning = false, panStartX = 0, panStartY = 0, panStartOffX = 0, panStartOffY = 0;
var hoverNodeId = null;

// Global chaos state
var chaosWan = false, chaosMc = false, chaosBle = false;

// Environment for the shared tier/WAN block (same interface as SimEngine in stress-test.js)
var scheduled = [];
var SIM_ENV = {
  get nodes() { return nodes; },
  stats: {},
  channelPins: { Ops: '4321' },   // server-side channel PINs
  quotaScale: 1,
  now: function() { return Date.now(); },
  nextPid: function() { return ++pktCounter; },
  schedule: function(delayMs, fn) { scheduled.push({ at: Date.now() + delayMs, fn: fn }); },
  log: function(dir, msg) { addLog(dir, msg); },
  requeue: function(fp, from, to) {
    fp.startMs = Date.now();
    fp.travelMs = TRAVEL_BASE_MS + nodeDist(from, to) * TRAVEL_PER_M;
    inFlight.push(fp);
  }
};
var CHANNELS = ['Site','CH_1','CH_2','CH_3','CH_4','CH_5','CH_6','CH_7','CH_8','Alpha','Bravo','Ops',''];
var bridgeTimers = {};

// ═══════════════════════════════════════════════════════════════════════════
//  SimNode CLASS
// ═══════════════════════════════════════════════════════════════════════════
function SimNode(id, name, platform, x, y) {
  this.id = id;
  this.name = name;
  this.platform = platform;   // 'ios' | 'android'
  this.x = x;
  this.y = y;
  this.mode = 'P2P';          // 'Auto' | 'GW' | 'P2P' | 'Pure Relay'
  this.channel = 'CH_1';
  this.locked = false;        // iOS background/locked screen
  // Kill switches
  this.wanOff = false;
  this.mcOff  = false;
  this.bleOff = false;
  // Mesh routing state
  this.peers   = {};          // endpointName -> {gwHops, reportedParent, rssi, ts}
  this.seenIds = {};          // pid -> true  (using object as cheap set)
  this.seenOrder = [];
  this.gwHops = 255;
  this.bestParent = '';
  // Per-link ctrl throttle
  this.ctrlUntil = {};        // 'toId' -> ms
  // Per-link, per-talker jitter buffers (toId -> senderId -> [pktId,...])
  // Simultaneous talkers each get an independent LINK_Q_MAX-frame window per link
  this.jitterBuffers = {};
  // PTT
  this.pttHeld   = false;
  this.pttLatched = false;
  // Stats
  this.txCount     = 0;
  this.rxCount     = 0;   // voice RX played (channel match, via BLE)
  this.rxIgnCount  = 0;   // voice RX ignored (channel mismatch)
  this.rxEchoCount = 0;   // voice RX suppressed (WAN echo duplicate)
  this.relCount    = 0;
  this.drpCount    = 0;
  // WAN echo suppression: pids already delivered via simulated LiveKit WAN
  this.wanDelivered = {};
  // BLE gateway auth proxy (0x03 AUTH_REQ / AUTH_RES)
  this.authState   = 'none'; // 'none' | 'pending' | 'ok' | 'fail'
  this.authCount   = 0;      // AUTH_REQs proxied (for GW nodes)
  this.pendingAuth = {};     // reqId -> { ts }
  // Visual timers
  this.rxFlashMs    = 0;
  this.rxIgnFlashMs = 0;
  this.txFlashMs    = 0;
  // Auto-mode GW state (dynamic promotion/demotion with failover delay)
  this._autoGwActive   = true;   // Auto nodes start promoted to GW when WAN is on
  this._wanWasOff      = false;  // prev-tick wanOff, to detect edges
  this._autoGwDemoteAt = 0;      // simulated ms timestamp to finalise demotion
  // Tier / WAN quota / proxy / role-switch / suspension state (shared block)
  this.engine = SIM_ENV;
  initTierState(this);
}

SimNode.prototype = {
  // Only PRO can be a gateway; a gateway without WAN runs as P2P once the role switch lands (a89a520)
  get isGW() {
    if (this.tier !== 'PRO') return false;
    if (this.mode !== 'GW' && this.mode !== 'Auto') return false;
    return this._autoGwActive;
  },
  get endpointName() {
    return this.isGW ? ('GW:' + this.name) : this.name;
  },
  get activeChannel() {
    if (this.mode === 'Pure Relay' || this.tier === 'RELAY') return '';
    if (this.tier === 'FREE' && this.channel && !isFreeChannel(this.channel) && !this.t2Admitted) return '';
    return this.channel;
  },
  get micLive() {
    return (this.pttHeld || this.pttLatched) && this.activeChannel !== '' && !this.bleOff && !this.suspended;
  },
  // Android adaptive PHY: S8 when no channel (pure relay), S2 when on channel
  get codedOption() { return this.activeChannel === '' ? 'S8' : 'S2'; },

  recomputeRoute: function() {
    if (this.isGW) { this.gwHops = 0; this.bestParent = this.endpointName; return; }
    var now = Date.now(), bestHop = 255, bestScore = -Infinity, chosen = '';
    var me = this.endpointName;
    for (var nm in this.peers) {
      var p = this.peers[nm];
      if ((now - p.ts) > PEER_TTL_MS) continue;
      if (p.reportedParent === me) continue;      // avoid loops
      if (p.gwHops >= 254) continue;
      // Only route to peers reachable via a direct physical link
      var peerNode = nodes.find(function(n) { return n.endpointName === nm; });
      if (!peerNode || !getLinkInfo(this, peerNode)) continue;
      var cHop = p.gwHops + 1;
      var sc = p.rssi + (nm === this.bestParent ? 15 : 0);  // 15 dBm hysteresis
      if (cHop < bestHop || (cHop === bestHop && sc > bestScore)) {
        bestHop = cHop; bestScore = sc; chosen = nm;
      }
    }
    this.gwHops = bestHop; this.bestParent = chosen;
  },

  markSeen: function(pid) {
    if (this.seenIds[pid]) return false;
    this.seenIds[pid] = true;
    this.seenOrder.push(pid);
    while (this.seenOrder.length > PID_RING) {
      delete this.seenIds[this.seenOrder.shift()];
    }
    return true;
  },

  buildPacket: function(type, ttl, pid, body) {
    this.recomputeRoute();
    return { type: type, ttl: ttl, pid: pid,
             flags: this.isGW ? 1 : 0,
             gwHops: this.gwHops,
             sender: this.endpointName,
             ch: this.activeChannel,
             body: body };
  },

  sendHello: function() {
    if (this.bleOff || this.suspended) return;
    var pid = ++pktCounter;
    this.markSeen(pid);
    this.recomputeRoute();
    var pkt = this.buildPacket(0x01, MAX_TTL, pid, this.bestParent);
    this.floodPacket(pkt, null);
  },

  sendVoice: function() {
    if (!this.micLive) return;
    var pid = ++pktCounter;
    this.markSeen(pid);
    // 20 ms frame at 8 kHz; Android captures at CAPTURE_RATE and resamples down natively
    var frame = { sr: VOICE_SAMPLE_RATE, n: FRAME_SAMPLES, cap: CAPTURE_RATE[this.platform] || VOICE_SAMPLE_RATE };
    var pkt = this.buildPacket(0x02, MAX_TTL, pid, frame);
    this.txCount++;
    this.txFlashMs = Date.now();
    addLog('TX', this.name + ' [' + this.activeChannel + '] pid=' + pid);
    // In a LiveKit room: audio track to members (BLE copy echo-suppressed), TOPIC_DOWN to wanters
    decorateVoice(this, pkt);   // PIN tag + noWan/flood txFlags
    wanTalk(this, pkt);
    this.floodPacket(pkt, null);
  },

  sendAuthReq: function() {
    if (this.wanOff === false) return; // only offline nodes need proxy auth
    if (this.authState === 'ok' || this.authState === 'pending') return;
    var reqId = 'req-' + this.id + '-' + (++pktCounter);
    this.pendingAuth[reqId] = { ts: Date.now() };
    this.authState = 'pending';
    var pid = ++pktCounter;
    this.markSeen(pid);
    var pkt = this.buildPacket(0x03, MAX_TTL, pid,
      { type: 'AUTH_REQ', reqId: reqId, username: this.name });
    this.floodPacket(pkt, null);
    addLog('SYS', this.name + ' AUTH_REQ via BLE proxy reqId=' + reqId);
  },

  floodPacket: function(pkt, excludeNode) {
    var now = Date.now();
    var isVoice = (pkt.type === 0x02);
    this.recomputeRoute();
    // Downstream (FLAG_GW) and WAN-injected (FLAG_WAN, native mustFlood) frames always flood
    var isUpstream = isVoice && !this.isGW && this.bestParent !== '' && !(pkt.flags & (FLAG_GW | FLAG_WAN | FLAG_FLOOD));
    var links = getLinksForNode(this);

    var parentNode = null;
    if (isUpstream) {
      // Send upstream toward bestParent for GW routing; fall through to also deliver locally
      // to all direct neighbors so adjacent P2P peers (e.g. two adjacent iOS nodes) receive
      // voice without waiting for the GW relay round-trip (fixes adjacent iOS-to-iOS delivery).
      parentNode = getNodeByEpName(this.bestParent);
      if (parentNode) {
        var pl = null;
        for (var i = 0; i < links.length; i++) {
          var o = links[i].a === this ? links[i].b : links[i].a;
          if (o === parentNode) { pl = links[i]; break; }
        }
        if (pl && parentNode !== excludeNode) {
          this._enqueue(pkt, parentNode, pl.transport);
        }
      }
    }

    // Flood to all direct neighbors: downstream/hello mode floods all; upstream mode floods
    // all non-parent links so adjacent P2P peers on a shared BLE/MC link receive directly.
    for (var j = 0; j < links.length; j++) {
      var other = links[j].a === this ? links[j].b : links[j].a;
      if (other === excludeNode) continue;
      if (isUpstream && other === parentNode) continue;  // already sent to parent above
      // Hello-packet throttle only (0x01): one hello per CTRL_GAP_MS per link
      // 0x02 voice and 0x03 auth packets must not be throttled
      if (pkt.type === 0x01) {
        var until = this.ctrlUntil[other.id] || 0;
        if (now < until) continue;
        this.ctrlUntil[other.id] = now + CTRL_GAP_MS;
      }
      this._enqueue(pkt, other, links[j].transport);
    }
  },

  _enqueue: function(pkt, toNode, transport) {
    var lKey = '' + toNode.id;
    var sKey = pkt.sender || '_ctrl';
    if (!this.jitterBuffers[lKey]) this.jitterBuffers[lKey] = {};
    var talkerQ = this.jitterBuffers[lKey];
    if (!talkerQ[sKey]) talkerQ[sKey] = [];
    var q = talkerQ[sKey];
    // Per-talker cap: each sender gets independent LINK_Q_MAX frames per link
    // so simultaneous talkers never starve each other
    while (q.length >= LINK_Q_MAX) {
      q.shift();
      this.drpCount++;
    }
    var dist = nodeDist(this, toNode);
    var travelMs = TRAVEL_BASE_MS + dist * TRAVEL_PER_M;
    var fp = {
      id: ++pktCounter,
      fromId: this.id, toId: toNode.id,
      transport: transport,
      pktType: pkt.type,
      sender: sKey,
      startMs: Date.now(),
      travelMs: travelMs,
      pkt: { type: pkt.type, ttl: pkt.ttl, pid: pkt.pid,
             flags: pkt.flags, gwHops: pkt.gwHops,
             sender: pkt.sender, ch: pkt.ch, body: pkt.body, tag: pkt.tag || 0 }
    };
    q.push(fp.id);
    inFlight.push(fp);
  },

  handleIncoming: function(pkt, fromNode) {
    if (!this.markSeen(pkt.pid)) {
      // Duplicate. A voice frame already heard through LiveKit is the WAN echo of this BLE copy.
      if (pkt.type === 0x02 && this.wanDelivered[pkt.pid]) {
        this.rxEchoCount++;
        delete this.wanDelivered[pkt.pid];
        bump(SIM_ENV, 'echoSuppressed');
      }
      return;
    }

    // Update peer routing table (skips self incl. previous name, and WAN-injected talkers)
    if (notePeer(this, pkt, computeRssi(this, fromNode), Date.now())) this.recomputeRoute();

    // Receive voice — distinguish channel match vs echo suppression vs mismatch
    if (pkt.type === 0x02 && !isSelf(this, pkt.sender) && pkt.ch) {
      if (this.activeChannel !== '' && pkt.ch.toLowerCase() === this.activeChannel.toLowerCase()) {
        var echoBefore = this.rxEchoCount;
        if (pinRejects(this, pkt)) {
          addLog('RX?', this.name + ' PIN-dropped [' + pkt.ch + '] from ' + pkt.sender + ' (tag mismatch)');
        } else {
          playVoice(this, pkt, false);
          if (this.rxEchoCount > echoBefore) {
            addLog('RX?', this.name + ' echo-suppressed [' + pkt.ch + '] from ' + pkt.sender + ' (WAN dup)');
          } else {
            this.rxFlashMs = Date.now();
            addLog('RX♪', this.name + ' played [' + pkt.ch + '] from ' + pkt.sender);
          }
        }
      } else if (this.activeChannel !== '') {
        this.rxIgnCount++;
        this.rxIgnFlashMs = Date.now();
        addLog('RX?', this.name + ' ignored [' + pkt.ch + '] (on ' + this.activeChannel + ')');
      }
      wanTapMesh(this, pkt);
    }

    // Tier / WAN-sharing control messages (STATUS, PROXY_WAN_*)
    if (pkt.type === 0x03 && pkt.body && pkt.body.type && pkt.body.type !== 'AUTH_REQ' && pkt.body.type !== 'AUTH_RES') {
      onControl(this, pkt.body, pkt.sender);
    }

    // BLE Gateway Auth Proxy: 0x03 AUTH_REQ / AUTH_RES
    if (pkt.type === 0x03 && pkt.body) {
      var body = pkt.body;
      if (body.type === 'AUTH_REQ' && this.isGW && !this.wanOff) {
        // This GW node proxies the request to the server (simulated instant success)
        this.authCount++;
        var pid2 = ++pktCounter;
        this.markSeen(pid2);
        var res = this.buildPacket(0x03, MAX_TTL, pid2, {
          type: 'AUTH_RES', reqId: body.reqId, ok: true,
          token: 'sim-token-' + Date.now(), username: body.username
        });
        this.floodPacket(res, fromNode);
        addLog('SYS', this.name + ' GW-proxied AUTH for ' + body.username);
      } else if (body.type === 'AUTH_RES') {
        var req = this.pendingAuth[body.reqId];
        if (req) {
          this.authState = body.ok ? 'ok' : 'fail';
          delete this.pendingAuth[body.reqId];
          addLog('SYS', this.name + ' AUTH ' + (body.ok ? 'OK ✓' : 'FAIL ✗') + ' via GW proxy');
        }
      }
    }

    // Relay if TTL > 1
    if (pkt.ttl > 1) {
      // GW re-floods voice downstream with flags bit0 set so relay nodes flood instead of upstream-route
      var downFlags = (this.isGW && pkt.type === 0x02) ? (pkt.flags | 1) : pkt.flags;
      var rel = { type: pkt.type, ttl: pkt.ttl - 1, pid: pkt.pid,
                  flags: downFlags, gwHops: pkt.gwHops,
                  sender: pkt.sender, ch: pkt.ch, body: pkt.body, tag: pkt.tag || 0 };
      this.relCount++;
      this.floodPacket(rel, fromNode);
    }
  }
};

// ═══════════════════════════════════════════════════════════════════════════
//  LINK PHYSICS  (distance-based, matches exact native ranges)
// ═══════════════════════════════════════════════════════════════════════════
function nodeDist(a, b) {
  var dx = a.x - b.x, dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

function computeRssi(rx, tx) {
  return Math.max(-100, Math.round(-40 - nodeDist(rx, tx) * 0.08));
}

function getLinkInfo(a, b) {
  var isAndA = a.platform === 'android';
  var isAndB = b.platform === 'android';
  var dist = nodeDist(a, b);

  if (isAndA && isAndB) {
    if (a.bleOff || b.bleOff) return null;
    // S8 (600m) if either has no channel (Pure Relay); S2 (300m) if both on a channel
    var useS8 = (a.activeChannel === '' || b.activeChannel === '');
    var tr = useS8 ? 'S8' : 'S2';
    return dist <= RANGE[tr] ? { transport: tr } : null;
  }

  if (!isAndA && !isAndB) {
    // iOS ↔ iOS
    // MC (~200m) if both foreground and WiFi/AWDL not disabled (a suspended app is never foreground)
    var mcOk = !a.locked && !a.mcOff && !b.locked && !b.mcOff && !a.bleOff && !b.bleOff &&
               !a.suspended && !b.suspended;
    if (mcOk && dist <= RANGE['MC']) return { transport: 'MC' };
    // BLE 1M fallback (~100m) when locked or WiFi disabled
    if (!a.bleOff && !b.bleOff && dist <= RANGE['1M']) return { transport: '1M' };
    return null;
  }

  // iOS ↔ Android: BLE 1M only (~100m)
  if (a.bleOff || b.bleOff) return null;
  return dist <= RANGE['1M'] ? { transport: '1M' } : null;
}

function getLinksForNode(node) {
  var links = [];
  for (var i = 0; i < nodes.length; i++) {
    if (nodes[i] === node) continue;
    var info = getLinkInfo(node, nodes[i]);
    if (info) links.push({ a: node, b: nodes[i], transport: info.transport });
  }
  return links;
}

function getAllLinks() {
  var links = [];
  for (var i = 0; i < nodes.length; i++) {
    for (var j = i + 1; j < nodes.length; j++) {
      var info = getLinkInfo(nodes[i], nodes[j]);
      if (info) links.push({ a: nodes[i], b: nodes[j], transport: info.transport });
    }
  }
  return links;
}

function getNodeByEpName(epName) {
  for (var i = 0; i < nodes.length; i++) {
    if (nodes[i].endpointName === epName) return nodes[i];
  }
  return null;
}

function getNodeById(id) {
  for (var i = 0; i < nodes.length; i++) {
    if (nodes[i].id === id) return nodes[i];
  }
  return null;
}

// ═══════════════════════════════════════════════════════════════════════════
//  SIMULATION TICK  (runs every 20 ms)
// ═══════════════════════════════════════════════════════════════════════════
function simTick() {
  var now = Date.now();

  // GW <-> P2P role switches (Auto and GW modes; a gateway without WAN runs as P2P)
  for (var ri = 0; ri < nodes.length; ri++) roleTick(nodes[ri], now);

  // Timers (proxy connects, repeated hellos, LiveKit latency)
  if (scheduled.length) {
    var due = scheduled.filter(function(s) { return s.at <= now; });
    if (due.length) {
      scheduled = scheduled.filter(function(s) { return s.at > now; });
      due.sort(function(a, b) { return a.at - b.at; });
      for (var si = 0; si < due.length; si++) due[si].fn();
    }
  }

  // JS bridge tick per node every BRIDGE_TICK_MS (STATUS, quota, T2-via-T1 proxy)
  for (var bi = 0; bi < nodes.length; bi++) {
    var bn = nodes[bi];
    if (bridgeTimers[bn.id] === undefined) bridgeTimers[bn.id] = now - ((bn.id * 137) % BRIDGE_TICK_MS);
    if (now - bridgeTimers[bn.id] >= BRIDGE_TICK_MS) { bridgeTimers[bn.id] = now; bridgeTick(bn); }
  }

  // Hello timer per node (every 2.5 s)
  for (var i = 0; i < nodes.length; i++) {
    var n = nodes[i];
    if (!helloTimers[n.id]) helloTimers[n.id] = now - Math.floor(Math.random() * HELLO_MS);
    if (now - helloTimers[n.id] >= HELLO_MS) {
      helloTimers[n.id] = now;
      n.sendHello();
    }
  }

  // Voice timer per active PTT node (every 20 ms)
  for (var v = 0; v < nodes.length; v++) {
    var vn = nodes[v];
    if (!vn.micLive) continue;
    if (!voiceTimers[vn.id]) voiceTimers[vn.id] = now;
    if (now - voiceTimers[vn.id] >= VOICE_MS) {
      voiceTimers[vn.id] = now;
      vn.sendVoice();
    }
  }

  // Process arrived in-flight packets
  var stillInFlight = [];
  for (var k = 0; k < inFlight.length; k++) {
    var fp = inFlight[k];
    if ((now - fp.startMs) < fp.travelMs) { stillInFlight.push(fp); continue; }

    var fromNode = getNodeById(fp.fromId);
    var toNode   = getNodeById(fp.toId);
    if (!fromNode || !toNode) continue;

    // Remove from sender's per-talker jitter buffer
    var jbLink = fromNode.jitterBuffers['' + toNode.id];
    if (jbLink) {
      var jbTalker = jbLink[fp.sender];
      if (jbTalker) { var idx = jbTalker.indexOf(fp.id); if (idx !== -1) jbTalker.splice(idx, 1); }
    }

    // Check link still valid (kill-switch may have fired)
    if (!getLinkInfo(fromNode, toNode)) continue;

    // A suspended iOS peer leaves the frame in our per-link BLE queue until it wakes
    if (toNode.suspended) { holdPacket(fromNode, toNode, fp); continue; }
    toNode.handleIncoming(fp.pkt, fromNode);
  }
  // (packets queued by handleIncoming during the loop are visited too and kept in stillInFlight)
  inFlight = stillInFlight;

  // Prune very stale peers, ctrl throttle, wanDelivered, and pending auth entries
  for (var p = 0; p < nodes.length; p++) {
    var pn = nodes[p];
    for (var nm in pn.peers) {
      if ((now - pn.peers[nm].ts) > PEER_TTL_MS + 2000) delete pn.peers[nm];
    }
    for (var ck in pn.ctrlUntil) {
      if (now > pn.ctrlUntil[ck] + 5000) delete pn.ctrlUntil[ck];
    }
    // Expire WAN-delivered echo markers (values are boolean true; pruned after voice is processed)
    // No explicit timer needed: each wanDelivered[pid] is consumed on first BLE arrival
    // Reset pending auth if no response after 10s
    for (var rai in pn.pendingAuth) {
      if (now - pn.pendingAuth[rai].ts > 10000) {
        delete pn.pendingAuth[rai];
        if (pn.authState === 'pending') pn.authState = 'none';
      }
    }
  }

  // (GW <-> P2P role switches run in roleTick at the top of simTick)
  domDirty = true;
}

// ═══════════════════════════════════════════════════════════════════════════
//  CANVAS RENDERING
// ═══════════════════════════════════════════════════════════════════════════
var canvas = document.getElementById('canvas');
var ctx = canvas.getContext('2d');

function resizeCanvas() {
  var wrap = document.getElementById('canvas-wrap');
  canvas.width  = wrap.clientWidth;
  canvas.height = wrap.clientHeight;
}

function worldToScreen(wx, wy) {
  return { x: (wx - viewOffX) * viewScale, y: (wy - viewOffY) * viewScale };
}
function screenToWorld(sx, sy) {
  return { x: sx / viewScale + viewOffX, y: sy / viewScale + viewOffY };
}

var NODE_R = 22;
var GOLD = '#D4AF37';

function hitTestNode(sx, sy) {
  for (var i = nodes.length - 1; i >= 0; i--) {
    var sp = worldToScreen(nodes[i].x, nodes[i].y);
    var dx = sx - sp.x, dy = sy - sp.y;
    if (dx * dx + dy * dy <= (NODE_R + 4) * (NODE_R + 4)) return nodes[i];
  }
  return null;
}

function fitView() {
  if (nodes.length === 0) return;
  var minX = nodes[0].x, maxX = nodes[0].x, minY = nodes[0].y, maxY = nodes[0].y;
  for (var i = 1; i < nodes.length; i++) {
    if (nodes[i].x < minX) minX = nodes[i].x; if (nodes[i].x > maxX) maxX = nodes[i].x;
    if (nodes[i].y < minY) minY = nodes[i].y; if (nodes[i].y > maxY) maxY = nodes[i].y;
  }
  var margin = 80, W = canvas.width, H = canvas.height;
  var rangeX = maxX - minX || 400, rangeY = maxY - minY || 300;
  var scaleX = (W - 2 * margin) / rangeX, scaleY = (H - 2 * margin) / rangeY;
  viewScale = Math.min(scaleX, scaleY, 1.5, Math.max(0.3, Math.min(scaleX, scaleY)));
  viewOffX = (minX + maxX) / 2 - W / (2 * viewScale);
  viewOffY = (minY + maxY) / 2 - H / (2 * viewScale);
}

function drawGrid() {
  var step = 100;
  ctx.strokeStyle = 'rgba(255,255,255,0.04)';
  ctx.lineWidth = 1;
  var tl = screenToWorld(0, 0), br = screenToWorld(canvas.width, canvas.height);
  var startX = Math.floor(tl.x / step) * step, startY = Math.floor(tl.y / step) * step;
  ctx.beginPath();
  for (var x = startX; x <= br.x; x += step) {
    var sx = worldToScreen(x, 0).x; ctx.moveTo(sx, 0); ctx.lineTo(sx, canvas.height);
  }
  for (var y = startY; y <= br.y; y += step) {
    var sy = worldToScreen(0, y).y; ctx.moveTo(0, sy); ctx.lineTo(canvas.width, sy);
  }
  ctx.stroke();
  // scale bar: 100m
  var barStart = worldToScreen(0, 0), barEnd = worldToScreen(100, 0);
  var barW = barEnd.x - barStart.x;
  if (barW > 10) {
    ctx.strokeStyle = 'rgba(255,255,255,0.3)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(20, canvas.height - 20); ctx.lineTo(20 + barW, canvas.height - 20); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.4)'; ctx.font = '10px monospace'; ctx.textAlign = 'left';
    ctx.fillText('100m', 20, canvas.height - 25);
  }
}

function drawLink(link) {
  var a = link.a, b = link.b, tr = link.transport;
  var sa = worldToScreen(a.x, a.y), sb = worldToScreen(b.x, b.y);
  var hasTraffic = false;
  for (var i = 0; i < inFlight.length; i++) {
    var fp = inFlight[i];
    if ((fp.fromId === a.id && fp.toId === b.id) || (fp.fromId === b.id && fp.toId === a.id)) { hasTraffic = true; break; }
  }
  var col = COLOR[tr];
  ctx.strokeStyle = hasTraffic ? col : col + '44';
  ctx.lineWidth = hasTraffic ? 2.5 : 1.5;
  ctx.setLineDash([]);
  ctx.beginPath(); ctx.moveTo(sa.x, sa.y); ctx.lineTo(sb.x, sb.y); ctx.stroke();

  // Static arrowheads on both ends to show bidirectionality
  drawStaticArrow(sa, sb, col + '66');
  drawStaticArrow(sb, sa, col + '66');

  // Queue depth label — sum all per-talker jitter buffers for this link
  function linkQDepth(node, otherId) {
    var jb = node.jitterBuffers['' + otherId];
    if (!jb) return 0;
    var total = 0;
    for (var sk in jb) total += jb[sk].length;
    return total;
  }
  var qA = linkQDepth(a, b.id), qB = linkQDepth(b, a.id);
  var mx = (sa.x + sb.x) / 2, my = (sa.y + sb.y) / 2;
  if (qA > 0 || qB > 0) {
    ctx.fillStyle = (qA >= 7 || qB >= 7) ? '#ef4444' : '#fbbf24';
    ctx.font = '10px monospace'; ctx.textAlign = 'center';
    ctx.fillText('Q' + Math.max(qA, qB), mx, my - 6);
  }
  // Frames held for a suspended iOS peer (per-link BLE tx queue)
  var hA = (a.bleHold[b.id] || []).length, hB = (b.bleHold[a.id] || []).length;
  if (hA > 0 || hB > 0) {
    ctx.fillStyle = '#c084fc'; ctx.font = 'bold 10px monospace'; ctx.textAlign = 'center';
    ctx.fillText('H' + Math.max(hA, hB), mx, my - 18);
  }

  // Transport type label
  ctx.font = '10px monospace';
  ctx.fillStyle = col + 'cc';
  ctx.textAlign = 'center';
  ctx.fillText(tr, mx, my + (qA > 0 || qB > 0 ? 14 : 4));
}

function drawStaticArrow(from, to, color) {
  var t = 0.75;
  var x = from.x + (to.x - from.x) * t, y = from.y + (to.y - from.y) * t;
  var angle = Math.atan2(to.y - from.y, to.x - from.x);
  ctx.save(); ctx.translate(x, y); ctx.rotate(angle);
  ctx.beginPath(); ctx.moveTo(5, 0); ctx.lineTo(-4, -4); ctx.lineTo(-4, 4); ctx.closePath();
  ctx.fillStyle = color; ctx.fill(); ctx.restore();
}

function drawGwCloud(node) {
  if (node.wanOff) return;
  var sp = worldToScreen(node.x, node.y);
  var cx = canvas.width - 50, cy = 36;
  ctx.strokeStyle = '#22c55e88'; ctx.lineWidth = 1.5; ctx.setLineDash([5, 4]);
  ctx.beginPath(); ctx.moveTo(sp.x, sp.y - NODE_R); ctx.lineTo(cx, cy + 12); ctx.stroke();
  ctx.setLineDash([]);
  ctx.font = '20px sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('\\u2601\\uFE0F', cx, cy + 8);
  ctx.font = '10px monospace'; ctx.fillStyle = '#22c55e'; ctx.fillText('Cloud', cx, cy + 24);
}

function drawPacketDot(fp) {
  var fromNode = getNodeById(fp.fromId), toNode = getNodeById(fp.toId);
  if (!fromNode || !toNode) return;
  var prog = Math.min(1, (Date.now() - fp.startMs) / fp.travelMs);
  var sa = worldToScreen(fromNode.x, fromNode.y), sb = worldToScreen(toNode.x, toNode.y);
  var x = sa.x + (sb.x - sa.x) * prog, y = sa.y + (sb.y - sa.y) * prog;
  var col = COLOR[fp.transport];
  var r = fp.pktType === 0x02 ? 5 : 3;

  // Glow halo for voice
  if (fp.pktType === 0x02) {
    ctx.beginPath(); ctx.arc(x, y, r + 4, 0, Math.PI * 2);
    ctx.fillStyle = col + '33'; ctx.fill();
  }
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = col; ctx.fill();

  // Direction arrowhead at ~55% progress
  if (prog > 0.4 && prog < 0.75) {
    var angle = Math.atan2(sb.y - sa.y, sb.x - sa.x);
    ctx.save(); ctx.translate(x, y); ctx.rotate(angle);
    ctx.beginPath(); ctx.moveTo(7, 0); ctx.lineTo(-5, -4); ctx.lineTo(-5, 4); ctx.closePath();
    ctx.fillStyle = col; ctx.fill(); ctx.restore();
  }
}

// Shortest radio path between two nodes as a list of nodes, or null when out of reach.
function radioPath(from, to) {
  var queue = [[from]], seen = {};
  seen[from.id] = true;
  while (queue.length) {
    var path = queue.shift(), links = getLinksForNode(path[path.length - 1]);
    for (var i = 0; i < links.length; i++) {
      var next = links[i].b;
      if (seen[next.id]) continue;
      if (next === to) return path.concat(next);
      seen[next.id] = true;
      queue.push(path.concat(next));
    }
  }
  return null;
}

function pointAlong(points, t) {
  var lengths = [], total = 0, i;
  for (i = 1; i < points.length; i++) {
    lengths.push(Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y));
    total += lengths[i - 1];
  }
  var left = t * total;
  for (i = 0; i < lengths.length; i++) {
    if (left <= lengths[i] && lengths[i] > 0) {
      var f = left / lengths[i];
      return { x: points[i].x + (points[i + 1].x - points[i].x) * f, y: points[i].y + (points[i + 1].y - points[i].y) * f };
    }
    left -= lengths[i];
  }
  return points[points.length - 1];
}

// WAN bridges: carrier -> carried PRO along the radio path, with packet pulses both ways and a hop badge.
function drawBridges() {
  var now = Date.now();
  for (var c = 0; c < nodes.length; c++) {
    var car = nodes[c], col = isRelayNode(car) ? GOLD : '#22d3ee', index = 0;
    for (var k in car.proxies) {
      var proxy = car.proxies[k], user = findNodeByName(SIM_ENV, proxy.t2);
      var path = user && radioPath(car, user);
      index++;
      if (!path) continue;
      var points = path.map(function(n) { return worldToScreen(n.x, n.y); });
      ctx.strokeStyle = proxy.live ? col + 'aa' : col + '44';
      ctx.lineWidth = 2; ctx.setLineDash([3, 4]);
      ctx.beginPath(); ctx.moveTo(points[0].x, points[0].y);
      for (var i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
      ctx.stroke(); ctx.setLineDash([]);
      if (!proxy.live) continue;
      var t = (now / 1400 + index * 0.13) % 1;
      [pointAlong(points, t), pointAlong(points, 1 - ((t + 0.5) % 1))].forEach(function(dot) {
        ctx.beginPath(); ctx.arc(dot.x, dot.y, 7, 0, Math.PI * 2); ctx.fillStyle = col + '33'; ctx.fill();
        ctx.beginPath(); ctx.arc(dot.x, dot.y, 3.5, 0, Math.PI * 2); ctx.fillStyle = col; ctx.fill();
      });
      var end = points[points.length - 1], hops = path.length - 1;
      ctx.fillStyle = '#000'; ctx.fillRect(end.x + NODE_R - 6, end.y - NODE_R - 6, 24, 13);
      ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.strokeRect(end.x + NODE_R - 6, end.y - NODE_R - 6, 24, 13);
      ctx.font = 'bold 9px monospace'; ctx.fillStyle = col; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(hops + 'H', end.x + NODE_R + 6, end.y - NODE_R + 1);
    }
  }
  ctx.textBaseline = 'alphabetic';
}

// Double beat, 0..1, resting between beats.
function heartbeat(now) {
  var t = now % 1150;
  if (t < 260) return Math.sin(t / 260 * Math.PI);
  if (t < 520) return 0.75 * Math.sin((t - 260) / 260 * Math.PI);
  return 0;
}

// A Relay: black disc, gold border and heartbeat ring; with WAN it is a PROXNODE GW with its bridged count.
function drawRelayNode(node, sp, now) {
  var r = NODE_R, online = hasWan(node) && !node.bleOff, beat = online ? heartbeat(now) : 0;
  ctx.beginPath(); ctx.arc(sp.x, sp.y, r + 6 + beat * 7, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(212,175,55,' + (0.25 + beat * 0.55) + ')'; ctx.lineWidth = 2; ctx.stroke();
  if (node.id === selectedId || node.id === hoverNodeId) {
    ctx.beginPath(); ctx.arc(sp.x, sp.y, r + 17, 0, Math.PI * 2);
    ctx.strokeStyle = node.id === selectedId ? '#fff' : '#94a3b8'; ctx.lineWidth = 1.5; ctx.stroke();
  }
  ctx.beginPath(); ctx.arc(sp.x, sp.y, r, 0, Math.PI * 2);
  ctx.fillStyle = '#000'; ctx.fill();
  ctx.strokeStyle = node.bleOff ? '#374151' : GOLD; ctx.lineWidth = 3; ctx.stroke();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = 'bold 15px sans-serif'; ctx.fillStyle = GOLD; ctx.fillText('R', sp.x, sp.y);
  ctx.textBaseline = 'top';
  ctx.font = 'bold 11px sans-serif'; ctx.fillStyle = '#fff'; ctx.fillText(node.name, sp.x, sp.y + r + 10);
  ctx.font = 'bold 10px monospace'; ctx.fillStyle = online ? GOLD : '#f59e0b';
  ctx.fillText(bridgedCount(node) + ' / ' + MAX_RELAY_PROXIES + ' BRIDGED', sp.x, sp.y + r + 23);
  ctx.textBaseline = 'bottom';
  ctx.fillText(online ? 'PROXNODE GW' : 'RELAY (no WAN)', sp.x, sp.y - r - 11);
}

function drawNode(node) {
  var sp = worldToScreen(node.x, node.y);
  var now = Date.now(), r = NODE_R;
  if (isRelayNode(node)) { drawRelayNode(node, sp, now); return; }

  // RX flash: green = channel played, amber = channel ignored
  if (now - node.rxFlashMs < 400) {
    var alpha = 0.5 * (1 - (now - node.rxFlashMs) / 400);
    ctx.beginPath(); ctx.arc(sp.x, sp.y, r + 12, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(34,197,94,' + alpha + ')'; ctx.fill();
  }
  if (now - node.rxIgnFlashMs < 400) {
    var alphaIgn = 0.45 * (1 - (now - node.rxIgnFlashMs) / 400);
    ctx.beginPath(); ctx.arc(sp.x, sp.y, r + 10, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(251,191,36,' + alphaIgn + ')'; ctx.fill();
  }

  // TX / PTT pulse (red ring)
  if (node.micLive) {
    var pulse = (Math.sin(now / 120) + 1) * 0.5;
    ctx.beginPath(); ctx.arc(sp.x, sp.y, r + 8 + pulse * 5, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(239,68,68,' + (0.5 + pulse * 0.5) + ')'; ctx.lineWidth = 2.5; ctx.stroke();
  }

  // Selection ring
  if (node.id === selectedId) {
    ctx.beginPath(); ctx.arc(sp.x, sp.y, r + 5, 0, Math.PI * 2);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5; ctx.stroke();
  }

  // Hover ring
  if (node.id === hoverNodeId && node.id !== selectedId) {
    ctx.beginPath(); ctx.arc(sp.x, sp.y, r + 5, 0, Math.PI * 2);
    ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 1.5; ctx.stroke();
  }

  // Node fill
  var baseCol = node.platform === 'ios' ? '#3b82f6' : '#22c55e';
  var fillCol = node.isGW ? '#d97706' : baseCol;
  if (node.bleOff) fillCol = '#374151';

  var grad = ctx.createRadialGradient(sp.x - r * 0.3, sp.y - r * 0.3, 2, sp.x, sp.y, r);
  grad.addColorStop(0, fillCol + 'ff');
  grad.addColorStop(1, fillCol + '88');
  ctx.beginPath(); ctx.arc(sp.x, sp.y, r, 0, Math.PI * 2);
  ctx.fillStyle = grad; ctx.fill();
  ctx.strokeStyle = node.isGW ? '#fbbf24' : 'rgba(255,255,255,0.2)';
  ctx.lineWidth = node.isGW ? 2 : 1; ctx.stroke();

  // Kill-switch corner indicators
  var dotX = sp.x + r - 5, dotY = sp.y - r + 5;
  if (node.wanOff)  { ctx.beginPath(); ctx.arc(dotX, dotY, 4, 0, Math.PI*2); ctx.fillStyle='#ef4444'; ctx.fill(); dotX -= 11; }
  if (node.mcOff)   { ctx.beginPath(); ctx.arc(dotX, dotY, 4, 0, Math.PI*2); ctx.fillStyle='#8b5cf6'; ctx.fill(); dotX -= 11; }
  if (node.bleOff)  { ctx.beginPath(); ctx.arc(dotX, dotY, 4, 0, Math.PI*2); ctx.fillStyle='#6b7280'; ctx.fill(); }
  if (node.locked)  {
    ctx.font = '10px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('\\uD83D\\uDD12', sp.x - r + 7, sp.y - r + 7);
  }

  // Platform emoji (dimmed with a sleep mark while suspended)
  ctx.font = '14px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.globalAlpha = node.suspended ? 0.35 : 1;
  ctx.fillText(node.platform === 'ios' ? '\\uD83D\\uDCF1' : '\\uD83E\\uDD16', sp.x, sp.y);
  ctx.globalAlpha = 1;
  if (node.suspended) { ctx.font = '12px sans-serif'; ctx.fillText('💤', sp.x + r - 2, sp.y + r - 6); }

  // Tier badge (P = PRO/T2, F = FREE/T1 with quota, R = RELAY/T0)
  var tierCol = node.tier === 'PRO' ? '#f59e0b' : node.tier === 'FREE' ? '#3b82f6' : '#64748b';
  ctx.beginPath(); ctx.arc(sp.x - r + 4, sp.y + r - 4, 7, 0, Math.PI * 2);
  ctx.fillStyle = '#0f172a'; ctx.fill(); ctx.strokeStyle = tierCol; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.font = 'bold 9px monospace'; ctx.fillStyle = tierCol;
  ctx.fillText(node.tier[0], sp.x - r + 4, sp.y + r - 3);

  // Name + mode labels
  ctx.font = 'bold 11px sans-serif'; ctx.fillStyle = '#fff';
  ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  ctx.fillText(node.name, sp.x, sp.y + r + 3);

  ctx.font = '10px monospace'; ctx.fillStyle = '#94a3b8';
  var modeLabel = node.mode + (node.activeChannel ? ' ' + node.activeChannel : '');
  if (node.tier === 'FREE') modeLabel += ' ' + node.wanQuotaMinutes.toFixed(1) + 'm';
  ctx.fillText(modeLabel, sp.x, sp.y + r + 15);

  // GwHops indicator
  if (node.gwHops < 255) {
    ctx.font = 'bold 10px monospace'; ctx.fillStyle = '#fbbf24';
    ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    ctx.fillText('\\u2197' + node.gwHops, sp.x, sp.y - r - 2);
  }
}

function drawLegend() {
  var x = 10, y = canvas.height - 155;
  ctx.fillStyle = 'rgba(15,23,42,0.85)'; ctx.fillRect(x, y, 155, 148);
  ctx.strokeStyle = '#334155'; ctx.lineWidth = 1; ctx.strokeRect(x, y, 155, 148);
  ctx.font = 'bold 11px monospace'; ctx.fillStyle = '#64748b'; ctx.textAlign = 'left';
  ctx.fillText('Transport Types', x + 8, y + 15);
  var items = [
    ['S8', 'BLE Coded S8  600m'],
    ['S2', 'BLE Coded S2  300m'],
    ['MC', 'MC/AWDL iOS   200m'],
    ['1M', 'BLE 1M cross  100m'],
    ['GW', 'GW Cloud uplink']
  ];
  ctx.beginPath(); ctx.arc(x + 16, y - 12, 5, 0, Math.PI * 2); ctx.strokeStyle = GOLD; ctx.lineWidth = 2; ctx.stroke();
  ctx.font = '10px monospace'; ctx.fillStyle = GOLD; ctx.fillText('Relay WAN gateway', x + 28, y - 8);
  items.forEach(function(item, i) {
    var ly = y + 32 + i * 23;
    ctx.beginPath(); ctx.arc(x + 16, ly, 5, 0, Math.PI * 2); ctx.fillStyle = COLOR[item[0]]; ctx.fill();
    ctx.font = '10px monospace'; ctx.fillStyle = '#cbd5e1'; ctx.fillText(item[1], x + 28, ly + 4);
  });
}

function renderCanvas() {
  resizeCanvas();
  var W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#000000'; ctx.fillRect(0, 0, W, H);
  drawGrid();

  var allLinks = getAllLinks();
  for (var i = 0; i < allLinks.length; i++) drawLink(allLinks[i]);

  for (var g = 0; g < nodes.length; g++) {
    if (nodes[g].isGW) drawGwCloud(nodes[g]);
  }

  drawBridges();
  for (var pc = 0; pc < nodes.length; pc++) {
    if (bridgedCount(nodes[pc]) > 0 && !nodes[pc].wanOff) drawGwCloud(nodes[pc]);
  }

  for (var f = 0; f < inFlight.length; f++) drawPacketDot(inFlight[f]);

  for (var n = 0; n < nodes.length; n++) drawNode(nodes[n]);

  drawLegend();
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
}

// ═══════════════════════════════════════════════════════════════════════════
//  DOM NODE LIST
// ═══════════════════════════════════════════════════════════════════════════
function renderNodeList() {
  var tbody = document.getElementById('node-tbody');
  if (!tbody) return;
  // Update existing rows or rebuild
  tbody.innerHTML = '';
  for (var i = 0; i < nodes.length; i++) {
    var n = nodes[i];
    var row = document.createElement('tr');
    if (n.id === selectedId) row.className = 'selected-row';
    row.innerHTML = buildNodeRow(n);
    tbody.appendChild(row);
  }
  attachRowHandlers();
}

function buildNodeRow(n) {
  var icon = n.platform === 'ios' ? '\\uD83D\\uDCF1' : '\\uD83E\\uDD16';
  var modes = ['Auto','GW','P2P','Pure Relay'];
  var modeOpts = modes.map(function(m) {
    return '<option' + (n.mode === m ? ' selected' : '') + '>' + m + '</option>';
  }).join('');
  var chOpts = CHANNELS.map(function(c) {
    return '<option value="' + c + '"' + (n.channel === c ? ' selected' : '') + '>' + (c || '\\u2014') + '</option>';
  }).join('');
  var tierOpts = ['PRO','FREE','RELAY'].map(function(t) {
    return '<option' + (n.tier === t ? ' selected' : '') + '>' + t + '</option>';
  }).join('');
  var quota = n.tier === 'FREE'
    ? '<span style="color:' + (n.wanQuotaMinutes > 0 ? (n.t2Admitted ? '#f59e0b' : '#93c5fd') : '#ef4444') + '">'
      + n.wanQuotaMinutes.toFixed(1) + 'm' + (n.t2Admitted ? ' ⏱' : '') + '</span>'
    : '<span style="color:#475569">' + (n.tier === 'PRO' ? '∞' : '—') + '</span>';

  var hops = n.gwHops < 255 ? n.gwHops : '\\u221E';
  var parent = n.bestParent || '\\u2014';
  var peerCnt = Object.keys(n.peers).length;

  return '<td class="node-name-td"><span class="plat-icon">' + icon + '</span>' + escHtml(n.name) + '</td>'
    + '<td><select data-nid="' + n.id + '" data-prop="mode">' + modeOpts + '</select></td>'
    + '<td><select data-nid="' + n.id + '" data-prop="tier">' + tierOpts + '</select></td>'
    + '<td class="stat-td">' + quota + '</td>'
    + '<td><select data-nid="' + n.id + '" data-prop="ch">' + chOpts + '</select></td>'
    + '<td><button class="ns-btn' + (n.locked ? ' off' : '') + '" data-nid="' + n.id + '" data-act="locked">' + (n.locked ? '\\uD83D\\uDD12 ON' : '\\uD83D\\uDD13') + '</button></td>'
    + '<td>' + (n.platform === 'ios' ? '<button class="ns-btn' + (n.suspended ? ' off' : '') + '" data-nid="' + n.id + '" data-act="suspend">' + (n.suspended ? '💤 ON' : '💤') + '</button>' : '') + '</td>'
    + '<td><button class="ns-btn' + (n.wanOff ? ' off' : '') + '" data-nid="' + n.id + '" data-act="wan">\\uD83C\\uDF10' + (n.wanOff ? '\\u2717' : '') + '</button></td>'
    + '<td><button class="ns-btn' + (n.mcOff ? ' off' : '') + '" data-nid="' + n.id + '" data-act="mc">\\uD83D\\uDCF6' + (n.mcOff ? '\\u2717' : '') + '</button></td>'
    + '<td><button class="ns-btn' + (n.bleOff ? ' off' : '') + '" data-nid="' + n.id + '" data-act="ble">\\uD83D\\uDD35' + (n.bleOff ? '\\u2717' : '') + '</button></td>'
    + '<td><button class="ns-btn' + (n.pttHeld ? ' ptt-active' : '') + '" data-nid="' + n.id + '" data-act="ptt">\\uD83D\\uDCE7 PTT</button></td>'
    + '<td><button class="ns-btn' + (n.pttLatched ? ' latch-active' : '') + '" data-nid="' + n.id + '" data-act="latch">\\uD83D\\uDD01' + (n.pttLatched ? ' ON' : '') + '</button></td>'
    + '<td class="stat-td"><span class="s-tx">TX:' + n.txCount + '</span> <span class="s-rx">RX\\u266a:' + n.rxCount + (n.rxWanCount ? '(' + n.rxWanCount + ' WAN)' : '') + '</span> <span style="color:#fbbf24">RX?:' + n.rxIgnCount + '</span>' + (n.rxPinDropCount ? ' <span style="color:#f472b6" title="voice dropped: PIN tag mismatch">PIN\\u2717:' + n.rxPinDropCount + '</span>' : '') + ' <span style="color:#8b5cf6">Echo:' + n.rxEchoCount + '</span> <span class="s-rel">\\u21A9' + n.relCount + '</span> <span class="s-drp">\\u2717' + n.drpCount + '</span> <span style="color:#a3e635">' + (n.authState !== 'none' ? '\\uD83D\\uDD11' + n.authState : '') + '</span></td>'
    + '<td class="stat-td" style="color:#fbbf24">' + hops + '|<span style="color:#94a3b8">' + escHtml(parent.slice(0, 12)) + '</span></td>';
}

function escHtml(s) {
  return ('' + s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}

function attachRowHandlers() {
  var tbody = document.getElementById('node-tbody');
  if (!tbody) return;

  // Mode / channel selects
  var selects = tbody.querySelectorAll('select[data-nid]');
  selects.forEach(function(sel) {
    sel.addEventListener('change', function() {
      var n = getNodeById(parseInt(this.getAttribute('data-nid')));
      if (!n) return;
      var prop = this.getAttribute('data-prop');
      if (prop === 'mode') n.mode = this.value;
      else if (prop === 'ch') setNodeChannel(n, this.value);   // FREE: PRO channels only if heard over BLE + quota
      else if (prop === 'tier') setNodeTier(n, this.value);
      domDirty = true;
    });
    sel.addEventListener('click', function(e) { e.stopPropagation(); });
  });

  // Action buttons (kill switches, PTT)
  var btns = tbody.querySelectorAll('button[data-nid]');
  btns.forEach(function(btn) {
    var act = btn.getAttribute('data-act');
    if (act === 'ptt') {
      btn.addEventListener('mousedown', function(e) {
        e.preventDefault();
        var n = getNodeById(parseInt(this.getAttribute('data-nid')));
        if (n) { n.pttHeld = true; domDirty = true; }
      });
    } else {
      btn.addEventListener('click', function(e) {
        e.stopPropagation();
        var n = getNodeById(parseInt(this.getAttribute('data-nid')));
        if (!n) return;
        var a = this.getAttribute('data-act');
        if (a === 'wan')    n.wanOff    = !n.wanOff;
        if (a === 'mc')     n.mcOff     = !n.mcOff;
        if (a === 'ble')    n.bleOff    = !n.bleOff;
        if (a === 'locked') n.locked    = !n.locked;
        if (a === 'suspend') setSuspended(n, !n.suspended);
        if (a === 'latch') { n.pttLatched = !n.pttLatched; }
        domDirty = true;
      });
    }
  });
}

// Stop all pttHeld on global mouseup
document.addEventListener('mouseup', function() {
  var changed = false;
  for (var i = 0; i < nodes.length; i++) {
    if (nodes[i].pttHeld) { nodes[i].pttHeld = false; changed = true; }
  }
  if (changed) domDirty = true;
});

// ═══════════════════════════════════════════════════════════════════════════
//  SIDEBAR SYNC
// ═══════════════════════════════════════════════════════════════════════════
function updateSidebar() {
  var n = getNodeById(selectedId);
  var sbEmpty = document.getElementById('sb-empty');
  var sbProps = document.getElementById('sb-props');
  if (!n) {
    sbEmpty.style.display = ''; sbProps.style.display = 'none'; return;
  }
  sbEmpty.style.display = 'none'; sbProps.style.display = '';
  document.getElementById('sb-name').textContent = n.name;
  document.getElementById('sb-plat').textContent = n.platform === 'ios' ? '\\uD83D\\uDCF1 iOS' : '\\uD83E\\uDD16 Android';
  document.getElementById('sb-mode').value = n.mode;
  document.getElementById('sb-ch').value   = n.channel;
  var sbLocked = document.getElementById('sb-locked');
  sbLocked.textContent = n.locked ? 'ON' : 'OFF';
  sbLocked.className = 'kill-btn' + (n.locked ? ' off' : '');
  document.getElementById('sb-locked-row').style.display = n.platform === 'ios' ? '' : 'none';
  document.getElementById('sb-suspend-row').style.display = n.platform === 'ios' ? '' : 'none';
  var sbSusp = document.getElementById('sb-suspend');
  sbSusp.textContent = n.suspended ? 'ON' : 'OFF';
  sbSusp.className = 'kill-btn' + (n.suspended ? ' off' : '');
  var tierSel = document.getElementById('sb-tier');
  if (document.activeElement !== tierSel) tierSel.value = n.tier;
  document.getElementById('sb-quota-row').style.display = n.tier === 'FREE' ? '' : 'none';
  var qIn = document.getElementById('sb-quota');
  if (document.activeElement !== qIn && n.tier === 'FREE') qIn.value = n.wanQuotaMinutes.toFixed(1);
  var pinIn = document.getElementById('sb-pin');
  if (document.activeElement !== pinIn) pinIn.value = lookupCi(n.pins, n.channel);
  // WAN bridge / role state
  var roleTxt = n.isGW ? (hasWan(n) ? 'GW (WAN)' : 'GW → P2P pending') : (n.mode === 'GW' || n.mode === 'Auto') && n.tier === 'PRO' ? 'P2P (gateway waiting)' : 'P2P';
  if (isRelayNode(n)) roleTxt = hasWan(n) ? 'RELAY · PROXNODE GW' : 'RELAY (no WAN)';
  document.getElementById('sb-role').textContent = roleTxt + (n.roleSwitches ? ' · ' + n.roleSwitches + ' switches' : '');
  var lk = n.activeChannel && inLiveKit(n, n.activeChannel) ? n.activeChannel : '';
  var lkWhy = !lk && n.activeChannel ? (!hasWan(n) ? 'no WAN' : !pinOk(n, n.activeChannel) ? 'wrong PIN' : n.tier === 'PRO' && !n.isGW ? 'P2P (offline)' : 'not allowed') : '';
  document.getElementById('sb-lk').textContent = lk ? ('in ' + lk + (bridgesChannel(n, lk) ? ' · bridging BLE' : '')) : (lkWhy || '\\u2014');
  var proxyTxt = '\\u2014';
  if (n.request) proxyTxt = (n.request.on ? 'via ' : 'asking ') + n.request.carrier + ' (' + n.request.channel + ')';
  var carried = Object.keys(n.proxies).map(function(k) { var p = n.proxies[k]; return p.t2 + '@' + p.channel + (p.live ? '' : '…'); });
  if (carried.length || isRelayNode(n)) proxyTxt = bridgedCount(n) + ' / ' + proxyCap(n) + ' bridged' + (carried.length ? ': ' + carried.join(', ') : '');
  document.getElementById('sb-proxy').textContent = proxyTxt;
  document.getElementById('sb-status').textContent = Object.keys(n.statuses).map(function(k) { var s = n.statuses[k]; return s.name + ':' + s.tier[0].toUpperCase() + (s.wan ? '+W' : ''); }).join(' ') || '0';
  document.getElementById('sb-rxwan').textContent = n.rxWanCount;
  var held = 0;
  for (var hk in n.bleHold) held += n.bleHold[hk].length;
  for (var oi = 0; oi < nodes.length; oi++) { var hq = nodes[oi].bleHold[n.id]; if (hq) held += hq.length; }
  document.getElementById('sb-held').textContent = held;
  setKillBtn('sb-wan', n.wanOff);
  setKillBtn('sb-mc',  n.mcOff);
  setKillBtn('sb-ble', n.bleOff);
  var pttHold = document.getElementById('ptt-hold');
  pttHold.className = n.pttHeld ? 'active' : '';
  var latch = document.getElementById('latch-tx');
  latch.className = n.pttLatched ? 'active' : '';
  document.getElementById('sb-tx').textContent      = n.txCount;
  document.getElementById('sb-rx').textContent      = n.rxCount;
  document.getElementById('sb-rxign').textContent   = n.rxIgnCount;
  document.getElementById('sb-rxecho').textContent  = n.rxEchoCount;
  document.getElementById('sb-rel').textContent     = n.relCount;
  document.getElementById('sb-drp').textContent     = n.drpCount;
  document.getElementById('sb-hops').textContent    = n.gwHops < 255 ? n.gwHops : '\\u221E';
  document.getElementById('sb-parent').textContent  = n.bestParent || '\\u2014';
  document.getElementById('sb-peers').textContent   = Object.keys(n.peers).length;
  var authEl = document.getElementById('sb-auth');
  if (authEl) {
    var authLabels = { none: '\\u2014', pending: '\\u23F3 pending', ok: '\\u2713 OK', fail: '\\u2717 fail' };
    authEl.textContent = authLabels[n.authState] || '\\u2014';
    authEl.style.color = n.authState === 'ok' ? '#a3e635' : n.authState === 'fail' ? '#ef4444' : '#94a3b8';
  }
  renderChannelCounts();
}

function setKillBtn(id, isOff) {
  var btn = document.getElementById(id);
  if (!btn) return;
  btn.className = 'kill-btn' + (isOff ? ' off' : '');
}

// ═══════════════════════════════════════════════════════════════════════════
//  CHANNEL PARTICIPANT COUNT (case-insensitive dedup, WAN + P2P peers)
// ═══════════════════════════════════════════════════════════════════════════
// WAN = LiveKit room identities (proxy-<user> shown as the user); Mesh = devices tuned to the channel
// that are not in the room; total = participants.ts mergeParticipants (GW:/P2P:/proxy- folded).
// "you" = the selected node's own deduplicated list (raw = entries before folding).
function renderChannelCounts() {
  var el = document.getElementById('sb-ch-counts');
  if (!el) return;
  var chMap = {};
  for (var i = 0; i < nodes.length; i++) {
    var ch = nodes[i].activeChannel;
    if (ch && !chMap[ch.toLowerCase()]) chMap[ch.toLowerCase()] = ch;
  }
  var keys = Object.keys(chMap).sort();
  if (keys.length === 0) {
    el.innerHTML = '<span style="color:#475569">No active channels</span>';
    return;
  }
  var sel = getNodeById(selectedId);
  var html = '';
  for (var k = 0; k < keys.length; k++) {
    var chName = chMap[keys[k]];
    var room = roomIdentities(SIM_ENV, chName).map(displayIdentity);
    var mesh = [];
    for (var j = 0; j < nodes.length; j++) if (sameChannel(nodes[j].activeChannel, chName)) mesh.push(nodes[j].name);
    var total = mergeNames([room, mesh]);
    var meshOnly = total.length - mergeNames([room]).length;
    var mine = '';
    if (sel && sameChannel(sel.activeChannel, chName)) {
      var v = channelView(sel, chName);
      mine = ' <span style="color:#a3e635" title="' + escHtml(v.names.join(', ')) + '">you:' + v.names.length + (v.raw !== v.names.length ? '(raw ' + v.raw + ')' : '') + '</span>';
    }
    var pin = channelPin(SIM_ENV, chName);
    html += '<div style="display:flex;justify-content:space-between;align-items:center;'
      + 'padding:3px 4px;border-bottom:1px solid #1e293b;border-radius:2px;margin-bottom:2px">'
      + '<span style="color:#e2e8f0">' + escHtml(chName) + (pin ? ' 🔐' : '') + (isFreeChannel(chName) ? ' <span style="color:#93c5fd;font-size:9px">FREE</span>' : '') + '</span>'
      + '<span style="font-size:10px">'
      + '<span style="color:#22c55e" title="' + escHtml(room.join(', ')) + '">WAN:' + room.length + '</span>'
      + ' <span style="color:#06b6d4">Mesh:' + meshOnly + '</span>'
      + ' <b style="color:#fbbf24">=' + total.length + '</b>' + mine
      + '</span></div>';
  }
  el.innerHTML = html;
}

// ═══════════════════════════════════════════════════════════════════════════
//  LOG PANEL
// ═══════════════════════════════════════════════════════════════════════════
function addLog(dir, msg) {
  var t = new Date().toTimeString().slice(0, 8);
  logLines.push({ t: t, dir: dir, msg: msg });
  if (logLines.length > 60) logLines.shift();
  renderLog();
}

var logEl = document.getElementById('log-panel');
function renderLog() {
  if (!logEl) return;
  var html = '';
  var last = logLines.slice(-5);
  for (var i = 0; i < last.length; i++) {
    var l = last[i];
    var cls = l.dir === 'TX' ? 'l-tx' : l.dir === 'RX' ? 'l-rx' : l.dir === 'SYS' ? 'l-sys' : 'l-warn';
    html += '<span class="' + cls + '">[' + l.t + '] ' + l.dir + ': ' + escHtml(l.msg) + '</span>  ';
  }
  logEl.innerHTML = html;
}

// ═══════════════════════════════════════════════════════════════════════════
//  CANVAS EVENTS
// ═══════════════════════════════════════════════════════════════════════════
canvas.addEventListener('mousedown', function(e) {
  if (e.button === 2) return;
  var rect = canvas.getBoundingClientRect();
  var sx = e.clientX - rect.left, sy = e.clientY - rect.top;
  var hit = hitTestNode(sx, sy);
  if (hit) {
    isDragging = true; dragNodeId = hit.id;
    var wp = screenToWorld(sx, sy);
    dragOffX = wp.x - hit.x; dragOffY = wp.y - hit.y;
    if (selectedId !== hit.id) { selectedId = hit.id; domDirty = true; }
    canvas.style.cursor = 'grabbing';
  } else {
    isPanning = true;
    panStartX = e.clientX; panStartY = e.clientY;
    panStartOffX = viewOffX; panStartOffY = viewOffY;
    canvas.style.cursor = 'move';
    if (selectedId !== null) { selectedId = null; domDirty = true; }
  }
  e.preventDefault();
});

canvas.addEventListener('mousemove', function(e) {
  var rect = canvas.getBoundingClientRect();
  var sx = e.clientX - rect.left, sy = e.clientY - rect.top;
  if (isDragging && dragNodeId !== null) {
    var n = getNodeById(dragNodeId);
    if (n) { var wp = screenToWorld(sx, sy); n.x = wp.x - dragOffX; n.y = wp.y - dragOffY; }
  } else if (isPanning) {
    viewOffX = panStartOffX - (e.clientX - panStartX) / viewScale;
    viewOffY = panStartOffY - (e.clientY - panStartY) / viewScale;
  } else {
    var prev = hoverNodeId;
    var hit2 = hitTestNode(sx, sy);
    hoverNodeId = hit2 ? hit2.id : null;
    if (hoverNodeId !== prev) canvas.style.cursor = hit2 ? 'grab' : 'crosshair';
  }
});

canvas.addEventListener('mouseup', function(e) {
  isDragging = false; dragNodeId = null; isPanning = false;
  canvas.style.cursor = hoverNodeId ? 'grab' : 'crosshair';
});

canvas.addEventListener('wheel', function(e) {
  e.preventDefault();
  var rect = canvas.getBoundingClientRect();
  var sx = e.clientX - rect.left, sy = e.clientY - rect.top;
  var wBefore = screenToWorld(sx, sy);
  var factor = e.deltaY < 0 ? 1.12 : 0.89;
  viewScale = Math.max(0.15, Math.min(3.0, viewScale * factor));
  var wAfter = screenToWorld(sx, sy);
  viewOffX -= wAfter.x - wBefore.x;
  viewOffY -= wAfter.y - wBefore.y;
}, { passive: false });

canvas.addEventListener('contextmenu', function(e) { e.preventDefault(); });

// ═══════════════════════════════════════════════════════════════════════════
//  SIDEBAR EVENT HANDLERS
// ═══════════════════════════════════════════════════════════════════════════
function sbBind(id, fn) { var el = document.getElementById(id); if (el) el.addEventListener('click', fn); }
function sbBindChange(id, fn) { var el = document.getElementById(id); if (el) el.addEventListener('change', fn); }

sbBindChange('sb-mode', function() {
  var n = getNodeById(selectedId); if (n) { n.mode = this.value; domDirty = true; }
});
sbBindChange('sb-ch', function() {
  var n = getNodeById(selectedId);
  if (!n) return;
  var r = setNodeChannel(n, this.value);   // FREE: PRO channel only if heard over BLE and quota left
  if (!r.ok) this.value = n.channel;
  domDirty = true;
});
sbBindChange('sb-tier', function() {
  var n = getNodeById(selectedId); if (n) { setNodeTier(n, this.value); domDirty = true; }
});
sbBindChange('sb-quota', function() {
  var n = getNodeById(selectedId);
  if (!n || n.tier !== 'FREE') return;
  var v = parseFloat(this.value);
  if (!isNaN(v)) { n.wanQuotaMinutes = Math.max(0, Math.min(FREE_WAN_MINUTES, v)); n.quotaAt = Date.now(); }
  domDirty = true;
});
sbBind('sb-quota-reset', function() {
  var n = getNodeById(selectedId);
  if (n && n.tier === 'FREE') { n.wanQuotaMinutes = FREE_WAN_MINUTES; n.quotaAt = Date.now(); addLog('SYS', n.name + ' quota reset to 30 min (new UTC day)'); domDirty = true; }
});
sbBindChange('sb-pin', function() {
  var n = getNodeById(selectedId);
  if (!n || !n.channel) return;
  for (var k in n.pins) if (normName(k) === normName(n.channel)) delete n.pins[k];
  if (this.value.trim()) n.pins[n.channel] = this.value.trim();
  domDirty = true;
});
sbBind('sb-suspend', function() {
  var n = getNodeById(selectedId); if (n) { setSuspended(n, !n.suspended); domDirty = true; }
});
sbBind('sb-locked', function() {
  var n = getNodeById(selectedId); if (n) { n.locked = !n.locked; domDirty = true; }
});
sbBind('sb-wan', function() {
  var n = getNodeById(selectedId); if (n) { n.wanOff = !n.wanOff; domDirty = true; }
});
sbBind('sb-mc', function() {
  var n = getNodeById(selectedId); if (n) { n.mcOff = !n.mcOff; domDirty = true; }
});
sbBind('sb-ble', function() {
  var n = getNodeById(selectedId); if (n) { n.bleOff = !n.bleOff; domDirty = true; }
});

var pttHoldBtn = document.getElementById('ptt-hold');
if (pttHoldBtn) {
  pttHoldBtn.addEventListener('mousedown', function(e) {
    e.preventDefault();
    var n = getNodeById(selectedId); if (n) { n.pttHeld = true; domDirty = true; }
  });
}

sbBind('latch-tx', function() {
  var n = getNodeById(selectedId); if (n) { n.pttLatched = !n.pttLatched; domDirty = true; }
});

sbBind('sb-delete', function() {
  if (selectedId === null) return;
  if (!confirm('Delete this node?')) return;
  nodes = nodes.filter(function(n) { return n.id !== selectedId; });
  inFlight = inFlight.filter(function(fp) { return fp.fromId !== selectedId && fp.toId !== selectedId; });
  for (var di = 0; di < nodes.length; di++) delete nodes[di].bleHold[selectedId];
  delete helloTimers[selectedId]; delete voiceTimers[selectedId]; delete bridgeTimers[selectedId];
  selectedId = null; domDirty = true;
});

sbBind('sb-auth-req', function() {
  var n = getNodeById(selectedId);
  if (!n) return;
  if (n.isGW && !n.wanOff) {
    addLog('SYS', n.name + ' has WAN — no proxy auth needed');
    return;
  }
  n.sendAuthReq();
  domDirty = true;
});

// ═══════════════════════════════════════════════════════════════════════════
//  TOOLBAR HANDLERS
// ═══════════════════════════════════════════════════════════════════════════
document.getElementById('btn-hybrid').addEventListener('click', loadHybridScenario);
document.getElementById('btn-tiers').addEventListener('click', loadTierScenario);
document.getElementById('btn-relay').addEventListener('click', loadRelayScenario);
document.getElementById('quota-clock').addEventListener('change', function() {
  SIM_ENV.quotaScale = parseFloat(this.value) || 1;
  addLog('SYS', 'FREE quota clock ' + SIM_ENV.quotaScale + 'x');
});
document.getElementById('btn-fit').addEventListener('click', function() { fitView(); });
document.getElementById('btn-reset-stats').addEventListener('click', function() {
  for (var i = 0; i < nodes.length; i++) {
    var n = nodes[i]; n.txCount = n.rxCount = n.rxIgnCount = n.relCount = n.drpCount = n.rxWanCount = n.rxEchoCount = 0;
  }
  SIM_ENV.stats = {};
  domDirty = true;
});

document.getElementById('btn-addi').addEventListener('click', function() { addNode('ios'); });
document.getElementById('btn-adda').addEventListener('click', function() { addNode('android'); });

document.getElementById('btn-kill-wan').addEventListener('click', function() {
  chaosWan = !chaosWan;
  for (var i = 0; i < nodes.length; i++) nodes[i].wanOff = chaosWan;
  this.classList.toggle('active', chaosWan); domDirty = true;
});
document.getElementById('btn-kill-mc').addEventListener('click', function() {
  chaosMc = !chaosMc;
  for (var i = 0; i < nodes.length; i++) { if (nodes[i].platform === 'ios') nodes[i].mcOff = chaosMc; }
  this.classList.toggle('active', chaosMc); domDirty = true;
});
document.getElementById('btn-kill-ble').addEventListener('click', function() {
  chaosBle = !chaosBle;
  for (var i = 0; i < nodes.length; i++) nodes[i].bleOff = chaosBle;
  this.classList.toggle('active', chaosBle); domDirty = true;
});
document.getElementById('btn-restore').addEventListener('click', function() {
  chaosWan = chaosMc = chaosBle = false;
  for (var i = 0; i < nodes.length; i++) {
    nodes[i].wanOff = nodes[i].mcOff = nodes[i].bleOff = false;
  }
  ['btn-kill-wan','btn-kill-mc','btn-kill-ble'].forEach(function(id) {
    var el = document.getElementById(id); if (el) el.classList.remove('active');
  });
  domDirty = true;
});

// ═══════════════════════════════════════════════════════════════════════════
//  HYBRID SCENARIO PRESET
// ═══════════════════════════════════════════════════════════════════════════
function resetWorld() {
  nodes = []; inFlight = []; helloTimers = {}; voiceTimers = {}; bridgeTimers = {}; scheduled = [];
  SIM_ENV.stats = {};
  pktCounter = 0; nodeIdCounter = 1; selectedId = null;
  chaosWan = chaosMc = chaosBle = false;
  ['btn-kill-wan','btn-kill-mc','btn-kill-ble'].forEach(function(id) {
    var el = document.getElementById(id); if (el) el.classList.remove('active');
  });
}

// Tier preset (mirrors stress-test scenarios 9 and 12):
//   Ops cluster: PRO Pro-GW (Auto, WAN) + Pro-Lis; FREE Free-T1 on Alpha → select it and switch to Ops (quota burns)
//   Offline PRO P-NoWAN on Ops is carried by FREE T1-Carrier's WAN (T2-via-T1, unmetered) to remote HQ-Ops
function loadTierScenario() {
  resetWorld();
  function mk(name, plat, x, y, mode, ch) {
    var n = new SimNode(nodeIdCounter++, name, plat, x, y);
    n.mode = mode; n.channel = ch; return n;
  }
  var proGw = mk('Pro-GW', 'android', 60, 120, 'Auto', 'Ops'); proGw.pins.Ops = '4321';
  var proLis = mk('Pro-Lis', 'ios', 110, 170, 'P2P', 'Ops');
  var free = mk('Free-T1', 'android', 130, 90, 'P2P', 'Alpha'); setNodeTier(free, 'FREE'); free.pins.Ops = '4321';
  var freeLis = mk('Free-Lis', 'ios', 90, 40, 'P2P', 'Alpha'); setNodeTier(freeLis, 'FREE');
  var carrier = mk('T1-Carrier', 'android', 520, 150, 'P2P', 'Alpha'); setNodeTier(carrier, 'FREE');
  var proNo = mk('P-NoWAN', 'ios', 470, 190, 'P2P', 'Ops'); proNo.wanOff = true; proNo.pins.Ops = '4321';
  var hq = mk('HQ-Ops', 'android', 1300, 150, 'GW', 'Ops'); hq.pins.Ops = '4321';
  nodes.push(proGw, proLis, free, freeLis, carrier, proNo, hq);
  free.pttLatched = true; proNo.pttLatched = true; hq.pttLatched = true;
  var now = Date.now();
  for (var i = 0; i < nodes.length; i++) helloTimers[nodes[i].id] = now - i * 400;
  SIM_ENV.quotaScale = 60;
  var qc = document.getElementById('quota-clock'); if (qc) qc.value = '60';
  selectedId = free.id;
  domDirty = true;
  setTimeout(fitView, 50);
  addLog('SYS', 'Tier Scenario: select Free-T1 and switch its channel to Ops once Pro-GW STATUS is heard (quota clock 60x = 30 min in 30 s). P-NoWAN reaches HQ-Ops through T1-Carrier (unmetered).');
}

// Relay preset (mirrors stress-test scenario 15).
function loadRelayScenario() {
  resetWorld();
  function mk(name, plat, x, y, mode, ch) {
    var n = new SimNode(nodeIdCounter++, name, plat, x, y);
    n.mode = mode; n.channel = ch; nodes.push(n); return n;
  }
  var relay = mk('Relay-GW', 'android', 0, 0, 'Pure Relay', '');
  setNodeTier(relay, 'RELAY');
  setNodeTier(mk('T1-Phone', 'android', 230, -100, 'P2P', 'Alpha'), 'FREE');
  var spots = [0, 45, 90, 135, 180, 225, 270, 315].map(function(d) { return [d, 450]; })
    .concat([0, 90, 135, 180, 225, 315].map(function(d) { return [d, 720]; }));
  spots.forEach(function(spot, i) {
    var a = spot[0] * Math.PI / 180;
    var p = mk('Pro-' + (i < 9 ? '0' : '') + (i + 1), 'android', Math.round(spot[1] * Math.cos(a)), Math.round(spot[1] * Math.sin(a)), 'P2P', 'Site');
    p.wanOff = true;
    if (i === 8) p.pttLatched = true;
  });
  mk('HQ-Site', 'android', 1500, 0, 'GW', 'Site').pttLatched = true;
  var now = Date.now();
  for (var i = 0; i < nodes.length; i++) helloTimers[nodes[i].id] = now - i * 150;
  selectedId = relay.id;
  domDirty = true;
  setTimeout(fitView, 50);
  addLog('SYS', 'Relay Gateway: Relay-GW (no login) bridges up to 12 offline PRO users on Site; T1-Phone takes the overflow.');
}

function loadHybridScenario() {
  resetWorld();

  function mk(name, plat, x, y, mode, ch) {
    var n = new SimNode(nodeIdCounter++, name, plat, x, y);
    n.mode = mode; n.channel = ch; return n;
  }

  // Layout (meters): iPhones flanking Android relay chains bridged by a GW
  //   iPhone1 (60,110)
  //   iPhone2 (60,200)   ---1M---  Relay-A (145,155)  ---S8---  GW-Node (600,155)  ---S8---  Relay-B (870,155)  ---1M---  iPhone3 (950,110)
  //                                                                                                                         iPhone4 (950,200)
  nodes.push(mk('iPhone1',  'ios',     60,  110, 'P2P',       'CH_1'));
  nodes.push(mk('iPhone2',  'ios',     60,  200, 'P2P',       'CH_1'));
  nodes.push(mk('Relay-A',  'android', 145, 155, 'Pure Relay', ''));
  nodes.push(mk('GW-Node',  'android', 600, 155, 'GW',        'CH_1'));
  nodes.push(mk('Relay-B',  'android', 870, 155, 'Pure Relay', ''));
  nodes.push(mk('iPhone3',  'ios',     950, 110, 'P2P',       'CH_1'));
  nodes.push(mk('iPhone4',  'ios',     950, 200, 'P2P',       'CH_1'));

  // Relay-XXXX offline node: no WAN login, authenticates via 0x03 BLE proxy through GW-Node
  var offline = mk('Relay-5G2', 'android', 400, 250, 'P2P', 'CH_1');
  offline.wanOff = true;      // no WAN — must auth via BLE gateway proxy
  offline.authState = 'none';
  nodes.push(offline);

  // Stagger hello starts so they don't collide
  var now = Date.now();
  for (var i = 0; i < nodes.length; i++) helloTimers[nodes[i].id] = now - i * 400;

  domDirty = true;
  setTimeout(fitView, 50);
  addLog('SYS', 'Hybrid Scenario: 2x iOS + Relay-A + GW-Node + Relay-B + 2x iOS + Relay-5G2 (offline, needs 0x03 auth)');
  addLog('SYS', 'Select Relay-5G2 and press [Auth via GW] to test BLE gateway auth proxy');
}

function addNode(platform) {
  var wp = screenToWorld(canvas.width / 2, canvas.height / 2);
  wp.x += (Math.random() - 0.5) * 100; wp.y += (Math.random() - 0.5) * 100;
  var nid = nodeIdCounter++;
  var name = platform === 'ios' ? ('iOS-' + nid) : ('And-' + nid);
  var n = new SimNode(nid, name, platform, wp.x, wp.y);
  nodes.push(n);
  selectedId = n.id;
  domDirty = true;
  addLog('SYS', 'Added ' + n.name + ' at (' + Math.round(n.x) + ',' + Math.round(n.y) + ')');
}

// ═══════════════════════════════════════════════════════════════════════════
//  MAIN LOOP
// ═══════════════════════════════════════════════════════════════════════════
var lastDomUpdate = 0;

function loop() {
  renderCanvas();
  var now = Date.now();
  if (domDirty || (now - lastDomUpdate > 150)) {
    domDirty = false;
    lastDomUpdate = now;
    updateSidebar();
    renderNodeList();
  }
  requestAnimationFrame(loop);
}

// Kick off
resizeCanvas();
window.addEventListener('resize', function() { resizeCanvas(); });
setInterval(simTick, 20);
loadHybridScenario();
setTimeout(loop, 100);

addLog('SYS', 'WorkBand Extended-Range Mesh Simulator ready. Hold PTT or Latch TX on any node to test voice routing.');
</script>
</body>
</html>`;

// ─── HTTP server ─────────────────────────────────────────────────────────────
const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(HTML);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log('\n  ╔══════════════════════════════════════════════╗');
  console.log('  ║  WorkBand Extended-Range Mesh Simulator       ║');
  console.log('  ║  Running at http://localhost:' + PORT + '           ║');
  console.log('  ║  Press Ctrl+C to quit                         ║');
  console.log('  ╚══════════════════════════════════════════════╝\n');
  setTimeout(openBrowser, 600);
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.log('  Port ' + PORT + ' already in use — opening existing instance.');
    openBrowser();
    process.exit(0);
  } else {
    throw err;
  }
});

process.on('SIGINT',  () => { server.close(); process.exit(0); });
process.on('SIGTERM', () => { server.close(); process.exit(0); });
