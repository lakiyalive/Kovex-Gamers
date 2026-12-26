// Kovex Gamers v3.0.0 - Unified Discord-Style Renderer (PC Electron + Web/Mobile PWA)
// Powered by LAKIYA LIVE

const isElectron = Boolean(window.KovexGamers);
const api = window.KovexGamers || null;
const el = (id) => document.getElementById(id);

const ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];
const QUICK_EMOJIS = ['👍', '❤️', '😂', '🔥', '🎮', '✅', '😮', '😢'];

const state = {
  apiUrl: '',
  token: '',
  user: null,
  authMode: 'login',
  friends: [],
  onlineIds: new Set(),
  onlineMap: new Map(), // userId -> userInfo
  groups: [],
  activeGroup: null,
  groupChannels: [],
  groupMembers: [],
  groupRoles: [],
  myGroupRole: 'member',
  activeView: 'friends', // friends | dm | channel
  friendsTab: 'online',
  activeDmUser: null,
  activeChannel: null,
  messages: [],
  replyTo: null,
  editingMsgId: null,
  pendingAttachment: null, // { url, type, name }
  typingUsers: new Map(), // userId -> { name, timer }
  lastTypingSent: 0,
  memberPanelOpen: true,
  // Voice / WebRTC / Screen Share / Video
  ws: null,
  localStream: null,
  screenStream: null,
  videoStream: null,
  muted: false,
  deafened: false,
  screenSharing: false,
  cameraOn: false,
  pttEnabled: false,
  pttKey: 'Space',
  voiceRoomId: null,
  voiceRoomName: '',
  voiceParticipants: new Map(), // roomId -> [userIds]
  peers: new Map(), // userId -> RTCPeerConnection
  pendingCall: null,
  pendingOtpId: '',
  micDeviceId: '',
  spkDeviceId: '',
  noiseSuppression: true,
  soundEnabled: true,
  mutedScopes: new Set(),
  unreadCounts: new Map(),
  activeThreadParentId: null,
  threadMessages: [],
  peerGains: new Map(),
  peerVolumes: new Map(),
  audioCtx: null,
  folders: [],
  openFolders: new Set(),
  dmGroups: [],
  activeDmGroup: null,
  serverTab: 'overview',
  emojiTargetMsgId: null,
};

function toast(msg) {
  const t = el('toast');
  if (!t) return;
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(toast._tm);
  toast._tm = setTimeout(() => t.classList.add('hidden'), 3000);
}
function escapeHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function formatContent(s) {
  let html = escapeHtml(s);
  html = html.replace(/```([\s\S]*?)```/g, '<code class="code-block">$1</code>');
  html = html.replace(/`([^`]+)`/g, '<code class="code-inline">$1</code>');
  html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  html = html.replace(/\|\|([^|]+)\|\|/g, '<span class="spoiler" title="Click to reveal">$1</span>');
  html = html.replace(/@([a-zA-Z0-9_]{2,24})/g, '<span class="mention">@$1</span>');
  html = html.replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener" style="color:#00a8fc">$1</a>');
  return html;
}
function playChime() {
  if (!state.soundEnabled) return;
  try {
    const ctx = state.audioCtx || (state.audioCtx = new (window.AudioContext || window.webkitAudioContext)());
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine'; osc.frequency.setValueAtTime(587, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.09);
    g.gain.setValueAtTime(0.06, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);
    osc.connect(g); g.connect(ctx.destination);
    osc.start(); osc.stop(ctx.currentTime + 0.22);
  } catch {}
}
function initials(name) {
  return (String(name || 'G').trim().slice(0, 2) || 'G').toUpperCase();
}
function formatTime(ts) {
  try {
    const d = new Date(ts);
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch { return ''; }
}
function avHtml(user, size = '') {
  const online = user && state.onlineIds.has(user.id);
  const mode = user?.presence_mode || 'online';
  const dotCls = !online ? '' : (mode === 'invisible' ? '' : mode);
  const inner = user?.avatar_url
    ? `<img src="${escapeHtml(user.avatar_url)}" alt="">`
    : escapeHtml(initials(user?.display_name || user?.username));
  return `<div class="av ${size}">${inner}<span class="dot ${dotCls}"></span></div>`;
}
function memberColor(member) {
  if (!member || !member.custom_role_ids?.length) return '';
  for (const r of state.groupRoles) {
    if (member.custom_role_ids.includes(r.id)) return r.color;
  }
  return '';
}
function canMod() {
  return ['owner', 'admin', 'mod'].includes(state.myGroupRole);
}
function canAdmin() {
  return ['owner', 'admin'].includes(state.myGroupRole);
}
function roleRank(role) {
  return role === 'owner' ? 4 : role === 'admin' ? 3 : role === 'mod' ? 2 : 1;
}
async function saveLocal(patch) {
  if (isElectron && api?.setConfig) await api.setConfig(patch);
  else {
    Object.entries(patch).forEach(([k, v]) => {
      if (v === '' || v === null || v === undefined) localStorage.removeItem(`kg_${k}`);
      else localStorage.setItem(`kg_${k}`, typeof v === 'string' ? v : JSON.stringify(v));
    });
  }
}
async function loadLocal() {
  if (isElectron && api?.getConfig) return await api.getConfig();
  return {
    apiUrl: localStorage.getItem('kg_apiUrl') || (window.KG_CONFIG?.API_URL || ''),
    token: localStorage.getItem('kg_token') || '',
    pttEnabled: localStorage.getItem('kg_pttEnabled') === 'true',
    pttKey: localStorage.getItem('kg_pttKey') || 'Space',
  };
}
async function req(path, opts = {}) {
  const base = (state.apiUrl || '').replace(/\/+$/, '');
  if (!base) throw new Error('API URL not set');
  const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
  if (state.token) headers.Authorization = `Bearer ${state.token}`;
  const res = await fetch(`${base}${path}`, { ...opts, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

// --- INIT ---
async function init() {
  if (!isElectron) document.body.classList.add('web-mode');
  const cfg = await loadLocal();
  state.apiUrl = (cfg.apiUrl || window.KG_CONFIG?.API_URL || 'https://kovex-gamers-api.lakiyalive.workers.dev').replace(/\/+$/, '');
  state.token = cfg.token || '';
  state.pttEnabled = Boolean(cfg.pttEnabled);
  state.pttKey = cfg.pttKey || 'Space';
  if (el('apiUrlInput')) el('apiUrlInput').value = state.apiUrl;

  wireEvents();
  if (!isElectron) initWebGoogleButton();

  if (state.token) {
    try {
      const data = await req('/api/me');
      state.user = data.user;
      enterApp();
    } catch {
      state.token = '';
      await saveLocal({ token: '' });
      showAuth();
    }
  } else {
    showAuth();
  }
}

function showAuth() {
  el('authScreen').classList.remove('hidden');
  el('appShell').classList.add('hidden');
}
async function enterApp() {
  el('authScreen').classList.add('hidden');
  el('appShell').classList.remove('hidden');
  renderSelfBar();
  connectWS();
  await Promise.all([loadFriends(), loadGroups(), loadFolders(), loadDmGroups()]);
  renderRail();
  renderSidebar();
  renderMain();
}

function initWebGoogleButton() {
  const cid = window.KG_CONFIG?.GOOGLE_CLIENT_ID;
  if (!cid) return;
  const tryInit = () => {
    if (!window.google?.accounts?.id) return setTimeout(tryInit, 300);
    window.google.accounts.id.initialize({
      client_id: cid,
      callback: async (resp) => {
        try {
          el('authErr').textContent = '';
          const data = await req('/api/auth/google', { method: 'POST', body: JSON.stringify({ id_token: resp.credential }) });
          if (data.otp_required) {
            state.pendingOtpId = data.otp_id;
            el('otpCodeInput').value = '';
            el('otpError').textContent = '';
            el('otpModal').classList.remove('hidden');
            return;
          }
          state.token = data.token;
          state.user = data.user;
          await saveLocal({ token: data.token });
          enterApp();
        } catch (e) {
          el('authErr').textContent = e.message;
        }
      },
    });
    const wrap = el('webGoogleWrap');
    if (wrap) {
      wrap.innerHTML = '';
      window.google.accounts.id.renderButton(wrap, { theme: 'filled_blue', size: 'large', width: 340, text: 'continue_with' });
    }
  };
  tryInit();
}

// --- WEBSOCKET ---
function connectWS() {
  if (state.ws) { try { state.ws.close(); } catch {} }
  const wsUrl = state.apiUrl.replace(/^http/, 'ws') + `/ws?token=${encodeURIComponent(state.token)}`;
  const ws = new WebSocket(wsUrl);
  state.ws = ws;
  ws.onopen = () => {
    const p = el('tbStatus');
    if (p) { p.textContent = 'ONLINE'; p.classList.add('online'); }
    clearInterval(connectWS._hb);
    connectWS._hb = setInterval(() => { if (ws.readyState === 1) ws.send(JSON.stringify({ type: 'ping' })); }, 25000);
  };
  ws.onclose = () => {
    const p = el('tbStatus');
    if (p) { p.textContent = 'OFFLINE'; p.classList.remove('online'); }
    if (state.token) setTimeout(() => { if (state.token) connectWS(); }, 3000);
  };
  ws.onmessage = async (evt) => {
    let msg; try { msg = JSON.parse(evt.data); } catch { return; }
    if (msg.type === 'presence:init') {
      state.onlineIds = new Set((msg.online || []).map((u) => u.id));
      (msg.online || []).forEach((u) => state.onlineMap.set(u.id, u));
      renderSidebar(); renderMemberPanel(); if (state.activeView === 'friends') renderFriends();
    } else if (msg.type === 'presence:update') {
      if (msg.online) { state.onlineIds.add(msg.userId); if (msg.user) state.onlineMap.set(msg.userId, msg.user); }
      else { state.onlineIds.delete(msg.userId); state.onlineMap.delete(msg.userId); }
      renderSidebar(); renderMemberPanel(); if (state.activeView === 'friends') renderFriends();
    } else if (msg.type === 'friends:changed') {
      await loadFriends(); renderSidebar(); if (state.activeView === 'friends') renderFriends();
    } else if (msg.type === 'group:updated') {
      await loadGroups();
      if (state.activeGroup && state.activeGroup.id === msg.groupId) {
        await openGroup(msg.groupId, false);
      }
    } else if (msg.type === 'user:updated') {
      if (msg.user?.id === state.user?.id) { state.user = { ...state.user, ...msg.user }; renderSelfBar(); }
      await loadFriends();
      if (state.activeGroup) await openGroup(state.activeGroup.id, false);
    } else if (msg.type === 'typing') {
      if (isCurrentScope(msg.scope_type, msg.scope_id) && msg.fromUserId !== state.user.id) {
        clearTimeout(state.typingUsers.get(msg.fromUserId)?.timer);
        const timer = setTimeout(() => { state.typingUsers.delete(msg.fromUserId); renderTyping(); }, 3500);
        state.typingUsers.set(msg.fromUserId, { name: msg.display_name || 'Someone', timer });
        renderTyping();
      }
    } else if (msg.type === 'msg:new') {
      const m = msg.message;
      if (isCurrentScope(m.scope_type, m.scope_id)) {
        if (!state.messages.some((x) => x.id === m.id)) {
          state.messages.push(m);
          renderMessages();
        }
      } else if (m.sender_id !== state.user.id) {
        const key = `${m.scope_type}:${m.scope_id}`;
        if (!state.mutedScopes.has(key)) {
          state.unreadCounts.set(key, (state.unreadCounts.get(key) || 0) + 1);
          playChime();
          renderSidebar();
          toast(`💬 ${m.sender.display_name}: ${String(m.content || 'Sent an attachment').slice(0, 50)}`);
          showDesktopNotif(m.sender.display_name, String(m.content || 'Sent an attachment'));
        }
      }
    } else if (msg.type === 'thread:new') {
      const pm = state.messages.find((x) => x.id === msg.parentId);
      if (pm) { pm.thread_count = (pm.thread_count || 0) + 1; renderMessages(); }
      if (state.activeThreadParentId === msg.parentId) {
        if (!state.threadMessages.some((x) => x.id === msg.message.id)) {
          state.threadMessages.push(msg.message);
          renderThread();
        }
      }
    } else if (msg.type === 'poll:updated') {
      const pm = state.messages.find((x) => x.id === msg.message_id);
      if (pm && pm.poll) {
        pm.poll.counts = msg.counts;
        pm.poll.total = msg.total;
        if (msg.voter_id === state.user.id) pm.poll.my_vote = msg.voter_idx;
        renderMessages();
      }
    } else if (msg.type === 'msg:edited') {
      const target = state.messages.find((x) => x.id === msg.id);
      if (target) { target.content = msg.content; target.edited_at = msg.edited_at; renderMessages(); }
    } else if (msg.type === 'msg:deleted') {
      state.messages = state.messages.filter((x) => x.id !== msg.id);
      renderMessages();
    } else if (msg.type === 'msg:pinned') {
      const target = state.messages.find((x) => x.id === msg.id);
      if (target) { target.is_pinned = msg.is_pinned; renderMessages(); }
    } else if (msg.type === 'msg:reacted') {
      const target = state.messages.find((x) => x.id === msg.id);
      if (target) {
        const prev = new Map((target.reactions || []).map((r) => [r.emoji, r.me]));
        target.reactions = (msg.reactions || []).map((r) => ({
          emoji: r.emoji,
          count: r.count,
          me: msg.actor_id === state.user.id && msg.emoji === r.emoji ? msg.added : Boolean(prev.get(r.emoji)),
        }));
        renderMessages();
      }
    } else if (msg.type === 'voice:sound') {
      playSoundboard(msg.sound);
      toast(`🎵 ${msg.fromName || 'Someone'}: ${msg.sound}`);
    } else if (msg.type === 'voice:moved' && msg.toRoomId) {
        const ch = state.groupChannels.find((x) => x.id === msg.toRoomId);
        toast(`Moved to 🔊 ${ch ? ch.name : 'voice channel'} by ${msg.byUser || 'staff'}`);
        joinVoice(msg.toRoomId, ch ? ch.name : 'Voice');
        return;
      }
      if (msg.type === 'voice:room_state') {
      state.voiceParticipants.set(msg.roomId, msg.participants || []);
      renderSidebar();
    } else if (msg.type === 'voice:peers') {
      for (const peerId of msg.peers || []) await createPeer(peerId, true, msg.roomId);
    } else if (msg.type === 'voice:peer_joined') {
      toast(`🔊 ${msg.user.display_name} joined voice`);
    } else if (msg.type === 'voice:peer_left') {
      closePeer(msg.userId);
    } else if (msg.type === 'rtc:offer') {
      await handleOffer(msg.fromUserId, msg.payload, msg.roomId, msg.fromUser?.display_name || 'Gamer');
    } else if (msg.type === 'rtc:answer') {
      const pc = state.peers.get(msg.fromUserId);
      if (pc) await pc.setRemoteDescription(new RTCSessionDescription(msg.payload));
    } else if (msg.type === 'rtc:ice') {
      const pc = state.peers.get(msg.fromUserId);
      if (pc && msg.payload) try { await pc.addIceCandidate(new RTCIceCandidate(msg.payload)); } catch {}
    } else if (msg.type === 'call:invite') {
      state.pendingCall = msg;
      el('callTitle').textContent = `Incoming call from ${msg.fromUser.display_name}`;
      el('incomingCallModal').classList.remove('hidden');
    } else if (msg.type === 'call:hangup') {
      el('incomingCallModal').classList.add('hidden');
      if (state.voiceRoomId === msg.roomId) leaveVoice();
    } else if (msg.type === 'call:decline') {
      toast(`${msg.fromUser?.display_name || 'User'} declined the call`);
      leaveVoice();
    }
  };
}
function wsSend(obj) {
  if (state.ws && state.ws.readyState === 1) state.ws.send(JSON.stringify(obj));
}
function dmScopeId(a, b) { return [a, b].sort().join(':'); }
function isCurrentScope(type, id) {
  if (type === 'channel' && state.activeView === 'channel') return state.activeChannel?.id === id;
  if (type === 'dm' && state.activeView === 'dm') return dmScopeId(state.user.id, state.activeDmUser.id) === id;
  if (type === 'dm_group' && state.activeView === 'dm_group') return state.activeDmGroup?.id === id;
  return false;
}

// --- LOADERS ---
async function loadFriends() {
  const data = await req('/api/friends');
  state.friends = data.friends || [];
}
async function loadGroups() {
  const data = await req('/api/groups');
  state.groups = data.groups || [];
}
async function openGroup(groupId, switchToFirstChannel = true) {
  const data = await req(`/api/groups/${groupId}`);
  state.activeGroup = data.group;
  state.groupChannels = data.channels || [];
  state.groupMembers = data.members || [];
  state.groupRoles = data.roles || [];
  state.myGroupRole = data.my_role || 'member';
  renderRail();
  renderSidebar();
  if (switchToFirstChannel) {
    const firstText = state.groupChannels.find((c) => c.type === 'text');
    if (firstText) await openChannel(firstText);
    else { state.activeView = 'friends'; renderMain(); }
  } else {
    renderMemberPanel();
    if (state.activeView === 'channel' && state.activeChannel) {
      const updated = state.groupChannels.find((c) => c.id === state.activeChannel.id);
      if (updated) { state.activeChannel = updated; renderHeader(); renderComposerState(); }
    }
  }
}
async function openChannel(ch) {
  state.activeView = 'channel';
  state.activeChannel = ch;
  state.unreadCounts.delete(`channel:${ch.id}`);
  state.activeThreadParentId = null; el('threadPanel')?.classList.add('hidden');
  state.activeDmUser = null;
  state.replyTo = null;
  state.editingMsgId = null;
  state.typingUsers.clear();
  document.body.classList.remove('nav-open');
  renderSidebar();
  renderMain();
  const data = await req(`/api/channels/${ch.id}/messages`);
  state.messages = data.messages || [];
  renderMessages();
  scrollMessagesBottom();
}
async function openDm(user) {
  state.activeView = 'dm';
  state.activeDmUser = user;
  state.unreadCounts.delete(`dm:${dmScopeId(state.user.id, user.id)}`);
  state.activeThreadParentId = null; el('threadPanel')?.classList.add('hidden');
  state.activeChannel = null;
  state.replyTo = null;
  state.editingMsgId = null;
  state.typingUsers.clear();
  document.body.classList.remove('nav-open');
  renderSidebar();
  renderMain();
  const data = await req(`/api/dms/${user.id}/messages`);
  state.messages = data.messages || [];
  renderMessages();
  scrollMessagesBottom();
}

// --- RENDER ---
function renderSelfBar() {
  if (!state.user) return;
  const av = el('selfAv');
  const mode = state.user.presence_mode || 'online';
  av.innerHTML = (state.user.avatar_url ? `<img src="${escapeHtml(state.user.avatar_url)}">` : escapeHtml(initials(state.user.display_name)))
    + `<span class="dot ${mode}"></span>`;
  el('selfName').textContent = state.user.display_name;
  el('selfSub').textContent = state.user.custom_status || state.user.game_status || `@${state.user.username} · ${state.user.friend_code}`;
}
function renderRail() {
  const rail = el('rail');
  const isHome = !state.activeGroup;
  let html = `<button class="rail-btn ${isHome ? 'active' : ''}" id="railHome" title="Friends & DMs"><img src="${isElectron ? 'logo.png' : 'icon-192.png'}" alt="K"></button><div class="rail-sep"></div>`;
  const inFolder = new Set();
  for (const fld of state.folders) {
    const fGroups = state.groups.filter((g) => fld.group_ids.includes(g.id));
    if (!fGroups.length) continue;
    fGroups.forEach((g) => inFolder.add(g.id));
    const isOpen = state.openFolders.has(fld.id);
    html += `<div class="folder-box"><div class="folder-head" data-ftoggle="${fld.id}" title="${escapeHtml(fld.name)}">${isOpen ? '📂' : '📁'}</div>`;
    if (isOpen) {
      for (const g of fGroups) {
        const active = state.activeGroup?.id === g.id ? 'active' : '';
        const inner = g.icon_url ? `<img src="${escapeHtml(g.icon_url)}" alt="">` : escapeHtml(initials(g.name));
        html += `<button class="rail-btn ${active}" style="width:40px;height:40px;font-size:13px" data-gid="${g.id}" title="${escapeHtml(g.name)}">${inner}</button>`;
      }
    }
    html += `</div>`;
  }
  for (const g of state.groups.filter((x) => !inFolder.has(x.id))) {
    const active = state.activeGroup?.id === g.id ? 'active' : '';
    const inner = g.icon_url ? `<img src="${escapeHtml(g.icon_url)}" alt="">` : escapeHtml(initials(g.name));
    html += `<button class="rail-btn ${active}" data-gid="${g.id}" title="${escapeHtml(g.name)}">${inner}</button>`;
  }
  html += `<button class="rail-btn add" id="railAddGroup" title="Create or Join Server">+</button>`;
  html += `<button class="rail-btn" id="railAddFolder" title="Create Folder" style="font-size:16px">📁</button>`;
  html += `<button class="rail-btn" id="railDiscover" title="Discover Public Servers" style="font-size:16px">🧭</button>`;
  rail.innerHTML = html;
  el('railHome').onclick = () => {
    state.activeGroup = null; state.activeView = 'friends'; state.activeChannel = null;
    renderRail(); renderSidebar(); renderMain();
  };
  el('railAddGroup').onclick = () => el('groupModal').classList.remove('hidden');
  if (el('railAddFolder')) el('railAddFolder').onclick = openFolderModal;
  if (el('railDiscover')) el('railDiscover').onclick = openDiscoverModal;
  rail.querySelectorAll('[data-ftoggle]').forEach((h) => h.onclick = () => {
    const id = h.dataset.ftoggle;
    if (state.openFolders.has(id)) state.openFolders.delete(id); else state.openFolders.add(id);
    renderRail();
  });
  rail.querySelectorAll('[data-gid]').forEach((b) => {
    b.onclick = () => openGroup(b.dataset.gid, true);
  });
}
function renderSidebar() {
  const head = el('sideHeader');
  const body = el('sideBody');
  if (!state.activeGroup) {
    head.innerHTML = `<span>Kovex Gamers</span>`;
    let html = `<button class="nav-item ${state.activeView === 'friends' ? 'active' : ''}" id="navFriends"><span class="ch-icon">👥</span><span>Friends</span></button>`;
    html += `<button class="nav-item" id="navShop"><span class="ch-icon">🛍</span><span>Kovex Shop</span></button>`;
    html += `<div class="cat-title"><span>Group DMs</span><span style="display:flex;gap:3px"><button class="icon-btn" id="btnCleanDmg" title="Hide Inactive Group DMs" style="width:20px;height:20px;font-size:10px">🧹</button><button class="icon-btn" id="btnNewDmg" title="New Group DM" style="width:20px;height:20px">+</button></span></div>`;
    for (const dg of state.dmGroups) {
      const act = state.activeView === 'dm_group' && state.activeDmGroup?.id === dg.id ? 'active' : '';
      html += `<button class="nav-item ${act}" data-dmg="${dg.id}"><span class="ch-icon">👥</span><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(dg.name)}</span></button>`;
    }
    html += `<div class="cat-title"><span>Direct Messages</span></div>`;
    const accepted = state.friends.filter((f) => f.status === 'accepted');
    if (!accepted.length) html += `<div style="font-size:12px;color:var(--muted);padding:8px">No friends yet. Add by @username or KVG-code.</div>`;
    for (const f of accepted) {
      const act = state.activeView === 'dm' && state.activeDmUser?.id === f.user.id ? 'active' : '';
      const ucnt = state.unreadCounts.get(`dm:${dmScopeId(state.user.id, f.user.id)}`) || 0;
      html += `<button class="nav-item ${act}" data-dm="${f.user.id}">${avHtml(f.user, 'sm')}<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(f.user.display_name)}</span>${ucnt ? `<span class="unread-badge">${ucnt}</span>` : ''}</button>`;
    }
    body.innerHTML = html;
    if (el('btnNewDmg')) el('btnNewDmg').onclick = openDmgModal;
    if (el('btnCleanDmg')) el('btnCleanDmg').onclick = () => { toast(`Group DMs checked (${state.dmGroups.length} active).`); };
    body.querySelectorAll('[data-dmg]').forEach((b) => b.onclick = () => {
      const dg = state.dmGroups.find((x) => x.id === b.dataset.dmg);
      if (dg) openDmGroup(dg);
    });
    if (el('navShop')) el('navShop').onclick = () => openShopModal('all');
    el('navFriends').onclick = () => {
      state.activeView = 'friends'; state.activeDmUser = null; document.body.classList.remove('nav-open');
      renderSidebar(); renderMain();
    };
    body.querySelectorAll('[data-dm]').forEach((b) => {
      b.onclick = () => {
        const f = accepted.find((x) => x.user.id === b.dataset.dm);
        if (f) openDm(f.user);
      };
    });
  } else {
    head.innerHTML = `<button type="button" class="srv-head-btn" id="btnSrvDrop" title="Server Menu">
        <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(state.activeGroup.name)}</span>
        <span style="font-size:10px;opacity:.75">▾</span>
      </button>
      <div class="side-header-actions">
        ${canAdmin() ? `<button class="icon-btn" id="btnNewCh" title="Create Channel">+</button>` : ''}
        <button class="icon-btn" id="btnServerSettings" title="Server Settings & Security">⚙</button>
      </div>`;
    const cats = new Map();
    for (const c of state.groupChannels) {
      const cat = c.category || (c.type === 'voice' ? 'VOICE CHANNELS' : 'TEXT CHANNELS');
      if (!cats.has(cat)) cats.set(cat, []);
      cats.get(cat).push(c);
    }
    let html = `<div style="font-size:11px;color:var(--muted);padding:4px 6px 6px">Invite: <b style="color:#fff">${escapeHtml(state.activeGroup.invite_code)}</b></div>`;
    for (const [catName, list] of cats.entries()) {
      html += `<div class="cat-title"><span>${escapeHtml(catName)}</span></div>`;
      for (const c of list) {
        if (c.type === 'text') {
          const act = state.activeView === 'channel' && state.activeChannel?.id === c.id ? 'active' : '';
          const ucnt = state.unreadCounts.get(`channel:${c.id}`) || 0;
          const mutedIcon = state.mutedScopes.has(`channel:${c.id}`) ? '🔕' : '';
          html += `<button class="nav-item ${act}" data-chid="${c.id}"><span class="ch-icon">${c.is_locked ? '🔒' : '#'}</span><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(c.name)}</span>${mutedIcon}${ucnt ? `<span class="unread-badge">${ucnt}</span>` : ''}</button>`;
        } else {
          const pids = state.voiceParticipants.get(c.id) || [];
          const act = state.voiceRoomId === c.id ? 'active' : '';
          html += `<button class="nav-item ${act}" data-vch="${c.id}"><span class="ch-icon">🔊</span><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(c.name)}</span>${pids.length ? `<span class="ch-meta">${pids.length}</span>` : ''}</button>`;
          if (pids.length) {
            html += `<div class="voice-participants">${pids.map((pid) => {
              const u = state.groupMembers.find((m) => m.id === pid) || state.onlineMap.get(pid) || { id: pid, display_name: 'Gamer' };
              const canDrag = canMod() || pid === state.user?.id;
              const dragAttrs = canDrag ? `draggable="true" data-vp-uid="${pid}" data-vp-from="${c.id}" title="Drag to another voice channel"` : '';
              return `<div class="vp-row ${canDrag ? 'draggable' : ''}" ${dragAttrs}>${avHtml(u, 'sm')}<span>${escapeHtml(u.display_name)}</span></div>`;
            }).join('')}</div>`;
          }
        }
      }
    }
    body.innerHTML = html;
    if (el('btnNewCh')) el('btnNewCh').onclick = () => {
      el('chCatInput').value = 'TEXT CHANNELS';
      el('chTopicInput').value = '';
      el('chSlowInput').value = '0';
      el('channelModal').classList.remove('hidden');
    };
    el('btnServerSettings').onclick = () => openServerModal('overview');
    if (el('btnSrvDrop')) el('btnSrvDrop').onclick = (e) => {
      e.stopPropagation();
      openServerDropdown(e.currentTarget);
    };
    body.querySelectorAll('[data-chid]').forEach((b) => {
      b.onclick = () => {
        const ch = state.groupChannels.find((x) => x.id === b.dataset.chid);
        if (ch) openChannel(ch);
      };
    });
    body.querySelectorAll('[data-vch]').forEach((b) => {
      b.onclick = () => {
        const ch = state.groupChannels.find((x) => x.id === b.dataset.vch);
        if (ch) joinVoice(ch.id, ch.name);
      };
      b.ondragover = (ev) => {
        if (window._dragVpUid) { ev.preventDefault(); b.classList.add('voice-drop-over'); }
      };
      b.ondragleave = () => b.classList.remove('voice-drop-over');
      b.ondrop = (ev) => {
        ev.preventDefault();
        b.classList.remove('voice-drop-over');
        const targetUid = window._dragVpUid;
        const fromRoom = window._dragVpFrom;
        const toRoom = b.dataset.vch;
        window._dragVpUid = null; window._dragVpFrom = null;
        if (!targetUid || !toRoom || fromRoom === toRoom) return;
        const ch = state.groupChannels.find((x) => x.id === toRoom);
        if (!ch) return;
        if (targetUid === state.user?.id) {
          joinVoice(ch.id, ch.name);
          toast(`Moved to 🔊 ${ch.name}`);
        } else if (canMod()) {
          if (state.ws && state.ws.readyState === 1) {
            state.ws.send(JSON.stringify({ type: 'voice:move', targetUserId: targetUid, toRoomId: ch.id }));
            toast(`Moved member to 🔊 ${ch.name}`);
          }
        } else {
          toast('Only Owner / Admin / Mod can move other members.');
        }
      };
    });
    body.querySelectorAll('.vp-row[draggable="true"]').forEach((row) => {
      row.ondragstart = (ev) => {
        window._dragVpUid = row.dataset.vpUid;
        window._dragVpFrom = row.dataset.vpFrom;
        if (ev.dataTransfer) { ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', row.dataset.vpUid || ''); }
      };
      row.ondragend = () => {
        window._dragVpUid = null; window._dragVpFrom = null;
        body.querySelectorAll('.voice-drop-over').forEach((x) => x.classList.remove('voice-drop-over'));
      };
    });
  }
}

function renderHeader() {
  const title = el('topTitle');
  const topic = el('topTopic');
  const callBtn = el('btnCallDm');
  const pinsBtn = el('btnPins');
  const searchBtn = el('btnSearch');
  const membersBtn = el('btnToggleMembers');
  if (state.activeView === 'friends') {
    title.innerHTML = `👥 Friends`;
    topic.textContent = 'Add friends by @username or KVG friend code';
    callBtn.classList.add('hidden');
    el('btnMuteCh')?.classList.add('hidden');
    pinsBtn.classList.add('hidden');
    searchBtn.classList.add('hidden');
    membersBtn.classList.add('hidden');
  } else if (state.activeView === 'dm_group' && state.activeDmGroup) {
    title.innerHTML = `👥 ${escapeHtml(state.activeDmGroup.name)}`; topic.textContent = 'Group DM'; callBtn.classList.add('hidden'); pinsBtn.classList.add('hidden'); searchBtn.classList.add('hidden'); membersBtn.classList.add('hidden');
  } else if (state.activeView === 'dm') {
    title.innerHTML = `${avHtml(state.activeDmUser, 'sm')} <span>${escapeHtml(state.activeDmUser.display_name)}</span>`;
    topic.textContent = state.activeDmUser.custom_status || state.activeDmUser.game_status || `@${state.activeDmUser.username}`;
    callBtn.classList.remove('hidden');
    el('btnMuteCh')?.classList.remove('hidden');
    pinsBtn.classList.remove('hidden');
    searchBtn.classList.remove('hidden');
    membersBtn.classList.add('hidden');
  } else if (state.activeView === 'channel' && state.activeChannel) {
    title.innerHTML = `${state.activeChannel.is_locked ? '🔒' : '#'} ${escapeHtml(state.activeChannel.name)}`;
    topic.textContent = state.activeChannel.topic || (state.activeChannel.slowmode_sec ? `Slowmode: ${state.activeChannel.slowmode_sec}s` : '');
    callBtn.classList.add('hidden');
    el('btnMuteCh')?.classList.remove('hidden');
    pinsBtn.classList.remove('hidden');
    searchBtn.classList.remove('hidden');
    membersBtn.classList.remove('hidden');
  }
}

function renderMain() {
  renderHeader();
  const isFriends = state.activeView === 'friends';
  el('friendsPane').classList.toggle('hidden', !isFriends);
  el('chatPane').classList.toggle('hidden', isFriends);
  const wb = el('welcomeBanner');
  if (wb) {
    if (state.activeView === 'channel' && state.activeGroup?.welcome_msg) {
      wb.textContent = `👋 ${state.activeGroup.welcome_msg}`; wb.classList.remove('hidden');
    } else wb.classList.add('hidden');
  }
  const mBtn = el('btnMuteCh');
  if (mBtn && !isFriends) {
    const key = state.activeView === 'channel' ? `channel:${state.activeChannel?.id}` : `dm:${dmScopeId(state.user.id, state.activeDmUser?.id)}`;
    mBtn.textContent = state.mutedScopes.has(key) ? '🔕' : '🔔';
  }
  el('memberPanel').classList.toggle('hidden', state.activeView !== 'channel' || !state.memberPanelOpen);
  if (isFriends) renderFriends();
  else {
    renderComposerState();
    renderMessages();
    renderMemberPanel();
  }
}

function renderFriends() {
  const list = el('friendsList');
  let items = [];
  if (state.friendsTab === 'online') items = state.friends.filter((f) => f.status === 'accepted' && state.onlineIds.has(f.user.id));
  else if (state.friendsTab === 'all') items = state.friends.filter((f) => f.status === 'accepted');
  else if (state.friendsTab === 'pending') items = state.friends.filter((f) => f.status === 'pending');

  if (!items.length) {
    list.innerHTML = `<div style="color:var(--muted);padding:14px;font-size:13px">Nothing here yet.</div>`;
    return;
  }
  list.innerHTML = items.map((f) => {
    const u = f.user;
    const isIn = f.status === 'pending' && f.requester_id !== state.user.id;
    const actions = f.status === 'accepted'
      ? `<button class="btn-sec" data-fmsg="${u.id}">Message</button><button class="btn-ok" data-fcall="${u.id}">Call</button>`
      : isIn
        ? `<button class="btn-ok" data-facc="${f.id}">Accept</button><button class="btn-danger" data-fdec="${f.id}">Decline</button>`
        : `<span style="font-size:11.5px;color:var(--muted)">Pending sent</span>`;
    return `<div class="friend-row">${avHtml(u)}<div class="f-info"><div class="f-name">${escapeHtml(u.display_name)}</div><div class="f-sub">@${escapeHtml(u.username)} · ${escapeHtml(u.friend_code)} ${u.custom_status ? '· ' + escapeHtml(u.custom_status) : ''}</div></div><div class="f-actions">${actions}</div></div>`;
  }).join('');

  list.querySelectorAll('[data-fmsg]').forEach((b) => b.onclick = () => {
    const f = items.find((x) => x.user.id === b.dataset.fmsg);
    if (f) openDm(f.user);
  });
  list.querySelectorAll('[data-fcall]').forEach((b) => b.onclick = () => {
    const f = items.find((x) => x.user.id === b.dataset.fcall);
    if (f) startDmCall(f.user);
  });
  list.querySelectorAll('[data-facc]').forEach((b) => b.onclick = () => respondFriend(b.dataset.facc, 'accept'));
  list.querySelectorAll('[data-fdec]').forEach((b) => b.onclick = () => respondFriend(b.dataset.fdec, 'decline'));
}

async function respondFriend(fid, action) {
  await req('/api/friends/respond', { method: 'POST', body: JSON.stringify({ friendship_id: fid, action }) });
  await loadFriends(); renderSidebar(); renderFriends();
}

function renderComposerState() {
  const locked = state.activeView === 'channel' && state.activeChannel?.is_locked && !canMod();
  el('lockedBanner').classList.toggle('hidden', !locked);
  el('composerForm').classList.toggle('hidden', locked);
  el('msgInput').placeholder = state.activeView === 'channel'
    ? `Message #${state.activeChannel?.name || ''}${state.activeChannel?.slowmode_sec ? ` (slowmode ${state.activeChannel.slowmode_sec}s)` : ''}`
    : `Message @${state.activeDmUser?.display_name || ''}`;
  // Reply / Edit bar
  const rb = el('replyBar');
  if (state.editingMsgId) {
    rb.classList.remove('hidden');
    rb.innerHTML = `<span>✏️ Editing message</span><button type="button" id="cancelReplyBtn">✕</button>`;
    el('cancelReplyBtn').onclick = () => { state.editingMsgId = null; el('msgInput').value = ''; renderComposerState(); };
  } else if (state.replyTo) {
    rb.classList.remove('hidden');
    rb.innerHTML = `<span>↩ Replying to <b>${escapeHtml(state.replyTo.display_name)}</b></span><button type="button" id="cancelReplyBtn">✕</button>`;
    el('cancelReplyBtn').onclick = () => { state.replyTo = null; renderComposerState(); };
  } else {
    rb.classList.add('hidden');
  }
  const ab = el('attachBar');
  if (state.pendingAttachment) {
    ab.classList.remove('hidden');
    ab.innerHTML = `<span>📎 ${escapeHtml(state.pendingAttachment.name)}</span><button type="button" id="cancelAttBtn">✕</button>`;
    el('cancelAttBtn').onclick = () => { state.pendingAttachment = null; renderComposerState(); };
  } else {
    ab.classList.add('hidden');
  }
}

