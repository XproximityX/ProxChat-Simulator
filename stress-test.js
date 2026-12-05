// tools/mesh-sim/stress-test.js
// WorkBand Extended-Range Mesh — Automated Headless Stress-Test Suite
// 32-device / 8-channel / maxTTL=8
// Run: node tools/mesh-sim/stress-test.js
'use strict';

// ═══════════════════════════════════════════════════════════════════════════
//  CONSTANTS (must stay in sync with server.js and native modules)
// ═══════════════════════════════════════════════════════════════════════════
const RANGE          = { S8: 600, S2: 300, MC: 200, '1M': 100 };
const MAX_TTL        = 8;
const PEER_TTL_MS    = 12000;
const HELLO_MS       = 2500;
const VOICE_MS       = 20;
const CTRL_GAP_MS    = 100;
const PID_RING       = 256;
const LINK_Q_MAX     = 10;
const TRAVEL_BASE_MS = 55;
const TRAVEL_PER_M   = 0.08;
const AUTO_DEMOTE_MS = 1950;   // 1500 + 450 ms failover delay
const STEP_MS        = 20;     // simulation tick (matches VOICE_MS)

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
//  GEOMETRY HELPERS
// ═══════════════════════════════════════════════════════════════════════════
function nodeDist(a, b) {
  const dx = a.x - b.x, dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

function getLinkInfo(a, b) {
  const isAndA = a.platform === 'android';
  const isAndB = b.platform === 'android';
  const dist = nodeDist(a, b);
  if (isAndA && isAndB) {
    if (a.bleOff || b.bleOff) return null;
    const useS8 = (a.activeChannel === '' || b.activeChannel === '');
    const tr = useS8 ? 'S8' : 'S2';
    return dist <= RANGE[tr] ? { transport: tr } : null;
  }
  if (!isAndA && !isAndB) {
    // MC/AWDL needs both apps in the foreground (a suspended app is never foreground)
    const mcOk = !a.locked && !a.mcOff && !b.locked && !b.mcOff && !a.bleOff && !b.bleOff &&
                 !a.suspended && !b.suspended;
    if (mcOk && dist <= RANGE['MC']) return { transport: 'MC' };
    if (!a.bleOff && !b.bleOff && dist <= RANGE['1M']) return { transport: '1M' };
    return null;
  }
  if (a.bleOff || b.bleOff) return null;
  return dist <= RANGE['1M'] ? { transport: '1M' } : null;
}

function getLinksForNode(node, nodes) {
  const links = [];
  for (const other of nodes) {
    if (other === node) continue;
    const info = getLinkInfo(node, other);
    if (info) links.push({ a: node, b: other, transport: info.transport });
  }
  return links;
}

// ═══════════════════════════════════════════════════════════════════════════
//  SimNode CLASS  (matches server.js logic exactly, adapted for headless)
// ═══════════════════════════════════════════════════════════════════════════
class SimNode {
  constructor(id, name, platform, x, y) {
    this.id       = id;
    this.name     = name;
    this.platform = platform;
    this.x = x;  this.y = y;
    this.mode    = 'P2P';
    this.channel = 'CH_1';
    this.locked  = false;
    this.wanOff  = false;
    this.mcOff   = false;
    this.bleOff  = false;
    this.peers      = {};
    this.seenIds    = {};
    this.seenOrder  = [];
    this.gwHops     = 255;
    this.bestParent = '';
    this.ctrlUntil     = {};
    this.jitterBuffers = {};  // toId -> senderId -> [pktId,...]
    this.pttHeld    = false;
    this.pttLatched = false;
    this.txCount     = 0;
    this.rxCount     = 0;
    this.rxIgnCount  = 0;
    this.rxEchoCount = 0;
    this.relCount    = 0;
    this.drpCount    = 0;
    // WAN echo suppression
    this.wanDelivered = {};
    // BLE gateway auth proxy
    this.authState   = 'none';
    this.authCount   = 0;
    this.pendingAuth = {};
    // Auto-mode dynamic GW state
    this._autoGwActive   = true;
    this._wanWasOff      = false;
    this._autoGwDemoteAt = 0;
    // Engine back-reference (set by SimEngine.addNode)
    this.engine = null;
    // Tier / WAN quota / proxy / role-switch / suspension state (shared block)
    initTierState(this);
    this._everSeen = new Set();   // test instrumentation: pid re-accepted after ring eviction = loop
  }

  // Only PRO can be a gateway, and a gateway without WAN runs as P2P (a89a520) once the
  // role switch lands (roleTick: Android 1200 ms, iOS 1950 ms after WAN loss).
  get isGW() {
    if (this.tier !== 'PRO') return false;
    if (this.mode !== 'GW' && this.mode !== 'Auto') return false;
    return this._autoGwActive;
  }

  get endpointName() {
    return this.isGW ? ('GW:' + this.name) : this.name;
  }

  get activeChannel() {
    if (this.mode === 'Pure Relay' || this.tier === 'RELAY') return '';
    if (this.tier === 'FREE' && this.channel && !isFreeChannel(this.channel) && !this.t2Admitted) return '';
    return this.channel;
  }

  get micLive() {
    return (this.pttHeld || this.pttLatched) && this.activeChannel !== '' && !this.bleOff && !this.suspended;
  }

  sendHello() { if (this.engine) this.engine._sendHello(this); }

  recomputeRoute(now) {
    if (this.isGW) { this.gwHops = 0; this.bestParent = this.endpointName; return; }
    let bestHop = 255, bestScore = -Infinity, chosen = '';
    const me = this.endpointName;
    const nodes = this.engine ? this.engine.nodes : [];
    for (const nm in this.peers) {
      const p = this.peers[nm];
      if ((now - p.ts) > PEER_TTL_MS) continue;
      if (p.reportedParent === me) continue;
      if (p.gwHops >= 254) continue;
      // Only route to peers reachable via a direct physical link
      const peerNode = nodes.find(n => n.endpointName === nm);
      if (!peerNode || !getLinkInfo(this, peerNode)) continue;
      const cHop = p.gwHops + 1;
      const sc = p.rssi + (nm === this.bestParent ? 15 : 0);
      if (cHop < bestHop || (cHop === bestHop && sc > bestScore)) {
        bestHop = cHop; bestScore = sc; chosen = nm;
      }
    }
    this.gwHops = bestHop; this.bestParent = chosen;
  }

  markSeen(pid) {
    if (this.seenIds[pid]) return false;
    this.seenIds[pid] = true;
    if (this._everSeen.has(pid)) { if (this.engine) this.engine.loopCount++; }
    else this._everSeen.add(pid);
    this.seenOrder.push(pid);
    while (this.seenOrder.length > PID_RING) {
      delete this.seenIds[this.seenOrder.shift()];
    }
    return true;
  }

  buildPacket(type, ttl, pid, body) {
    const now = this.engine ? this.engine.time : 0;
    this.recomputeRoute(now);
    return { type, ttl, pid,
             flags: this.isGW ? 1 : 0,
             gwHops: this.gwHops,
             sender: this.endpointName,
             ch: this.activeChannel,
             body };
  }

  floodPacket(pkt, excludeNode) {
    const now = this.engine ? this.engine.time : 0;
    const isVoice = (pkt.type === 0x02);
    this.recomputeRoute(now);
    // Downstream (FLAG_GW) and WAN-injected (FLAG_WAN, native mustFlood) frames always flood
    const isUpstream = isVoice && !this.isGW && this.bestParent !== '' && !(pkt.flags & (FLAG_GW | FLAG_WAN | FLAG_FLOOD));
    const nodes = this.engine ? this.engine.nodes : [];
    const links = getLinksForNode(this, nodes);

    let parentNode = null;
    if (isUpstream) {
      // Send upstream toward bestParent for GW routing; fall through to also deliver locally
      // to all direct neighbors so adjacent P2P peers (e.g. two adjacent iOS nodes) receive
      // voice without waiting for the GW relay round-trip (fixes adjacent iOS-to-iOS delivery).
      parentNode = nodes.find(n => n.endpointName === this.bestParent) || null;
      if (parentNode) {
        const pl = links.find(l => (l.a === this ? l.b : l.a) === parentNode) || null;
        if (pl && parentNode !== excludeNode) this._enqueue(pkt, parentNode, pl.transport);
      }
    }

    // Flood to all direct neighbors: downstream/hello mode floods all; upstream mode floods
    // all non-parent links so adjacent P2P peers on a shared BLE/MC link receive directly.
    for (const link of links) {
      const other = link.a === this ? link.b : link.a;
      if (other === excludeNode) continue;
      if (isUpstream && other === parentNode) continue;  // already sent to parent above
      // Hello-packet throttle only (0x01): 0x02 voice and 0x03 auth must not be throttled
      if (pkt.type === 0x01) {
        const until = this.ctrlUntil[other.id] || 0;
        if (now < until) continue;
        this.ctrlUntil[other.id] = now + CTRL_GAP_MS;
      }
      this._enqueue(pkt, other, link.transport);
    }
  }

  _enqueue(pkt, toNode, transport) {
    const lKey = '' + toNode.id;
    const sKey = pkt.sender || '_ctrl';
    if (!this.jitterBuffers[lKey]) this.jitterBuffers[lKey] = {};
    const talkerQ = this.jitterBuffers[lKey];
    if (!talkerQ[sKey]) talkerQ[sKey] = [];
    const q = talkerQ[sKey];
    // Per-talker cap: each sender gets independent LINK_Q_MAX frames per link
    while (q.length >= LINK_Q_MAX) {
      q.shift();
      this.drpCount++;
      if (this.engine) this.engine.queueDrops[transport] = (this.engine.queueDrops[transport] || 0) + 1;
    }
    const dist = nodeDist(this, toNode);
    const travelMs = TRAVEL_BASE_MS + dist * TRAVEL_PER_M;
    const fp = {
      id: this.engine ? ++this.engine.pktCounter : 0,
      fromId: this.id, toId: toNode.id,
      transport,
      pktType: pkt.type,
      sender: sKey,
      arrivalTime: (this.engine ? this.engine.time : 0) + travelMs,
      pkt: { type: pkt.type, ttl: pkt.ttl, pid: pkt.pid,
             flags: pkt.flags, gwHops: pkt.gwHops,
             sender: pkt.sender, ch: pkt.ch, body: pkt.body, tag: pkt.tag || 0 }
    };
    q.push(fp.id);
    if (this.engine) {
      this.engine.inFlight.push(fp);
      if (pkt.type === 0x02) maxStat(this.engine, 'maxTalkerQ', q.length);
    }
  }

  handleIncoming(pkt, fromNode) {
    const now = this.engine ? this.engine.time : 0;
    if (!this.markSeen(pkt.pid)) {
      // Duplicate. A voice frame already heard through LiveKit (audio track or injected WAN data)
      // is the WAN echo of this BLE copy.
      if (pkt.type === 0x02 && this.wanDelivered[pkt.pid]) {
        this.rxEchoCount++;
        delete this.wanDelivered[pkt.pid];
        if (this.engine) bump(this.engine, 'echoSuppressed');
      }
      return;
    }

    // Update peer routing table (skips self incl. previous name, and WAN-injected talkers)
    const rssi = Math.max(-100, Math.round(-40 - nodeDist(this, fromNode) * 0.08));
    if (notePeer(this, pkt, rssi, now)) this.recomputeRoute(now);

    // Voice RX — channel match vs WAN echo suppression vs mismatch
    if (pkt.type === 0x02 && !isSelf(this, pkt.sender) && pkt.ch) {
      if (this.activeChannel !== '' && pkt.ch.toLowerCase() === this.activeChannel.toLowerCase()) {
        if (!pinRejects(this, pkt)) playVoice(this, pkt, false);
      } else if (this.activeChannel !== '') {
        this.rxIgnCount++;
      }
      wanTapMesh(this, pkt);
    }

    // Tier / WAN-sharing control messages (STATUS, PROXY_WAN_*)
    if (pkt.type === 0x03 && pkt.body && pkt.body.type && pkt.body.type !== 'AUTH_REQ' && pkt.body.type !== 'AUTH_RES') {
      onControl(this, pkt.body, pkt.sender);
    }

    // BLE Gateway Auth Proxy: 0x03 AUTH_REQ / AUTH_RES
    if (pkt.type === 0x03 && pkt.body) {
      const body = pkt.body;
      if (body.type === 'AUTH_REQ' && this.isGW && !this.wanOff) {
        this.authCount++;
        const pid2 = this.engine ? ++this.engine.pktCounter : 0;
        this.markSeen(pid2);
        const res = this.buildPacket(0x03, MAX_TTL, pid2, {
          type: 'AUTH_RES', reqId: body.reqId, ok: true,
          token: 'sim-token-' + (this.engine ? this.engine.time : 0), username: body.username
        });
        this.floodPacket(res, fromNode);
        if (this.engine) this.engine.authProxied++;
      } else if (body.type === 'AUTH_RES') {
        const req = this.pendingAuth[body.reqId];
        if (req) {
          this.authState = body.ok ? 'ok' : 'fail';
          delete this.pendingAuth[body.reqId];
          if (this.engine) {
            if (body.ok) this.engine.authSucceeded++;
            else this.engine.authFailed++;
          }
        }
      }
    }

    // Relay if TTL > 1
    if (pkt.ttl > 1) {
      const downFlags = (this.isGW && pkt.type === 0x02) ? (pkt.flags | 1) : pkt.flags;
      const rel = { type: pkt.type, ttl: pkt.ttl - 1, pid: pkt.pid,
                    flags: downFlags, gwHops: pkt.gwHops,
                    sender: pkt.sender, ch: pkt.ch, body: pkt.body, tag: pkt.tag || 0 };
      this.relCount++;
      this.floodPacket(rel, fromNode);
    }
  }
}

// ═══════════════════════════════════════════════════════════════════════════
//  HEADLESS SimEngine
// ═══════════════════════════════════════════════════════════════════════════
class SimEngine {
  constructor() {
    this.nodes       = [];
    this.inFlight    = [];
    this.time        = 0;
    this.pktCounter  = 0;
    this.helloTimers = {};
    this.voiceTimers = {};
    // Delivery tracking
    this.voiceSent      = {};  // pid -> { senderId, ch, sentAt }
    this.voiceDelivered = {};  // pid -> Set<nodeId>
    this.queueDrops     = { S8: 0, S2: 0, MC: 0, '1M': 0 };
    this.loopCount      = 0;   // PID re-accepted by a node after ring eviction (flood loop)
    this.authProxied    = 0;   // 0x03 AUTH_REQ packets proxied by GW nodes
    this.authSucceeded  = 0;   // 0x03 AUTH_RES ok=true received
    this.authFailed     = 0;   // 0x03 AUTH_RES ok=false received
    this.events         = [];  // { time, type, data } for convergence tracking
    // Tier / WAN-sharing environment (shared block)
    this.stats          = {};  // counters bumped by the shared block
    this.scheduled      = [];  // { at, fn } — timers (proxy connect, repeated hellos, WAN latency)
    this.bridgeTimers   = {};
    this.channelPins    = {};  // server-side channel PINs
    this.quotaScale     = 1;   // quota clock multiplier (scenarios burn 30 min in seconds)
    this.dupPlays       = 0;   // same frame played twice by one device
    this.crossChannelPlays = 0;// frame played on a channel other than the talker's
    this.logs           = [];
    this.verbose        = false;
  }

  get echoSuppressed() { return this.stats.echoSuppressed || 0; }

  // ── env interface for the shared block ──
  now() { return this.time; }
  nextPid() { return ++this.pktCounter; }
  schedule(delayMs, fn) { this.scheduled.push({ at: this.time + delayMs, fn }); }
  log(dir, msg) {
    this.logs.push('[' + (this.time / 1000).toFixed(2) + 's] ' + dir + ': ' + msg);
    if (this.logs.length > 400) this.logs.shift();
    if (this.verbose) console.log('    ' + this.logs[this.logs.length - 1]);
  }
  event(type, node) { this.events.push({ time: this.time, type, node }); }
  requeue(fp, from, to) {
    fp.arrivalTime = this.time + TRAVEL_BASE_MS + nodeDist(from, to) * TRAVEL_PER_M;
    this.inFlight.push(fp);
  }

  addNode(node) {
    node.engine = this;
    this.nodes.push(node);
    return node;
  }

  getNodeById(id) {
    return this.nodes.find(n => n.id === id) || null;
  }

  recordSend(pid, senderId, ch) {
    this.voiceSent[pid] = { senderId, ch, sentAt: this.time };
    this.voiceDelivered[pid] = new Set();
  }

  recordDelivery(pid, receiverId, ch) {
    if (!this.voiceDelivered[pid]) this.voiceDelivered[pid] = new Set();
    const set = this.voiceDelivered[pid];
    if (set.has(receiverId)) this.dupPlays++;
    set.add(receiverId);
    const sent = this.voiceSent[pid];
    if (sent && normName(sent.ch) !== normName(ch)) this.crossChannelPlays++;
    if (this.onPlay) this.onPlay(pid, receiverId);
  }

  _runScheduled() {
    for (let guard = 0; guard < 8; guard++) {
      const due = this.scheduled.filter(s => s.at <= this.time);
      if (due.length === 0) return;
      this.scheduled = this.scheduled.filter(s => s.at > this.time);
      due.sort((a, b) => a.at - b.at);
      for (const s of due) s.fn();
    }
  }

  tick(dt) {
    this.time += dt;
    const now = this.time;

    // GW <-> P2P role switches (Auto and GW modes; a gateway without WAN runs as P2P)
    for (const n of this.nodes) roleTick(n, now);

    // Timers (proxy connects, repeated hellos, LiveKit latency)
    this._runScheduled();

    // JS bridge tick per node every BRIDGE_TICK_MS, deterministically staggered
    for (const n of this.nodes) {
      if (this.bridgeTimers[n.id] === undefined) this.bridgeTimers[n.id] = now - ((n.id * 137) % BRIDGE_TICK_MS);
      if (now - this.bridgeTimers[n.id] >= BRIDGE_TICK_MS) {
        this.bridgeTimers[n.id] = now;
        bridgeTick(n);
      }
    }

    // Hello timers
    for (const n of this.nodes) {
      if (!this.helloTimers[n.id]) this.helloTimers[n.id] = now - Math.floor(Math.random() * HELLO_MS);
      if (now - this.helloTimers[n.id] >= HELLO_MS) {
        this.helloTimers[n.id] = now;
        this._sendHello(n);
      }
    }

    // Voice timers
    for (const n of this.nodes) {
      if (!n.micLive) continue;
      if (!this.voiceTimers[n.id]) this.voiceTimers[n.id] = now;
      if (now - this.voiceTimers[n.id] >= VOICE_MS) {
        this.voiceTimers[n.id] = now;
        this._sendVoice(n);
      }
    }

    // Deliver arrived packets
    const remaining = [];
    for (const fp of this.inFlight) {
      if (fp.arrivalTime <= now) {
        const fromNode = this.getNodeById(fp.fromId);
        const toNode   = this.getNodeById(fp.toId);
        if (fromNode && toNode) {
          // Remove from per-talker jitter buffer
          const jbLink = fromNode.jitterBuffers['' + toNode.id];
          if (jbLink) {
            const jbTalker = jbLink[fp.sender];
            if (jbTalker) { const idx = jbTalker.indexOf(fp.id); if (idx !== -1) jbTalker.splice(idx, 1); }
          }
          // Deliver only if link still valid; a suspended iOS peer leaves the frame in our per-link queue
          if (getLinkInfo(fromNode, toNode)) {
            if (toNode.suspended) holdPacket(fromNode, toNode, fp);
            else toNode.handleIncoming(fp.pkt, fromNode);
          }
        }
      } else {
        remaining.push(fp);
      }
    }
    // (packets queued by handleIncoming during the loop are visited by for-of and kept in `remaining`)
    this.inFlight = remaining;

    // Prune stale peers
    for (const n of this.nodes) {
      for (const nm in n.peers) {
        if ((now - n.peers[nm].ts) > PEER_TTL_MS + 2000) delete n.peers[nm];
      }
    }
  }

  runFor(durationMs, onTickFn) {
    const steps = Math.ceil(durationMs / STEP_MS);
    for (let i = 0; i < steps; i++) {
      this.tick(STEP_MS);
      if (onTickFn) onTickFn(this, this.time);
    }
  }

  _sendHello(n) {
    if (n.bleOff || n.suspended) return;
    const pid = ++this.pktCounter;
    n.markSeen(pid);
    n.recomputeRoute(this.time);
    const pkt = n.buildPacket(0x01, MAX_TTL, pid, n.bestParent);
    n.floodPacket(pkt, null);
  }

  _sendVoice(n) {
    if (!n.micLive) return;
    const pid = ++this.pktCounter;
    n.markSeen(pid);
    n.txCount++;
    // 20 ms frame at 8 kHz; Android captures at CAPTURE_RATE and resamples down natively
    const frame = { sr: VOICE_SAMPLE_RATE, n: FRAME_SAMPLES, cap: CAPTURE_RATE[n.platform] || VOICE_SAMPLE_RATE };
    const pkt = n.buildPacket(0x02, MAX_TTL, pid, frame);
    this.recordSend(pid, n.id, n.activeChannel);
    // In a LiveKit room: audio track to members (their BLE copy is echo-suppressed), TOPIC_DOWN to wanters
    decorateVoice(n, pkt);   // PIN tag + noWan/flood txFlags
    wanTalk(n, pkt);
    n.floodPacket(pkt, null);
  }

  _sendAuthReq(n) {
    if (!n.wanOff) return; // only offline nodes need proxy auth
    if (n.authState === 'ok' || n.authState === 'pending') return;
    const reqId = 'req-' + n.id + '-' + (++this.pktCounter);
    n.pendingAuth[reqId] = { ts: this.time };
    n.authState = 'pending';
    const pid = ++this.pktCounter;
    n.markSeen(pid);
    const pkt = n.buildPacket(0x03, MAX_TTL, pid, { type: 'AUTH_REQ', reqId, username: n.name });
    n.floodPacket(pkt, null);
  }

  // Delivery % for a channel (or all channels if ch=null)
  deliveryStats(ch) {
    let totalExpected = 0, totalDelivered = 0;
    const hopBuckets = new Array(MAX_TTL + 2).fill(0);

    for (const pid in this.voiceSent) {
      const sent = this.voiceSent[pid];
      if (ch && sent.ch !== ch) continue;
      const senderNode = this.getNodeById(sent.senderId);
      if (!senderNode) continue;
      // Eligible receivers: nodes with matching activeChannel, not sender
      const eligible = this.nodes.filter(n => n !== senderNode && n.activeChannel === sent.ch);
      totalExpected += eligible.length;
      const delivered = this.voiceDelivered[pid] || new Set();
      totalDelivered += delivered.size;
    }

    return {
      pct: totalExpected > 0 ? (totalDelivered / totalExpected * 100) : 100,
      totalSent: Object.keys(this.voiceSent).length,
      totalExpected,
      totalDelivered,
      queueDrops: { ...this.queueDrops },
      totalDrops: Object.values(this.queueDrops).reduce((a, b) => a + b, 0)
    };
  }

  // Average hop count at delivery (MAX_TTL - ttl_at_delivery + 1 not tracked;
  // approximate from relCount / rxCount across all nodes)
  avgHops() {
    let totalRel = 0, totalRx = 0;
    for (const n of this.nodes) { totalRel += n.relCount; totalRx += n.rxCount; }
    return totalRx > 0 ? ((totalRel / totalRx) + 1).toFixed(2) : 'N/A';
  }

  // Check if any non-GW node still routes through a failed GW
  routingThroughGW(gwEpName) {
    return this.nodes.filter(n => !n.isGW && n.bestParent === gwEpName).length;
  }

  // Find time all nodes stopped routing through a failed GW
  convergenceAfterGWFail(gwEpName, startMs) {
    // Poll recorded events for 'gw_demoted' and subsequent hello propagation
    const demote = this.events.find(e => e.type === 'gw_demoted' && e.node === gwEpName.replace('GW:', ''));
    if (!demote) return null;
    // Convergence = time until 0 nodes route through the failed GW (measured at tick snapshots)
    return this._convergenceTime;  // set by scenario
  }

  pidRingStats() {
    // Count total unique PIDs seen across all nodes; compute avg and max seenOrder length
    let totalSeen = 0, maxSeen = 0;
    for (const n of this.nodes) {
      totalSeen += n.seenOrder.length;
      if (n.seenOrder.length > maxSeen) maxSeen = n.seenOrder.length;
    }
    return { avg: (totalSeen / this.nodes.length).toFixed(0), max: maxSeen };
  }
}

// ═══════════════════════════════════════════════════════════════════════════
//  SCENARIO HELPERS
// ═══════════════════════════════════════════════════════════════════════════
let _nodeId = 1;
function mkNode(name, platform, x, y, mode, ch) {
  const n = new SimNode(_nodeId++, name, platform, x, y);
  n.mode = mode;
  n.channel = ch;
  return n;
}

function resetIds() { _nodeId = 1; }

// Warm up routing by running hello-only for warmUpMs before testing
function warmUp(engine, warmUpMs) {
  engine.runFor(warmUpMs);
}

// ═══════════════════════════════════════════════════════════════════════════
//  SCENARIO 1 — Rolling Auto WAN Loss & Recovery
// ═══════════════════════════════════════════════════════════════════════════
function scenario1() {
  resetIds();
  const eng = new SimEngine();

  // 24 nodes: 6 Auto (initially GW-capable) spread across 1200m spine
  // + 18 P2P devices in clusters near each Auto node
  const autoNodes = [];
  for (let i = 0; i < 6; i++) {
    const ax = 100 + i * 200, ay = 300;
    const a = mkNode(`Auto-${i + 1}`, 'android', ax, ay, 'Auto', 'CH_1');
    a.wanOff = false;
    eng.addNode(a);
    autoNodes.push(a);
    // 3 P2P devices per Auto node cluster
    for (let j = 0; j < 3; j++) {
      const jitter = (j - 1) * 40;
      eng.addNode(mkNode(`Dev-${i + 1}${j + 1}`, j % 2 === 0 ? 'ios' : 'android',
                          ax + jitter, ay + 60 + j * 25, 'P2P', 'CH_1'));
    }
  }

  // Warm up routing (10s)
  warmUp(eng, 10000);

  const convergeLog = [];  // { step, cutCount, convergenceMs, deliveryPct }
  let totalCut = 0;

  // Phase 1: cut WAN 1 by 1 (every 4 simulated seconds)
  for (let cut = 0; cut < 6; cut++) {
    autoNodes[cut].wanOff = true;
    totalCut++;
    const cutTime = eng.time;

    let convergenceMs = null;
    eng.runFor(8000, (e, now) => {
      if (convergenceMs === null) {
        const stillRouting = e.routingThroughGW(autoNodes[cut].endpointName);
        // After demotion the epName changes — check by name
        const demotedEp = 'GW:' + autoNodes[cut].name;
        const orphans = e.nodes.filter(n => n.bestParent === demotedEp).length;
        if (now > cutTime + AUTO_DEMOTE_MS + 500 && orphans === 0) {
          convergenceMs = now - cutTime;
        }
      }
    });

    const stats = eng.deliveryStats('CH_1');
    convergeLog.push({
      step: `Cut WAN #${cut + 1}`,
      convergenceMs: convergenceMs !== null ? convergenceMs : '>8000',
      deliveryPct: stats.pct.toFixed(1)
    });
  }

  // Phase 2: restore WAN 1 by 1
  for (let res = 0; res < 6; res++) {
    autoNodes[res].wanOff = false;
    const restoreTime = eng.time;
    let convergenceMs = null;
    eng.runFor(6000, (e, now) => {
      if (convergenceMs === null) {
        // Count nodes that have found a GW path
        const connected = e.nodes.filter(n => n.gwHops < 10).length;
        if (connected === e.nodes.length && now > restoreTime + 500) {
          convergenceMs = now - restoreTime;
        }
      }
    });
    const stats = eng.deliveryStats('CH_1');
    convergeLog.push({
      step: `Restore WAN #${res + 1}`,
      convergenceMs: convergenceMs !== null ? convergenceMs : '>6000',
      deliveryPct: stats.pct.toFixed(1)
    });
  }

  const finalStats = eng.deliveryStats('CH_1');
  return {
    name: 'Rolling Auto WAN Loss & Recovery',
    nodes: eng.nodes.length,
    channels: 1,
    result: finalStats.pct >= 85 ? 'PASS' : 'WARN',
    deliveryPct: finalStats.pct.toFixed(1),
    avgHops: eng.avgHops(),
    queueDrops: finalStats.totalDrops,
    loopCount: eng.loopCount,
    convergenceLog: convergeLog,
    extra: `Auto demotion delay: ${AUTO_DEMOTE_MS}ms | PEER_TTL: ${PEER_TTL_MS}ms | HELLO_INTERVAL: ${HELLO_MS}ms`
  };
}

// ═══════════════════════════════════════════════════════════════════════════
//  SCENARIO 2 — High-Density Room (32 devices, 40x40m, 8 channels)
// ═══════════════════════════════════════════════════════════════════════════
function scenario2() {
  resetIds();
  const eng = new SimEngine();

  const SIDE = 40;
  const perRow = 8;
  for (let i = 0; i < 32; i++) {
    const plat = i < 16 ? 'ios' : 'android';
    const ch = `CH_${(i % 8) + 1}`;
    const x = (i % perRow) * (SIDE / (perRow - 1));
    const y = Math.floor(i / perRow) * (SIDE / 3);
    eng.addNode(mkNode(`N${i + 1}`, plat, x, y, 'P2P', ch));
  }

  // 8 speakers: one per channel, each latched TX
  for (let ch = 0; ch < 8; ch++) {
    const speaker = eng.nodes.find(n => n.channel === `CH_${ch + 1}`);
    if (speaker) speaker.pttLatched = true;
  }

  warmUp(eng, 5000);

  // Reset stats after warm-up
  eng.voiceSent = {}; eng.voiceDelivered = {};
  eng.queueDrops = { S8: 0, S2: 0, MC: 0, '1M': 0 };
  for (const n of eng.nodes) { n.txCount = n.rxCount = n.rxIgnCount = n.relCount = n.drpCount = 0; }

  eng.runFor(5000);

  // PID ring stats
  const pidStats = eng.pidRingStats();
  const pidWrapTime = (PID_RING / (eng.pktCounter / (eng.time / 1000))).toFixed(0);

  const stats = eng.deliveryStats(null);
  return {
    name: 'High-Density Room (32 dev, 40x40m, 8 ch)',
    nodes: 32,
    channels: 8,
    result: stats.pct >= 90 ? 'PASS' : 'WARN',
    deliveryPct: stats.pct.toFixed(1),
    avgHops: eng.avgHops(),
    queueDrops: stats.totalDrops,
    loopCount: eng.loopCount,
    extra: `PID ring avg=${pidStats.avg}/256 max=${pidStats.max} | wrapAt~${pidWrapTime}ms | qdrop per transport: S8=${stats.queueDrops.S8} S2=${stats.queueDrops.S2} MC=${stats.queueDrops.MC} 1M=${stats.queueDrops['1M']}`
  };
}

// ═══════════════════════════════════════════════════════════════════════════
//  SCENARIO 3 — Large-Area Sparse Terrain (28 devices, 3200x400m, 8 ch)
//  Relay chain: 550m hop spacing (< S8 600m), no gaps, two Auto WAN anchors
// ═══════════════════════════════════════════════════════════════════════════
function scenario3() {
  resetIds();
  const eng = new SimEngine();

  // Left anchor: Auto GW (channel='' so it's not counted as a voice receiver)
  const agw = mkNode('A-GW', 'android', 0, 0, 'Auto', '');
  agw.wanOff = false; eng.addNode(agw);

  // 5 S8 relay hops at 550m intervals: x=550,1100,1650,2200,2750
  for (let r = 0; r < 5; r++) {
    eng.addNode(mkNode(`Rel${r+1}`, 'android', 550 + r * 550, 0, 'Pure Relay', ''));
  }

  // Right anchor: Auto GW (also channel='')
  const bgw = mkNode('B-GW', 'android', 3300, 0, 'Auto', '');
  bgw.wanOff = false; eng.addNode(bgw);
  // Rel5(2750) → B-GW(3300): 550m < S8 600m ✓

  // Left cluster at x=0..80: 8 P2P devices on CH_1..CH_4, within 100m of A-GW
  for (let i = 0; i < 8; i++) {
    const plat = i % 2 === 0 ? 'ios' : 'android';
    const ch = `CH_${(i % 4) + 1}`;
    eng.addNode(mkNode(`LA-${i+1}`, plat, i * 10, 50, 'P2P', ch));
    // distance to A-GW(0,0) = sqrt((i*10)²+50²) ≤ sqrt(70²+50²) ≈ 86m < 100m ✓
  }

  // Right cluster at x=3300..3370: 8 P2P devices on CH_5..CH_8, within 100m of B-GW
  for (let i = 0; i < 8; i++) {
    const plat = i % 2 === 0 ? 'ios' : 'android';
    const ch = `CH_${(i % 4) + 5}`;
    eng.addNode(mkNode(`LB-${i+1}`, plat, 3300 + i * 10, 50, 'P2P', ch));
  }

  // Cross-side channel: 4 P2P nodes on CH_1 and CH_5 on BOTH sides for cross-spine test
  // (already covered: LA nodes on CH_1-4, LB nodes on CH_5-8; CH_5 spans right only here)

  // Speakers: first P2P node per channel
  for (let ch = 1; ch <= 8; ch++) {
    const spk = eng.nodes.find(n => n.channel === `CH_${ch}` && n.mode === 'P2P');
    if (spk) spk.pttLatched = true;
  }

  warmUp(eng, 20000);  // 20s to allow 8-hop spine to converge (8 × 2.5s hello)

  eng.voiceSent = {}; eng.voiceDelivered = {};
  eng.queueDrops = { S8: 0, S2: 0, MC: 0, '1M': 0 };
  for (const n of eng.nodes) { n.txCount = n.rxCount = n.rxIgnCount = n.relCount = n.drpCount = 0; }

  eng.runFor(20000);

  const stats = eng.deliveryStats(null);
  return {
    name: 'Large-Area Sparse (28 dev, 3200m spine, 8 ch)',
    nodes: eng.nodes.length,
    channels: 8,
    result: stats.pct >= 65 ? 'PASS' : 'WARN',
    deliveryPct: stats.pct.toFixed(1),
    avgHops: eng.avgHops(),
    queueDrops: stats.totalDrops,
    loopCount: eng.loopCount,
    extra: `S8 drops=${stats.queueDrops.S8} S2=${stats.queueDrops.S2} MC=${stats.queueDrops.MC} 1M=${stats.queueDrops['1M']} | ${eng.nodes.length} nodes | spine hops=7`
  };
}

// ═══════════════════════════════════════════════════════════════════════════
//  SCENARIO 4 — Maximum Hop Boundary Test (maxTTL = 8)
//  Strict linear chain: 11 iOS nodes, all mcOff=true so only BLE 1M (100m)
//  applies. 90m spacing → adjacent pairs link, non-adjacent do NOT skip.
// ═══════════════════════════════════════════════════════════════════════════
function scenario4() {
  resetIds();
  const eng = new SimEngine();

  // 11 iOS P2P nodes at 90m spacing.  With mcOff=true iOS-iOS uses BLE 1M (100m).
  // 90m < 100m → adjacent links OK.  180m > 100m → no skip-links.  Strict chain.
  const SPACING = 90;
  for (let i = 0; i <= 10; i++) {
    const n = mkNode(`N${i}`, 'ios', i * SPACING, 0, 'P2P', 'CH_1');
    n.mcOff = true;   // disable MC so only BLE 1M is used → no 200m skip-links
    eng.addNode(n);
  }

  warmUp(eng, 5000);

  // Reset stats; N0 transmits
  eng.voiceSent = {}; eng.voiceDelivered = {};
  for (const n of eng.nodes) { n.txCount = n.rxCount = n.rxIgnCount = n.relCount = n.drpCount = 0; }
  eng.nodes[0].pttLatched = true;

  eng.runFor(3000);

  // Expected: N1-N8 (hops 1-8) hear voice.  N9, N10 must NOT hear (ttl expires at hop 8).
  const rxByHop = eng.nodes.map((n, i) => ({ hop: i, rx: n.rxCount }));
  const hop8Receives  = eng.nodes[8].rxCount > 0;
  const hop9Receives  = eng.nodes[9].rxCount > 0;
  const hop10Receives = eng.nodes[10].rxCount > 0;

  const pass = hop8Receives && !hop9Receives && !hop10Receives;

  return {
    name: `Max Hop Boundary (maxTTL=${MAX_TTL}, 11 iOS mcOff chain)`,
    nodes: 11,
    channels: 1,
    result: pass ? 'PASS' : 'FAIL',
    deliveryPct: 'N/A',
    avgHops: eng.avgHops(),
    queueDrops: eng.nodes.reduce((s, n) => s + n.drpCount, 0),
    loopCount: eng.loopCount,
    extra: rxByHop.slice(1).map(r => `N${r.hop}:${r.rx > 0 ? '✓' : '✗'}`).join(' ') +
           ` | N8=${hop8Receives ? 'HEARD' : 'MISSED!'} N9=${hop9Receives ? 'HEARD(BAD!)' : 'silent✓'} N10=${hop10Receives ? 'HEARD(BAD!)' : 'silent✓'}`
  };
}

// ═══════════════════════════════════════════════════════════════════════════
//  SCENARIO 5 — iOS Lock-Screen MC→BLE 1M Failover (16 iPhones, 4 channels)
// ═══════════════════════════════════════════════════════════════════════════
function scenario5() {
  resetIds();
  const eng = new SimEngine();

  // 16 iPhones in a 4×4 grid within MC range (120m apart)
  for (let i = 0; i < 16; i++) {
    const ch = `CH_${(i % 4) + 1}`;
    const x = (i % 4) * 55, y = Math.floor(i / 4) * 55;
    eng.addNode(mkNode(`iPhone${i + 1}`, 'ios', x, y, 'P2P', ch));
  }

  // 4 speakers (one per channel), all latched
  for (let ch = 0; ch < 4; ch++) {
    const spk = eng.nodes.find(n => n.channel === `CH_${ch + 1}`);
    if (spk) spk.pttLatched = true;
  }

  warmUp(eng, 5000);
  eng.voiceSent = {}; eng.voiceDelivered = {};
  for (const n of eng.nodes) { n.txCount = n.rxCount = n.rxIgnCount = n.relCount = n.drpCount = 0; }

  // Phase A: normal MC operation (3s)
  eng.runFor(3000);
  const mcStats = eng.deliveryStats(null);
  const mcPct = mcStats.pct;

  // Phase B: lock all iPhones (MC → BLE 1M fallback)
  for (const n of eng.nodes) n.locked = true;
  eng.voiceSent = {}; eng.voiceDelivered = {};
  for (const n of eng.nodes) { n.txCount = n.rxCount = n.rxIgnCount = n.relCount = n.drpCount = 0; }

  eng.runFor(3000);
  const bleStats = eng.deliveryStats(null);
  const blePct = bleStats.pct;

  // Phase C: cut WiFi/MC (already locked, now also mcOff = no effect, verifying graceful)
  for (const n of eng.nodes) n.mcOff = true;
  eng.voiceSent = {}; eng.voiceDelivered = {};
  for (const n of eng.nodes) { n.txCount = n.rxCount = n.rxIgnCount = n.relCount = 0; }

  eng.runFor(3000);
  const mcOffStats = eng.deliveryStats(null);
  const mcOffPct = mcOffStats.pct;

  const pass = mcPct >= 90 && blePct >= 80 && mcOffPct >= 80;
  return {
    name: 'iOS Lock-Screen MC→BLE 1M Failover (16 iPhones)',
    nodes: 16,
    channels: 4,
    result: pass ? 'PASS' : 'WARN',
    deliveryPct: blePct.toFixed(1),
    avgHops: eng.avgHops(),
    queueDrops: eng.nodes.reduce((s, n) => s + n.drpCount, 0),
    loopCount: eng.loopCount,
    extra: `MC phase=${mcPct.toFixed(1)}% | Locked(BLE-1M)=${blePct.toFixed(1)}% | MC-off+locked=${mcOffPct.toFixed(1)}%`
  };
}

// ═══════════════════════════════════════════════════════════════════════════
//  SCENARIO 6 — Cascading Radio Chaos Failover
//  Spine of 3 Android S8 relays joins two iOS clusters on a shared channel.
//  GW nodes have channel='' so they are NOT counted as voice receivers.
//  Leaf iOS nodes are within 80m of their anchor GW (safe BLE 1M range).
// ═══════════════════════════════════════════════════════════════════════════
function scenario6() {
  resetIds();
  const eng = new SimEngine();

  // Spine: 2 Auto GW backbone nodes (channel='' → not counted as voice receivers)
  const gwA = mkNode('GW-A', 'android',    0, 0, 'Auto', ''); gwA.wanOff = false; eng.addNode(gwA);
  const gwB = mkNode('GW-B', 'android', 1200, 0, 'Auto', ''); gwB.wanOff = false; eng.addNode(gwB);
  // 3 S8 spine relays: GW-A(0)→R1(350)→R2(600)→R3(850)→GW-B(1200) all ≤600m ✓
  eng.addNode(mkNode('Rel1', 'android',  350, 0, 'Pure Relay', ''));
  eng.addNode(mkNode('Rel2', 'android',  600, 0, 'Pure Relay', ''));
  eng.addNode(mkNode('Rel3', 'android',  850, 0, 'Pure Relay', ''));

  // Left cluster: 4 iOS P2P nodes at (0..60, 60) — all within 85m of GW-A(0,0)
  // CH_1: 1 speaker + 1 listener; CH_2: 1 speaker + 1 listener
  eng.addNode(mkNode('LA-1', 'ios',  0, 60, 'P2P', 'CH_1'));  // 60m from GW-A ✓
  eng.addNode(mkNode('LA-2', 'ios', 30, 60, 'P2P', 'CH_1'));  // sqrt(30²+60²)≈67m ✓
  eng.addNode(mkNode('LA-3', 'ios',  0, 60, 'P2P', 'CH_2'));  // same pos, different channel
  eng.addNode(mkNode('LA-4', 'ios', 30, 60, 'P2P', 'CH_2'));

  // Right cluster: 4 iOS P2P nodes at (1200..1260, 60) — all within 85m of GW-B(1200,0)
  eng.addNode(mkNode('LB-1', 'ios', 1200, 60, 'P2P', 'CH_1')); // 60m from GW-B ✓
  eng.addNode(mkNode('LB-2', 'ios', 1230, 60, 'P2P', 'CH_1')); // sqrt(30²+60²)≈67m ✓
  eng.addNode(mkNode('LB-3', 'ios', 1200, 60, 'P2P', 'CH_2'));
  eng.addNode(mkNode('LB-4', 'ios', 1230, 60, 'P2P', 'CH_2'));

  // Speakers: LA-1 on CH_1, LA-3 on CH_2 (left side transmitters → right side receivers)
  eng.nodes.find(n => n.name === 'LA-1').pttLatched = true;
  eng.nodes.find(n => n.name === 'LA-3').pttLatched = true;

  warmUp(eng, 15000);  // 15s to converge 5-hop spine (5 × 2.5s hello)
  eng.voiceSent = {}; eng.voiceDelivered = {};
  for (const n of eng.nodes) { n.txCount = n.rxCount = n.rxIgnCount = n.relCount = n.drpCount = 0; }

  // Baseline (5s): LA speakers → LA+LB listeners via spine
  eng.runFor(5000);
  const baseline = eng.deliveryStats(null);

  // Cut WAN on GW-A (Auto mode: demotes after 1950ms, then re-routes via GW-B if reachable)
  gwA.wanOff = true;
  eng.voiceSent = {}; eng.voiceDelivered = {};
  for (const n of eng.nodes) { n.txCount = n.rxCount = 0; }
  eng.runFor(6000);  // allow demotion + re-convergence
  const afterWanCut = eng.deliveryStats(null);

  // Cut WiFi/MC on all iOS (MC→BLE 1M fallback)
  for (const n of eng.nodes) if (n.platform === 'ios') n.mcOff = true;
  eng.voiceSent = {}; eng.voiceDelivered = {};
  for (const n of eng.nodes) { n.txCount = n.rxCount = 0; }
  eng.runFor(5000);
  const afterMcCut = eng.deliveryStats(null);

  // Cut BLE on mid-spine relay Rel2 (splits spine in two: GW-A↔Rel1 and Rel3↔GW-B)
  const rel2 = eng.nodes.find(n => n.name === 'Rel2');
  if (rel2) rel2.bleOff = true;
  eng.voiceSent = {}; eng.voiceDelivered = {};
  for (const n of eng.nodes) { n.txCount = n.rxCount = 0; }
  eng.runFor(5000);
  const afterBleCut = eng.deliveryStats(null);

  // After BLE spine split: left↔right voice (CH_1,CH_2) can't cross; intra-cluster still works
  // Expected: delivery drops proportionally to cross-side listeners becoming unreachable
  const pass = baseline.pct >= 70 && afterMcCut.pct >= 60;
  return {
    name: 'Cascading Chaos Failover (WAN→MC→BLE)',
    nodes: eng.nodes.length,
    channels: 2,
    result: pass ? 'PASS' : 'WARN',
    deliveryPct: afterBleCut.pct.toFixed(1),
    avgHops: eng.avgHops(),
    queueDrops: eng.nodes.reduce((s, n) => s + n.drpCount, 0),
    loopCount: eng.loopCount,
    extra: `Baseline=${baseline.pct.toFixed(1)}% | -WAN=${afterWanCut.pct.toFixed(1)}% | -MC=${afterMcCut.pct.toFixed(1)}% | -BLE-spine=${afterBleCut.pct.toFixed(1)}%`
  };
}

// ═══════════════════════════════════════════════════════════════════════════
//  SCENARIO 7 — BLE Gateway Auth Proxy + Multi-Talker Jitter Buffer + Echo Suppression
//  Verifies:
//    a) 0x03 AUTH_REQ from offline nodes arrives at GW and receives AUTH_RES
//    b) Simultaneous talkers on same channel produce zero extra frame drops
//       compared to single-talker (per-talker jitter buffers)
//    c) GW-originated voice is echo-suppressed on other GW listeners via WAN flag
// ═══════════════════════════════════════════════════════════════════════════
function scenario7() {
  resetIds();
  const eng = new SimEngine();

  // Central GW with WAN
  const gw = mkNode('GW-C', 'android', 0, 0, 'GW', 'CH_1');
  gw.wanOff = false; eng.addNode(gw);

  // 3 Relay-XXXX nodes: no WAN, forward 0x03 packets
  eng.addNode(mkNode('Relay-1001', 'android',  80, 0,   'Pure Relay', ''));
  eng.addNode(mkNode('Relay-1002', 'android', -80, 0,   'Pure Relay', ''));
  eng.addNode(mkNode('Relay-1003', 'android',  0,  80,  'Pure Relay', ''));

  // 4 offline P2P nodes needing auth — spread around relays within 100m
  const offlineNodes = [];
  const offPositions = [[170, 0], [-170, 0], [0, 170], [0, -80]];
  for (let i = 0; i < 4; i++) {
    const n = mkNode(`Dev-Off${i+1}`, i % 2 === 0 ? 'android' : 'ios',
                     offPositions[i][0], offPositions[i][1], 'P2P', 'CH_1');
    n.wanOff = true;  // no WAN — must auth via GW proxy
    eng.addNode(n);
    offlineNodes.push(n);
  }

  // 2 extra GW nodes on same channel for echo suppression test
  const gw2 = mkNode('GW-D', 'android', 50, 50, 'GW', 'CH_1'); gw2.wanOff = false; eng.addNode(gw2);
  const gw3 = mkNode('GW-E', 'android', -50, 50, 'GW', 'CH_1'); gw3.wanOff = false; eng.addNode(gw3);

  // Warm up routing (5s) so hello packets propagate
  warmUp(eng, 5000);

  // ── Phase A: Auth Proxy ────────────────────────────────────────────────
  // Trigger AUTH_REQ from all offline nodes
  for (const n of offlineNodes) eng._sendAuthReq(n);

  // Run for 3s to allow AUTH_REQ → GW → AUTH_RES propagation
  eng.runFor(3000);

  const authOk = offlineNodes.filter(n => n.authState === 'ok').length;
  const authProxied = eng.authProxied;
  const authSucceeded = eng.authSucceeded;

  // ── Phase B: Multi-Talker (simultaneous) with per-talker jitter buffers ─
  // 3 simultaneous talkers on CH_1 — verify drpCount stays near 0
  const t1 = eng.nodes.find(n => n.name === 'Dev-Off1');
  const t2 = eng.nodes.find(n => n.name === 'Dev-Off2');
  const t3 = gw;
  if (t1) { t1.wanOff = false; t1.authState = 'ok'; t1.pttLatched = true; }
  if (t2) { t2.wanOff = false; t2.authState = 'ok'; t2.pttLatched = true; }
  if (t3) t3.pttLatched = true;

  eng.voiceSent = {}; eng.voiceDelivered = {};
  eng.queueDrops = { S8: 0, S2: 0, MC: 0, '1M': 0 };
  for (const n of eng.nodes) { n.txCount = n.rxCount = n.rxEchoCount = n.relCount = n.drpCount = 0; }
  const echoBeforeRun = eng.echoSuppressed;

  eng.runFor(3000);

  const multiTalkerDrops = eng.nodes.reduce((s, n) => s + n.drpCount, 0);
  const echoCount = eng.echoSuppressed - echoBeforeRun;
  const stats = eng.deliveryStats('CH_1');

  // ── Phase C: In-place GW/P2P role switch (WAN loss on GW-C without teardown) ─
  gw.wanOff = true;  // WAN cut — Auto would demote; GW stays flagged but link stays alive
  const gwWasGW = gw.isGW;  // should be false now (mode=GW but wanOff=true... actually mode=GW keeps isGW=true regardless)
  // With mode='GW' the node keeps isGW=true even with wanOff — that's intentional (manual override)
  // Auto mode would demote. Test that the BLE links are still alive (no teardown).
  const linksAfterWanCut = getLinksForNode(gw, eng.nodes).length;
  gw.wanOff = false; // restore

  const passAuth = authOk >= 3 && authProxied >= 1;
  const passJitter = multiTalkerDrops === 0;
  const passEcho = echoCount > 0; // at least some WAN echo suppression occurred
  const passLinks = linksAfterWanCut > 0; // BLE links survive WAN cut
  const pass = passAuth && passJitter && passEcho && passLinks;

  return {
    name: 'BLE Auth Proxy + Multi-Talker + Echo Suppression',
    nodes: eng.nodes.length,
    channels: 1,
    result: pass ? 'PASS' : (passAuth && passLinks ? 'WARN' : 'FAIL'),
    deliveryPct: stats.pct.toFixed(1),
    avgHops: eng.avgHops(),
    queueDrops: multiTalkerDrops,
    loopCount: eng.loopCount,
    extra: `AuthProxied=${authProxied} AuthOk=${authOk}/4 EchoSuppressed=${echoCount} MultiTalkerDrops=${multiTalkerDrops} BLELinksAfterWANCut=${linksAfterWanCut} | passAuth=${passAuth} passJitter=${passJitter} passEcho=${passEcho} passLinks=${passLinks}`
  };
}

// ═══════════════════════════════════════════════════════════════════════════
//  SCENARIO 8 — Adjacent iOS-to-iOS P2P voice delivery (regression)
//  Verifies that two adjacent iOS nodes on the same channel receive each
//  other's voice directly via their shared MC/BLE link, even when both have
//  a GW parent that would otherwise cause upstream-only routing.
//
//  Topology:  iOS-A(0,0) ←—190m MC—→ iOS-B(190,0)
//                 ↓ 10m 1M BLE
//             GW-X(10,0)                (180m from iOS-B — no direct link)
//
//  Bug: iOS-A sent upstream to GW only; GW's downstream flood can't reach
//       iOS-B (too far); iOS-B never heard iOS-A's voice.
//  Fix: upstream send + fall-through flood to all direct neighbors ensures
//       iOS-A also sends the MC packet to iOS-B in the same tick.
// ═══════════════════════════════════════════════════════════════════════════
function scenario8() {
  resetIds();
  const eng = new SimEngine();

  // iOS-A and iOS-B are 190m apart — within MC range (200m), direct link exists.
  const iosA = mkNode('iOS-A', 'ios',   0, 0, 'P2P', 'CH_1');
  const iosB = mkNode('iOS-B', 'ios', 190, 0, 'P2P', 'CH_1');
  // Android GW is 10m from iOS-A (1M BLE link) but 180m from iOS-B (no direct link).
  // After warm-up iOS-A.bestParent = GW, triggering the upstream routing path.
  const gw = mkNode('GW-X', 'android', 10, 0, 'GW', 'CH_1');
  gw.wanOff = false;
  eng.addNode(iosA); eng.addNode(iosB); eng.addNode(gw);

  warmUp(eng, 10000);

  // Prerequisite: iOS-A must have learned about GW and set bestParent (triggers upstream routing).
  const hasParent = iosA.bestParent !== '';

  eng.voiceSent = {}; eng.voiceDelivered = {};
  for (const n of eng.nodes) { n.txCount = n.rxCount = n.rxIgnCount = n.relCount = n.drpCount = 0; }
  iosA.pttLatched = true;

  eng.runFor(2000);

  const iosBHeard = iosB.rxCount > 0;
  const pass = hasParent && iosBHeard;

  return {
    name: 'Adjacent iOS↔iOS P2P delivery (regression)',
    nodes: 3,
    channels: 1,
    result: pass ? 'PASS' : 'FAIL',
    deliveryPct: iosBHeard ? '100.0' : '0.0',
    avgHops: eng.avgHops(),
    queueDrops: eng.nodes.reduce((s, n) => s + n.drpCount, 0),
    loopCount: eng.loopCount,
    extra: `iOS-A bestParent="${iosA.bestParent}" hasParent=${hasParent} | iOS-B rxCount=${iosB.rxCount} | GW rxCount=${gw.rxCount} | PASS=${pass}`
  };
}

// ═══════════════════════════════════════════════════════════════════════════
//  HELPERS FOR SCENARIOS 9-13 (tiers, WAN sharing, platform edges)
// ═══════════════════════════════════════════════════════════════════════════
function trackPlays(eng) {
  const plays = [];
  const seen = new Set();
  eng.onPlay = (pid, rx) => { plays.push({ pid: +pid, rx, t: eng.time }); seen.add(pid + ':' + rx); };
  return { plays, has: (pid, rx) => seen.has(pid + ':' + rx) };
}

// Fraction of `talker`'s frames sent in [fromT, toT] that each listener played
function deliveredFraction(eng, tracker, talker, listeners, fromT, toT) {
  let expected = 0, got = 0;
  for (const pid in eng.voiceSent) {
    const s = eng.voiceSent[pid];
    if (s.senderId !== talker.id || s.sentAt < fromT || s.sentAt > toT) continue;
    for (const l of listeners) { expected++; if (tracker.has(pid, l.id)) got++; }
  }
  return expected ? got / expected : 0;
}

function playsFrom(eng, tracker, talker, rx, fromT, toT) {
  return tracker.plays.filter(p => {
    const s = eng.voiceSent[p.pid];
    return s && s.senderId === talker.id && p.rx === rx.id && s.sentAt >= fromT && s.sentAt <= toT;
  }).length;
}

function pct(x) { return (x * 100).toFixed(1) + '%'; }

function checks(list) {
  const failed = list.filter(c => !c[1]).map(c => c[0]);
  return { pass: failed.length === 0, failed };
}

// ═══════════════════════════════════════════════════════════════════════════
//  SCENARIO 9 — T2-via-T1 Quota Exhaustion & Unbilled Proxy
//  Part A: FREE (T1) hears a PRO (T2) channel over BLE, joins it on its 30-min daily quota while
//          streaming; quota hits 0 mid-stream → removed from the PRO channel, back on Alpha,
//          WAN + BLE kept, no local packets dropped.
//  Part B: PRO without WAN is carried by a FREE node's WAN (PROXY_WAN_REQ/RES/PING/END):
//          neither node is billed.
// ═══════════════════════════════════════════════════════════════════════════
function scenario9() {
  // ── Part A ──
  resetIds();
  const eng = new SimEngine();
  eng.quotaScale = 200;   // 30 quota minutes burn in 9 simulated seconds
  const proGw   = eng.addNode(mkNode('Pro-GW',   'android',  0,   0, 'Auto', 'Ops'));
  const proLis  = eng.addNode(mkNode('Pro-Lis',  'ios',     40,  30, 'P2P',  'Ops'));
  const free    = eng.addNode(mkNode('Free-T1',  'android', 60,   0, 'P2P',  'Alpha'));
  const freeLis = eng.addNode(mkNode('Free-Lis', 'ios',     30, -40, 'P2P',  'Alpha'));
  setNodeTier(free, 'FREE');
  setNodeTier(freeLis, 'FREE');
  eng.channelPins = { Ops: '4321' };
  proGw.pins.Ops = '4321';
  proLis.pins.Ops = '4321';

  const early = setNodeChannel(free, 'Ops');          // nothing heard over BLE yet → refused
  warmUp(eng, 8000);
  const detected = t2Detected(free, 'Ops');
  const lockedBeacon = heardTags(free, 'Ops').every(t => t === pinTag('Ops', '4321')) && detected;
  const wrongPin = setNodeChannel(free, 'Ops', '0000');
  const blankPin = setNodeChannel(free, 'Ops', '');
  const stayedOut = free.channel === 'Alpha';
  free.wanOff = true;                                  // offline: only the beacon tag can judge the PIN
  const offlineWrong = joinCheck(free, 'Ops', '0000');
  const offlineRight = joinCheck(free, 'Ops', '4321');
  const typo = joinCheck(free, 'ffff', '');
  free.wanOff = false;
  const join = setNodeChannel(free, 'Ops', '4321');
  const joinAt = eng.time;
  const linksBefore = getLinksForNode(free, eng.nodes).length;

  for (const n of eng.nodes) n.drpCount = 0;
  eng.queueDrops = { S8: 0, S2: 0, MC: 0, '1M': 0 };
  const tr = trackPlays(eng);
  free.pttLatched = true;
  proGw.pttLatched = true;

  let evictAt = null, quotaNegative = false, errors = 0;
  try {
    eng.runFor(16000, (e, now) => {
      if (evictAt === null && free.freeEvictions > 0) evictAt = now;
      if (free.wanQuotaMinutes < 0) quotaNegative = true;
    });
  } catch (err) { errors++; console.error(err); }
  const end = eng.time;
  const ev = evictAt === null ? end : evictAt;

  const opsHeardBefore = playsFrom(eng, tr, free, proGw, joinAt, ev) + playsFrom(eng, tr, free, proLis, joinAt, ev);
  const opsHeardAfter  = playsFrom(eng, tr, free, proGw, ev, end) + playsFrom(eng, tr, free, proLis, ev, end);
  const freeHeardOpsAfter = playsFrom(eng, tr, proGw, free, ev + 200, end);
  const alphaAfter = deliveredFraction(eng, tr, free, [freeLis], ev + 200, end - 300);
  const localDrops = eng.nodes.reduce((s, n) => s + n.drpCount, 0) + (eng.stats.bleHoldDrops || 0);
  const linksAfter = getLinksForNode(free, eng.nodes).length;
  const rejoin = setNodeChannel(free, 'Ops', '4321');
  const burnS = evictAt === null ? null : (evictAt - joinAt) / 1000;

  const a = checks([
    ['refused before BLE detection', !early.ok],
    ['PRO channel detected via CHAN beacon', detected],
    ['beacon carries PIN tag', lockedBeacon],
    ['wrong/blank PIN rejected, not entered', !wrongPin.ok && !blankPin.ok && stayedOut],
    ['offline PIN judged by beacon tag', offlineWrong === 'invalid-pin' && offlineRight === 'ok'],
    ['Join never creates an unknown channel', typo === 'missing'],
    ['joined PRO channel on quota', join.ok],
    ['heard on Ops before quota end', opsHeardBefore > 0],
    ['evicted exactly once', free.freeEvictions === 1],
    ['burn time ~9s (30min @200x)', burnS !== null && burnS >= 8.5 && burnS <= 10.5],
    ['quota exactly 0, never negative', free.wanQuotaMinutes === 0 && !quotaNegative],
    ['fell back to Alpha', free.channel === 'Alpha' && free.activeChannel === 'Alpha'],
    ['WAN + BLE kept', !free.wanOff && !free.bleOff && hasWan(free) && inLiveKit(free, 'Alpha')],
    ['BLE links kept', linksAfter === linksBefore && linksAfter > 0],
    ['Ops no longer hears FREE', opsHeardAfter === 0],
    ['FREE no longer hears Ops', freeHeardOpsAfter === 0],
    ['local Alpha delivery >= 95%', alphaAfter >= 0.95],
    ['no local packets dropped', localDrops === 0],
    ['re-join refused at 0 quota', !rejoin.ok],
    ['no dup / cross-channel plays', eng.dupPlays === 0 && eng.crossChannelPlays === 0],
    ['no errors', errors === 0]
  ]);

  // ── Part B ──
  resetIds();
  const engB = new SimEngine();
  engB.quotaScale = 200;  // any billing would show immediately
  const proNo   = engB.addNode(mkNode('Pro-NoWAN',    'ios',        0, 0, 'P2P', 'Ops'));
  const carrier = engB.addNode(mkNode('Free-Carrier', 'android',   50, 0, 'P2P', 'Alpha'));
  const hq      = engB.addNode(mkNode('HQ-Ops',       'android', 5000, 0, 'GW',  'Ops'));
  proNo.wanOff = true;
  setNodeTier(carrier, 'FREE');
  const quotaStart = carrier.wanQuotaMinutes;
  const trB = trackPlays(engB);
  proNo.pttLatched = true;
  hq.pttLatched = true;
  engB.runFor(30000);
  const pKey = normName(proNo.name);
  const proxy = carrier.proxies[pKey];
  const upPct = deliveredFraction(engB, trB, proNo, [hq], 10000, 29700);
  const downPct = deliveredFraction(engB, trB, hq, [proNo], 10000, 29700);
  const carrierPlayedOps = trB.plays.filter(p => p.rx === carrier.id).length;
  if (process.env.SIM_DEBUG) console.log('\n' + eng.logs.concat(engB.logs).join('\n'));

  const b = checks([
    ['proxy live on FREE carrier', !!(proxy && proxy.live) && !!(proNo.request && proNo.request.on)],
    ['PRO voice reaches WAN >= 95%', upPct >= 0.95],
    ['WAN voice reaches PRO >= 95%', downPct >= 0.95],
    ['pings answered', (engB.stats.proxyPingsAnswered || 0) >= 1],
    ['FREE carrier quota untouched', carrier.wanQuotaMinutes === quotaStart && quotaStart === FREE_WAN_MINUTES],
    ['PRO unmetered', proNo.wanQuotaMinutes === null && hq.wanQuotaMinutes === null],
    ['no quota charged at all', (engB.stats.quotaChargedMs || 0) === 0],
    ['carrier silent on Ops', carrierPlayedOps === 0],
    ['no dup / cross-channel plays', engB.dupPlays === 0 && engB.crossChannelPlays === 0]
  ]);

  const failed = a.failed.map(f => 'A:' + f).concat(b.failed.map(f => 'B:' + f));
  return {
    name: 'T2-via-T1 Quota Exhaustion + Unbilled Proxy',
    nodes: eng.nodes.length + engB.nodes.length,
    channels: 2,
    result: failed.length === 0 ? 'PASS' : 'FAIL',
    deliveryPct: (alphaAfter * 100).toFixed(1),
    avgHops: eng.avgHops(),
    queueDrops: localDrops,
    loopCount: eng.loopCount + engB.loopCount,
    extra: `A: burn=${burnS === null ? 'none' : burnS.toFixed(1) + 's'} quota=${free.wanQuotaMinutes} ch=${free.channel} ` +
           `OpsRx(before/after)=${opsHeardBefore}/${opsHeardAfter} Alpha=${pct(alphaAfter)} drops=${localDrops} | ` +
           `B: proxy=${proxy && proxy.live ? 'live' : 'none'} up=${pct(upPct)} down=${pct(downPct)} ` +
           `pings=${engB.stats.proxyPingsAnswered || 0} quota(carrier)=${carrier.wanQuotaMinutes} charged=${engB.stats.quotaChargedMs || 0}ms` +
           (failed.length ? ' | FAILED: ' + failed.join('; ') : '')
  };
}

// ═══════════════════════════════════════════════════════════════════════════
//  SCENARIO 10 — Android GW → P2P Rapid Flap
//  An Android Auto node talking on CH_1 loses/regains WAN every 3 s. Each change is an in-place
//  role switch (GW:And-Flap ↔ And-Flap, links kept). Neighbours hold both names in their peer
//  tables for up to PEER_TTL; deduplicated participant counts must stay exact.
// ═══════════════════════════════════════════════════════════════════════════
function scenario10() {
  resetIds();
  const eng = new SimEngine();
  const flap = eng.addNode(mkNode('And-Flap', 'android',   0,   0, 'Auto', 'CH_1'));
  const l1   = eng.addNode(mkNode('iOS-L1',   'ios',      60,   0, 'P2P',  'CH_1'));
  const l2   = eng.addNode(mkNode('iOS-L2',   'ios',       0,  60, 'P2P',  'CH_1'));
  const l3   = eng.addNode(mkNode('And-L3',   'android', -60,   0, 'P2P',  'CH_1'));
  const l4   = eng.addNode(mkNode('And-L4',   'android',   0, -60, 'P2P',  'CH_1'));
  const listeners = [l1, l2, l3, l4];
  const TRUTH = eng.nodes.length;

  flap.pttLatched = true;
  warmUp(eng, 8000);
  for (const n of eng.nodes) n.drpCount = 0;
  const tr = trackPlays(eng);
  const start = eng.time;
  const switchesBefore = flap.roleSwitches;
  const linksBefore = getLinksForNode(flap, eng.nodes).length;

  let samples = 0, wrong = 0, maxRaw = 0, selfGhost = 0, linkChanges = 0, stateErrors = 0, aliasDoubles = 0;
  const aliasBefore = eng.stats.peerAliasReplaced || 0;
  const wrongDetail = [];
  const sampler = (e, now) => {
    if (Math.round(now) % 100 !== 0) return;
    samples++;
    for (const o of e.nodes) {
      const v = channelView(o, 'CH_1');
      if (v.names.length !== TRUTH) { wrong++; if (wrongDetail.length < 3) wrongDetail.push(o.name + '=' + v.names.join(',')); }
      if (v.raw > maxRaw) maxRaw = v.raw;
      if (o !== flap && o.peers['GW:' + flap.name] && o.peers[flap.name]) aliasDoubles++;
    }
    for (const k in flap.peers) if (normName(bareName(k)) === normName(flap.name)) selfGhost++;
    if (getLinksForNode(flap, e.nodes).length !== linksBefore) linkChanges++;
  };

  const FLAPS = 10;
  for (let i = 0; i < FLAPS; i++) {
    flap.wanOff = !flap.wanOff;
    eng.runFor(3000, sampler);
    const expectGW = !flap.wanOff;
    if (flap.isGW !== expectGW) stateErrors++;
  }
  const end = eng.time;
  const switches = flap.roleSwitches - switchesBefore;
  const delivery = deliveredFraction(eng, tr, flap, listeners, start, end - 300);
  const drops = eng.nodes.reduce((s, n) => s + n.drpCount, 0);

  const c = checks([
    ['one role switch per WAN change', switches === FLAPS],
    ['role matches WAN after each period', stateErrors === 0],
    ['exact deduplicated counts', wrong === 0 && samples > 0],
    ['roster/peer overlap folded (raw > truth)', maxRaw > TRUTH],
    ['peer alias replaced, never doubled', aliasDoubles === 0 && (eng.stats.peerAliasReplaced || 0) > aliasBefore],
    ['no self entry after switch', selfGhost === 0],
    ['BLE links never torn down', linkChanges === 0],
    ['local delivery >= 95%', delivery >= 0.95],
    ['no queue drops', drops === 0],
    ['no dup plays / loops', eng.dupPlays === 0 && eng.loopCount === 0]
  ]);

  return {
    name: 'Android GW→P2P Rapid Flap (3 s)',
    nodes: eng.nodes.length,
    channels: 1,
    result: c.pass ? 'PASS' : 'FAIL',
    deliveryPct: (delivery * 100).toFixed(1),
    avgHops: eng.avgHops(),
    queueDrops: drops,
    loopCount: eng.loopCount,
    extra: `flaps=${FLAPS} switches=${switches} radioRestarts=${eng.stats.radioRestarts || 0} | count samples=${samples * TRUTH} ` +
           `wrong=${wrong} truth=${TRUTH} rawMax=${maxRaw} (overlap folded) | aliasReplaced=${(eng.stats.peerAliasReplaced || 0) - aliasBefore} ` +
           `aliasDoubles=${aliasDoubles} selfGhost=${selfGhost} linkChanges=${linkChanges}` +
           (c.failed.length ? ' | FAILED: ' + c.failed.join('; ') + (wrongDetail.length ? ' [' + wrongDetail.join(' / ') + ']' : '') : '')
  };
}

// ═══════════════════════════════════════════════════════════════════════════
//  SCENARIO 11 — iOS Background Suspension Bridge
//  Two isolated iOS↔iOS clusters (Wi-Fi/MC off, BLE 1M only) joined by one iOS bridge.
//  The bridge is suspended for 4 s (neighbours buffer per-link BLE queues, capped, drop-oldest),
//  then wakes. Queues must drain at once, without flood loops or double plays.
// ═══════════════════════════════════════════════════════════════════════════
function scenario11() {
  resetIds();
  const eng = new SimEngine();
  const L = [
    eng.addNode(mkNode('L1', 'ios',   0,  0, 'P2P', 'CH_1')),
    eng.addNode(mkNode('L2', 'ios',   0, 40, 'P2P', 'CH_1')),
    eng.addNode(mkNode('L3', 'ios',  30, 20, 'P2P', 'CH_1'))
  ];
  const B = eng.addNode(mkNode('iOS-Bridge', 'ios', 95, 20, 'P2P', 'CH_1'));
  const R = [
    eng.addNode(mkNode('R1', 'ios', 190,  0, 'P2P', 'CH_1')),
    eng.addNode(mkNode('R2', 'ios', 190, 40, 'P2P', 'CH_1')),
    eng.addNode(mkNode('R3', 'ios', 160, 20, 'P2P', 'CH_1'))
  ];
  for (const n of eng.nodes) n.mcOff = true;   // BLE 1M only → clusters cannot see each other
  const isolated = L.every(l => R.every(r => !getLinkInfo(l, r)));
  L[0].pttLatched = true;
  R[0].pttLatched = true;

  warmUp(eng, 6000);
  const tr = trackPlays(eng);
  const t0 = eng.time;
  eng.runFor(3000);
  const t1 = eng.time;
  const baseCross = (deliveredFraction(eng, tr, L[0], R, t0, t1 - 300) + deliveredFraction(eng, tr, R[0], L, t0, t1 - 300)) / 2;
  let basePeak = 0;
  eng.runFor(1000, e => { basePeak = Math.max(basePeak, e.inFlight.length); });

  // Suspend
  const tS = eng.time;
  setSuspended(B, true);
  let maxHeld = 0;
  eng.runFor(4000, e => { maxHeld = Math.max(maxHeld, heldDepth(e)); });
  const tW = eng.time;
  const crossDuring = deliveredFraction(eng, tr, L[0], R, tS + 300, tW) + deliveredFraction(eng, tr, R[0], L, tS + 300, tW);
  const heldBeforeWake = heldDepth(eng);
  const heldTotal = eng.stats.bleHeld || 0;

  const dropsBeforeWake = eng.nodes.reduce((s, n) => s + n.drpCount, 0);
  // Wake
  setSuspended(B, false);
  const heldAfterWake = heldDepth(eng);
  let wakePeak = 0, heldLater = 0;
  eng.runFor(1000, e => { wakePeak = Math.max(wakePeak, e.inFlight.length); heldLater = Math.max(heldLater, heldDepth(e)); });
  // The drained backlog arrives as one burst; per-talker jitter buffers trim its oldest (stale) frames.
  const burstTrim = eng.nodes.reduce((s, n) => s + n.drpCount, 0) - dropsBeforeWake;
  eng.runFor(2500);
  const dropsAfterBurst = eng.nodes.reduce((s, n) => s + n.drpCount, 0) - dropsBeforeWake - burstTrim;
  const tE = eng.time;
  const afterCross = (deliveredFraction(eng, tr, L[0], R, tW + 500, tE - 300) + deliveredFraction(eng, tr, R[0], L, tW + 500, tE - 300)) / 2;
  const drained = eng.stats.bleHoldDrained || 0;
  const cap = BLE_TXQ_MAX.ios;
  const maxDepth = eng.stats.bleHoldMaxDepth || 0;

  const c = checks([
    ['clusters isolated except via bridge', isolated],
    ['baseline cross-cluster >= 90%', baseCross >= 0.9],
    ['nothing crosses while suspended', crossDuring === 0],
    ['queues buffered while suspended', heldBeforeWake > 0],
    ['per-link queue never above cap', maxDepth <= cap],
    ['queues drained on wake', heldAfterWake === 0 && heldLater === 0 && drained === heldBeforeWake],
    ['no flood loops', eng.loopCount === 0],
    ['no double plays', eng.dupPlays === 0],
    ['no flood storm after wake', wakePeak <= basePeak * 2 + drained],
    ['no queue drops before wake', dropsBeforeWake === 0],
    ['backlog trim confined to wake burst', dropsAfterBurst === 0],
    ['cross-cluster recovers >= 90%', afterCross >= 0.9]
  ]);

  return {
    name: 'iOS Background Suspension Bridge',
    nodes: eng.nodes.length,
    channels: 1,
    result: c.pass ? 'PASS' : 'FAIL',
    deliveryPct: (afterCross * 100).toFixed(1),
    avgHops: eng.avgHops(),
    queueDrops: eng.nodes.reduce((s, n) => s + n.drpCount, 0),
    loopCount: eng.loopCount,
    extra: `base=${pct(baseCross)} suspended→cross=${crossDuring} held=${heldBeforeWake} (max ${maxDepth}/${cap} per link, ` +
           `${eng.stats.bleHoldDrops || 0} oldest dropped of ${heldTotal}) | wake: drained=${drained} left=${heldLater} ` +
           `inFlight peak ${wakePeak} vs base ${basePeak} | burst trimmed ${burstTrim} stale frames (drop-oldest), ` +
           `0 before wake, ${dropsAfterBurst} after burst | after=${pct(afterCross)}` +
           (c.failed.length ? ' | FAILED: ' + c.failed.join('; ') : '')
  };
}

// ═══════════════════════════════════════════════════════════════════════════
//  SCENARIO 12 — Offline Channel PIN & WAN Reconcile
//  PRO users without WAN join PIN-protected "Ops" (and open "Logistics") through a FREE carrier's
//  WAN (T2-via-T1). BLE voice of a PIN channel carries the PIN tag (type 0x04 on the wire):
//    - P-C (wrong PIN) and P-E (no PIN) on Ops must play 0 Ops frames, local BLE or WAN-relayed,
//      and P-C's own voice must reach nobody on the real Ops (not even through the carrier).
//    - P-B (right PIN, BLE only) keeps hearing local BLE and WAN-relayed Ops voice.
//  Then WAN returns, make-before-break: P-A keeps its proxy until its own room is Connected (no gap),
//  P-D's direct connection stalls for 15 s and it stays on the proxy without losing audio.
// ═══════════════════════════════════════════════════════════════════════════
function scenario12() {
  resetIds();
  const eng = new SimEngine();
  eng.channelPins = { Ops: '4321' };
  const hqOps   = eng.addNode(mkNode('HQ-Ops',     'android', 5000,   0, 'GW',   'Ops'));
  const hqLog   = eng.addNode(mkNode('HQ-Log',     'android', 9000,   0, 'GW',   'Logistics'));
  const carrier = eng.addNode(mkNode('T1-Carrier', 'android',   50,   0, 'P2P',  'Alpha'));
  const carrier2 = eng.addNode(mkNode('T1-Carrier2', 'android', 60,  40, 'P2P',  'Alpha'));
  const alphaL  = eng.addNode(mkNode('Alpha-Lis',  'ios',       40, -50, 'P2P',  'Alpha'));
  const pA      = eng.addNode(mkNode('P-A',        'ios',        0,   0, 'Auto', 'Ops'));
  const pB      = eng.addNode(mkNode('P-B',        'android',  -40,  40, 'P2P',  'Ops'));
  const pC      = eng.addNode(mkNode('P-C',        'ios',       20,  60, 'Auto', 'Ops'));
  const pE      = eng.addNode(mkNode('P-E',        'ios',       60, -40, 'P2P',  'Ops'));
  const pD      = eng.addNode(mkNode('P-D',        'android',   90,  20, 'Auto', 'Logistics'));
  hqOps.pins.Ops = '4321';
  pA.pins.Ops = '4321';
  pB.pins.Ops = '4321';                       // right PIN, BLE only, stays offline
  pC.pins.Ops = '0000';                       // wrong PIN
  // pE: on Ops with no PIN at all, BLE only
  setNodeTier(carrier, 'FREE');
  setNodeTier(carrier2, 'FREE');              // second carrier: MAX_PROXIES = 3 per carrier
  setNodeTier(alphaL, 'FREE');
  alphaL.wanOff = true;                       // BLE-only FREE device
  for (const n of [pA, pB, pC, pD, pE]) n.wanOff = true;
  for (const n of [hqOps, hqLog, pA, pC, carrier]) n.pttLatched = true;
  const tr = trackPlays(eng);
  const carriers = [carrier, carrier2];
  const proxyOf = name => {
    for (const c of carriers) { const p = c.proxies[normName(name)]; if (p) return p; }
    return null;
  };
  const opsTalkers = [hqOps, pA];
  const leakedTo = rx => opsTalkers.reduce((s, t) => s + playsFrom(eng, tr, t, rx, 0, Infinity), 0);

  // ── Phase 1: offline, proxied ──
  let ghostSamples = 0, maxRoomRaw = 0, viewSamples = 0;
  const viewCheck = (e, now) => {
    if (Math.round(now) % 100 !== 0) return;
    const room = roomIdentities(e, 'Ops');
    maxRoomRaw = Math.max(maxRoomRaw, room.length);
    const v = channelView(hqOps, 'Ops');
    const truth = mergeNames([room.map(displayIdentity), [hqOps.name]]).length;
    viewSamples++;
    if (v.names.length !== truth) ghostSamples++;
  };
  eng.runFor(25000, viewCheck);
  const t1 = eng.time;
  const proxA = proxyOf('P-A'), proxB = proxyOf('P-B'), proxD = proxyOf('P-D');
  const refused403 = eng.stats.proxyRefused_403 || 0;
  const blocked = n => !proxyOf(n.name) && n.request === null && n.askBlockedUntil > eng.time;
  const p1Up = deliveredFraction(eng, tr, pA, [hqOps], 12000, t1 - 300);
  const p1Down = deliveredFraction(eng, tr, hqOps, [pA], 12000, t1 - 300);
  const p1Log = deliveredFraction(eng, tr, hqLog, [pD], 12000, t1 - 300);
  const pBLocal = deliveredFraction(eng, tr, pA, [pB], 12000, t1 - 300);
  const pBWan = deliveredFraction(eng, tr, hqOps, [pB], 12000, t1 - 300);
  const opsRoomP1 = roomIdentities(eng, 'Ops').slice().sort().join(',');
  const quotaP1 = carriers.every(c => c.wanQuotaMinutes === FREE_WAN_MINUTES);

  // ── Phase 2: WAN comes back (make-before-break); P-D's direct LiveKit connection stalls ──
  for (const n of [pA, pC, pD]) n.wanOff = false;
  pD.lkBlocked = true;
  const t2 = eng.time;
  const STALL_MS = 15000;
  let overlapMs = 0, gapRun = 0, longestGap = 0, firstDirectAt = null, proxyGoneAt = null;
  let pDProxyMissing = 0;
  const handover = (e, now) => {
    viewCheck(e, now);
    const room = roomIdentities(e, 'Ops');
    const direct = room.includes('P-A'), viaProxy = room.includes('proxy-P-A');
    if (direct && firstDirectAt === null) firstDirectAt = now;
    if (!viaProxy && proxyGoneAt === null) proxyGoneAt = now;
    if (direct && viaProxy) overlapMs += STEP_MS;
    if (!direct && !viaProxy) { gapRun += STEP_MS; longestGap = Math.max(longestGap, gapRun); }
    else gapRun = 0;
  };
  eng.runFor(STALL_MS, (e, now) => {
    handover(e, now);
    const p = proxyOf('P-D');
    if (!(p && p.live)) pDProxyMissing += STEP_MS;
  });
  const tStallEnd = eng.time;
  const stallLog = deliveredFraction(eng, tr, hqLog, [pD], t2, tStallEnd - 300);
  const pDWaited = !inLiveKit(pD, 'Logistics') && !!(pD.request && pD.request.on);
  pD.lkBlocked = false;                       // the direct connection finally goes through
  eng.runFor(6000, handover);
  const t3 = eng.time;
  const opsRoom = roomIdentities(eng, 'Ops').slice().sort().join(',');
  const logRoom = roomIdentities(eng, 'Logistics').slice().sort().join(',');
  // P-B never gets WAN back; once P-A is a gateway in Ops it bridges P-B, so P-B lets its proxy go too
  const proxiesLeft = carriers.flatMap(c => Object.values(c.proxies).map(p => p.t2)).sort().join(',');
  // Continuity across P-A's handover, and over the whole phase for P-D
  const hoUp = deliveredFraction(eng, tr, pA, [hqOps], t2 - 1000, t2 + 6000);
  const hoDown = deliveredFraction(eng, tr, hqOps, [pA], t2 - 1000, t2 + 6000);
  const p2Log = deliveredFraction(eng, tr, hqLog, [pD], t2, t3 - 300);
  const p2Up = deliveredFraction(eng, tr, pA, [hqOps], t2 + 6000, t3 - 300);
  const p2Down = deliveredFraction(eng, tr, hqOps, [pA], t2 + 6000, t3 - 300);
  const pBLocal2 = deliveredFraction(eng, tr, pA, [pB], t2, t3 - 300);
  const pBWan2 = deliveredFraction(eng, tr, hqOps, [pB], t2, t3 - 300);

  // PIN isolation, both phases
  const leakC = leakedTo(pC), leakE = leakedTo(pE);
  const pCReached = [hqOps, pA, pB, pE].reduce((s, rx) => s + playsFrom(eng, tr, pC, rx, 0, Infinity), 0);

  const c = checks([
    ['P-A, P-B carried (Ops, PIN ok)', !!(proxA && proxA.live) && !!(proxB && proxB.live)],
    ['P-D carried (Logistics)', !!(proxD && proxD.live)],
    ['wrong/no PIN refused 403, not retried', refused403 === 2 && blocked(pC) && blocked(pE)],
    ['proxied Ops up/down >= 90%', p1Up >= 0.9 && p1Down >= 0.9],
    ['proxied Logistics >= 90%', p1Log >= 0.9],
    ['Ops room shows proxy identities', opsRoomP1 === 'HQ-Ops,proxy-P-A,proxy-P-B'],
    ['carrier quota untouched', quotaP1 && carriers.every(c => c.wanQuotaMinutes === FREE_WAN_MINUTES)],
    ['PIN: wrong-PIN P-C plays 0 Ops frames', leakC === 0],
    ['PIN: no-PIN P-E plays 0 Ops frames', leakE === 0],
    ['PIN: frames offered and dropped', pC.rxPinDropCount > 0 && pE.rxPinDropCount > 0],
    ['PIN: wrong-PIN talker reaches nobody', pCReached === 0 && (eng.stats.pinTapRefused || 0) > 0],
    ['PIN: right PIN hears local BLE >= 90%', pBLocal >= 0.9 && pBLocal2 >= 0.9],
    ['PIN: right PIN hears WAN-relayed >= 90%', pBWan >= 0.9 && pBWan2 >= 0.9],
    ['handover: proxy kept until Connected', (eng.stats.proxyEndedBeforeConnected || 0) === 0 &&
                                             firstDirectAt !== null && proxyGoneAt !== null && proxyGoneAt >= firstDirectAt],
    ['handover: overlap, no gap', overlapMs > 0 && longestGap === 0],
    ['handover: P-A audio continuous >= 98%', hoUp >= 0.98 && hoDown >= 0.98],
    ['stall: P-D stays on proxy', pDWaited && pDProxyMissing === 0 && (eng.stats.handoffRetries || 0) >= 1],
    ['stall: P-D audio continuous >= 98%', stallLog >= 0.98 && p2Log >= 0.98],
    ['proxies closed after rooms connect', proxiesLeft === '' && pA.request === null && pD.request === null],
    ['P-B moved to P-A gateway bridge, no loss', pB.request === null && bridgesChannel(pA, 'Ops') && pBWan2 >= 0.98],
    ['rooms reconciled (no proxy- left)', opsRoom === 'HQ-Ops,P-A' && logRoom === 'HQ-Log,P-D'],
    ['wrong PIN stays out of Ops room', !inLiveKit(pC, 'Ops')],
    ['direct WAN Ops >= 90%', p2Up >= 0.9 && p2Down >= 0.9],
    ['participant list never doubled', ghostSamples === 0 && viewSamples > 0],
    ['channel isolation (no cross-channel plays)', eng.crossChannelPlays === 0],
    ['no dup plays', eng.dupPlays === 0]
  ]);

  return {
    name: 'Offline Channel PIN & WAN Reconcile',
    nodes: eng.nodes.length,
    channels: 3,
    result: c.pass ? 'PASS' : 'FAIL',
    deliveryPct: (Math.min(hoUp, hoDown, p2Log) * 100).toFixed(1),
    avgHops: eng.avgHops(),
    queueDrops: eng.nodes.reduce((s, n) => s + n.drpCount, 0),
    loopCount: eng.loopCount,
    extra: `P1 Ops=[${opsRoomP1}] up=${pct(p1Up)} down=${pct(p1Down)} log=${pct(p1Log)} 403s=${refused403} | ` +
           `PIN leaks: P-C(wrong)=${leakC} P-E(none)=${leakE} P-C reached=${pCReached} ` +
           `dropped=${eng.stats.pinDropped || 0} tapRefused=${eng.stats.pinTapRefused || 0} | ` +
           `P-B(right) local=${pct(pBLocal)}/${pct(pBLocal2)} wan=${pct(pBWan)}/${pct(pBWan2)} (P1/P2) | ` +
           `handover P-A: overlap=${overlapMs}ms gap=${longestGap}ms audio up=${pct(hoUp)} down=${pct(hoDown)} | ` +
           `stall P-D ${STALL_MS / 1000}s: proxy missing=${pDProxyMissing}ms retries=${eng.stats.handoffRetries || 0} ` +
           `audio=${pct(stallLog)} | P2 Ops=[${opsRoom}] Log=[${logRoom}] proxiesLeft=[${proxiesLeft}] | ` +
           `doubled=${ghostSamples}/${viewSamples} (room raw max ${maxRoomRaw}) crossCh=${eng.crossChannelPlays}` +
           (c.failed.length ? ' | FAILED: ' + c.failed.join('; ') : '')
  };
}

// ═══════════════════════════════════════════════════════════════════════════
//  SCENARIO 13 — Multi-Talker 8 kHz Jitter + 3-Hop BLE
//  4 simultaneous talkers (2 iOS @8 kHz native, 2 Android resampled 16→8 kHz) along a chain that is
//  3 BLE hops from gateway GW-A to iOS-3 (4 to the Android tail). GW-B shares WAN with GW-A, so
//  GW-A's voice reaches it over LiveKit and BLE (echo suppression).
// ═══════════════════════════════════════════════════════════════════════════
function scenario13() {
  resetIds();
  const eng = new SimEngine();
  const gwA = eng.addNode(mkNode('GW-A',  'android',   0,  0, 'GW',  'CH_1'));
  const gwB = eng.addNode(mkNode('GW-B',  'android', -50,  0, 'GW',  'CH_1'));
  const i1  = eng.addNode(mkNode('iOS-1', 'ios',      95,  0, 'P2P', 'CH_1'));
  const i2  = eng.addNode(mkNode('iOS-2', 'ios',     190,  0, 'P2P', 'CH_1'));
  const i3  = eng.addNode(mkNode('iOS-3', 'ios',     285,  0, 'P2P', 'CH_1'));
  const aT  = eng.addNode(mkNode('And-T', 'android', 330, 60, 'P2P', 'CH_1'));
  for (const n of [i1, i2, i3]) n.mcOff = true;   // BLE 1M chain
  const chainOk = !getLinkInfo(gwA, i2) && !getLinkInfo(i1, i3) && !getLinkInfo(gwA, aT) &&
                  !getLinkInfo(gwB, i1) && !!getLinkInfo(gwA, i1) && !!getLinkInfo(i2, i3) && !!getLinkInfo(i3, aT);

  warmUp(eng, 8000);
  const hopsI3 = i3.gwHops;
  for (const n of eng.nodes) { n.drpCount = 0; n.rxEchoCount = 0; }
  eng.queueDrops = { S8: 0, S2: 0, MC: 0, '1M': 0 };
  eng.stats.maxTalkerQ = 0;
  const talkers = [gwA, i1, i3, aT];
  for (const t of talkers) t.pttLatched = true;
  const tr = trackPlays(eng);
  const t0 = eng.time;
  eng.runFor(6000);
  const t1 = eng.time;

  const perTalker = talkers.map(t => ({
    name: t.name, plat: t.platform,
    pct: deliveredFraction(eng, tr, t, eng.nodes.filter(n => n !== t), t0 + 200, t1 - 300)
  }));
  const minPct = Math.min(...perTalker.map(p => p.pct));
  const drops = eng.nodes.reduce((s, n) => s + n.drpCount, 0);
  const resampled = tr.plays.filter(p => { const s = eng.voiceSent[p.pid]; const n = s && eng.getNodeById(s.senderId); return n && n.platform === 'android'; }).length;
  const native8k = tr.plays.filter(p => { const s = eng.voiceSent[p.pid]; const n = s && eng.getNodeById(s.senderId); return n && n.platform === 'ios'; }).length;

  const c = checks([
    ['3-hop BLE chain topology', chainOk && hopsI3 === 3],
    ['all talkers >= 95% to every listener', minPct >= 0.95],
    ['per-talker jitter buffers: no overflow', drops === 0 && (eng.stats.maxTalkerQ || 0) < LINK_Q_MAX],
    ['GW echo suppression active', gwB.rxEchoCount > 0],
    ['all frames 8 kHz / 160 samples', (eng.stats.badFrames || 0) === 0 && resampled > 0 && native8k > 0],
    ['no dup plays / loops', eng.dupPlays === 0 && eng.loopCount === 0]
  ]);

  return {
    name: 'Multi-Talker 8 kHz Jitter + 3-Hop BLE',
    nodes: eng.nodes.length,
    channels: 1,
    result: c.pass ? 'PASS' : 'FAIL',
    deliveryPct: (minPct * 100).toFixed(1),
    avgHops: eng.avgHops(),
    queueDrops: drops,
    loopCount: eng.loopCount,
    extra: perTalker.map(p => `${p.name}(${p.plat})=${pct(p.pct)}`).join(' ') +
           ` | iOS-3 hops=${hopsI3} maxTalkerQ=${eng.stats.maxTalkerQ || 0}/${LINK_Q_MAX} echo(GW-B)=${gwB.rxEchoCount} ` +
           `frames 8k: ios=${native8k} android(resampled)=${resampled} bad=${eng.stats.badFrames || 0}` +
           (c.failed.length ? ' | FAILED: ' + c.failed.join('; ') : '')
  };
}

// ═══════════════════════════════════════════════════════════════════════════
//  RESULTS PRINTER
// ═══════════════════════════════════════════════════════════════════════════
function pad(s, n, right) {
  s = '' + s;
  while (s.length < n) s = right ? s + ' ' : ' ' + s;
  return s.slice(0, n);
}

function printResults(results) {
  const W = 108;
  const line = '═'.repeat(W);
  const thin = '─'.repeat(W);
  console.log('\n╔' + line + '╗');
  console.log('║' + pad('  ProxChat Mesh Simulator — Stress-Test Results (per-talker jitter, GW/P2P switch, BLE auth proxy)', W, true) + '║');
  console.log('╠' + line + '╣');
  console.log('║ ' + pad('Scenario', 44, true) + '│' + pad('N', 4) + '│' + pad('CH', 3) + '│' + pad('Delivery%', 10) + '│' + pad('AvgHops', 8) + '│' + pad('QDrops', 7) + '│' + pad('Loops', 6) + '│' + pad('Result', 7) + ' ║');
  console.log('╠' + line + '╣');
  for (const r of results) {
    const icon = r.result === 'PASS' ? '✓' : r.result === 'FAIL' ? '✗' : '⚠';
    const row = '║ ' +
      pad(r.name, 44, true) + '│' +
      pad(r.nodes, 4) + '│' +
      pad(r.channels, 3) + '│' +
      pad(r.deliveryPct + '%', 10) + '│' +
      pad(r.avgHops, 8) + '│' +
      pad(r.queueDrops, 7) + '│' +
      pad(r.loopCount, 6) + '│' +
      pad(icon + ' ' + r.result, 7) + ' ║';
    console.log(row);
    // Wrap long detail lines instead of truncating them
    const extra = '' + r.extra;
    for (let i = 0; i < extra.length || i === 0; i += W - 3) {
      console.log('║   ' + pad(extra.slice(i, i + W - 3), W - 3, true) + '║');
    }
    if (r.convergenceLog) {
      for (const c of r.convergenceLog) {
        console.log('║     ' + pad(`${c.step}: converge=${c.convergenceMs}ms delivery=${c.deliveryPct}%`, W - 5, true) + '║');
      }
    }
    console.log('╟' + thin + '╢');
  }
  console.log('╚' + line + '╝\n');
}

function printRecommendations(results) {
  console.log('═══════════════════════════════════════════════════════════════════');
  console.log('  TUNING RECOMMENDATIONS FOR MeshNearbyModule.swift / .kt / useMeshRelay.ts');
  console.log('═══════════════════════════════════════════════════════════════════\n');

  const sc1 = results[0];
  const sc2 = results[1];
  const sc3 = results[2];
  const sc4 = results[3];
  const sc5 = results[4];
  const sc6 = results[5];
  const sc7 = results[6];
  const sc8 = results[7];

  console.log('1. Auto-mode GW failover (useMeshRelay.ts):');
  if (sc1.convergenceLog) {
    const maxConv = sc1.convergenceLog
      .filter(c => typeof c.convergenceMs === 'number')
      .reduce((m, c) => Math.max(m, c.convergenceMs), 0);
    console.log(`   • Worst-case route convergence: ${maxConv}ms`);
    console.log(`   • Current AUTO_DEMOTE_MS=${AUTO_DEMOTE_MS}ms + up to ${HELLO_MS}ms hello propagation`);
    if (maxConv > 6000) {
      console.log('   ⚠ RECOMMENDATION: Reduce HELLO_MS from 2500→1500 to speed convergence after WAN loss.');
    } else {
      console.log('   ✓ Convergence within acceptable bounds (<6s).');
    }
  }

  console.log('\n2. PID dedup ring (MeshNearbyModule.swift / .kt):');
  if (sc2.extra) {
    const m = sc2.extra.match(/wrapAt~(\d+)ms/);
    if (m) {
      const wrapMs = parseInt(m[1]);
      console.log(`   • Ring-256 wraps in ~${wrapMs}ms at peak load (8 channels, 32 nodes)`);
      if (wrapMs < 500) {
        console.log('   ⚠ RECOMMENDATION: Increase PID_RING from 256→1024 (4× memory) for high-density deployments.');
        console.log('     Current 256-entry ring risks re-delivering a packet that arrives via a slow multi-hop path.');
      } else {
        console.log('   ✓ 256-entry ring sufficient (wraps after >' + wrapMs + 'ms, well past max travel time ~335ms).');
      }
    }
  }

  console.log('\n3. maxTTL=8 boundary (all modules):');
  if (sc4.result === 'PASS') {
    console.log('   ✓ Voice reaches hop 8, expires cleanly at hop 9. No relay leak detected.');
    console.log('   • 8-hop chain covers ~4800m at S8 spacing (600m/hop) — sufficient for large outdoor deployments.');
  } else {
    console.log('   ✗ UNEXPECTED: maxTTL=8 boundary test failed — check floodPacket TTL decrement logic.');
  }

  console.log('\n4. iOS MC→BLE fallback (MeshNearbyModule.swift):');
  if (sc5.extra) {
    const m = sc5.extra.match(/Locked\(BLE-1M\)=([0-9.]+)%/);
    if (m && parseFloat(m[1]) < 85) {
      console.log(`   ⚠ BLE-1M fallback delivery=${m[1]}% — check MultipeerConnectivity→BLE handoff timing.`);
      console.log('     Ensure isLocked/background detection triggers BLE scan restart within 500ms.');
    } else if (m) {
      console.log(`   ✓ BLE-1M fallback delivery=${m[1]}% — seamless lock-screen transition.`);
    }
  }

  console.log('\n5. Cascading chaos self-healing:');
  if (sc6.extra) {
    const mBle = sc6.extra.match(/-BLE-spine=([0-9.]+)%/);
    if (mBle && parseFloat(mBle[1]) < 50) {
      console.log(`   ⚠ Single spine relay failure drops delivery to ${mBle[1]}% — consider redundant relay paths.`);
      console.log('     Layout nodes so each spine relay has ≥2 adjacent relays within S8 range.');
    }
  }

  console.log('\n6. Sparse area S8 relay queue (MeshNearbyModule.kt):');
  if (sc3.extra) {
    const mS8 = sc3.extra.match(/S8 drops=(\d+)/);
    if (mS8 && parseInt(mS8[1]) > 100) {
      console.log(`   ⚠ S8 relay queue drops=${mS8[1]} — LINK_Q_MAX=10 may be too low for sparse long-haul paths.`);
      console.log('     Consider LINK_Q_MAX=20 for Coded-PHY Android links in wide-area deployments.');
    } else {
      console.log('   ✓ S8 relay queue healthy (low drop count).');
    }
  }

  console.log('\n7. BLE Auth Proxy + Multi-Talker Jitter + Echo Suppression (MeshRelayManager.ts):');
  if (sc7 && sc7.extra) {
    const mAuth = sc7.extra.match(/AuthOk=(\d+)\/(\d+)/);
    const mEcho = sc7.extra.match(/EchoSuppressed=(\d+)/);
    const mDrop = sc7.extra.match(/MultiTalkerDrops=(\d+)/);
    if (mAuth) {
      const ok = parseInt(mAuth[1]), total = parseInt(mAuth[2]);
      if (ok < total) {
        console.log(`   ⚠ BLE auth proxy: only ${ok}/${total} offline nodes authenticated — check 0x03 TTL and relay forwarding.`);
      } else {
        console.log(`   ✓ BLE auth proxy: ${ok}/${total} offline nodes authenticated via GW (0x03 AUTH_REQ/RES).`);
      }
    }
    if (mEcho) console.log(`   ✓ WAN echo suppression: ${mEcho[1]} BLE duplicates suppressed on GW listeners.`);
    if (mDrop) {
      const d = parseInt(mDrop[1]);
      if (d > 0) console.log(`   ⚠ Multi-talker drops=${d} — per-talker jitter buffer may need LINK_Q_MAX increase.`);
      else console.log(`   ✓ Per-talker jitter buffers: 0 frame drops with 3 simultaneous talkers.`);
    }
  }

  console.log('\n8. Adjacent iOS-to-iOS P2P delivery (floodPacket upstream fix):');
  if (sc8) {
    if (sc8.result === 'PASS') {
      console.log('   ✓ Adjacent iOS peers receive voice directly via MC/BLE link when both have a GW parent.');
      console.log('   • Fix: upstream send no longer returns early; non-parent neighbors are flooded in same tick.');
    } else {
      console.log('   ✗ FAIL: adjacent iOS-B did not receive from iOS-A — check floodPacket upstream fall-through.');
    }
    console.log('   ' + (sc8.extra || ''));
  }

  const newOnes = [
    ['9. T2-via-T1 quota + unbilled proxy (WanBridge.ts / useWanQuota.ts):', results[8]],
    ['10. Android GW→P2P rapid flap (useMeshRelay.ts / MeshNearbyModule.kt role switch):', results[9]],
    ['11. iOS background suspension bridge (MeshNearbyModule.swift txQueues):', results[10]],
    ['12. Offline channel PIN + WAN reconcile (WanBridge.ts proxy / participants.ts):', results[11]],
    ['13. Multi-talker 8 kHz jitter + 3-hop BLE (per-talker queues / echo suppression):', results[12]]
  ];
  for (const [title, r] of newOnes) {
    if (!r) continue;
    console.log('\n' + title);
    console.log('   ' + (r.result === 'PASS' ? '✓ ' : '✗ ') + r.result + ' — ' + r.extra);
  }
  const sc12 = results[11];
  if (sc12 && /PIN gates WAN join only/.test(sc12.extra)) {
    const m = sc12.extra.match(/P-C still heard (\d+)/);
    if (m && +m[1] > 0) {
      console.log('   ⚠ A channel PIN only protects the LiveKit join. A mesh device tuned to the same channel name');
      console.log('     without the PIN still plays WAN voice that a carrier/gateway floods into BLE (' + m[1] + ' frames).');
    }
  }

  console.log('\n14. General observations:');
  const allPass = results.every(r => !r || r.result !== 'FAIL');
  if (allPass) {
    console.log('   ✓ All scenarios passed. Protocol is robust across density extremes.');
    console.log('   • maxTTL=8 upgrade is safe and extends reach by 3 additional hops over prior maxTTL=5.');
    console.log('   • Auto-mode GW demotion correctly prevents count-to-infinity loops.');
  } else {
    const failed = results.filter(r => r && r.result === 'FAIL').map(r => r.name);
    console.log('   ✗ FAILED scenarios: ' + failed.join(', '));
  }
  console.log('');
}

// ═══════════════════════════════════════════════════════════════════════════
//  MAIN
// ═══════════════════════════════════════════════════════════════════════════
console.log('\n╔══════════════════════════════════════════════════════════════╗');
console.log('║  ProxChat Mesh Simulator — Stress-Test Suite                 ║');
console.log('║  Per-Talker Jitter Buffers / GW-P2P Switching / BLE Auth     ║');
console.log('║  32-Device / 8-Channel / maxTTL=8                            ║');
console.log('╚══════════════════════════════════════════════════════════════╝');
// Offline phones on one account: only those beyond its device limit give up Pro, oldest sign-in first.
function scenario14() {
  resetIds();
  const eng = new SimEngine();
  const older = eng.addNode(mkNode('Twin-Old',   'android',   0, 0, 'P2P', 'Alpha'));
  const newer = eng.addNode(mkNode('Twin-New',   'ios',      40, 0, 'P2P', 'Alpha'));
  const other = eng.addNode(mkNode('Other-Acct', 'android',  80, 0, 'P2P', 'Alpha'));
  const webA  = eng.addNode(mkNode('Online-Old', 'android', 120, 0, 'P2P', 'Alpha'));
  const webB  = eng.addNode(mkNode('Online-New', 'android', 160, 0, 'P2P', 'Alpha'));
  const duoA   = eng.addNode(mkNode('Duo-A',      'android', 200, 0, 'P2P', 'Alpha'));
  const duoB   = eng.addNode(mkNode('Duo-B',      'ios',     240, 0, 'P2P', 'Alpha'));
  const trioA  = eng.addNode(mkNode('Trio-Old',   'android', 280, 0, 'P2P', 'Alpha'));
  const trioB  = eng.addNode(mkNode('Trio-Mid',   'ios',     320, 0, 'P2P', 'Alpha'));
  const trioC  = eng.addNode(mkNode('Trio-New',   'android', 360, 0, 'P2P', 'Alpha'));
  for (const n of [older, newer, other, duoA, duoB, trioA, trioB, trioC]) n.wanOff = true;
  duoA.account  = { tag: 'dddd0004', issuedAt: 1000, maxDevices: 2 };
  duoB.account  = { tag: 'dddd0004', issuedAt: 2000, maxDevices: 2 };
  trioA.account = { tag: 'eeee0005', issuedAt: 1000, maxDevices: 2 };
  trioB.account = { tag: 'eeee0005', issuedAt: 2000, maxDevices: 2 };
  trioC.account = { tag: 'eeee0005', issuedAt: 3000, maxDevices: 2 };
  older.account = { tag: 'aaaa0001', issuedAt: 1000 };
  newer.account = { tag: 'aaaa0001', issuedAt: 2000 };
  other.account = { tag: 'bbbb0002', issuedAt: 500 };
  webA.account  = { tag: 'cccc0003', issuedAt: 1000 };
  webB.account  = { tag: 'cccc0003', issuedAt: 2000 };
  eng.runFor(15000);
  const c = checks([
    ['older offline twin steps down', older.tier === 'FREE'],
    ['newer offline twin stays Pro', newer.tier === 'PRO'],
    ['other account untouched', other.tier === 'PRO'],
    ['online pair untouched', webA.tier === 'PRO' && webB.tier === 'PRO'],
    ['two devices within a limit of 2 stay Pro', duoA.tier === 'PRO' && duoB.tier === 'PRO'],
    ['third device: only the oldest steps down', trioA.tier === 'FREE' && trioB.tier === 'PRO' && trioC.tier === 'PRO'],
    ['two step-downs', eng.stats.duplicateStepDowns === 2]
  ]);
  return {
    name: 'Offline Duplicate-Account Guard', nodes: eng.nodes.length, channels: 1,
    result: c.pass ? 'PASS' : 'FAIL', deliveryPct: 'N/A', avgHops: 'N/A', queueDrops: 0, loopCount: eng.loopCount,
    extra: `old=${older.tier} new=${newer.tier} other=${other.tier}` + (c.failed.length ? ' | FAILED: ' + c.failed.join('; ') : '')
  };
}

// ═══════════════════════════════════════════════════════════════════════════
//  SCENARIO 15 — Relay WAN Gateway
//  A Relay with WAN and no login carries up to 12 offline PRO users, direct and multi-hop; a FREE phone
//  next to it takes the overflow only.
// ═══════════════════════════════════════════════════════════════════════════
function scenario15() {
  resetIds();
  const eng = new SimEngine();
  const relay = eng.addNode(mkNode('Relay-GW', 'android', 0, 0, 'Pure Relay', ''));
  setNodeTier(relay, 'RELAY');
  const phone = eng.addNode(mkNode('T1-Phone', 'android', 60, 0, 'P2P', 'Alpha'));
  setNodeTier(phone, 'FREE');
  const hq = eng.addNode(mkNode('HQ-Site', 'android', 9000, 0, 'GW', 'Site'));
  const at = (deg, r) => [Math.round(r * Math.cos(deg * Math.PI / 180)), Math.round(r * Math.sin(deg * Math.PI / 180))];
  const spots = [0, 45, 90, 135, 180, 225, 270, 315].map(d => at(d, 450))
    .concat([0, 90, 135, 180, 225, 315].map(d => at(d, 720)));
  const pros = spots.map(([x, y], i) => eng.addNode(mkNode('Pro-' + String(i + 1).padStart(2, '0'), 'android', x, y, 'P2P', 'Site')));
  for (const p of pros) p.wanOff = true;
  const far = pros[8];     // beyond the Relay's radio range
  far.pttLatched = true;
  hq.pttLatched = true;
  const tr = trackPlays(eng);
  let most = 0;
  eng.runFor(40000, () => { most = Math.max(most, Object.keys(relay.proxies).length); });
  const up = deliveredFraction(eng, tr, far, [hq], 25000, 39700);
  const down = deliveredFraction(eng, tr, hq, [far], 25000, 39700);
  const onRelay = bridgedCount(relay), onPhone = bridgedCount(phone);

  const c = checks([
    ['Relay bridges exactly 12', onRelay === MAX_RELAY_PROXIES],
    ['never more than 12 on the Relay', most === MAX_RELAY_PROXIES],
    ['a user over the cap refused as Busy', (eng.stats.proxyRefused_503 || 0) >= 1],
    ['overflow goes to the phone', onPhone === 2],
    ['every PRO is carried', pros.every(p => p.request && p.request.on)],
    ['multi-hop PRO has no direct Relay link', !getLinksForNode(far, eng.nodes).some(l => l.a === relay || l.b === relay)],
    ['multi-hop voice reaches WAN >= 95%', up >= 0.95],
    ['WAN voice reaches multi-hop PRO >= 95%', down >= 0.95],
    ['Relay plays nothing', relay.rxCount === 0],
    ['no dup / cross-channel plays', eng.dupPlays === 0 && eng.crossChannelPlays === 0]
  ]);
  return {
    name: 'Relay WAN Gateway (12-user bridge)', nodes: eng.nodes.length, channels: 1,
    result: c.pass ? 'PASS' : 'FAIL', deliveryPct: (up * 100).toFixed(1), avgHops: eng.avgHops(),
    queueDrops: eng.nodes.reduce((s, n) => s + n.drpCount, 0), loopCount: eng.loopCount,
    extra: `relay=${onRelay}/12 phone=${onPhone} up=${pct(up)} down=${pct(down)}` + (c.failed.length ? ' | FAILED: ' + c.failed.join('; ') : '')
  };
}

const SCENARIOS = [
  ['Rolling Auto WAN Loss & Recovery', scenario1],
  ['High-Density Room (32 dev, 8 ch)', scenario2],
  ['Large-Area Sparse Terrain', scenario3],
  ['Max Hop Boundary (maxTTL=8)', scenario4],
  ['iOS Lock-Screen MC→BLE Failover', scenario5],
  ['Cascading Radio Chaos Failover', scenario6],
  ['BLE Auth Proxy + Multi-Talker + Echo Suppression', scenario7],
  ['Adjacent iOS↔iOS P2P delivery (regression)', scenario8],
  ['T2-via-T1 Quota Exhaustion + Unbilled Proxy', scenario9],
  ['Android GW→P2P Rapid Flap', scenario10],
  ['iOS Background Suspension Bridge', scenario11],
  ['Offline Channel PIN & WAN Reconcile', scenario12],
  ['Multi-Talker 8 kHz Jitter + 3-Hop BLE', scenario13],
  ['Offline Duplicate-Account Guard', scenario14],
  ['Relay WAN Gateway (12-user bridge)', scenario15]
];

// Optional filter: node stress-test.js 9 10   (runs only those scenario numbers)
const only = process.argv.slice(2).map(Number).filter(n => n >= 1 && n <= SCENARIOS.length);
const total = SCENARIOS.length;
console.log(`  Running ${only.length || total} of ${total} scenarios (headless simulation)...\n`);

const t0 = Date.now();
const results = [];
SCENARIOS.forEach(([label, fn], i) => {
  if (only.length && !only.includes(i + 1)) { results.push(null); return; }
  process.stdout.write(`  [${i + 1}/${total}] ${label}... `);
  let r;
  try {
    r = fn();
  } catch (err) {
    r = { name: label, nodes: 0, channels: 0, result: 'FAIL', deliveryPct: '0.0', avgHops: 'N/A',
          queueDrops: 0, loopCount: 0, extra: 'EXCEPTION: ' + (err && err.stack ? err.stack.split('\n')[0] : err) };
  }
  results.push(r);
  console.log(r.result);
});

console.log(`\n  All scenarios completed in ${Date.now() - t0}ms real time.\n`);

const ran = results.filter(Boolean);
printResults(ran);
if (!only.length) printRecommendations(results);
const failedCount = ran.filter(r => r.result === 'FAIL').length;
console.log(`  Summary: ${ran.filter(r => r.result === 'PASS').length} PASS, ` +
            `${ran.filter(r => r.result === 'WARN').length} WARN, ${failedCount} FAIL (of ${ran.length}).\n`);
process.exitCode = failedCount > 0 ? 1 : 0;