function renderTyping() {
  const names = Array.from(state.typingUsers.values()).map((x) => x.name);
  el('typingBar').textContent = names.length ? `${names.join(', ')} ${names.length === 1 ? 'is' : 'are'} typing...` : '';
}

function renderMessages() {
  const box = el('msgList');
  if (!state.messages.length) {
    box.innerHTML = `<div style="color:var(--muted);text-align:center;padding:30px;font-size:13px">No messages yet. Say hi! 👋</div>`;
    return;
  }
  const olderBtn = state.messages.length >= 80 ? `<button class="btn-sec load-older-btn" id="btnLoadOlder">⬆ Load older messages</button>` : '';
  box.innerHTML = olderBtn + state.messages.map((m) => {
    const member = state.activeView === 'channel' ? state.groupMembers.find((gm) => gm.id === m.sender_id) : null;
    const color = memberColor(member);
    const isMine = m.sender_id === state.user.id;
    const canDel = isMine || (state.activeView === 'channel' && canMod());
    const canPin = state.activeView === 'dm' || canMod();
    const roleBadge = member && member.role !== 'member' ? `<span class="role-tag">${member.role}</span>` : '';
    const replyHtml = m.reply_to
      ? `<div class="msg-reply" data-jump="${m.reply_to.id}">↩ <b>${escapeHtml(m.reply_to.display_name)}</b>: ${escapeHtml(m.reply_to.content)}</div>` : '';
    const attHtml = m.attachment_url
      ? `<img class="msg-att" src="${escapeHtml(m.attachment_url)}" alt="${escapeHtml(m.attachment_name || 'image')}" onclick="window.open('${escapeHtml(m.attachment_url)}','_blank')">` : '';
    const rxHtml = m.reactions?.length
      ? `<div class="msg-reactions">${m.reactions.map((r) => `<button class="rx-chip ${r.me ? 'me' : ''}" data-rxmsg="${m.id}" data-rxemoji="${escapeHtml(r.emoji)}">${escapeHtml(r.emoji)} <span>${r.count}</span></button>`).join('')}</div>` : '';

    return `<div class="msg ${m.is_pinned ? 'pinned' : ''}" id="msg-${m.id}">
      <div class="msg-actions">
        <button data-act="react" data-mid="${m.id}" title="React">😊</button>
        <button data-act="reply" data-mid="${m.id}" title="Reply">↩</button>
        <button data-act="thread" data-mid="${m.id}" title="Open Thread">🧵</button>
        ${isMine ? `<button data-act="edit" data-mid="${m.id}" title="Edit">✏️</button>` : ''}
        ${canPin ? `<button data-act="bookmark" data-mid="${m.id}" title="Bookmark">🔖</button>
        <button data-act="pin" data-mid="${m.id}" title="${m.is_pinned ? 'Unpin' : 'Pin'}">📌</button>` : ''}
        ${canDel ? `<button data-act="del" data-mid="${m.id}" title="Delete">🗑</button>` : ''}
      </div>
      <div data-prof="${m.sender_id}" style="cursor:pointer">${avHtml(m.sender)}</div>
      <div class="msg-body">
        ${replyHtml}
        <div class="msg-head">
          <span class="msg-author" data-prof="${m.sender_id}" style="${color ? `color:${escapeHtml(color)}` : ''}">${escapeHtml(m.sender.display_name)}</span>${state.activeView === 'channel' ? serverTagHtml() : ''}
          ${roleBadge}
          <span class="msg-time">${formatTime(m.created_at)}${m.is_pinned ? ' · 📌 pinned' : ''}</span>
        </div>
        ${m.content ? `<div class="msg-text">${formatContent(m.content)}${m.edited_at ? '<span class="msg-edited">(edited)</span>' : ''}</div>` : ''}
        ${m.poll ? `<div class="poll-card">
          <div class="poll-q">📊 ${escapeHtml(m.poll.question)}</div>
          ${m.poll.options.map((opt, idx) => {
            const cnt = m.poll.counts[idx] || 0;
            const pct = m.poll.total ? Math.round((cnt / m.poll.total) * 100) : 0;
            return `<button class="poll-opt ${m.poll.my_vote === idx ? 'voted' : ''}" data-pollid="${m.poll.id}" data-opt="${idx}">
              <div class="poll-bar" style="width:${pct}%"></div>
              <span>${escapeHtml(opt)}</span><span><b>${cnt}</b> (${pct}%)</span>
            </button>`;
          }).join('')}
          <div style="font-size:10.5px;color:var(--muted)">${m.poll.total} vote(s)</div>
        </div>` : ''}
        ${attHtml}
        ${rxHtml}
        ${m.thread_count ? `<button class="thread-chip" data-thread="${m.id}">💬 ${m.thread_count} ${m.thread_count === 1 ? 'reply' : 'replies'} in thread</button>` : ''}
      </div>
    </div>`;
  }).join('');

  if (el('btnLoadOlder')) el('btnLoadOlder').onclick = loadOlderMessages;
  box.querySelectorAll('[data-prof]').forEach((n) => n.onclick = () => openProfileCard(n.dataset.prof));
  box.querySelectorAll('[data-jump]').forEach((n) => n.onclick = () => {
    const target = document.getElementById(`msg-${n.dataset.jump}`);
    if (target) target.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });
  box.querySelectorAll('[data-rxmsg]').forEach((b) => b.onclick = () => toggleReaction(b.dataset.rxmsg, b.dataset.rxemoji));
  box.querySelectorAll('.spoiler').forEach((s) => s.onclick = () => s.classList.toggle('revealed'));
  box.querySelectorAll('[data-thread]').forEach((b) => b.onclick = () => openThread(b.dataset.thread));
  box.querySelectorAll('[data-pollid]').forEach((b) => b.onclick = async () => {
    try { await req(`/api/polls/${b.dataset.pollid}/vote`, { method: 'POST', body: JSON.stringify({ option_idx: Number(b.dataset.opt) }) }); }
    catch (er) { toast(er.message); }
  });
  box.querySelectorAll('.msg').forEach((node) => {
    node.oncontextmenu = (e) => {
      e.preventDefault();
      const mid = node.id.replace('msg-', '');
      const m = state.messages.find((x) => x.id === mid);
      if (m) openContextMenu(e, 'msg', m);
    };
  });
  box.querySelectorAll('.msg-actions button').forEach((b) => b.onclick = (e) => {
    const mid = b.dataset.mid;
    const act = b.dataset.act;
    const m = state.messages.find((x) => x.id === mid);
    if (!m) return;
    if (act === 'reply') { state.editingMsgId = null; state.replyTo = { id: m.id, display_name: m.sender.display_name }; renderComposerState(); el('msgInput').focus(); }
    else if (act === 'edit') { state.replyTo = null; state.editingMsgId = m.id; el('msgInput').value = m.content; renderComposerState(); el('msgInput').focus(); }
    else if (act === 'bookmark') req(`/api/messages/${mid}/bookmark`, { method: 'POST' }).then((r) => toast(r.bookmarked ? '🔖 Saved to Bookmarks' : 'Removed bookmark')).catch((er) => toast(er.message));
    else if (act === 'pin') req(`/api/messages/${mid}/pin`, { method: 'POST' }).then((r) => toast(r.is_pinned ? '📌 Message pinned' : 'Unpinned')).catch((er) => toast(er.message));
    else if (act === 'del') req(`/api/messages/${mid}`, { method: 'DELETE' }).catch((er) => toast(er.message));
    else if (act === 'thread') openThread(mid);
    else if (act === 'react') openEmojiPicker(e, mid);
  });
}

function scrollMessagesBottom() {
  const box = el('msgList');
  box.scrollTop = box.scrollHeight;
}

function serverTagHtml() {
  const g = state.activeGroup;
  if (!g || !g.server_tag) return '';
  const col = g.server_tag_color || '#5865f2';
  return `<span class="srv-tag-pill" style="background:${escapeHtml(col)}33;border-color:${escapeHtml(col)}88;color:#fff">${escapeHtml(g.server_tag)}</span>`;
}
function renderMemberPanel() {
  const mp = el('memberPanel');
  if (state.activeView !== 'channel' || !state.activeGroup) return;
  const online = state.groupMembers.filter((m) => state.onlineIds.has(m.id));
  const offline = state.groupMembers.filter((m) => !state.onlineIds.has(m.id));
  const activeGamers = online.filter((m) => m.game_status || m.custom_status).slice(0, 4);
  const activeNowHtml = activeGamers.length ? `<div class="active-now-box">
    <div class="active-now-title"><span>🎮 Active Now</span><span>${activeGamers.length}</span></div>
    ${activeGamers.map((m) => `<div class="an-card" data-prof="${m.id}">
      ${avHtml(m, 'sm')}
      <div class="an-meta">
        <div class="an-name">${escapeHtml(m.display_name)}</div>
        <div class="an-game">${escapeHtml(m.game_status ? 'Playing ' + m.game_status : m.custom_status)}</div>
      </div>
    </div>`).join('')}
  </div>` : '';
  const rowHtml = (m, isOff) => {
    const color = memberColor(m);
    return `<div class="mp-row ${isOff ? 'offline' : ''}" data-prof="${m.id}">
      ${avHtml(m, 'sm')}
      <div class="mp-info">
        <div class="mp-name" style="${color ? `color:${escapeHtml(color)}` : ''}"><span>${escapeHtml(m.display_name)}</span>${serverTagHtml()}${m.role === 'owner' ? '👑' : m.role === 'admin' ? '🛡' : m.role === 'mod' ? '⚔' : ''}</div>
        <div class="mp-status">${escapeHtml(m.custom_status || m.game_status || '@' + m.username)}</div>
      </div>
    </div>`;
  };
  mp.innerHTML = activeNowHtml
    + `<div class="mp-group">Online — ${online.length}</div>${online.map((m) => rowHtml(m, false)).join('')}`
    + `<div class="mp-group">Offline — ${offline.length}</div>${offline.map((m) => rowHtml(m, true)).join('')}`;
  mp.querySelectorAll('[data-prof]').forEach((r) => r.onclick = () => openProfileCard(r.dataset.prof));
}
const SRV_GRADIENTS = [
  'linear-gradient(135deg,#5865f2,#3b82f6)',
  'linear-gradient(135deg,#ec4899,#8b5cf6)',
  'linear-gradient(135deg,#10b981,#06b6d4)',
  'linear-gradient(135deg,#f59e0b,#ef4444)',
  'linear-gradient(135deg,#1e293b,#475569)',
  'linear-gradient(135deg,#0f172a,#6366f1)',
];
function openServerDropdown(anchor) {
  const dd = el('srvDropdown');
  const g = state.activeGroup;
  if (!dd || !g) return;
  const r = anchor.getBoundingClientRect();
  dd.innerHTML = `
    <button type="button" data-dd="invite"><span>Invite People</span><span>📨</span></button>
    <button type="button" data-dd="settings"><span>Server Settings</span><span>⚙</span></button>
    <button type="button" data-dd="profile"><span>Server Profile</span><span>🎨</span></button>
    ${canAdmin() ? '<button type="button" data-dd="channel"><span>Create Channel</span><span>＋</span></button>' : ''}
    <button type="button" data-dd="event"><span>Create Event</span><span>📅</span></button>
    <div class="dd-sep"></div>
    <button type="button" data-dd="safety"><span>Safety Setup</span><span>🛡</span></button>
    <button type="button" data-dd="templates"><span>Server Template</span><span>📋</span></button>
  `;
  dd.style.left = `${Math.max(8, r.left)}px`;
  dd.style.top = `${r.bottom + 6}px`;
  dd.classList.remove('hidden');
  dd.querySelectorAll('[data-dd]').forEach((b) => b.onclick = () => {
    dd.classList.add('hidden');
    const a = b.dataset.dd;
    if (a === 'invite') openServerModal('invites');
    else if (a === 'settings') openServerModal('overview');
    else if (a === 'profile') openServerModal('profile');
    else if (a === 'safety') openServerModal('safety');
    else if (a === 'templates') openServerModal('templates');
    else if (a === 'event') openServerModal('events');
    else if (a === 'channel' && el('btnNewCh')) el('btnNewCh').click();
  });
}
document.addEventListener('click', () => { const dd = el('srvDropdown'); if (dd) dd.classList.add('hidden'); });

// --- EMOJI & REACTIONS ---
function openEmojiPicker(evt, msgId) {
  state.emojiTargetMsgId = msgId;
  const pop = el('emojiPop');
  pop.innerHTML = QUICK_EMOJIS.map((em) => `<button type="button" data-em="${em}">${em}</button>`).join('');
  pop.style.left = `${Math.min(window.innerWidth - 300, evt.clientX - 100)}px`;
  pop.style.top = `${Math.max(10, evt.clientY - 52)}px`;
  pop.classList.remove('hidden');
  pop.querySelectorAll('button').forEach((b) => {
    b.onclick = () => {
      toggleReaction(state.emojiTargetMsgId, b.dataset.em);
      pop.classList.add('hidden');
    };
  });
}
async function toggleReaction(msgId, emoji) {
  try { await req(`/api/messages/${msgId}/react`, { method: 'POST', body: JSON.stringify({ emoji }) }); }
  catch (e) { toast(e.message); }
}

// --- PROFILE CARD POPUP ---
async function openProfileCard(userId) {
  let user = state.groupMembers.find((m) => m.id === userId) || state.friends.find((f) => f.user.id === userId)?.user;
  if (!user) {
    try { user = (await req(`/api/users/${userId}`)).user; } catch { return toast('Profile not found'); }
  }
  const m = el('profileModalBody');
  const member = state.activeGroup ? state.groupMembers.find((gm) => gm.id === userId) : null;
  const customTags = member?.custom_role_ids?.length
    ? member.custom_role_ids.map((rid) => state.groupRoles.find((r) => r.id === rid)).filter(Boolean)
        .map((r) => `<span class="role-tag" style="background:${escapeHtml(r.color)}33;color:${escapeHtml(r.color)};border:1px solid ${escapeHtml(r.color)}66">${escapeHtml(r.name)}</span>`).join(' ')
    : '';
  m.innerHTML = `
    <div class="profile-banner" id="pcLiveBanner" style="background:${escapeHtml(user.banner_color || '#5865f2')}"><div class="fx-layer ${FX_CSS[user.profile_effect] || ''}"></div></div>
    <div class="profile-av-wrap"><div class="svg-deco-wrap pc-av-deco ${DECO_CSS[user.avatar_decoration] || ''}">${avHtml(user, 'lg')}${decoSvgHtml(user.avatar_decoration)}</div><button class="icon-btn" onclick="document.getElementById('profileModal').classList.add('hidden')">✕</button></div>
    <h3 style="font-size:19px">${escapeHtml(user.display_name)}</h3>
    <div style="font-size:12.5px;color:var(--muted);margin-bottom:10px">@${escapeHtml(user.username)} · ${escapeHtml(user.friend_code)}</div>
    ${user.game_status || user.custom_status ? `<div class="rich-act-card"><div class="rich-act-icon">🎮</div><div><div class="rich-act-title">Playing a game</div><div class="rich-act-game">${escapeHtml(user.game_status || user.custom_status)}</div><div class="rich-act-time">Active now</div></div></div>` : ''}
    ${user.bio ? `<div class="field"><label>About Me</label><div style="font-size:13px;color:#dbdee1">${escapeHtml(user.bio)}</div></div>` : ''}
    ${member ? `<div class="field"><label>Roles</label><div style="display:flex;gap:5px;flex-wrap:wrap"><span class="role-tag">${member.role}</span>${customTags}</div></div>` : ''}
    ${userId !== state.user.id ? `<div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">
      <button class="btn-primary" id="pcDmBtn">Send DM</button>
      <button class="btn-danger" id="pcBlockBtn">Block User</button>
    </div>` : ''}
  `;
  const noteWrap = document.createElement('div');
  noteWrap.className = 'field';
  noteWrap.style.marginTop = '12px';
  noteWrap.innerHTML = `<label>Private Note (only you can see)</label><input id="pcNoteInput" placeholder="Add a note...">`;
  m.appendChild(noteWrap);
  el('profileModal').classList.remove('hidden');
  req(`/api/notes/${userId}`).then((d) => { if (el('pcNoteInput')) el('pcNoteInput').value = d.note || ''; }).catch(() => {});
  el('pcNoteInput').onchange = () => req(`/api/notes/${userId}`, { method: 'PUT', body: JSON.stringify({ note: el('pcNoteInput').value }) }).then(() => toast('Note saved'));
  applyBannerVisual(el('pcLiveBanner'), user, user.banner_url, user.banner_color);
  if (el('pcDmBtn')) el('pcDmBtn').onclick = () => { el('profileModal').classList.add('hidden'); state.activeGroup = null; renderRail(); openDm(user); };
  if (el('pcBlockBtn')) el('pcBlockBtn').onclick = async () => {
    await req('/api/blocks', { method: 'POST', body: JSON.stringify({ user_id: userId }) });
    toast('User blocked'); el('profileModal').classList.add('hidden'); await loadFriends(); renderSidebar();
  };
}

// --- VOICE, SCREEN SHARE & VIDEO (WebRTC) ---
async function joinVoice(roomId, roomName) {
  if (state.voiceRoomId === roomId) return;
  await leaveVoice();
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: state.micDeviceId ? { deviceId: { exact: state.micDeviceId }, echoCancellation: true, noiseSuppression: true } : { echoCancellation: true, noiseSuppression: true },
      video: false,
    });
    state.localStream = stream;
    state.voiceRoomId = roomId;
    state.voiceRoomName = roomName;
    state.muted = state.pttEnabled;
    stream.getAudioTracks().forEach((t) => t.enabled = !state.muted);
    el('voiceBar').classList.remove('hidden');
    el('vbRoom').textContent = roomName;
    updateVoiceBtns();
    wsSend({ type: 'voice:join', roomId });
    renderSidebar();
  } catch (e) {
    toast(`Mic error: ${e.message}`);
  }
}
async function leaveVoice() {
  if (state.screenStream) { state.screenStream.getTracks().forEach((t) => t.stop()); state.screenStream = null; state.screenSharing = false; }
  if (state.videoStream) { state.videoStream.getTracks().forEach((t) => t.stop()); state.videoStream = null; state.cameraOn = false; }
  if (state.localStream) { state.localStream.getTracks().forEach((t) => t.stop()); state.localStream = null; }
  for (const pid of Array.from(state.peers.keys())) closePeer(pid);
  if (state.voiceRoomId) wsSend({ type: 'voice:leave', roomId: state.voiceRoomId });
  state.voiceRoomId = null;
  state.voiceRoomName = '';
  el('voiceBar').classList.add('hidden');
  el('mediaStage').innerHTML = '';
  el('mediaStage').classList.add('hidden');
  renderSidebar();
}
function updateVoiceBtns() {
  el('vbMute').classList.toggle('active', state.muted);
  el('vbDeaf').classList.toggle('active', state.deafened);
  el('vbScreen').classList.toggle('on', state.screenSharing);
  el('vbCam').classList.toggle('on', state.cameraOn);
}
async function toggleScreenShare() {
  if (!state.voiceRoomId) return toast('Join a voice channel first');
  if (state.screenSharing) {
    if (state.screenStream) state.screenStream.getTracks().forEach((t) => t.stop());
    state.screenStream = null; state.screenSharing = false;
    removeVideoTile('local-screen');
    updateVoiceBtns();
    wsSend({ type: 'voice:media_state', roomId: state.voiceRoomId, muted: state.muted, deafened: state.deafened, screen: false, video: state.cameraOn });
    return;
  }
  try {
    const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
    state.screenStream = stream;
    state.screenSharing = true;
    const track = stream.getVideoTracks()[0];
    track.onended = () => { if (state.screenSharing) toggleScreenShare(); };
    addVideoTile('local-screen', stream, 'Your Screen', true);
    for (const pc of state.peers.values()) {
      pc.addTrack(track, stream);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      const pid = Array.from(state.peers.entries()).find(([, v]) => v === pc)?.[0];
      if (pid) wsSend({ type: 'rtc:offer', targetUserId: pid, roomId: state.voiceRoomId, payload: offer });
    }
    updateVoiceBtns();
    wsSend({ type: 'voice:media_state', roomId: state.voiceRoomId, muted: state.muted, deafened: state.deafened, screen: true, video: state.cameraOn });
  } catch (e) { toast(`Screen share cancelled: ${e.message}`); }
}
async function toggleCamera() {
  if (!state.voiceRoomId) return toast('Join a voice channel first');
  if (state.cameraOn) {
    if (state.videoStream) state.videoStream.getTracks().forEach((t) => t.stop());
    state.videoStream = null; state.cameraOn = false;
    removeVideoTile('local-cam');
    updateVoiceBtns();
    return;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
    state.videoStream = stream; state.cameraOn = true;
    const track = stream.getVideoTracks()[0];
    addVideoTile('local-cam', stream, 'Your Camera', true);
    for (const [pid, pc] of state.peers.entries()) {
      pc.addTrack(track, stream);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      wsSend({ type: 'rtc:offer', targetUserId: pid, roomId: state.voiceRoomId, payload: offer });
    }
    updateVoiceBtns();
  } catch (e) { toast(`Camera error: ${e.message}`); }
}
function addVideoTile(id, stream, label, muted = false) {
  const stage = el('mediaStage');
  stage.classList.remove('hidden');
  let tile = document.getElementById(`vt-${id}`);
  if (!tile) {
    tile = document.createElement('div');
    tile.className = 'video-tile';
    tile.id = `vt-${id}`;
    tile.innerHTML = `<video autoplay playsinline ${muted ? 'muted' : ''}></video><div class="video-label">${escapeHtml(label)}</div>`;
    stage.appendChild(tile);
  }
  tile.querySelector('video').srcObject = stream;
}
function removeVideoTile(id) {
  const tile = document.getElementById(`vt-${id}`);
  if (tile) tile.remove();
  if (!el('mediaStage').children.length) el('mediaStage').classList.add('hidden');
}
async function createPeer(peerId, initiator, roomId) {
  let pc = state.peers.get(peerId);
  if (pc) return pc;
  pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
  state.peers.set(peerId, pc);
  if (state.localStream) state.localStream.getTracks().forEach((t) => pc.addTrack(t, state.localStream));
  if (state.screenStream) state.screenStream.getTracks().forEach((t) => pc.addTrack(t, state.screenStream));
  if (state.videoStream) state.videoStream.getTracks().forEach((t) => pc.addTrack(t, state.videoStream));
  pc.onicecandidate = (e) => {
    if (e.candidate) wsSend({ type: 'rtc:ice', targetUserId: peerId, roomId, payload: e.candidate });
  };
  pc.ontrack = (e) => {
    const stream = e.streams[0];
    if (e.track.kind === 'video') {
      const u = state.onlineMap.get(peerId) || state.groupMembers.find((m) => m.id === peerId);
      addVideoTile(`rem-${peerId}`, stream, u?.display_name || 'Stream');
    } else {
      let aud = document.getElementById(`aud-${peerId}`);
      if (!aud) { aud = document.createElement('audio'); aud.id = `aud-${peerId}`; aud.autoplay = true; document.body.appendChild(aud); }
      aud.srcObject = stream; aud.muted = state.deafened;
      startSpeakingMonitor(stream, peerId);
    }
  };
  if (initiator) {
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    wsSend({ type: 'rtc:offer', targetUserId: peerId, roomId, payload: offer });
  }
  renderVoicePeers();
  return pc;
}
async function handleOffer(peerId, offer, roomId, name) {
  if (!state.localStream && state.voiceRoomId !== roomId) await joinVoice(roomId, name);
  const pc = await createPeer(peerId, false, roomId);
  await pc.setRemoteDescription(new RTCSessionDescription(offer));
  const ans = await pc.createAnswer();
  await pc.setLocalDescription(ans);
  wsSend({ type: 'rtc:answer', targetUserId: peerId, roomId, payload: ans });
}
function closePeer(peerId) {
  const pc = state.peers.get(peerId);
  if (pc) { try { pc.close(); } catch {} state.peers.delete(peerId); }
  const aud = document.getElementById(`aud-${peerId}`); if (aud) aud.remove();
  removeVideoTile(`rem-${peerId}`);
  renderVoicePeers();
}
async function startDmCall(user) {
  const roomId = `dm_${dmScopeId(state.user.id, user.id)}`;
  await joinVoice(roomId, `Call · ${user.display_name}`);
  wsSend({ type: 'call:invite', targetUserId: user.id, roomId });
}

// --- SERVER SETTINGS & SECURITY MODAL (TABBED) ---
async function openServerModal(tab = 'overview') {
  if (!state.activeGroup) return;
  state.serverTab = tab;
  el('serverSecModal').classList.remove('hidden');
  document.querySelectorAll('#serverTabs button').forEach((b) => b.classList.toggle('active', b.dataset.stab === tab));
  const body = el('serverTabBody');
  const g = state.activeGroup;
  if (tab === 'overview') {
    body.innerHTML = `
      <div class="field"><label>Server Name</label><input id="svName" value="${escapeHtml(g.name)}" ${canAdmin() ? '' : 'disabled'}></div>
      <div class="field"><label>Description</label><textarea id="svDesc" rows="2" ${canAdmin() ? '' : 'disabled'}>${escapeHtml(g.description || '')}</textarea></div>
      <div class="field"><label>Welcome Message (shown at top of channels)</label><input id="svWelcome" value="${escapeHtml(g.welcome_msg || '')}" placeholder="Welcome to the squad!" ${canAdmin() ? '' : 'disabled'}></div>
      <div class="field"><label>Server Logo / Icon (up to 10 MB · PNG/JPG/WebP/GIF)</label>
        <div class="srv-icon-prev-row">
          <div class="srv-icon-prev" id="svIconPrev">${g.icon_url ? `<img src="${escapeHtml(g.icon_url)}" alt="">` : escapeHtml((g.name || 'S').slice(0,1).toUpperCase())}</div>
          ${canAdmin() ? `<label class="btn-primary" style="cursor:pointer;margin:0;padding:7px 12px;font-size:12.5px">
            📷 Upload Server Logo
            <input type="file" id="svIconFile" accept="image/png,image/jpeg,image/webp,image/gif" hidden>
          </label>
          <button type="button" class="btn-sec" id="svIconClear">Remove</button>` : ''}
        </div>
        <input id="svIcon" placeholder="Or paste image URL (https://...)" value="${escapeHtml(g.icon_url || '')}" style="margin-top:8px" ${canAdmin() ? '' : 'disabled'}>
      </div>
      <div class="field"><label>Invite Code (Uses: ${g.invite_uses || 0}${g.invite_max_uses ? '/' + g.invite_max_uses : ''})</label>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <input value="${escapeHtml(g.invite_code)}" readonly style="flex:1;min-width:110px">
          ${canAdmin() ? '<input id="svInvMax" type="number" placeholder="Max uses" style="width:92px"><input id="svInvHrs" type="number" placeholder="Hrs expiry" style="width:92px"><button class="btn-sec" id="svResetInv">Reset</button>' : ''}
        </div>
      </div>
      ${canAdmin() ? `<div class="field" style="border-top:1px solid var(--line);padding-top:10px">
        <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="svPublic" ${g.is_public ? 'checked' : ''}> Public Server (show in Discovery)</label>
        <label style="display:flex;gap:8px;align-items:center;margin-top:6px"><input type="checkbox" id="svAmOn" ${g.automod_enabled ? 'checked' : ''}> Enable Auto-Mod (Spam / Word Filter)</label>
        <label style="display:flex;gap:8px;align-items:center;margin-top:4px"><input type="checkbox" id="svAmLinks" ${g.automod_block_links ? 'checked' : ''}> Auto-Mod: Block External Links</label>
        <input id="svAmWords" placeholder="Blocked words (comma separated)" value="${escapeHtml(g.automod_words || '')}" style="margin-top:6px">
      </div>
      <button class="btn-primary" id="svSaveBtn">Save Changes</button>` : ''}
      ${state.myGroupRole === 'owner' ? '<div style="border-top:1px solid var(--line);margin-top:16px;padding-top:12px;display:flex;gap:8px;flex-wrap:wrap"><button class="btn-danger" id="svDeleteBtn">Delete Server Permanently</button></div>' : ''}`;
    if (el('svIconFile')) el('svIconFile').onchange = async () => {
      const f = el('svIconFile').files?.[0];
      if (!f) return;
      if (f.size > 10 * 1024 * 1024) { toast('Logo too large! Max 10 MB.'); return; }
      try {
        let dataUrl = '';
        if (f.type === 'image/gif') {
          if (f.size > 1400000) { toast('GIF logo over 1.3 MB — use a smaller GIF.'); return; }
          dataUrl = await new Promise((res, rej) => { const rd = new FileReader(); rd.onload = () => res(String(rd.result||'')); rd.onerror = () => rej(new Error('Read error')); rd.readAsDataURL(f); });
        } else {
          dataUrl = await new Promise((res, rej) => {
            const url = URL.createObjectURL(f); const img = new Image();
            img.onload = () => {
              URL.revokeObjectURL(url);
              const sc = Math.min(1, 256 / img.width, 256 / img.height);
              const cv = document.createElement('canvas');
              cv.width = Math.max(1, Math.round(img.width * sc));
              cv.height = Math.max(1, Math.round(img.height * sc));
              cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
              let out = cv.toDataURL('image/webp', 0.86);
              if (!out.startsWith('data:image/webp')) out = cv.toDataURL('image/jpeg', 0.86);
              res(out);
            };
            img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('Invalid image')); };
            img.src = url;
          });
        }
        el('svIcon').value = dataUrl;
        if (el('svIconPrev')) el('svIconPrev').innerHTML = `<img src="${dataUrl}" alt="">`;
        toast('Server logo ready! Click Save Changes.');
      } catch (e) { toast(e.message || 'Logo upload failed'); }
    };
    if (el('svIconClear')) el('svIconClear').onclick = () => {
      el('svIcon').value = '';
      if (el('svIconPrev')) el('svIconPrev').textContent = (g.name || 'S').slice(0,1).toUpperCase();
    };
    if (el('svSaveBtn')) el('svSaveBtn').onclick = async () => {
      await req(`/api/groups/${g.id}`, { method: 'PATCH', body: JSON.stringify({ name: el('svName').value, description: el('svDesc').value, welcome_msg: el('svWelcome').value, icon_url: el('svIcon').value, is_public: el('svPublic')?.checked, automod_enabled: el('svAmOn')?.checked, automod_block_links: el('svAmLinks')?.checked, automod_words: el('svAmWords')?.value || '' }) });
      toast('Server updated'); await openGroup(g.id, false);
    };
    if (el('svDeleteBtn')) el('svDeleteBtn').onclick = async () => {
      if (!confirm(`Delete server "${g.name}" permanently?`)) return;
      await req(`/api/groups/${g.id}`, { method: 'DELETE' });
      el('serverSecModal').classList.add('hidden');
      state.activeGroup = null; state.activeView = 'friends';
      await loadGroups(); renderRail(); renderSidebar(); renderMain(); toast('Server deleted');
    };
    if (el('svResetInv')) el('svResetInv').onclick = async () => {
      const r = await req(`/api/groups/${g.id}/invite/reset`, { method: 'POST', body: JSON.stringify({ max_uses: el('svInvMax')?.value || null, expires_hours: el('svInvHrs')?.value || null }) });
      g.invite_code = r.invite_code; toast('Invite reset'); openServerModal('overview');
    };
  } else if (tab === 'members') {
    const bansData = canMod() ? await req(`/api/groups/${g.id}/bans`).catch(() => ({ bans: [] })) : { bans: [] };
    const fmtJoin = (ts) => ts ? new Date(Number(ts)).toLocaleDateString() : '—';
    body.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px">
        <div class="mp-group" style="padding-left:0;margin:0">Members Management (${state.groupMembers.length})</div>
        <input id="memSearchInp" placeholder="Search member..." style="max-width:200px;background:#11131a;border:1px solid var(--line);border-radius:6px;padding:5px 8px;color:#fff">
      </div>
      <div class="mem-table-wrap"><table class="mem-table">
        <thead><tr><th>Member</th><th>Role</th><th>Joined</th><th>Actions</th></tr></thead>
        <tbody id="memTableBody">${state.groupMembers.map((m) => {
          const canAct = canMod() && m.id !== state.user.id && roleRank(m.role) < roleRank(state.myGroupRole);
          return `<tr data-msearch="${escapeHtml((m.display_name + ' ' + m.username).toLowerCase())}">
            <td><b>${escapeHtml(m.display_name)}</b>${serverTagHtml()}<div style="font-size:11px;color:var(--muted)">@${escapeHtml(m.username)}</div></td>
            <td><span class="role-tag">${m.role}</span></td>
            <td style="white-space:nowrap;color:var(--muted)">${fmtJoin(m.joined_at)}</td>
            <td><div style="display:flex;gap:4px;flex-wrap:wrap;align-items:center">
              ${state.myGroupRole === 'owner' && m.id !== state.user.id ? `<select data-setrole="${m.id}" style="background:#11131a;border:1px solid var(--line);border-radius:6px;padding:3px">
                <option value="member" ${m.role==='member'?'selected':''}>member</option>
                <option value="mod" ${m.role==='mod'?'selected':''}>mod</option>
                <option value="admin" ${m.role==='admin'?'selected':''}>admin</option>
              </select>` : ''}
              ${canAdmin() && state.groupRoles.length ? `<select data-addcr="${m.id}" style="background:#11131a;border:1px solid var(--line);border-radius:6px;padding:3px"><option value="">+Role</option>${state.groupRoles.map((r) => `<option value="${r.id}">${escapeHtml(r.name)}</option>`).join('')}</select>` : ''}
              ${canAct ? `<select data-timeout="${m.id}" style="background:#11131a;border:1px solid var(--line);border-radius:6px;padding:3px"><option value="">Timeout</option><option value="10">10m</option><option value="60">1h</option><option value="1440">1d</option><option value="0">Clear</option></select><button class="btn-sec" data-kick="${m.id}">Kick</button><button class="btn-danger" data-ban="${m.id}">Ban</button>` : ''}
              ${state.myGroupRole === 'owner' && m.id !== state.user.id ? `<button class="btn-sec" data-xfer="${m.id}" title="Transfer Ownership">👑</button>` : ''}
            </div></td>
          </tr>`;
        }).join('')}</tbody>
      </table></div>`
      + (canMod() ? `<div class="mp-group" style="padding-left:0;margin-top:12px">Banned (${bansData.bans.length})</div>`
        + (bansData.bans.map((b) => `<div class="row-item"><span>${escapeHtml(b.display_name)} (@${escapeHtml(b.username)})</span><button class="btn-ok" data-unban="${b.id}">Unban</button></div>`).join('') || '<div style="font-size:12px;color:var(--muted)">No banned users.</div>') : '');
    if (el('memSearchInp')) el('memSearchInp').oninput = () => {
      const q = el('memSearchInp').value.trim().toLowerCase();
      body.querySelectorAll('tr[data-msearch]').forEach((tr) => {
        tr.style.display = (!q || tr.dataset.msearch.includes(q)) ? '' : 'none';
      });
    };
    body.querySelectorAll('[data-setrole]').forEach((s) => s.onchange = async () => {
      await req(`/api/groups/${g.id}/members/${s.dataset.setrole}/role`, { method: 'POST', body: JSON.stringify({ role: s.value }) });
      toast('Role updated'); await openGroup(g.id, false); openServerModal('members');
    });
    body.querySelectorAll('[data-addcr]').forEach((s) => s.onchange = async () => {
      if (!s.value) return;
      await req(`/api/groups/${g.id}/members/${s.dataset.addcr}/custom-role`, { method: 'POST', body: JSON.stringify({ role_id: s.value }) });
      toast('Custom role toggled'); await openGroup(g.id, false); openServerModal('members');
    });
    body.querySelectorAll('[data-timeout]').forEach((s) => s.onchange = async () => {
      if (s.value === '') return;
      await req(`/api/groups/${g.id}/members/${s.dataset.timeout}/timeout`, { method: 'POST', body: JSON.stringify({ minutes: Number(s.value) }) });
      toast(Number(s.value) ? `Timed out for ${s.value}m` : 'Timeout cleared'); await openGroup(g.id, false); openServerModal('members');
    });
    body.querySelectorAll('[data-xfer]').forEach((b) => b.onclick = async () => {
      if (!confirm('Transfer server ownership to this member?')) return;
      await req(`/api/groups/${g.id}/transfer`, { method: 'POST', body: JSON.stringify({ user_id: b.dataset.xfer }) });
      toast('Ownership transferred'); await openGroup(g.id, false); openServerModal('members');
    });
    body.querySelectorAll('[data-kick]').forEach((b) => b.onclick = async () => {
      await req(`/api/groups/${g.id}/members/${b.dataset.kick}/kick`, { method: 'POST' });
      toast('Kicked'); await openGroup(g.id, false); openServerModal('members');
    });
    body.querySelectorAll('[data-ban]').forEach((b) => b.onclick = async () => {
      await req(`/api/groups/${g.id}/members/${b.dataset.ban}/ban`, { method: 'POST', body: JSON.stringify({}) });
      toast('Banned'); await openGroup(g.id, false); openServerModal('members');
    });
    body.querySelectorAll('[data-unban]').forEach((b) => b.onclick = async () => {
      await req(`/api/groups/${g.id}/bans/${b.dataset.unban}`, { method: 'DELETE' });
      toast('Unbanned'); openServerModal('members');
    });
  } else if (tab === 'profile') {
    let traits = []; let games = []; let rules = [];
    try { traits = JSON.parse(g.traits_json || '[]'); } catch {}
    try { games = JSON.parse(g.games_json || '[]'); } catch {}
    try { rules = JSON.parse(g.rules_json || '[]'); } catch {}
    let selGrad = g.banner_gradient || SRV_GRADIENTS[0];
    const textChs = state.groupChannels.filter((c) => c.type === 'text');
    body.innerHTML = `
      <div class="srv-banner-preview" id="spPreview" style="background:${escapeHtml(selGrad)}">${escapeHtml(g.name)} ${serverTagHtml()}</div>
      <div class="field"><label>Banner Gradient Preset</label>
        <div class="grad-grid">${SRV_GRADIENTS.map((gr) => `<div class="grad-swatch ${gr === selGrad ? 'active' : ''}" data-grad="${escapeHtml(gr)}" style="background:${gr}"></div>`).join('')}</div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 90px;gap:8px">
        <div class="field"><label>Server Tag (max 4 chars, shown next to names)</label><input id="spTag" maxlength="4" value="${escapeHtml(g.server_tag || '')}" placeholder="KVGX" ${canAdmin() ? '' : 'disabled'}></div>
        <div class="field"><label>Tag Color</label><input id="spTagColor" type="color" value="${escapeHtml(g.server_tag_color || '#5865f2')}" style="height:36px;padding:2px" ${canAdmin() ? '' : 'disabled'}></div>
      </div>
      <div class="field"><label>Server Traits (comma-separated, up to 5)</label><input id="spTraits" value="${escapeHtml(traits.join(', '))}" placeholder="Friendly, Esports, Sinhala, Late Night" ${canAdmin() ? '' : 'disabled'}></div>
      <div class="field"><label>Games Played by Server (comma-separated, up to 8)</label><input id="spGames" value="${escapeHtml(games.join(', '))}" placeholder="Valorant, PUBG, Free Fire, GTA V" ${canAdmin() ? '' : 'disabled'}></div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
        <div class="field"><label>System Messages Channel (auto welcome)</label>
          <select id="spSysCh" ${canAdmin() ? '' : 'disabled'}>
            <option value="">None</option>
            ${textChs.map((c) => `<option value="${c.id}" ${g.system_channel_id === c.id ? 'selected' : ''}>#${escapeHtml(c.name)}</option>`).join('')}
          </select>
        </div>
        <div class="field"><label>Server Access Mode</label>
          <select id="spAccess" ${canAdmin() ? '' : 'disabled'}>
            <option value="invite" ${(g.access_mode || 'invite') === 'invite' ? 'selected' : ''}>Invite Only</option>
            <option value="apply" ${g.access_mode === 'apply' ? 'selected' : ''}>Application</option>
            <option value="discover" ${g.access_mode === 'discover' ? 'selected' : ''}>Discoverable</option>
          </select>
        </div>
      </div>
      <div class="field">
        <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="spRulesOn" ${g.rules_enabled ? 'checked' : ''} ${canAdmin() ? '' : 'disabled'}> Enable Server Rules Screening</label>
        <textarea id="spRules" rows="3" placeholder="One rule per line..." style="margin-top:6px" ${canAdmin() ? '' : 'disabled'}>${escapeHtml(rules.join('\n'))}</textarea>
      </div>
      ${canAdmin() ? '<button class="btn-primary" id="spSaveBtn">Save Server Profile</button>' : ''}`;
    body.querySelectorAll('[data-grad]').forEach((sw) => sw.onclick = () => {
      if (!canAdmin()) return;
      selGrad = sw.dataset.grad;
      el('spPreview').style.background = selGrad;
      body.querySelectorAll('.grad-swatch').forEach((x) => x.classList.toggle('active', x === sw));
    });
    if (el('spSaveBtn')) el('spSaveBtn').onclick = async () => {
      const tArr = el('spTraits').value.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 5);
      const gArr = el('spGames').value.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 8);
      const rArr = el('spRules').value.split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 12);
      await req(`/api/groups/${g.id}`, { method: 'PATCH', body: JSON.stringify({
        banner_gradient: selGrad,
        server_tag: el('spTag').value.trim().toUpperCase(),
        server_tag_color: el('spTagColor').value,
        traits_json: tArr,
        games_json: gArr,
        system_channel_id: el('spSysCh').value,
        access_mode: el('spAccess').value,
        rules_enabled: el('spRulesOn').checked,
        rules_json: rArr,
      })});
      toast('Server profile saved!');
      await openGroup(g.id, false);
      openServerModal('profile');
    };
  } else if (tab === 'invites') {
    const invData = canMod() ? await req(`/api/groups/${g.id}/invites`).catch(() => ({ invites: [] })) : { invites: [] };
    body.innerHTML = `
      <div class="row-item" style="background:#11131a;border:1px solid var(--line);border-radius:8px;padding:10px;margin-bottom:10px">
        <div>
          <b>Pause Invites</b>
          <div style="font-size:11px;color:var(--muted)">Temporarily block anyone from joining with invite links</div>
        </div>
        ${canAdmin() ? `<button class="${g.invites_paused ? 'btn-ok' : 'btn-danger'}" id="btnTogglePauseInv">${g.invites_paused ? 'Resume Invites' : 'Pause Invites'}</button>` : `<span class="safety-badge ${g.invites_paused ? 'warn' : 'on'}">${g.invites_paused ? 'PAUSED' : 'ACTIVE'}</span>`}
      </div>
      <div class="row-item"><div>Primary Invite Code: <b style="color:#fff">${escapeHtml(g.invite_code)}</b></div><button class="btn-sec" id="btnCopyMainInv">Copy</button></div>
      ${canMod() ? `<div class="row-item" style="gap:6px;flex-wrap:wrap;margin-top:8px">
        <input id="niMax" type="number" placeholder="Max uses (opt)" style="width:130px;background:#11131a;border:1px solid var(--line);border-radius:6px;padding:6px">
        <input id="niHrs" type="number" placeholder="Expiry hrs (opt)" style="width:130px;background:#11131a;border:1px solid var(--line);border-radius:6px;padding:6px">
        <button class="btn-primary" id="btnCreateInv">+ Create Invite</button>
      </div>` : ''}
      <div class="mp-group" style="padding-left:0;margin-top:10px">Active Multi-Invites (${invData.invites.length})</div>
      ${invData.invites.map((iv) => `<div class="row-item">
        <div><b>${escapeHtml(iv.code)}</b> <span style="font-size:11px;color:var(--muted)">uses: ${iv.uses}${iv.max_uses ? '/' + iv.max_uses : ''} · by ${escapeHtml(iv.creator_name || 'staff')}</span></div>
        <div style="display:flex;gap:5px">
          <button class="btn-sec" data-copyinv="${escapeHtml(iv.code)}">Copy</button>
          <button class="btn-danger" data-delinv="${escapeHtml(iv.code)}">Revoke</button>
        </div>
      </div>`).join('') || '<div style="font-size:12px;color:var(--muted)">No extra invite links created yet.</div>'}`;
    if (el('btnCopyMainInv')) el('btnCopyMainInv').onclick = () => { navigator.clipboard?.writeText(g.invite_code); toast('Invite copied!'); };
    if (el('btnTogglePauseInv')) el('btnTogglePauseInv').onclick = async () => {
      await req(`/api/groups/${g.id}`, { method: 'PATCH', body: JSON.stringify({ invites_paused: !g.invites_paused }) });
      g.invites_paused = g.invites_paused ? 0 : 1;
      toast(g.invites_paused ? 'Invites paused' : 'Invites resumed');
      openServerModal('invites');
    };
    if (el('btnCreateInv')) el('btnCreateInv').onclick = async () => {
      await req(`/api/groups/${g.id}/invites`, { method: 'POST', body: JSON.stringify({ max_uses: el('niMax').value || null, expires_hours: el('niHrs').value || null }) });
      toast('New invite created!'); openServerModal('invites');
    };
    body.querySelectorAll('[data-copyinv]').forEach((b) => b.onclick = () => { navigator.clipboard?.writeText(b.dataset.copyinv); toast('Copied!'); });
    body.querySelectorAll('[data-delinv]').forEach((b) => b.onclick = async () => {
      await req(`/api/invites/${encodeURIComponent(b.dataset.delinv)}`, { method: 'DELETE' });
      toast('Invite revoked'); openServerModal('invites');
    });
  } else if (tab === 'safety') {
    body.innerHTML = `<div style="font-size:12.5px;color:var(--muted);margin-bottom:6px">Quick overview of your server's raid protection, moderation, and screening controls.</div>
      <div class="safety-grid">
        <div class="safety-card">
          <div class="safety-card-head"><span>🤖 Auto-Mod</span><span class="safety-badge ${g.automod_enabled ? 'on' : 'off'}">${g.automod_enabled ? 'ACTIVE' : 'OFF'}</span></div>
          <div style="font-size:12px;color:var(--muted);margin-bottom:8px">Automatically blocks spam and banned words in chat.</div>
          <button class="btn-sec" data-go="overview">Configure</button>
        </div>
        <div class="safety-card">
          <div class="safety-card-head"><span>🔗 Link Blocking</span><span class="safety-badge ${g.automod_block_links ? 'on' : 'off'}">${g.automod_block_links ? 'ACTIVE' : 'OFF'}</span></div>
          <div style="font-size:12px;color:var(--muted);margin-bottom:8px">Blocks external phishing or scam links from members.</div>
          <button class="btn-sec" data-go="overview">Configure</button>
        </div>
        <div class="safety-card">
          <div class="safety-card-head"><span>🛡 Invite Protection</span><span class="safety-badge ${g.invites_paused ? 'warn' : 'on'}">${g.invites_paused ? 'PAUSED' : 'OPEN'}</span></div>
          <div style="font-size:12px;color:var(--muted);margin-bottom:8px">Pause invites during raids to stop new accounts joining.</div>
          <button class="btn-sec" data-go="invites">Manage</button>
        </div>
        <div class="safety-card">
          <div class="safety-card-head"><span>📜 Rules Screening</span><span class="safety-badge ${g.rules_enabled ? 'on' : 'off'}">${g.rules_enabled ? 'ACTIVE' : 'OFF'}</span></div>
          <div style="font-size:12px;color:var(--muted);margin-bottom:8px">Display server rules for members joining your community.</div>
          <button class="btn-sec" data-go="profile">Edit Rules</button>
        </div>
      </div>`;
    body.querySelectorAll('[data-go]').forEach((b) => b.onclick = () => openServerModal(b.dataset.go));
  } else if (tab === 'templates') {
    const tData = canAdmin() ? await req(`/api/groups/${g.id}/templates`).catch(() => ({ templates: [] })) : { templates: [] };
    body.innerHTML = `<div style="font-size:12.5px;color:var(--muted);margin-bottom:10px">Clone this server's channels, roles, banner gradient, traits, games & rules into a shareable code (without messages or members).</div>
      ${canAdmin() ? `<div class="row-item" style="gap:6px;flex-wrap:wrap">
        <input id="tplTitle" placeholder="Template title (e.g. Gaming Hub)" value="${escapeHtml(g.name)} Template" style="flex:1;min-width:160px;background:#11131a;border:1px solid var(--line);border-radius:6px;padding:6px">
        <button class="btn-primary" id="btnGenTpl">Generate Template</button>
      </div>` : ''}
      <div class="mp-group" style="padding-left:0;margin-top:10px">Your Server Templates (${tData.templates.length})</div>
      ${tData.templates.map((t) => `<div class="row-item">
        <div><b>${escapeHtml(t.title)}</b> <span style="font-size:11px;color:#93c5fd;margin-left:6px">${escapeHtml(t.code)}</span></div>
        <button class="btn-sec" data-copytpl="${escapeHtml(t.code)}">Copy Code</button>
      </div>`).join('') || '<div style="font-size:12px;color:var(--muted)">No templates generated yet.</div>'}
      <div style="border-top:1px solid var(--line);margin-top:14px;padding-top:12px">
        <div class="mp-group" style="padding-left:0">Create New Server From Template Code</div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <input id="useTplCode" placeholder="TPL-XXXXXX" style="flex:1;min-width:130px;background:#11131a;border:1px solid var(--line);border-radius:6px;padding:6px">
          <input id="useTplName" placeholder="New Server Name" style="flex:1;min-width:140px;background:#11131a;border:1px solid var(--line);border-radius:6px;padding:6px">
          <button class="btn-ok" id="btnUseTpl">Clone Server</button>
        </div>
      </div>`;
    if (el('btnGenTpl')) el('btnGenTpl').onclick = async () => {
      const r = await req(`/api/groups/${g.id}/templates`, { method: 'POST', body: JSON.stringify({ title: el('tplTitle').value.trim() }) });
      toast(`Template created: ${r.code}`); openServerModal('templates');
    };
    body.querySelectorAll('[data-copytpl]').forEach((b) => b.onclick = () => { navigator.clipboard?.writeText(b.dataset.copytpl); toast('Template code copied!'); });
    if (el('btnUseTpl')) el('btnUseTpl').onclick = async () => {
      const code = el('useTplCode').value.trim(); if (!code) return toast('Enter a template code');
      const r = await req(`/api/templates/${encodeURIComponent(code)}/create-server`, { method: 'POST', body: JSON.stringify({ name: el('useTplName').value.trim() }) });
      toast('Cloned new server!');
      el('serverSecModal').classList.add('hidden');
      await loadGroups();
      if (r.group?.id) await openGroup(r.group.id, true);
    };
  } else if (tab === 'roles') {
    body.innerHTML = (canAdmin() ? `<div class="row-item" style="gap:6px">
      <input id="newRoleName" placeholder="Role name (e.g. VIP)" style="flex:1;background:#11131a;border:1px solid var(--line);border-radius:6px;padding:7px">
      <input id="newRoleColor" type="color" value="#38bdf8" style="width:42px;height:34px;border:none;background:none">
      <button class="btn-primary" id="btnAddRole">Create</button>
    </div>
    <div style="display:flex;gap:12px;font-size:11.5px;color:var(--muted);margin-bottom:12px;flex-wrap:wrap">
      <label><input type="checkbox" id="rpCh"> Manage Channels</label>
      <label><input type="checkbox" id="rpKB"> Kick/Ban</label>
      <label><input type="checkbox" id="rpDel"> Delete Msgs</label>
      <label><input type="checkbox" id="rpPin"> Pin Msgs</label>
    </div>` : '')
      + (state.groupRoles.map((r) => `<div class="row-item">
          <span class="role-tag" style="background:${escapeHtml(r.color)}33;color:${escapeHtml(r.color)};border:1px solid ${escapeHtml(r.color)}66">${escapeHtml(r.name)}</span>
          ${canAdmin() ? `<button class="btn-danger" data-delrole="${r.id}">Delete</button>` : ''}
        </div>`).join('') || '<div style="font-size:12px;color:var(--muted)">No custom roles yet.</div>');
    if (el('btnAddRole')) el('btnAddRole').onclick = async () => {
      const name = el('newRoleName').value.trim(); if (!name) return;
      await req(`/api/groups/${g.id}/roles`, { method: 'POST', body: JSON.stringify({
        name, color: el('newRoleColor').value,
        can_manage_channels: el('rpCh').checked, can_kick_ban: el('rpKB').checked,
        can_delete_msgs: el('rpDel').checked, can_pin: el('rpPin').checked,
      })});
      toast('Role created'); await openGroup(g.id, false); openServerModal('roles');
    };
    body.querySelectorAll('[data-delrole]').forEach((b) => b.onclick = async () => {
      await req(`/api/groups/${g.id}/roles/${b.dataset.delrole}`, { method: 'DELETE' });
      toast('Role deleted'); await openGroup(g.id, false); openServerModal('roles');
    });
  } else if (tab === 'channels') {
    body.innerHTML = state.groupChannels.map((c) => `<div class="row-item">
      <div style="flex:1;min-width:160px">
        <b>${c.type === 'voice' ? '🔊' : (c.is_locked ? '🔒' : '#')} ${escapeHtml(c.name)}</b>
        <div style="font-size:11px;color:var(--muted)">${escapeHtml(c.category || '')} · slowmode ${c.slowmode_sec || 0}s</div>
      </div>
      ${canAdmin() ? `<div style="display:flex;gap:5px;flex-wrap:wrap">
        <button class="btn-sec" data-lockch="${c.id}" data-locked="${c.is_locked ? 1 : 0}">${c.is_locked ? 'Unlock' : 'Lock'}</button>
        <button class="btn-sec" data-slowch="${c.id}" data-slow="${c.slowmode_sec || 0}">Slowmode</button>
        <button class="btn-danger" data-delch="${c.id}">Delete</button>
      </div>` : ''}
    </div>`).join('');
    body.querySelectorAll('[data-lockch]').forEach((b) => b.onclick = async () => {
      await req(`/api/channels/${b.dataset.lockch}`, { method: 'PATCH', body: JSON.stringify({ is_locked: b.dataset.locked !== '1' }) });
      await openGroup(g.id, false); openServerModal('channels');
    });
    body.querySelectorAll('[data-slowch]').forEach((b) => b.onclick = async () => {
      const next = Number(b.dataset.slow) === 0 ? 5 : Number(b.dataset.slow) === 5 ? 15 : Number(b.dataset.slow) === 15 ? 30 : 0;
      await req(`/api/channels/${b.dataset.slowch}`, { method: 'PATCH', body: JSON.stringify({ slowmode_sec: next }) });
      toast(`Slowmode set to ${next}s`); await openGroup(g.id, false); openServerModal('channels');
    });
    body.querySelectorAll('[data-delch]').forEach((b) => b.onclick = async () => {
      await req(`/api/channels/${b.dataset.delch}`, { method: 'DELETE' });
      toast('Channel deleted'); await openGroup(g.id, true); openServerModal('channels');
    });
  } else if (tab === 'events') {
    const evData = await req(`/api/groups/${g.id}/events`).catch(() => ({ events: [] }));
    body.innerHTML = `<div class="field"><label>Schedule Gaming Event / Tournament</label>
      <div style="display:flex;gap:6px;flex-wrap:wrap">
        <input id="evTitle" placeholder="e.g. Valorant Scrim" style="flex:1;min-width:140px">
        <input id="evDate" type="datetime-local" style="min-width:170px">
        <button class="btn-primary" id="evCreateBtn">Create</button>
      </div>
    </div>` + (evData.events || []).map((ev) => `<div class="row-item">
      <div><b>📅 ${escapeHtml(ev.title)}</b><div style="font-size:11px;color:var(--muted)">${new Date(ev.start_at).toLocaleString()} · ${ev.going_count} going</div></div>
      <div style="display:flex;gap:5px">
        <button class="${ev.me_going ? 'btn-ok' : 'btn-sec'}" data-evrsvp="${ev.id}">${ev.me_going ? 'Going ✓' : 'Join'}</button>
        ${canMod() || ev.creator_id === state.user.id ? `<button class="btn-danger" data-evdel="${ev.id}">✕</button>` : ''}
      </div>
    </div>`).join('') || '<div style="color:var(--muted);font-size:12.5px">No scheduled events yet.</div>';
    if (el('evCreateBtn')) el('evCreateBtn').onclick = async () => {
      const title = el('evTitle').value.trim(); if (!title) return;
      const startAt = el('evDate').value ? new Date(el('evDate').value).getTime() : Date.now() + 3600000;
      await req(`/api/groups/${g.id}/events`, { method: 'POST', body: JSON.stringify({ title, start_at: startAt }) });
      toast('Event created!'); openServerModal('events');
    };
    body.querySelectorAll('[data-evrsvp]').forEach((b) => b.onclick = async () => {
      await req(`/api/events/${b.dataset.evrsvp}/rsvp`, { method: 'POST' });
      openServerModal('events');
    });
    body.querySelectorAll('[data-evdel]').forEach((b) => b.onclick = async () => {
      await req(`/api/events/${b.dataset.evdel}`, { method: 'DELETE' });
      openServerModal('events');
    });
  } else if (tab === 'leaderboard') {
    const lb = await req(`/api/groups/${g.id}/leaderboard`).catch(() => ({ leaderboard: [] }));
    body.innerHTML = (lb.leaderboard || []).map((r, i) => `<div class="row-item">
      <span><b>#${i + 1} ${escapeHtml(r.display_name)}</b> <span class="role-tag">Lv.${r.level}</span></span>
      <span style="color:#57f287;font-weight:700">${r.xp} XP</span>
    </div>`).join('') || '<div style="color:var(--muted);font-size:12.5px">Chat in channels to earn XP!</div>';
  } else if (tab === 'webhooks') {
    if (!canAdmin()) { body.innerHTML = '<div style="color:var(--muted)">Admins only.</div>'; return; }
    const wd = await req(`/api/groups/${g.id}/webhooks`).catch(() => ({ webhooks: [] }));
    const textChs = state.groupChannels.filter((c) => c.type === 'text');
    body.innerHTML = `<div class="field"><label>Create Incoming Webhook (Live Alerts)</label>
      <div style="display:flex;gap:6px;flex-wrap:wrap">
        <input id="whName" placeholder="e.g. YouTube Alerts" style="flex:1;min-width:130px">
        <select id="whCh">${textChs.map((c) => `<option value="${c.id}">#${escapeHtml(c.name)}</option>`).join('')}</select>
        <button class="btn-primary" id="whCreateBtn">Create</button>
      </div>
    </div>` + (wd.webhooks || []).map((w) => {
      const fullUrl = `${state.apiUrl}/api/webhooks/${w.id}/${w.secret_token}`;
      return `<div class="row-item" style="flex-direction:column;align-items:stretch">
        <div style="display:flex;justify-content:space-between;align-items:center"><b>🤖 ${escapeHtml(w.name)}</b><button class="btn-danger" data-whdel="${w.id}">Delete</button></div>
        <div style="display:flex;gap:6px"><input value="${escapeHtml(fullUrl)}" readonly style="flex:1;font-size:11px"><button class="btn-sec" data-whcopy="${escapeHtml(fullUrl)}">Copy URL</button></div>
      </div>`;
    }).join('');
    if (el('whCreateBtn')) el('whCreateBtn').onclick = async () => {
      await req(`/api/groups/${g.id}/webhooks`, { method: 'POST', body: JSON.stringify({ name: el('whName').value.trim() || 'Live Alert', channel_id: el('whCh').value }) });
      toast('Webhook created!'); openServerModal('webhooks');
    };
    body.querySelectorAll('[data-whcopy]').forEach((b) => b.onclick = () => { navigator.clipboard?.writeText(b.dataset.whcopy); toast('Copied Webhook URL!'); });
    body.querySelectorAll('[data-whdel]').forEach((b) => b.onclick = async () => {
      await req(`/api/webhooks/${b.dataset.whdel}`, { method: 'DELETE' }); openServerModal('webhooks');
    });
  } else if (tab === 'audit') {
    if (!canMod()) { body.innerHTML = '<div style="color:var(--muted)">Moderators only.</div>'; return; }
    const data = await req(`/api/groups/${g.id}/audit-logs`).catch(() => ({ logs: [] }));
    body.innerHTML = (data.logs || []).map((l) => `<div class="row-item">
      <span><b>${escapeHtml(l.display_name)}</b> — <code>${escapeHtml(l.action)}</code> ${escapeHtml(l.detail || '')}</span>
      <span style="font-size:10.5px;color:var(--muted)">${formatTime(l.created_at)}</span>
    </div>`).join('') || '<div style="color:var(--muted);font-size:12.5px">No audit logs yet.</div>';
  }
}

// --- EVENTS ---
function wireEvents() {
  // Electron Window Controls
  if (isElectron) {
    el('winMin').onclick = () => api.minimize();
    el('winMax').onclick = () => api.maximize();
    el('winClose').onclick = () => api.close();
  } else if (el('titlebar')) {
    el('titlebar').classList.add('hidden');
  }
  el('btnMobileMenu').onclick = () => document.body.classList.toggle('nav-open');
  el('btnToggleMembers').onclick = () => {
    state.memberPanelOpen = !state.memberPanelOpen;
    if (window.innerWidth <= 820) el('memberPanel').classList.toggle('open');
    else renderMain();
  };

  // Auth Tabs
  el('tabLogin').onclick = () => { state.authMode = 'login'; updateAuthMode(); };
  el('tabRegister').onclick = () => { state.authMode = 'register'; updateAuthMode(); };
  function updateAuthMode() {
    el('tabLogin').classList.toggle('active', state.authMode === 'login');
    el('tabRegister').classList.toggle('active', state.authMode === 'register');
    el('regFields').classList.toggle('hidden', state.authMode === 'login');
    el('authSubmit').textContent = state.authMode === 'login' ? 'Sign In' : 'Create Account';
    el('authErr').textContent = '';
  }
  el('saveApiBtn').onclick = async () => {
    state.apiUrl = el('apiUrlInput').value.trim().replace(/\/+$/, '');
    await saveLocal({ apiUrl: state.apiUrl });
    toast('API URL saved');
  };
  el('authForm').onsubmit = async (e) => {
    e.preventDefault();
    el('authErr').textContent = '';
    try {
      const payload = {
        email: el('authEmail').value.trim(),
        password: el('authPassword').value,
      };
      let endpoint = '/api/auth/login';
      if (state.authMode === 'register') {
        endpoint = '/api/auth/register';
        payload.display_name = el('authDisplay').value.trim();
        payload.username = el('authUsername').value.trim();
      }
      const data = await req(endpoint, { method: 'POST', body: JSON.stringify(payload) });
      if (data.otp_required) {
        state.pendingOtpId = data.otp_id;
        el('otpCodeInput').value = '';
        el('otpError').textContent = '';
        el('otpModal').classList.remove('hidden');
        return;
      }
      state.token = data.token; state.user = data.user;
      await saveLocal({ token: data.token });
      enterApp();
    } catch (er) { el('authErr').textContent = er.message; }
  };
  // Native Electron Google Sign-In
  const gBtn = el('btnGoogleLogin');
  if (gBtn) {
    if (!isElectron) gBtn.classList.add('hidden');
    gBtn.onclick = async () => {
      el('authErr').textContent = '';
      const res = await api.googleLogin();
      if (!res?.ok) { el('authErr').textContent = res?.error || 'Google sign-in failed'; return; }
      try {
        const data = await req('/api/auth/google', { method: 'POST', body: JSON.stringify({ id_token: res.id_token }) });
        if (data.otp_required) {
          state.pendingOtpId = data.otp_id;
          el('otpCodeInput').value = '';
          el('otpError').textContent = '';
          el('otpModal').classList.remove('hidden');
          return;
        }
        state.token = data.token; state.user = data.user;
        await saveLocal({ token: data.token });
        enterApp();
      } catch (er) { el('authErr').textContent = er.message; }
    };
  }
  // OTP Modal
  el('otpForm').onsubmit = async (e) => {
    e.preventDefault();
    try {
      const data = await req('/api/auth/verify-otp', { method: 'POST', body: JSON.stringify({ otp_id: state.pendingOtpId, code: el('otpCodeInput').value.trim() }) });
      el('otpModal').classList.add('hidden');
      state.token = data.token; state.user = data.user;
      await saveLocal({ token: data.token });
      enterApp();
    } catch (er) { el('otpError').textContent = er.message; }
  };
  el('btnResendOtp').onclick = async () => {
    try {
      const d = await req('/api/auth/resend-otp', { method: 'POST', body: JSON.stringify({ otp_id: state.pendingOtpId }) });
      state.pendingOtpId = d.otp_id; toast('New 6-digit code sent!');
    } catch (er) { el('otpError').textContent = er.message; }
  };

  // Friends Tabs
  document.querySelectorAll('.ftab').forEach((b) => b.onclick = () => {
    state.friendsTab = b.dataset.ftab;
    document.querySelectorAll('.ftab').forEach((x) => x.classList.toggle('active', x === b));
    renderFriends();
  });
  el('addFriendForm').onsubmit = async (e) => {
    e.preventDefault();
    try {
      await req('/api/friends/request', { method: 'POST', body: JSON.stringify({ query: el('addFriendInput').value.trim() }) });
      el('addFriendInput').value = ''; toast('Friend request sent!'); await loadFriends(); renderFriends();
    } catch (er) { toast(er.message); }
  };

  // Composer Send + Image Attachment + Typing
  el('attachInput').onchange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 360000) { toast('Image too large (max ~350KB)'); return; }
    const reader = new FileReader();
    reader.onload = () => {
      state.pendingAttachment = { url: reader.result, type: 'image', name: file.name };
      renderComposerState();
    };
    reader.readAsDataURL(file);
  };
  el('btnAttach').onclick = () => el('attachInput').click();
  el('msgInput').oninput = () => {
    const now = Date.now();
    if (now - state.lastTypingSent < 2500) return;
    state.lastTypingSent = now;
    if (state.activeView === 'dm' && state.activeDmUser) {
      wsSend({ type: 'typing', targetUserId: state.activeDmUser.id, scopeId: dmScopeId(state.user.id, state.activeDmUser.id) });
    } else if (state.activeView === 'channel' && state.activeChannel) {
      wsSend({ type: 'typing', targetUserIds: state.groupMembers.map((m) => m.id), scopeId: state.activeChannel.id });
    }
  };
  el('composerForm').onsubmit = async (e) => {
    e.preventDefault();
    const text = el('msgInput').value.trim();
    if (!text && !state.pendingAttachment) return;
    try {
      if (state.editingMsgId) {
        await req(`/api/messages/${state.editingMsgId}`, { method: 'PATCH', body: JSON.stringify({ content: text }) });
        state.editingMsgId = null; el('msgInput').value = ''; renderComposerState(); return;
      }
      const payload = { content: text };
      if (state.replyTo) payload.reply_to_id = state.replyTo.id;
      if (state.pendingAttachment) {
        payload.attachment_url = state.pendingAttachment.url;
        payload.attachment_type = state.pendingAttachment.type;
        payload.attachment_name = state.pendingAttachment.name;
      }
      const url = state.activeView === 'channel' ? `/api/channels/${state.activeChannel.id}/messages` : state.activeView === 'dm_group' ? `/api/dm-groups/${state.activeDmGroup.id}/messages` : `/api/dms/${state.activeDmUser.id}/messages`;
      await req(url, { method: 'POST', body: JSON.stringify(payload) });
      el('msgInput').value = ''; state.replyTo = null; state.pendingAttachment = null;
      renderComposerState(); scrollMessagesBottom();
    } catch (er) { toast(er.message); }
  };

  // Top Bar Tools
  el('btnCallDm').onclick = () => { if (state.activeDmUser) startDmCall(state.activeDmUser); };
  el('btnPins').onclick = async () => {
    const scopeType = state.activeView === 'channel' ? 'channel' : 'dm';
    const scopeId = state.activeView === 'channel' ? state.activeChannel.id : dmScopeId(state.user.id, state.activeDmUser.id);
    const data = await req(`/api/pins?scope_type=${scopeType}&scope_id=${encodeURIComponent(scopeId)}`);
    el('listModalTitle').textContent = '📌 Pinned Messages';
    el('listModalBody').innerHTML = (data.messages || []).map((m) => `<div class="row-item" style="flex-direction:column;align-items:flex-start">
      <div style="font-size:11.5px"><b>${escapeHtml(m.sender.display_name)}</b> · ${formatTime(m.created_at)}</div>
      <div style="font-size:13px">${formatContent(m.content || '(attachment)')}</div>
    </div>`).join('') || '<div style="color:var(--muted);font-size:13px">No pinned messages.</div>';
    el('listModal').classList.remove('hidden');
  };
  el('btnSearch').onclick = () => {
    el('searchInput').value = '';
    el('searchResults').innerHTML = '';
    el('searchModal').classList.remove('hidden');
    el('searchInput').focus();
  };
  el('searchForm').onsubmit = async (e) => {
    e.preventDefault();
    const q = el('searchInput').value.trim(); if (!q) return;
    const scopeType = state.activeView === 'channel' ? 'channel' : 'dm';
    const scopeId = state.activeView === 'channel' ? state.activeChannel.id : dmScopeId(state.user.id, state.activeDmUser.id);
    const data = await req(`/api/messages/search?scope_type=${scopeType}&scope_id=${encodeURIComponent(scopeId)}&q=${encodeURIComponent(q)}`);
    el('searchResults').innerHTML = (data.messages || []).map((m) => `<div class="row-item" style="flex-direction:column;align-items:flex-start">
      <div style="font-size:11.5px"><b>${escapeHtml(m.sender.display_name)}</b> · ${formatTime(m.created_at)}</div>
      <div style="font-size:13px">${formatContent(m.content)}</div>
    </div>`).join('') || '<div style="color:var(--muted);font-size:13px">No matching messages.</div>';
  };

  // Voice Bar Buttons
  el('vbMute').onclick = () => {
    state.muted = !state.muted;
    if (state.localStream) state.localStream.getAudioTracks().forEach((t) => t.enabled = !state.muted);
    updateVoiceBtns();
  };
  el('vbDeaf').onclick = () => {
    state.deafened = !state.deafened;
    document.querySelectorAll('audio').forEach((a) => a.muted = state.deafened);
    updateVoiceBtns();
  };
  el('vbScreen').onclick = toggleScreenShare;
  el('vbCam').onclick = toggleCamera;
  el('vbLeave').onclick = leaveVoice;

  // Incoming Call
  el('btnAcceptCall').onclick = async () => {
    el('incomingCallModal').classList.add('hidden');
    if (state.pendingCall) await joinVoice(state.pendingCall.roomId, state.pendingCall.fromUser.display_name);
  };
  el('btnDeclineCall').onclick = () => {
    el('incomingCallModal').classList.add('hidden');
    if (state.pendingCall) wsSend({ type: 'call:decline', targetUserId: state.pendingCall.fromUser.id, roomId: state.pendingCall.roomId });
  };

  // Push-to-Talk (Space when not typing in an input)
  window.addEventListener('keydown', (e) => {
    if (!state.pttEnabled || !state.voiceRoomId || e.repeat) return;
    if (['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
    if (e.code === state.pttKey && state.localStream) {
      state.muted = false;
      state.localStream.getAudioTracks().forEach((t) => t.enabled = true);
      updateVoiceBtns();
    }
  });
  window.addEventListener('keyup', (e) => {
    if (!state.pttEnabled || !state.voiceRoomId) return;
    if (e.code === state.pttKey && state.localStream) {
      state.muted = true;
      state.localStream.getAudioTracks().forEach((t) => t.enabled = false);
      updateVoiceBtns();
    }
  });

  // Group Create / Join
  el('createGroupForm').onsubmit = async (e) => {
    e.preventDefault();
    try {
      const d = await req('/api/groups', { method: 'POST', body: JSON.stringify({ name: el('newGroupName').value.trim() }) });
      el('groupModal').classList.add('hidden'); el('newGroupName').value = '';
      await loadGroups(); openGroup(d.group.id, true);
    } catch (er) { toast(er.message); }
  };
  el('joinGroupForm').onsubmit = async (e) => {
    e.preventDefault();
    try {
      const d = await req('/api/groups/join', { method: 'POST', body: JSON.stringify({ invite_code: el('joinInviteCode').value.trim() }) });
      el('groupModal').classList.add('hidden'); el('joinInviteCode').value = '';
      await loadGroups(); openGroup(d.group.id, true);
    } catch (er) { toast(er.message); }
  };
  el('createChannelForm').onsubmit = async (e) => {
    e.preventDefault();
    if (!state.activeGroup) return;
    try {
      await req(`/api/groups/${state.activeGroup.id}/channels`, { method: 'POST', body: JSON.stringify({
        name: el('chNameInput').value.trim(),
        type: el('chTypeInput').value,
        category: el('chCatInput').value.trim(),
        topic: el('chTopicInput').value.trim(),
        slowmode_sec: Number(el('chSlowInput').value || 0),
        is_locked: el('chLockInput').checked,
      })});
      el('channelModal').classList.add('hidden'); el('chNameInput').value = '';
      await openGroup(state.activeGroup.id, false);
    } catch (er) { toast(er.message); }
  };

  // Server Modal Tabs
  document.querySelectorAll('#serverTabs button').forEach((b) => b.onclick = () => openServerModal(b.dataset.stab));

  // User Settings Modal
  el('btnSettings').onclick = () => {
    el('setDisplay').value = state.user.display_name || '';
    el('setBio').value = state.user.bio || '';
    el('setCustomStatus').value = state.user.custom_status || '';
    el('setBannerColor').value = state.user.banner_color || '#5865f2';
    el('setPresence').value = state.user.presence_mode || 'online';
    el('set2faToggle').checked = Boolean(state.user.two_factor_enabled);
    pendingAvatarUrl = undefined; pendingBannerUrl = undefined;
    el('setPttToggle').checked = state.pttEnabled;
    updateDcProfilePreview();
    switchDcSettingsPane('profile');
    el('settingsModal').classList.remove('hidden');
  };
  function switchDcSettingsPane(pane) {
    document.querySelectorAll('#dcSetNav [data-dcpane]').forEach((b) => b.classList.toggle('active', b.dataset.dcpane === pane));
    document.querySelectorAll('#settingsModal [data-dcpanel]').forEach((p) => p.classList.toggle('active', p.dataset.dcpanel === pane));
  }
  function updateDcProfilePreview() {
    if (!state.user) return;
    const disp = el('setDisplay')?.value || state.user.display_name || state.user.username || 'User';
    const bio = el('setBio')?.value || '';
    const cst = el('setCustomStatus')?.value || '';
    const col = el('setBannerColor')?.value || state.user.banner_color || '#5865f2';
    const pres = el('setPresence')?.value || state.user.presence_mode || 'online';
    const uname = '@' + (state.user.username || 'user');
    const code = state.user.friend_code || '';
    const effAv = pendingAvatarUrl !== undefined ? pendingAvatarUrl : (state.user.avatar_url || '');
    const effBan = pendingBannerUrl !== undefined ? pendingBannerUrl : (state.user.banner_url || '');
    applyBannerVisual(el('dcPrevBanner'), state.user, effBan, col);
    applyBannerVisual(el('dcAcctBanner'), state.user, effBan, col);
    const fxEl = el('dcPrevFx');
    if (fxEl) fxEl.className = 'fx-layer ' + (FX_CSS[state.user.profile_effect] || '');
    const fullFxEl = el('dcCardFullFx');
    if (fullFxEl) {
      const fxId = state.user.profile_effect || '';
      const isFull = ['fx_petals','fx_rain','fx_meteors','fx_sparks','fx_confetti'].includes(fxId);
      fullFxEl.className = 'dc-card-fx ' + (isFull ? (FX_CSS[fxId] || '') : '');
    }
    if (el('dcAcctBanner')) el('dcAcctBanner').style.background = col;
    if (el('dcPrevName')) el('dcPrevName').textContent = disp;
    if (typeof applyLocalProfileStyle === 'function') applyLocalProfileStyle();
    if (el('dcAcctName')) el('dcAcctName').textContent = disp;
    if (el('dcPrevUser')) el('dcPrevUser').textContent = uname;
    if (el('dcAcctSub')) el('dcAcctSub').textContent = uname;
    if (el('dcAcctUser')) el('dcAcctUser').textContent = state.user.username || '—';
    if (el('dcPrevCode')) el('dcPrevCode').textContent = code || 'KVX';
    if (el('dcAcctCode')) el('dcAcctCode').textContent = code || '—';
    if (el('dcPrevBio')) el('dcPrevBio').textContent = bio || 'No bio yet.';
    const sb = el('dcPrevStatus');
    if (sb) {
      if (cst.trim()) { sb.textContent = cst.trim(); sb.classList.remove('hidden'); }
      else sb.classList.add('hidden');
    }
    const dot = el('dcPrevDot');
    if (dot) dot.className = 'dc-status-dot ' + pres;
    const avHtmlInner = effAv
      ? `<img src="${escapeHtml(effAv)}" alt="">`
      : escapeHtml(disp.slice(0, 1).toUpperCase());
    const decoCls = DECO_CSS[state.user.avatar_decoration] || '';
    if (el('dcPrevAv')) {
      el('dcPrevAv').className = 'dc-card-av ' + decoCls;
      el('dcPrevAv').innerHTML = `${avHtmlInner}${decoSvgHtml(state.user.avatar_decoration)}<span class="dc-status-dot ${pres}" id="dcPrevDot"></span>`;
    }
    if (el('dcAcctAv')) el('dcAcctAv').innerHTML = avHtmlInner;
  }
  document.querySelectorAll('#dcSetNav [data-dcpane]').forEach((b) => b.onclick = () => switchDcSettingsPane(b.dataset.dcpane));
  if (el('dcGoEditProfile')) el('dcGoEditProfile').onclick = () => switchDcSettingsPane('profile');
  ['setDisplay', 'setCustomStatus', 'setBio', 'setBannerColor', 'setPresence'].forEach((id) => {
    const node = el(id);
    if (node) { node.addEventListener('input', updateDcProfilePreview); node.addEventListener('change', updateDcProfilePreview); }
  });
  if (el('btnOpenShopFromSet')) el('btnOpenShopFromSet').onclick = () => openShopModal('all');
  if (el('btnShopInline')) el('btnShopInline').onclick = () => openShopModal('all');
  document.querySelectorAll('#shopTabs button').forEach((b) => b.onclick = () => {
    shopFilter = b.dataset.shoptab;
    document.querySelectorAll('#shopTabs button').forEach((x) => x.classList.toggle('active', x === b));
    renderShopGrid();
  });
  function compressStaticImage(file, maxW, maxH, quality = 0.84) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        let w = img.width, h = img.height;
        const scale = Math.min(1, maxW / w, maxH / h);
        w = Math.max(1, Math.round(w * scale));
        h = Math.max(1, Math.round(h * scale));
        const cv = document.createElement('canvas');
        cv.width = w; cv.height = h;
        const ctx = cv.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        let out = cv.toDataURL('image/webp', quality);
        if (!out.startsWith('data:image/webp')) out = cv.toDataURL('image/jpeg', quality);
        resolve(out);
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not read image')); };
      img.src = url;
    });
  }
  function bindImageUpload(inpId, isBanner) {
    const inp = el(inpId);
    if (!inp) return;
    inp.onchange = async () => {
      const f = inp.files?.[0];
      if (!f) return;
      const MAX_BYTES = 10 * 1024 * 1024; // 10 MB limit
      if (f.size > MAX_BYTES) {
        toast('File too large! Please pick an image under 10 MB.');
        inp.value = '';
        return;
      }
      try {
        let dataUrl = '';
        if (f.type === 'image/gif') {
          if (f.size > 1400000) {
            toast('Animated GIF is over 1.3 MB — use a smaller GIF so it keeps animating cleanly.');
            inp.value = '';
            return;
          }
          dataUrl = await new Promise((res, rej) => {
            const rd = new FileReader();
            rd.onload = () => res(String(rd.result || ''));
            rd.onerror = () => rej(new Error('GIF read failed'));
            rd.readAsDataURL(f);
          });
        } else {
          dataUrl = await compressStaticImage(f, isBanner ? 1280 : 512, isBanner ? 480 : 512, isBanner ? 0.82 : 0.86);
        }
        if (isBanner) pendingBannerUrl = dataUrl;
        else pendingAvatarUrl = dataUrl;
        updateDcProfilePreview();
        toast(isBanner ? 'Banner ready! Click Save Changes.' : 'Profile photo ready! Click Save Changes.');
      } catch (err) {
        toast(err.message || 'Image upload failed');
      } finally {
        inp.value = '';
      }
    };
  }
  bindImageUpload('setAvatarFile', false);
  bindImageUpload('setBannerFile', true);
  if (el('btnClearAvatar')) el('btnClearAvatar').onclick = () => { pendingAvatarUrl = ''; updateDcProfilePreview(); };
  if (el('btnClearBanner')) el('btnClearBanner').onclick = () => { pendingBannerUrl = ''; updateDcProfilePreview(); };
  document.querySelectorAll('[data-pcol]').forEach((sw) => sw.onclick = () => {
    if (el('setBannerColor')) { el('setBannerColor').value = sw.dataset.pcol; updateDcProfilePreview(); }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && el('settingsModal') && !el('settingsModal').classList.contains('hidden')) {
      el('settingsModal').classList.add('hidden');
    }
  });
  el('selfInfoClick').onclick = () => el('btnSettings').click();
  el('settingsForm').onsubmit = async (e) => {
    e.preventDefault();
    try {
      const sentBanner = pendingBannerUrl !== undefined && pendingBannerUrl !== '';
      const d = await req('/api/me', { method: 'PATCH', body: JSON.stringify({
        display_name: el('setDisplay').value.trim(),
        bio: el('setBio').value.trim(),
        custom_status: el('setCustomStatus').value.trim(),
        banner_color: el('setBannerColor').value, ...(pendingAvatarUrl !== undefined ? { avatar_url: pendingAvatarUrl } : {}), ...(pendingBannerUrl !== undefined ? { banner_url: pendingBannerUrl } : {}),
        presence_mode: el('setPresence').value,
      })});
      state.user = d.user;
      pendingAvatarUrl = undefined;
      pendingBannerUrl = undefined;
      await req('/api/me/2fa', { method: 'POST', body: JSON.stringify({ enabled: el('set2faToggle').checked }) });
      state.user.two_factor_enabled = el('set2faToggle').checked;
      state.pttEnabled = el('setPttToggle').checked;
      await saveLocal({ pttEnabled: String(state.pttEnabled) });
      renderSelfBar();
      el('settingsModal').classList.add('hidden');
      if (sentBanner && !d.user?.banner_url) {
        toast('⚠ Banner not saved by server! Run schema-v82.sql + wrangler deploy first.');
      } else {
        toast('Profile & settings saved!');
      }
    } catch (er) { toast(er.message); }
  };
  el('btnRevokeDevices').onclick = async () => {
    try { await req('/api/sessions/revoke-all', { method: 'POST' }); toast('Signed out from all other devices!'); }
    catch (er) { toast(er.message); }
  };
  el('btnLogout').onclick = async () => {
    try { await req('/api/auth/logout', { method: 'POST' }); } catch {}
    await leaveVoice();
    if (state.ws) try { state.ws.close(); } catch {}
    state.token = ''; state.user = null;
    await saveLocal({ token: '' });
    el('settingsModal').classList.add('hidden');
    showAuth();
  };

  // Close emoji pop on outside click
  document.addEventListener('click', (e) => {
    if (!e.target.closest('#emojiPop') && !e.target.closest('[data-act="react"]')) {
      el('emojiPop').classList.add('hidden');
    }
  });
  // Close modals
  document.querySelectorAll('[data-close]').forEach((b) => b.onclick = () => el(b.dataset.close).classList.add('hidden'));
  // LAKIYA LIVE YouTube link
  const yt = el('ytBrandLink');
  if (yt) yt.onclick = () => {
    const url = 'https://www.youtube.com/@lakiyalive';
    if (isElectron && api?.openExternal) api.openExternal(url);
    else window.open(url, '_blank', 'noopener');
  };
}


// === Kovex Gamers v4.0.0 Helpers ===
async function openThread(parentId) {
  state.activeThreadParentId = parentId;
  el('threadPanel').classList.remove('hidden');
  const d = await req(`/api/messages/${parentId}/thread`);
  state.threadMessages = d.messages || [];
  renderThread();
}
function renderThread() {
  const box = el('threadMsgs');
  if (!box) return;
  box.innerHTML = state.threadMessages.map((m) => `<div style="background:var(--bg-elev);padding:7px 9px;border-radius:8px;font-size:12.5px">
    <div style="font-size:11px"><b>${escapeHtml(m.sender.display_name)}</b> <span style="color:var(--muted)">${formatTime(m.created_at)}</span></div>
    <div>${formatContent(m.content)}</div>
  </div>`).join('') || '<div style="color:var(--muted);font-size:12px">No replies yet.</div>';
  box.scrollTop = box.scrollHeight;
}
function openContextMenu(evt, type, item) {
  const menu = el('ctxMenu');
  if (!menu) return;
  if (type === 'msg') {
    const isMine = item.sender_id === state.user.id;
    menu.innerHTML = `
      <button data-cm="reply">↩ Reply</button>
      <button data-cm="thread">🧵 Open Thread</button>
      <button data-cm="copy">📋 Copy Text</button>
      <button data-cm="id">🆔 Copy Message ID</button>
      ${isMine || canMod() ? '<button data-cm="del" class="danger">🗑 Delete</button>' : ''}`;
    menu.querySelectorAll('button').forEach((b) => b.onclick = () => {
      menu.classList.add('hidden');
      const cm = b.dataset.cm;
      if (cm === 'reply') { state.replyTo = { id: item.id, display_name: item.sender.display_name }; renderComposerState(); el('msgInput').focus(); }
      else if (cm === 'thread') openThread(item.id);
      else if (cm === 'copy') { navigator.clipboard?.writeText(item.content || ''); toast('Copied text!'); }
      else if (cm === 'id') { navigator.clipboard?.writeText(item.id); toast('Copied Message ID!'); }
      else if (cm === 'del') req(`/api/messages/${item.id}`, { method: 'DELETE' }).catch((er) => toast(er.message));
    });
  }
  menu.style.left = `${Math.min(window.innerWidth - 190, evt.clientX)}px`;
  menu.style.top = `${Math.min(window.innerHeight - 200, evt.clientY)}px`;
  menu.classList.remove('hidden');
}
async function refreshAudioDevices() {
  try {
    const devs = await navigator.mediaDevices.enumerateDevices();
    const micSel = el('setMicSelect');
    const spkSel = el('setSpkSelect');
    if (micSel) {
      micSel.innerHTML = '<option value="">Default Microphone</option>' +
        devs.filter((d) => d.kind === 'audioinput').map((d) => `<option value="${escapeHtml(d.deviceId)}" ${d.deviceId === state.micDeviceId ? 'selected' : ''}>${escapeHtml(d.label || 'Microphone')}</option>`).join('');
    }
    if (spkSel) {
      spkSel.innerHTML = '<option value="">Default Speaker</option>' +
        devs.filter((d) => d.kind === 'audiooutput').map((d) => `<option value="${escapeHtml(d.deviceId)}" ${d.deviceId === state.spkDeviceId ? 'selected' : ''}>${escapeHtml(d.label || 'Speaker')}</option>`).join('');
    }
  } catch {}
}
function renderVoicePeers() {
  const box = el('vbPeers');
  if (!box) return;
  const pids = Array.from(state.peers.keys());
  box.innerHTML = pids.map((pid) => {
    const u = state.onlineMap.get(pid) || state.groupMembers.find((m) => m.id === pid);
    const vol = state.peerVolumes.has(pid) ? state.peerVolumes.get(pid) : 100;
    return `<div class="vb-peer-row"><span id="spk-${pid}">●</span><span style="max-width:85px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(u?.display_name || 'Peer')}</span><input type="range" min="0" max="100" value="${vol}" data-pvol="${pid}"></div>`;
  }).join('');
  box.querySelectorAll('[data-pvol]').forEach((r) => r.oninput = () => {
    const pid = r.dataset.pvol;
    state.peerVolumes.set(pid, Number(r.value));
    const aud = document.getElementById(`aud-${pid}`);
    if (aud) aud.volume = Math.max(0, Math.min(1, Number(r.value) / 100));
  });
}

// Wire v4 UI buttons
function wireV4() {
  if (el('btnCloseThread')) el('btnCloseThread').onclick = () => { state.activeThreadParentId = null; el('threadPanel').classList.add('hidden'); };
  if (el('threadForm')) el('threadForm').onsubmit = async (e) => {
    e.preventDefault();
    if (!state.activeThreadParentId) return;
    const text = el('threadInput').value.trim(); if (!text) return;
    try {
      await req(`/api/messages/${state.activeThreadParentId}/thread`, { method: 'POST', body: JSON.stringify({ content: text }) });
      el('threadInput').value = '';
    } catch (er) { toast(er.message); }
  };
  if (el('btnPoll')) el('btnPoll').onclick = () => {
    el('pollQ').value = ''; el('pollOpts').value = ''; el('pollModal').classList.remove('hidden');
  };
  if (el('pollForm')) el('pollForm').onsubmit = async (e) => {
    e.preventDefault();
    const q = el('pollQ').value.trim();
    const opts = el('pollOpts').value.split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 6);
    if (!q || opts.length < 2) return toast('Enter a question and at least 2 options');
    const scopeType = state.activeView === 'channel' ? 'channel' : 'dm';
    const scopeId = state.activeView === 'channel' ? state.activeChannel.id : dmScopeId(state.user.id, state.activeDmUser.id);
    try {
      await req('/api/polls', { method: 'POST', body: JSON.stringify({ scope_type: scopeType, scope_id: scopeId, question: q, options: opts }) });
      el('pollModal').classList.add('hidden');
    } catch (er) { toast(er.message); }
  };
  if (el('btnMuteCh')) el('btnMuteCh').onclick = () => {
    const key = state.activeView === 'channel' ? `channel:${state.activeChannel?.id}` : `dm:${dmScopeId(state.user.id, state.activeDmUser?.id)}`;
    if (state.mutedScopes.has(key)) { state.mutedScopes.delete(key); toast('Notifications ON'); }
    else { state.mutedScopes.add(key); toast('Notifications muted'); }
    renderHeader(); renderSidebar();
  };
  document.addEventListener('click', (e) => {
    if (!e.target.closest('#ctxMenu')) el('ctxMenu')?.classList.add('hidden');
  });
  // Hotkeys: Ctrl+Shift+M (Mute), Ctrl+Shift+D (Deafen)
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'm' && state.voiceRoomId) { e.preventDefault(); el('vbMute')?.click(); }
    if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'd' && state.voiceRoomId) { e.preventDefault(); el('vbDeaf')?.click(); }
  });
  const oldSetClick = el('btnSettings').onclick;
  el('btnSettings').onclick = () => {
    oldSetClick();
    if (el('setNoiseToggle')) el('setNoiseToggle').checked = state.noiseSuppression;
    if (el('setSoundToggle')) el('setSoundToggle').checked = state.soundEnabled;
    refreshAudioDevices();
  };
  if (el('setMicSelect')) el('setMicSelect').onchange = () => { state.micDeviceId = el('setMicSelect').value; };
  if (el('setSpkSelect')) el('setSpkSelect').onchange = () => {
    state.spkDeviceId = el('setSpkSelect').value;
    document.querySelectorAll('audio').forEach((a) => { if (a.setSinkId && state.spkDeviceId) a.setSinkId(state.spkDeviceId).catch(() => {}); });
  };
  if (el('setNoiseToggle')) el('setNoiseToggle').onchange = () => { state.noiseSuppression = el('setNoiseToggle').checked; };
  if (el('setSoundToggle')) el('setSoundToggle').onchange = () => { state.soundEnabled = el('setSoundToggle').checked; };
}
wireV4();


// === Kovex Gamers v5.0.0 Helpers ===
const EMOJI_BANK = [
  ['😀','smile'],['😂','laugh'],['🤣','lol'],['😍','love'],['😎','cool'],['🔥','fire'],['🎮','game'],['🏆','win'],
  ['👍','thumbs'],['👎','down'],['❤️','heart'],['💯','100'],['⚡','fast'],['🚀','rocket'],['👑','crown'],['🛡','shield'],
  ['⚔️','sword'],['💀','dead'],['😭','cry'],['😮','wow'],['😡','angry'],['🎉','party'],['✨','sparkle'],['🎵','music'],
  ['🔊','voice'],['💻','pc'],['📱','phone'],['☕','coffee'],['🍕','pizza'],['🤝','gg'],['✅','check'],['❌','no'],
  ['📌','pin'],['🧵','thread'],['📊','poll'],['🔔','bell'],['🔒','lock'],['💎','gem'],['🌟','star'],['🧠','brain'],
];
const SOUNDBOARD_ITEMS = [
  { id: 'GG!', label: '🤝 GG!' }, { id: 'Airhorn', label: '📢 Airhorn' },
  { id: 'Victory', label: '🏆 Victory' }, { id: 'Fail', label: '💀 Fail' },
  { id: 'Laugh', label: '😂 Laugh' }, { id: 'Ping', label: '🔔 Ping' },
];
async function loadFolders() {
  try { state.folders = (await req('/api/folders')).folders || []; } catch { state.folders = []; }
}
function openFolderModal() {
  el('folderName').value = '';
  el('folderChecks').innerHTML = state.groups.map((g) => `<label><input type="checkbox" value="${g.id}"> ${escapeHtml(g.name)}</label>`).join('') || '<div style="color:var(--muted)">No servers yet.</div>';
  el('folderModal').classList.remove('hidden');
}
function showDesktopNotif(title, body) {
  try {
    if (!document.hidden || typeof Notification === 'undefined') return;
    if (Notification.permission === 'granted') new Notification(title, { body });
  } catch {}
}
function playSoundboard(sound) {
  try {
    const ctx = state.audioCtx || (state.audioCtx = new (window.AudioContext || window.webkitAudioContext)());
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.08, ctx.currentTime);
    if (sound === 'Airhorn') { osc.type = 'sawtooth'; osc.frequency.setValueAtTime(440, ctx.currentTime); osc.frequency.setValueAtTime(480, ctx.currentTime + 0.12); g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45); osc.connect(g); g.connect(ctx.destination); osc.start(); osc.stop(ctx.currentTime + 0.45); }
    else if (sound === 'Victory') { osc.type = 'triangle'; osc.frequency.setValueAtTime(523, ctx.currentTime); osc.frequency.setValueAtTime(659, ctx.currentTime + 0.1); osc.frequency.setValueAtTime(784, ctx.currentTime + 0.2); g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45); osc.connect(g); g.connect(ctx.destination); osc.start(); osc.stop(ctx.currentTime + 0.45); }
    else if (sound === 'Fail') { osc.type = 'sawtooth'; osc.frequency.setValueAtTime(300, ctx.currentTime); osc.frequency.linearRampToValueAtTime(140, ctx.currentTime + 0.35); g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.38); osc.connect(g); g.connect(ctx.destination); osc.start(); osc.stop(ctx.currentTime + 0.38); }
    else { osc.type = 'sine'; osc.frequency.setValueAtTime(660, ctx.currentTime); osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.15); g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25); osc.connect(g); g.connect(ctx.destination); osc.start(); osc.stop(ctx.currentTime + 0.25); }
  } catch {}
}
function renderEmojiDrawer(filter = '') {
  const q = filter.trim().toLowerCase();
  const list = EMOJI_BANK.filter(([, tag]) => !q || tag.includes(q));
  el('emojiGrid').innerHTML = list.map(([em]) => `<button type="button" data-ins="${em}">${em}</button>`).join('');
  el('emojiGrid').querySelectorAll('button').forEach((b) => b.onclick = () => {
    const inp = el('msgInput'); inp.value += b.dataset.ins; inp.focus();
  });
}
function openQuickSwitcher() {
  el('qsInput').value = '';
  renderQuickList('');
  el('quickModal').classList.remove('hidden');
  el('qsInput').focus();
}
function renderQuickList(q) {
  const s = q.trim().toLowerCase();
  const items = [];
  for (const g of state.groups) if (!s || g.name.toLowerCase().includes(s)) items.push({ label: `🖥 Server: ${g.name}`, run: () => openGroup(g.id, true) });
  for (const c of state.groupChannels) if (!s || c.name.toLowerCase().includes(s)) items.push({ label: `${c.type==='voice'?'🔊':'#'} ${c.name}`, run: () => c.type==='voice' ? joinVoice(c.id, c.name) : openChannel(c) });
  for (const f of state.friends.filter((x) => x.status==='accepted')) if (!s || f.user.display_name.toLowerCase().includes(s) || f.user.username.toLowerCase().includes(s)) items.push({ label: `💬 @${f.user.display_name}`, run: () => { state.activeGroup = null; renderRail(); openDm(f.user); } });
  el('qsList').innerHTML = items.map((it, i) => `<button class="qs-item" data-qs="${i}">${escapeHtml(it.label)}</button>`).join('') || '<div style="color:var(--muted);padding:10px;font-size:12.5px">No matches.</div>';
  el('qsList').querySelectorAll('[data-qs]').forEach((b) => b.onclick = () => { el('quickModal').classList.add('hidden'); items[Number(b.dataset.qs)].run(); });
}
function wireV5() {
  if (typeof Notification !== 'undefined' && Notification.permission === 'default') { try { Notification.requestPermission(); } catch {} }
  if (el('btnQuickSwitch')) el('btnQuickSwitch').onclick = openQuickSwitcher;
  if (el('qsInput')) el('qsInput').oninput = () => renderQuickList(el('qsInput').value);
  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openQuickSwitcher(); }
  });
  if (el('btnEmojiDrawer')) el('btnEmojiDrawer').onclick = () => {
    const dr = el('emojiDrawer');
    dr.classList.toggle('hidden');
    if (!dr.classList.contains('hidden')) { renderEmojiDrawer(''); el('emojiSearch').value = ''; el('emojiSearch').focus(); }
  };
  if (el('emojiSearch')) el('emojiSearch').oninput = () => renderEmojiDrawer(el('emojiSearch').value);
  document.addEventListener('click', (e) => {
    if (!e.target.closest('#emojiDrawer') && !e.target.closest('#btnEmojiDrawer')) el('emojiDrawer')?.classList.add('hidden');
  });
  if (el('vbSound')) el('vbSound').onclick = () => {
    el('soundGrid').innerHTML = SOUNDBOARD_ITEMS.map((s) => `<button class="btn-sec" data-snd="${s.id}">${s.label}</button>`).join('');
    el('soundGrid').querySelectorAll('[data-snd]').forEach((b) => b.onclick = () => {
      if (state.voiceRoomId) wsSend({ type: 'voice:sound', roomId: state.voiceRoomId, sound: b.dataset.snd });
    });
    el('soundModal').classList.remove('hidden');
  };
  if (el('folderForm')) el('folderForm').onsubmit = async (e) => {
    e.preventDefault();
    const name = el('folderName').value.trim();
    const gids = Array.from(el('folderChecks').querySelectorAll('input:checked')).map((c) => c.value);
    if (!name || !gids.length) return toast('Enter name and pick at least 1 server');
    await req('/api/folders', { method: 'POST', body: JSON.stringify({ name, group_ids: gids }) });
    el('folderModal').classList.add('hidden'); await loadFolders(); renderRail(); toast('Folder created!');
  };
}
wireV5();


// === Kovex Gamers v6.0.0 Helpers ===
const SLASH_CMDS = [
  { cmd: '/coinflip', desc: 'Flip Heads or Tails' },
  { cmd: '/roll 100', desc: 'Roll a random number (e.g. /roll 20)' },
  { cmd: '/shrug', desc: 'Send ¯\\_(ツ)_/¯' },
  { cmd: '/poll', desc: 'Create a poll' },
  { cmd: '/clear', desc: 'Clear messages on screen' },
  { cmd: '/help', desc: 'List slash commands' },
];
async function loadOlderMessages() {
  if (!state.messages.length) return;
  const oldest = state.messages[0].created_at;
  const url = state.activeView === 'channel'
    ? `/api/channels/${state.activeChannel.id}/messages?before=${oldest}`
    : `/api/dms/${state.activeDmUser.id}/messages?before=${oldest}`;
  try {
    const d = await req(url);
    if (!d.messages?.length) return toast('No older messages');
    state.messages = [...d.messages, ...state.messages];
    renderMessages();
  } catch (e) { toast(e.message); }
}
function applyAppearance() {
  const theme = localStorage.getItem('kg_theme') || 'dark';
  const compact = localStorage.getItem('kg_compact') === 'true';
  const fsz = localStorage.getItem('kg_fontSize') || '14';
  document.body.dataset.theme = theme;
  document.body.classList.toggle('compact-mode', compact);
  document.documentElement.style.setProperty('--chat-font', fsz + 'px');
  const styleTag = document.getElementById('kgFontStyle') || Object.assign(document.createElement('style'), { id: 'kgFontStyle' });
  styleTag.textContent = `.msg-text { font-size: ${fsz}px; }`;
  document.head.appendChild(styleTag);
}
function wireV6() {
  applyAppearance();
  if (el('btnBookmarks')) el('btnBookmarks').onclick = async () => {
    const d = await req('/api/bookmarks').catch(() => ({ messages: [] }));
    el('listModalTitle').textContent = '🔖 Saved Bookmarks';
    el('listModalBody').innerHTML = (d.messages || []).map((m) => `<div class="row-item" style="flex-direction:column;align-items:flex-start">
      <div style="font-size:11.5px"><b>${escapeHtml(m.sender.display_name)}</b> · ${formatTime(m.created_at)}</div>
      <div style="font-size:13px">${formatContent(m.content || '(attachment)')}</div>
    </div>`).join('') || '<div style="color:var(--muted);font-size:13px">No bookmarks saved yet.</div>';
    el('listModal').classList.remove('hidden');
  };
  // Slash command autocomplete popup
  const inp = el('msgInput');
  const sp = el('slashPop');
  if (inp && sp) {
    inp.addEventListener('input', () => {
      const val = inp.value;
      if (val.startsWith('/') && !val.includes(' ')) {
        const matches = SLASH_CMDS.filter((c) => c.cmd.startsWith(val.toLowerCase()));
        if (matches.length) {
          sp.innerHTML = matches.map((c) => `<button type="button" data-sc="${c.cmd}"><b>${c.cmd}</b> — ${c.desc}</button>`).join('');
          sp.querySelectorAll('button').forEach((b) => b.onclick = () => { inp.value = b.dataset.sc; sp.classList.add('hidden'); inp.focus(); });
          sp.classList.remove('hidden'); return;
        }
      }
      sp.classList.add('hidden');
    });
    // Intercept slash commands on submit
    const form = el('composerForm');
    const origSubmit = form.onsubmit;
    form.onsubmit = async (e) => {
      const val = inp.value.trim();
      sp.classList.add('hidden');
      if (val.startsWith('/')) {
        if (val === '/poll') { e.preventDefault(); inp.value = ''; el('btnPoll')?.click(); return; }
        if (val === '/clear') { e.preventDefault(); inp.value = ''; state.messages = []; renderMessages(); toast('Screen cleared'); return; }
        if (val === '/help') { e.preventDefault(); inp.value = ''; toast('Commands: /coinflip, /roll 20, /shrug, /poll, /clear'); return; }
        if (val === '/coinflip') inp.value = `🪙 Coin Flip: **${Math.random() < 0.5 ? 'Heads' : 'Tails'}**!`;
        else if (val.startsWith('/roll')) {
          const max = Math.max(2, Number(val.split(' ')[1]) || 100);
          inp.value = `🎲 Rolled **${Math.floor(Math.random() * max) + 1}** (1–${max})`;
        } else if (val === '/shrug') inp.value = '¯\\_(ツ)_/¯';
      }
      return origSubmit.call(form, e);
    };
  }
  // Settings hooks for Theme, Font, Compact, Auto-Game, Auto-Start
  const prevBtnSet = el('btnSettings').onclick;
  el('btnSettings').onclick = () => {
    prevBtnSet();
    if (el('setTheme')) el('setTheme').value = localStorage.getItem('kg_theme') || 'dark';
    if (el('setCompactToggle')) el('setCompactToggle').checked = localStorage.getItem('kg_compact') === 'true';
    const fsz = localStorage.getItem('kg_fontSize') || '14';
    if (el('setFontSize')) el('setFontSize').value = fsz;
    if (el('fontSizeVal')) el('fontSizeVal').textContent = fsz;
    if (el('setAutoGameToggle')) el('setAutoGameToggle').checked = localStorage.getItem('kg_autoGame') === 'true';
    if (el('setAutoStartToggle')) el('setAutoStartToggle').checked = localStorage.getItem('kg_autoStart') === 'true';
  };
  if (el('setTheme')) el('setTheme').onchange = () => { localStorage.setItem('kg_theme', el('setTheme').value); applyAppearance(); };
  if (el('setCompactToggle')) el('setCompactToggle').onchange = () => { localStorage.setItem('kg_compact', String(el('setCompactToggle').checked)); applyAppearance(); };
  if (el('setFontSize')) el('setFontSize').oninput = () => { localStorage.setItem('kg_fontSize', el('setFontSize').value); if (el('fontSizeVal')) el('fontSizeVal').textContent = el('setFontSize').value; applyAppearance(); };
  if (el('setAutoGameToggle')) el('setAutoGameToggle').onchange = () => localStorage.setItem('kg_autoGame', String(el('setAutoGameToggle').checked));
  if (el('setAutoStartToggle')) el('setAutoStartToggle').onchange = () => {
    const en = el('setAutoStartToggle').checked;
    localStorage.setItem('kg_autoStart', String(en));
    if (isElectron && api?.setAutoStart) api.setAutoStart(en).then(() => toast(en ? 'Auto-start ON' : 'Auto-start OFF'));
  };
  // Poll running PC game every 25s when enabled (Electron only)
  if (isElectron && api?.getRunningGame) {
    let lastGame = '';
    setInterval(async () => {
      if (!state.token || localStorage.getItem('kg_autoGame') !== 'true') return;
      try {
        const res = await api.getRunningGame();
        const g = res?.game ? `Playing ${res.game}` : '';
        if (g !== lastGame) {
          lastGame = g;
          await req('/api/me', { method: 'PATCH', body: JSON.stringify({ game_status: g }) });
        }
      } catch {}
    }, 25000);
  }
}
wireV6();


// === Kovex Gamers v7.0.0 Helpers ===
async function loadDmGroups() {
  try { state.dmGroups = (await req('/api/dm-groups')).dm_groups || []; } catch { state.dmGroups = []; }
}
async function openDmGroup(dg) {
  state.activeView = 'dm_group';
  state.activeDmGroup = dg;
  state.activeChannel = null;
  state.activeDmUser = null;
  renderSidebar(); renderMain();
  const d = await req(`/api/dm-groups/${dg.id}/messages`);
  state.messages = d.messages || [];
  renderMessages(); scrollMessagesBottom();
}
function openDmgModal() {
  el('dmgName').value = '';
  const accepted = state.friends.filter((f) => f.status === 'accepted');
  el('dmgChecks').innerHTML = accepted.map((f) => `<label><input type="checkbox" value="${f.user.id}"> ${escapeHtml(f.user.display_name)}</label>`).join('') || '<div style="color:var(--muted)">Add friends first.</div>';
  el('dmgModal').classList.remove('hidden');
}
async function openDiscoverModal() {
  el('discoverModal').classList.remove('hidden');
  const d = await req('/api/groups/discover').catch(() => ({ groups: [] }));
  el('discoverList').innerHTML = (d.groups || []).map((g) => `<div class="row-item">
    <div><b>${escapeHtml(g.name)}</b><div style="font-size:11px;color:var(--muted)">${escapeHtml(g.description || 'Public gaming server')} · ${g.member_count} members</div></div>
    <button class="btn-ok" data-jpub="${g.id}">Join</button>
  </div>`).join('') || '<div style="color:var(--muted);font-size:13px">No public servers listed yet. Enable "Public Server" in Server Settings → Overview!</div>';
  el('discoverList').querySelectorAll('[data-jpub]').forEach((b) => b.onclick = async () => {
    await req(`/api/groups/${b.dataset.jpub}/join-public`, { method: 'POST' });
    el('discoverModal').classList.add('hidden');
    await loadGroups(); openGroup(b.dataset.jpub, true); toast('Joined server!');
  });
}
function startSpeakingMonitor(stream, tagId) {
  try {
    const ctx = state.audioCtx || (state.audioCtx = new (window.AudioContext || window.webkitAudioContext)());
    const srcNode = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    srcNode.connect(analyser);
    const data = new Uint8Array(analyser.frequencyBinCount);
    const tm = setInterval(() => {
      if (!state.voiceRoomId) { clearInterval(tm); return; }
      analyser.getByteFrequencyData(data);
      const avg = data.reduce((a, b) => a + b, 0) / data.length;
      const dot = document.getElementById(`spk-${tagId}`);
      if (dot) dot.style.color = avg > 16 ? '#23a55a' : '#949ba4';
    }, 180);
  } catch {}
}
function wireV7() {
  if (el('dmgForm')) el('dmgForm').onsubmit = async (e) => {
    e.preventDefault();
    const name = el('dmgName').value.trim();
    const ids = Array.from(el('dmgChecks').querySelectorAll('input:checked')).map((c) => c.value);
    if (!ids.length) return toast('Select at least 1 friend');
    const r = await req('/api/dm-groups', { method: 'POST', body: JSON.stringify({ name, member_ids: ids }) });
    el('dmgModal').classList.add('hidden');
    await loadDmGroups(); openDmGroup({ id: r.id, name: r.name }); toast('Group DM created!');
  };
}
wireV7();

init();


// === v8.2.0 Shop, Avatar/Banner GIF Upload & Animated Cosmetics ===
const DECO_CSS = {
  deco_neon: 'deco-neon', deco_fire: 'deco-fire', deco_galaxy: 'deco-galaxy',
  deco_emerald: 'deco-emerald', deco_sakura: 'deco-sakura', deco_gold: 'deco-gold',
  deco_void: 'deco-void', deco_frost: 'deco-frost', deco_rgb: 'deco-rgb',
  deco_toxic: 'deco-toxic', deco_blood: 'deco-blood', deco_storm: 'deco-storm',
};
const FX_CSS = {
  fx_aurora: 'fx-aurora', fx_cybergrid: 'fx-cybergrid', fx_stars: 'fx-stars',
  fx_ember: 'fx-ember', fx_matrix: 'fx-matrix', fx_gold: 'fx-gold',
  fx_prism: 'fx-prism', fx_lightning: 'fx-lightning',
  fx_petals: 'fx-petals', fx_rain: 'fx-rain', fx_meteors: 'fx-meteors',
  fx_sparks: 'fx-sparks', fx_confetti: 'fx-confetti',
};
const DECO_SVG = {
  svg_devil: `<svg class="svg-deco-overlay svg-float" viewBox="0 0 120 120" fill="none">
    <path d="M22 44 C14 16, 26 8, 42 30 Z" fill="#ef4444" stroke="#7f1d1d" stroke-width="3"/>
    <path d="M98 44 C106 16, 94 8, 78 30 Z" fill="#ef4444" stroke="#7f1d1d" stroke-width="3"/>
    <circle cx="60" cy="60" r="46" stroke="rgba(239,68,68,.75)" stroke-width="4"/>
  </svg>`,
  svg_cat: `<svg class="svg-deco-overlay svg-float" viewBox="0 0 120 120" fill="none">
    <path d="M20 46 L16 14 L46 30 Z" fill="#0f172a" stroke="#f472b6" stroke-width="3.5"/>
    <path d="M24 38 L22 22 L38 30 Z" fill="#f472b6"/>
    <path d="M100 46 L104 14 L74 30 Z" fill="#0f172a" stroke="#38bdf8" stroke-width="3.5"/>
    <path d="M96 38 L98 22 L82 30 Z" fill="#38bdf8"/>
    <circle cx="60" cy="60" r="46" stroke="rgba(244,114,182,.7)" stroke-width="3.5"/>
  </svg>`,
  svg_halo: `<svg class="svg-deco-overlay svg-float" viewBox="0 0 120 120" fill="none">
    <ellipse cx="60" cy="18" rx="30" ry="9" stroke="#fde047" stroke-width="5"/>
    <ellipse cx="60" cy="18" rx="30" ry="9" stroke="#fff" stroke-width="1.5" opacity=".8"/>
    <circle cx="60" cy="60" r="46" stroke="rgba(250,204,21,.55)" stroke-width="3"/>
  </svg>`,
  svg_crown: `<svg class="svg-deco-overlay svg-float" viewBox="0 0 120 120" fill="none">
    <path d="M30 30 L34 10 L50 22 L60 6 L70 22 L86 10 L90 30 Z" fill="#facc15" stroke="#a16207" stroke-width="3"/>
    <circle cx="60" cy="18" r="3" fill="#ef4444"/><circle cx="42" cy="24" r="2.5" fill="#38bdf8"/><circle cx="78" cy="24" r="2.5" fill="#38bdf8"/>
    <circle cx="60" cy="60" r="46" stroke="rgba(250,204,21,.8)" stroke-width="3.5"/>
  </svg>`,
  svg_visor: `<svg class="svg-deco-overlay" viewBox="0 0 120 120" fill="none">
    <path d="M16 54 L28 46 L92 46 L104 54 L96 64 L24 64 Z" fill="rgba(6,182,212,.25)" stroke="#22d3ee" stroke-width="3"/>
    <circle cx="60" cy="60" r="48" stroke="rgba(34,211,238,.65)" stroke-width="3" stroke-dasharray="14 8"/>
  </svg>`,
  svg_orbit: `<svg class="svg-deco-overlay svg-spin" viewBox="0 0 120 120" fill="none">
    <circle cx="60" cy="60" r="50" stroke="rgba(168,85,247,.55)" stroke-width="2.5" stroke-dasharray="10 8"/>
    <circle cx="60" cy="10" r="7" fill="#38bdf8"/><circle cx="106" cy="76" r="5.5" fill="#f472b6"/><circle cx="18" cy="84" r="5" fill="#facc15"/>
  </svg>`,
  svg_lightning: `<svg class="svg-deco-overlay svg-zap" viewBox="0 0 120 120" fill="none">
    <path d="M18 18 L10 42 L22 42 L14 66" stroke="#fde047" stroke-width="4" stroke-linecap="round"/>
    <path d="M104 20 L96 44 L108 44 L100 68" stroke="#60a5fa" stroke-width="4" stroke-linecap="round"/>
    <circle cx="60" cy="60" r="47" stroke="rgba(96,165,250,.8)" stroke-width="3.5"/>
  </svg>`,
  svg_sakura: `<svg class="svg-deco-overlay svg-spin" viewBox="0 0 120 120" fill="none">
    <circle cx="60" cy="12" r="6" fill="#f9a8d4"/><circle cx="108" cy="60" r="6" fill="#fda4af"/>
    <circle cx="60" cy="108" r="6" fill="#fbcfe8"/><circle cx="12" cy="60" r="6" fill="#f472b6"/>
    <circle cx="60" cy="60" r="46" stroke="rgba(244,114,182,.55)" stroke-width="2.5"/>
  </svg>`,
};
function decoSvgHtml(decoId) {
  return DECO_SVG[decoId] || '';
}
const BAN_CSS = {
  ban_sunset: 'ban-sunset', ban_ocean: 'ban-ocean', ban_rgb: 'ban-rgb',
  ban_midnight: 'ban-midnight', ban_sakura: 'ban-sakura', ban_lava: 'ban-lava',
  ban_tokyo: 'ban-tokyo', ban_arctic: 'ban-arctic',
};
let pendingAvatarUrl = undefined;
let pendingBannerUrl = undefined;
let shopCatalogCache = [];
let shopFilter = 'all';

function applyBannerVisual(node, user, overrideUrl, overrideColor) {
  if (!node) return;
  const bUrl = overrideUrl !== undefined ? overrideUrl : (user?.banner_url || '');
  const bCol = overrideColor || user?.banner_color || '#5865f2';
  node.classList.remove('ban-sunset','ban-ocean','ban-rgb','ban-midnight','ban-sakura','ban-lava','ban-tokyo','ban-arctic');
  const existingImg = node.querySelector('img.kvx-ban-img');
  if (existingImg) existingImg.remove();
  if (bUrl && bUrl.startsWith('anim:')) {
    const id = bUrl.slice(5);
    if (BAN_CSS[id]) node.classList.add(BAN_CSS[id]);
    node.style.background = bCol;
  } else if (bUrl) {
    node.style.background = bCol;
    const img = document.createElement('img');
    img.className = 'kvx-ban-img';
    img.src = bUrl;
    img.alt = '';
    node.prepend(img);
  } else {
    node.style.background = bCol;
  }
}

async function openShopModal(tab = 'all') {
  shopFilter = tab;
  el('shopModal').classList.remove('hidden');
  document.querySelectorAll('#shopTabs button').forEach((b) => b.classList.toggle('active', b.dataset.shoptab === tab));
  try {
    const d = await req('/api/shop');
    shopCatalogCache = d.items || [];
    if (d.user) state.user = d.user;
    if (el('shopCoinBalance')) el('shopCoinBalance').textContent = String(d.coins ?? state.user?.coins ?? 0);
    renderShopGrid();
  } catch (e) { toast(e.message || 'Could not load shop'); }
}

function renderShopGrid() {
  const grid = el('shopGridBody');
  if (!grid) return;
  const owned = Array.isArray(state.user?.owned_cosmetics) ? state.user.owned_cosmetics : [];
  const list = shopCatalogCache.filter((it) => shopFilter === 'all' || it.type === shopFilter);
  const myInitial = (state.user?.display_name || 'K').slice(0, 1).toUpperCase();
  grid.innerHTML = list.map((it) => {
    const isOwned = owned.includes(it.id);
    const isEquipped =
      (it.type === 'decoration' && state.user?.avatar_decoration === it.id) ||
      (it.type === 'effect' && state.user?.profile_effect === it.id) ||
      (it.type === 'banner' && state.user?.banner_url === 'anim:' + it.id);
    let prevHtml = '';
    if (it.type === 'decoration') {
      prevHtml = `<div class="svg-deco-wrap"><div class="shop-av-mock ${it.css}">${escapeHtml(myInitial)}</div>${decoSvgHtml(it.id)}</div>`;
    } else if (it.type === 'effect') {
      prevHtml = `<div style="position:absolute;inset:0;background:#1e293b"></div><div class="fx-layer ${it.css}"></div><span style="position:relative;z-index:3;font-size:12px;font-weight:700;color:#fff;text-shadow:0 1px 4px #000">Live Effect</span>`;
    } else {
      prevHtml = `<div class="${it.css}" style="position:absolute;inset:0"></div>`;
    }
    const btnHtml = isEquipped
      ? `<button type="button" class="btn-sec" data-unequip="${it.type}" style="padding:5px 9px;font-size:11.5px">Unequip</button>`
      : isOwned
        ? `<button type="button" class="btn-ok" data-equip="${it.id}" data-etype="${it.type}" style="padding:5px 9px;font-size:11.5px">Equip</button>`
        : `<button type="button" class="btn-primary" data-buy="${it.id}" style="padding:5px 9px;font-size:11.5px">🪙 ${it.price}</button>`;
    return `<div class="shop-card">
      <div class="shop-preview">${prevHtml}</div>
      <div class="shop-card-body">
        <span class="shop-badge">${escapeHtml(it.badge || 'Animated')}</span>
        <div class="shop-name">${escapeHtml(it.name)}</div>
        <div class="shop-desc">${escapeHtml(it.desc)}</div>
        <div class="shop-foot">
          <span style="font-size:11px;color:${isOwned ? '#4ade80' : '#fde047'};font-weight:700">${isEquipped ? '✓ Equipped' : isOwned ? 'Owned' : '🪙 ' + it.price}</span>
          ${btnHtml}
        </div>
      </div>
    </div>`;
  }).join('');
  grid.querySelectorAll('[data-buy]').forEach((b) => b.onclick = async () => {
    try {
      const r = await req('/api/shop/buy', { method: 'POST', body: JSON.stringify({ item_id: b.dataset.buy }) });
      if (r.user) state.user = r.user;
      if (el('shopCoinBalance')) el('shopCoinBalance').textContent = String(r.coins ?? state.user?.coins ?? 0);
      toast('Purchased & Equipped! ✨');
      renderShopGrid();
      if (typeof updateDcProfilePreview === 'function') updateDcProfilePreview();
    } catch (e) { toast(e.message); }
  });
  grid.querySelectorAll('[data-equip]').forEach((b) => b.onclick = async () => {
    try {
      const r = await req('/api/shop/equip', { method: 'POST', body: JSON.stringify({ type: b.dataset.etype, item_id: b.dataset.equip }) });
      if (r.user) state.user = r.user;
      pendingBannerUrl = undefined;
      toast('Equipped! ✨');
      renderShopGrid();
      if (typeof updateDcProfilePreview === 'function') updateDcProfilePreview();
    } catch (e) { toast(e.message); }
  });
  grid.querySelectorAll('[data-unequip]').forEach((b) => b.onclick = async () => {
    try {
      const r = await req('/api/shop/equip', { method: 'POST', body: JSON.stringify({ type: b.dataset.unequip, item_id: '' }) });
      if (r.user) state.user = r.user;
      pendingBannerUrl = undefined;
      toast('Unequipped');
      renderShopGrid();
      if (typeof updateDcProfilePreview === 'function') updateDcProfilePreview();
    } catch (e) { toast(e.message); }
  });
}

// v8.4.0 Guaranteed Shop Close Handlers
document.addEventListener('click', (e) => {
  const sm = el('shopModal');
  if (!sm || sm.classList.contains('hidden')) return;
  if (e.target === sm || e.target.closest('#btnCloseShop')) {
    sm.classList.add('hidden');
  }
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    const sm = el('shopModal');
    if (sm && !sm.classList.contains('hidden')) sm.classList.add('hidden');
  }
});

// === v10.0.0 Profile Frames, Wishlist, Quests, Custom Fonts/Effects & Recap ===
const FRAME_CSS = {
  frame_neon: 'frame-neon', frame_gold: 'frame-gold', frame_sakura: 'frame-sakura',
  frame_cyber: 'frame-cyber', frame_fire: 'frame-fire', frame_rainbow: 'frame-rainbow',
};
function getWishlist() { try { return JSON.parse(localStorage.getItem('kvx_wishlist') || '[]'); } catch { return []; } }
function toggleWishlist(id) {
  const w = getWishlist();
  const idx = w.indexOf(id);
  if (idx >= 0) w.splice(idx, 1); else w.push(id);
  localStorage.setItem('kvx_wishlist', JSON.stringify(w));
  return idx < 0;
}
function getClaimedQuests() {
  const today = new Date().toISOString().slice(0,10);
  try {
    const obj = JSON.parse(localStorage.getItem('kvx_quests_' + today) || '[]');
    return Array.isArray(obj) ? obj : [];
  } catch { return []; }
}
function markQuestClaimed(qid) {
  const today = new Date().toISOString().slice(0,10);
  const arr = getClaimedQuests();
  if (!arr.includes(qid)) arr.push(qid);
  localStorage.setItem('kvx_quests_' + today, JSON.stringify(arr));
}
function applyLocalProfileStyle() {
  const fnt = localStorage.getItem('kvx_name_font') || '';
  const eff = localStorage.getItem('kvx_name_effect') || '';
  const frame = localStorage.getItem('kvx_profile_frame') || '';
  const nameEl = el('dcPrevName');
  if (nameEl) nameEl.className = 'dc-card-name ' + fnt + ' ' + eff;
  const card = document.querySelector('#settingsModal .dc-card');
  if (card) {
    card.classList.remove('frame-neon','frame-gold','frame-sakura','frame-cyber','frame-fire','frame-rainbow');
    if (FRAME_CSS[frame]) card.classList.add(FRAME_CSS[frame]);
  }
}
document.addEventListener('DOMContentLoaded', () => {
  // Bio WYSIWYG toolbar
  document.querySelectorAll('.wysiwyg-bar [data-fmt]').forEach((b) => {
    b.onclick = () => {
      const ta = el('setBio'); if (!ta) return;
      const tok = b.dataset.fmt;
      const s = ta.selectionStart || 0, e = ta.selectionEnd || 0;
      const sel = ta.value.slice(s, e) || 'text';
      ta.value = ta.value.slice(0, s) + tok + sel + tok + ta.value.slice(e);
      ta.dispatchEvent(new Event('input'));
    };
  });
  const bioEl = el('setBio');
  if (bioEl) bioEl.addEventListener('input', () => {
    const cnt = el('bioCharCount');
    if (cnt) cnt.textContent = `${bioEl.value.length} / 300`;
  });
  if (el('setNameFont')) {
    el('setNameFont').value = localStorage.getItem('kvx_name_font') || '';
    el('setNameFont').onchange = () => { localStorage.setItem('kvx_name_font', el('setNameFont').value); applyLocalProfileStyle(); };
  }
  if (el('setNameEffect')) {
    el('setNameEffect').value = localStorage.getItem('kvx_name_effect') || '';
    el('setNameEffect').onchange = () => { localStorage.setItem('kvx_name_effect', el('setNameEffect').value); applyLocalProfileStyle(); };
  }
  if (el('setProfilePrivacy')) {
    el('setProfilePrivacy').value = localStorage.getItem('kvx_privacy') || 'everyone';
    el('setProfilePrivacy').onchange = () => { localStorage.setItem('kvx_privacy', el('setProfilePrivacy').value); toast('Privacy preference saved!'); };
  }
  if (el('btnShowRecap')) el('btnShowRecap').onclick = () => {
    const m = el('listModal'); const body = el('listModalBody'); const ttl = el('listModalTitle');
    if (!m || !body || !ttl) return;
    ttl.textContent = '📊 2026 Kovex Checkpoint Recap';
    const owned = Array.isArray(state.user?.owned_cosmetics) ? state.user.owned_cosmetics.length : 0;
    body.innerHTML = `<div class="recap-grid">
      <div class="recap-stat"><div class="recap-num">${state.groups?.length || 0}</div><div class="recap-lbl">Servers Joined</div></div>
      <div class="recap-stat"><div class="recap-num">${state.friends?.filter((f)=>f.status==='accepted').length || 0}</div><div class="recap-lbl">Squad Friends</div></div>
      <div class="recap-stat"><div class="recap-num">🪙 ${state.user?.coins ?? 1500}</div><div class="recap-lbl">Kovex Coins</div></div>
      <div class="recap-stat"><div class="recap-num">${owned}</div><div class="recap-lbl">Shop Items Owned</div></div>
    </div>`;
    m.classList.remove('hidden');
  };
});

// Override renderShopGrid to support Frames, Wishlist ♥ & Daily Quests 🎯!
const _origRenderShopGrid = renderShopGrid;
renderShopGrid = function() {
  const grid = el('shopGridBody');
  if (!grid) return;
  if (shopFilter === 'quests') {
    const claimed = getClaimedQuests();
    const qs = [
      { id: 'q_daily', title: 'Daily Check-In', desc: 'Open Kovex Gamers today', reward: 75 },
      { id: 'q_chat', title: 'Squad Chatter', desc: 'Send messages with your squad', reward: 100 },
      { id: 'q_profile', title: 'Style Your Profile', desc: 'Customize your avatar, banner or bio', reward: 150 },
      { id: 'q_voice', title: 'Jump in Voice', desc: 'Hang out in a voice channel', reward: 100 },
    ];
    grid.innerHTML = qs.map((q) => {
      const done = claimed.includes(q.id);
      return `<div class="quest-row">
        <div><div style="font-weight:700;color:#fff;font-size:14px">🎯 ${escapeHtml(q.title)}</div><div style="font-size:12px;color:#949ba4">${escapeHtml(q.desc)}</div></div>
        <div style="display:flex;align-items:center;gap:8px">
          <span class="coin-pill">🪙 +${q.reward}</span>
          ${done ? '<button type="button" class="btn-sec" disabled>Claimed ✓</button>' : `<button type="button" class="btn-ok" data-claimq="${q.id}">Claim</button>`}
        </div>
      </div>`;
    }).join('');
    grid.querySelectorAll('[data-claimq]').forEach((b) => b.onclick = async () => {
      try {
        const r = await req('/api/quests/claim', { method: 'POST', body: JSON.stringify({ quest_id: b.dataset.claimq }) });
        markQuestClaimed(b.dataset.claimq);
        if (r.user) state.user = r.user;
        if (el('shopCoinBalance')) el('shopCoinBalance').textContent = String(r.coins ?? state.user?.coins ?? 0);
        toast(`+${r.added} Kovex Coins claimed! 🎉`);
        renderShopGrid();
      } catch (e) { toast(e.message); }
    });
    return;
  }
  const wish = getWishlist();
  const owned = Array.isArray(state.user?.owned_cosmetics) ? state.user.owned_cosmetics : [];
  const activeFrame = localStorage.getItem('kvx_profile_frame') || '';
  const list = shopCatalogCache.filter((it) => {
    if (shopFilter === 'wishlist') return wish.includes(it.id);
    return shopFilter === 'all' || it.type === shopFilter;
  });
  if (!list.length) {
    grid.innerHTML = '<div style="grid-column:1/-1;color:#949ba4;padding:24px;text-align:center">No items here yet. Tap ♥ on any Shop item to add it to your Wishlist!</div>';
    return;
  }
  const myInitial = (state.user?.display_name || 'K').slice(0, 1).toUpperCase();
  grid.innerHTML = list.map((it) => {
    const isOwned = owned.includes(it.id);
    const isWished = wish.includes(it.id);
    const isEquipped =
      (it.type === 'decoration' && state.user?.avatar_decoration === it.id) ||
      (it.type === 'effect' && state.user?.profile_effect === it.id) ||
      (it.type === 'banner' && state.user?.banner_url === 'anim:' + it.id) ||
      (it.type === 'frame' && activeFrame === it.id);
    let prevHtml = '';
    if (it.type === 'decoration') prevHtml = `<div class="svg-deco-wrap"><div class="shop-av-mock ${it.css}">${escapeHtml(myInitial)}</div>${decoSvgHtml(it.id)}</div>`;
    else if (it.type === 'effect') prevHtml = `<div style="position:absolute;inset:0;background:#1e293b"></div><div class="fx-layer ${it.css}"></div><span style="position:relative;z-index:3;font-size:12px;font-weight:700;color:#fff;text-shadow:0 1px 4px #000">Live Effect</span>`;
    else if (it.type === 'frame') prevHtml = `<div class="${it.css}" style="width:74%;height:68%;border-radius:10px;background:#2b2d31;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;color:#fff">Profile Frame</div>`;
    else prevHtml = `<div class="${it.css}" style="position:absolute;inset:0"></div>`;
    const btnHtml = isEquipped
      ? `<button type="button" class="btn-sec" data-unequip="${it.type}" style="padding:5px 9px;font-size:11.5px">Unequip</button>`
      : isOwned
        ? `<button type="button" class="btn-ok" data-equip="${it.id}" data-etype="${it.type}" style="padding:5px 9px;font-size:11.5px">Equip</button>`
        : `<button type="button" class="btn-primary" data-buy="${it.id}" style="padding:5px 9px;font-size:11.5px">🪙 ${it.price}</button>`;
    return `<div class="shop-card">
      <div class="shop-preview">
        <button type="button" class="wish-btn ${isWished ? 'active' : ''}" data-wish="${it.id}" title="Wishlist">${isWished ? '♥' : '♡'}</button>
        ${prevHtml}
      </div>
      <div class="shop-card-body">
        <span class="shop-badge">${escapeHtml(it.badge || 'Animated')}</span>
        <div class="shop-name">${escapeHtml(it.name)}</div>
        <div class="shop-desc">${escapeHtml(it.desc)}</div>
        <div class="shop-foot">
          <span style="font-size:11px;color:${isOwned ? '#4ade80' : '#fde047'};font-weight:700">${isEquipped ? '✓ Equipped' : isOwned ? 'Owned' : '🪙 ' + it.price}</span>
          ${btnHtml}
        </div>
      </div>
    </div>`;
  }).join('');
  grid.querySelectorAll('[data-wish]').forEach((b) => b.onclick = () => {
    const added = toggleWishlist(b.dataset.wish);
    toast(added ? 'Added to Wishlist ♥' : 'Removed from Wishlist');
    renderShopGrid();
  });
  grid.querySelectorAll('[data-buy]').forEach((b) => b.onclick = async () => {
    try {
      const r = await req('/api/shop/buy', { method: 'POST', body: JSON.stringify({ item_id: b.dataset.buy }) });
      if (r.user) state.user = r.user;
      if (b.dataset.buy.startsWith('frame_')) localStorage.setItem('kvx_profile_frame', b.dataset.buy);
      if (el('shopCoinBalance')) el('shopCoinBalance').textContent = String(r.coins ?? state.user?.coins ?? 0);
      toast('Purchased & Equipped! ✨');
      renderShopGrid();
      applyLocalProfileStyle();
      if (typeof updateDcProfilePreview === 'function') updateDcProfilePreview();
    } catch (e) { toast(e.message); }
  });
  grid.querySelectorAll('[data-equip]').forEach((b) => b.onclick = async () => {
    if (b.dataset.etype === 'frame') {
      localStorage.setItem('kvx_profile_frame', b.dataset.equip);
      applyLocalProfileStyle();
      toast('Profile Frame equipped! ✨');
      renderShopGrid();
      return;
    }
    try {
      const r = await req('/api/shop/equip', { method: 'POST', body: JSON.stringify({ type: b.dataset.etype, item_id: b.dataset.equip }) });
      if (r.user) state.user = r.user;
      pendingBannerUrl = undefined;
      toast('Equipped! ✨');
      renderShopGrid();
      if (typeof updateDcProfilePreview === 'function') updateDcProfilePreview();
    } catch (e) { toast(e.message); }
  });
  grid.querySelectorAll('[data-unequip]').forEach((b) => b.onclick = async () => {
    if (b.dataset.unequip === 'frame') {
      localStorage.removeItem('kvx_profile_frame');
      applyLocalProfileStyle();
      toast('Frame unequipped');
      renderShopGrid();
      return;
    }
    try {
      const r = await req('/api/shop/equip', { method: 'POST', body: JSON.stringify({ type: b.dataset.unequip, item_id: '' }) });
      if (r.user) state.user = r.user;
      pendingBannerUrl = undefined;
      toast('Unequipped');
      renderShopGrid();
      if (typeof updateDcProfilePreview === 'function') updateDcProfilePreview();
    } catch (e) { toast(e.message); }
  });
};
