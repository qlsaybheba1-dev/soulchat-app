const express = require('express');
const http = require('http');
const https = require('https');
const path = require('path');
const { WebSocketServer } = require('ws');

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server, perMessageDeflate: false });

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public'), { maxAge: '1h' }));

app.get('/download', (req, res) => {
  res.redirect('https://github.com/qlsaybheba1-dev/soulchat-app/releases/download/v2.0.0/SoulChat.apk');
});


// In-memory accounts store (email or phone -> user)
const crypto = require('crypto');
const accounts = new Map();

function genUid() {
  return String(Math.floor(50000000 + Math.random() * 49999999));
}
function findAccountByKeyOrUid(q) {
  const clean = String(q || '').trim().toLowerCase();
  if (accounts.has(clean)) return accounts.get(clean);
  for (const acc of accounts.values()) {
    if (String(acc.uid) === clean) return acc;
  }
  return null;
}

function hashPass(pw) {
  return crypto.createHash('sha256').update(String(pw)).digest('hex');
}

app.post('/api/auth/register', (req, res) => {
  const { contact, password, name, gender, dob, country } = req.body || {};
  const key = String(contact || '').trim().toLowerCase();
  if (!key || !password || String(password).length < 4) {
    return res.status(400).json({ error: 'أدخل البريد الإلكتروني أو رقم الهاتف وكلمة مرور (4 أحرف على الأقل).' });
  }
  if (accounts.has(key)) {
    return res.status(409).json({ error: 'هذا البريد أو الرقم مسجل بالفعل، جرّب تسجيل الدخول.' });
  }
  const userObj = {
    contact: key,
    name: String(name || 'مستخدم').trim().slice(0, 32),
    passwordHash: hashPass(password),
    uid: genUid(),
    gender: gender === 'female' ? 'female' : 'male',
    dob: String(dob || '').slice(0, 20),
    country: String(country || '').slice(0, 40),
    verified: false,
    avatar: '😎',
    coins: 10000,
    banned: false,
    createdAt: new Date().toISOString()
  };
  accounts.set(key, userObj);
  return res.json({ uid: userObj.uid, gender: userObj.gender, dob: userObj.dob, country: userObj.country, verified: userObj.verified, name: userObj.name, contact: userObj.contact, avatar: userObj.avatar, coins: userObj.coins });
});

app.post('/api/auth/login', (req, res) => {
  const { contact, password } = req.body || {};
  const key = String(contact || '').trim().toLowerCase();
  const acc = accounts.get(key);
  if (!acc || acc.passwordHash !== hashPass(password || '')) {
    return res.status(401).json({ error: 'بيانات الدخول غير صحيحة.' });
  }
  if (acc.banned) {
    return res.status(403).json({ error: 'تم إيقاف هذا الحساب من قبل الإدارة.' });
  }
  if (!acc.uid) acc.uid = genUid();
  return res.json({ uid: acc.uid, gender: acc.gender || 'male', dob: acc.dob || '', country: acc.country || '', verified: Boolean(acc.verified), name: acc.name, contact: acc.contact, avatar: acc.avatar, coins: acc.coins });
});

// Provide Google Client ID if configured in environment
app.get('/api/config', (req, res) => {
  res.json({
    googleClientId: process.env.GOOGLE_CLIENT_ID || ''
  });
});

// Verify Google ID token using Google's tokeninfo endpoint
app.post('/api/auth/google', (req, res) => {
  const { credential } = req.body || {};
  if (!credential) {
    return res.status(400).json({ error: 'Missing credential' });
  }

  const url = `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`;
  https.get(url, (resp) => {
    let data = '';
    resp.on('data', (chunk) => { data += chunk; });
    resp.on('end', () => {
      try {
        const info = JSON.parse(data);
        if (info.error_description || !info.sub) {
          return res.status(401).json({ error: 'Invalid Google token' });
        }
        return res.json({
          id: info.sub,
          name: info.name || info.given_name || 'مستخدم Google',
          email: info.email || '',
          picture: info.picture || ''
        });
      } catch {
        return res.status(500).json({ error: 'Failed to parse token info' });
      }
    });
  }).on('error', () => {
    res.status(500).json({ error: 'Failed to verify token with Google' });
  });
});

// In-memory rooms state
const rooms = new Map([
  [80421, {
    id: 80421,
    title: 'سهرة الساهرين 🌙',
    category: 'دردشة',
    host: 'المضيف',
    gradient: 'from-purple-600/30 to-fuchsia-600/20',
    seats: Array.from({ length: 8 }, (_, index) => ({
      index,
      occupied: false,
      clientId: null,
      name: '',
      avatar: '',
      picture: '',
      frame: '',
      isHost: index === 0,
      muted: false,
      speaking: false,
      locked: false
    })),
    messages: [
      { sender: 'النظام', text: 'مرحباً بكم في غرفة سهرة الساهرين 🌙 اضغط على مقعد فارغ للتحدث!', system: true }
    ],
    pk: { active: false, blue: 100, red: 100 },
    treasure: { current: 0, target: 50000 }
  }],
  [51903, {
    id: 51903,
    title: 'طرب وموسيقى هادئة 🎵',
    category: 'موسيقى',
    host: 'المضيف',
    gradient: 'from-cyan-600/30 to-blue-600/20',
    seats: Array.from({ length: 8 }, (_, index) => ({
      index,
      occupied: false,
      clientId: null,
      name: '',
      avatar: '',
      picture: '',
      frame: '',
      isHost: index === 0,
      muted: false,
      speaking: false,
      locked: false
    })),
    messages: [
      { sender: 'النظام', text: 'أهلاً بكم في غرفة الموسيقى 🎵', system: true }
    ],
    pk: { active: false, blue: 100, red: 100 },
    treasure: { current: 0, target: 50000 }
  }]
]);

const salaryWithdrawals = [];
const clients = new Map();

function getRoomSummaryList() {
  return Array.from(rooms.values()).map(r => ({
    id: r.id,
    title: r.title,
    category: r.category,
    gradient: r.gradient,
    listeners: Array.from(clients.values()).filter(c => c.roomId === r.id).length,
    seats: r.seats
  }));
}

function broadcastRoomsList() {
  const payload = JSON.stringify({ type: 'rooms_list', rooms: getRoomSummaryList() });
  for (const c of clients.values()) {
    if (c.ws.readyState === 1) c.ws.send(payload);
  }
}

function broadcastToRoom(roomId, data, excludeClientId = null) {
  const payload = JSON.stringify(data);
  for (const [cid, c] of clients.entries()) {
    if (c.roomId === roomId && cid !== excludeClientId && c.ws.readyState === 1) {
      c.ws.send(payload);
    }
  }
}

function sendRoomState(roomId) {
  const room = rooms.get(roomId);
  if (!room) return;
  const listeners = Array.from(clients.values()).filter(c => c.roomId === roomId).length;
  broadcastToRoom(roomId, {
    type: 'room_state',
    room: { ...room, listeners }
  });
}

function leaveCurrentSeat(clientId) {
  const client = clients.get(clientId);
  if (!client || !client.roomId) return;
  const room = rooms.get(client.roomId);
  if (!room) return;
  let changed = false;
  for (const seat of room.seats) {
    if (seat.clientId === clientId) {
      seat.occupied = false;
      seat.clientId = null;
      seat.name = '';
      seat.avatar = '';
      seat.picture = '';
      seat.muted = false;
      seat.speaking = false;
      changed = true;
    }
  }
  if (changed) {
    sendRoomState(room.id);
    broadcastRoomsList();
  }
}

wss.on('connection', (ws) => {
  const clientId = 'u_' + Math.random().toString(36).slice(2, 10);
  clients.set(clientId, { ws, name: 'ضيف', avatar: '😎', picture: '',
      frame: '', roomId: null });

  ws.send(JSON.stringify({ type: 'welcome', clientId, rooms: getRoomSummaryList() }));

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }

    const client = clients.get(clientId);
    if (!client) return;

    switch (msg.type) {
      case 'set_profile': {
        if (msg.name) client.name = String(msg.name).slice(0, 32);
        if (typeof msg.contact === 'string') client.contact = msg.contact.trim().toLowerCase();
        if (typeof msg.frame === 'string') client.frame = msg.frame.slice(0, 40);
        if (typeof msg.entrance === 'string') client.entrance = msg.entrance.slice(0, 80);
        if (msg.avatar) client.avatar = String(msg.avatar).slice(0, 8);
        if (typeof msg.picture === 'string') client.picture = msg.picture.slice(0, 300);
        if (msg.uid) client.uid = String(msg.uid).slice(0, 16);
        const matchedAcc = findAccountByKeyOrUid(client.contact || client.uid);
        client.verified = matchedAcc ? Boolean(matchedAcc.verified) : Boolean(msg.verified);
        if (msg.wealthLv) client.wealthLv = Math.max(1, Number(msg.wealthLv) || 1);
        if (msg.charmLv) client.charmLv = Math.max(1, Number(msg.charmLv) || 1);
        break;
      }

      case 'create_room': {
        const id = Math.floor(10000 + Math.random() * 89999);
        const title = String(msg.title || `غرفة ${client.name}`).slice(0, 40);
        const category = String(msg.category || 'دردشة');
        rooms.set(id, {
          id,
          title,
          category,
          host: client.name,
          gradient: 'from-purple-600/30 to-cyan-600/20',
          seats: Array.from({ length: 8 }, (_, index) => ({
            index,
            occupied: false,
            clientId: null,
            name: '',
            avatar: '',
            picture: '',
      frame: '',
            isHost: index === 0,
            muted: false,
            speaking: false,
            locked: false
          })),
          messages: [
            { sender: 'النظام', text: `أنشأ ${client.name} هذه الغرفة للتو! 🎉`, system: true }
          ],
          pk: { active: false, blue: 100, red: 100 },
    treasure: { current: 0, target: 50000 }
        });
        broadcastRoomsList();
        ws.send(JSON.stringify({ type: 'room_created', roomId: id }));
        break;
      }

      case 'join_room': {
        const roomId = Number(msg.roomId);
        const room = rooms.get(roomId);
        if (!room) return;
        if (client.roomId && client.roomId !== roomId) {
          leaveCurrentSeat(clientId);
        }
        client.roomId = roomId;
        if (client.entrance) {
          room.messages.push({ sender: 'النظام', text: `${client.entrance.replace('{name}', client.name)}`, system: true });
          broadcastToRoom(roomId, { type: 'entrance_event', text: client.entrance.replace('{name}', client.name) });
        } else {
          room.messages.push({ sender: 'النظام', text: `انضم ${client.name} إلى الغرفة 👋`, system: true });
        }
        if (room.messages.length > 60) room.messages.shift();

        const peerIds = Array.from(clients.entries())
          .filter(([cid, c]) => c.roomId === roomId && cid !== clientId)
          .map(([cid]) => cid);

        ws.send(JSON.stringify({ type: 'room_peers', peerIds }));
        sendRoomState(roomId);
        broadcastRoomsList();
        break;
      }

      case 'leave_room': {
        const prevRoom = client.roomId;
        leaveCurrentSeat(clientId);
        client.roomId = null;
        if (prevRoom) {
          broadcastToRoom(prevRoom, { type: 'peer_left', peerId: clientId });
          sendRoomState(prevRoom);
          broadcastRoomsList();
        }
        break;
      }

      case 'take_seat': {
        const room = rooms.get(client.roomId);
        if (!room) return;
        const seat = room.seats[Number(msg.index)];
        if (!seat || seat.locked) return;

        if (seat.occupied && seat.clientId === clientId) {
          leaveCurrentSeat(clientId);
          return;
        }
        if (seat.occupied) return;

        leaveCurrentSeat(clientId);
        seat.occupied = true;
        seat.clientId = clientId;
        seat.name = client.name;
        seat.avatar = client.avatar;
        seat.picture = client.picture || '';
        seat.frame = client.frame || '';
        seat.uid = client.uid || '';
        seat.verified = Boolean(client.verified);
        seat.muted = false;
        seat.speaking = false;
        room.messages.push({ sender: 'النظام', text: `صعد ${client.name} على المايك 🎙️`, system: true });
        sendRoomState(room.id);
        broadcastRoomsList();
        break;
      }

      case 'lock_seat': {
        const room = rooms.get(client.roomId);
        if (!room) return;
        const seat = room.seats[Number(msg.index)];
        if (!seat || seat.occupied) return;
        seat.locked = !seat.locked;
        sendRoomState(room.id);
        break;
      }

      case 'toggle_mute': {
        const room = rooms.get(client.roomId);
        if (!room) return;
        const seat = room.seats.find(s => s.clientId === clientId);
        if (!seat) return;
        seat.muted = !seat.muted;
        if (seat.muted) seat.speaking = false;
        sendRoomState(room.id);
        break;
      }

      case 'speaking_state': {
        const room = rooms.get(client.roomId);
        if (!room) return;
        const seat = room.seats.find(s => s.clientId === clientId);
        if (!seat || seat.muted) return;
        const isSpeaking = Boolean(msg.speaking);
        if (seat.speaking !== isSpeaking) {
          seat.speaking = isSpeaking;
          sendRoomState(room.id);
        }
        break;
      }

      case 'whisper_message': {
        const room = rooms.get(client.roomId);
        if (!room || !msg.text || !msg.toName) return;
        const cleanText = String(msg.text).slice(0, 250);
        for (const [cid, c] of clients.entries()) {
          if (c.roomId === room.id && (c.name === msg.toName || cid === clientId) && c.ws.readyState === 1) {
            c.ws.send(JSON.stringify({
              type: 'whisper_received',
              from: client.name,
              to: msg.toName,
              text: cleanText
            }));
          }
        }
        break;
      }

      case 'chat_message': {
        const room = rooms.get(client.roomId);
        if (!room || !msg.text) return;
        room.messages.push({
          sender: client.name,
          verified: Boolean(client.verified),
          wealthLv: client.wealthLv || 1,
          text: String(msg.text).slice(0, 300),
          system: false
        });
        if (room.messages.length > 60) room.messages.shift();
        sendRoomState(room.id);
        break;
      }

      case 'send_gift': {
        const room = rooms.get(client.roomId);
        if (!room) return;
        const giftVal = Number(msg.price) || 500;
        room.treasure = room.treasure || { current: 0, target: 50000 };
        room.treasure.current += giftVal;
        if (room.treasure.current >= room.treasure.target) {
          room.treasure.current = 0;
          room.messages.push({ sender: 'النظام', text: '💎🎉 اكتمل صندوق الغرفة الجماعي! مطر الهدايا الملكي للجميع!', system: true });
          broadcastToRoom(room.id, { type: 'treasure_rain' });
        }
        const text = `🎁 أرسل ${client.name} هدية ${msg.emoji || '🌹'} (${msg.giftName || 'هدية'}) إلى ${msg.recipient || 'الجميع'}!`;
        room.messages.push({ sender: 'النظام', text, system: true });
        if (msg.recipient && msg.recipient !== 'الجميع') {
          for (const c of clients.values()) {
            if (c.roomId === room.id && c.name === msg.recipient && c.ws.readyState === 1) {
              c.ws.send(JSON.stringify({ type: 'support_received', amount: giftVal }));
            }
          }
        }
        broadcastToRoom(room.id, {
          type: 'gift_event',
          sender: client.name,
          recipient: msg.recipient,
          emoji: msg.emoji,
          giftName: msg.giftName,
          price: giftVal
        });
        sendRoomState(room.id);
        break;
      }

      case 'game_win': {
        const room = rooms.get(client.roomId);
        if (!room) return;
        const winAmt = Number(msg.winAmount) || 0;
        const gameName = String(msg.gameName || 'لعبة').slice(0, 30);
        if (winAmt > 0) {
          room.messages.push({
            sender: 'النظام',
            text: `🎮 فاز ${client.name} بـ ${winAmt.toLocaleString('en-US')} عملة 🪙 في ${gameName}!`,
            system: true
          });
          if (room.messages.length > 60) room.messages.shift();
          sendRoomState(room.id);
        }
        break;
      }

      case 'pk_action': {
        const room = rooms.get(client.roomId);
        if (!room) return;
        if (msg.action === 'toggle') room.pk.active = !room.pk.active;
        if (msg.action === 'blue') room.pk.blue += 20;
        if (msg.action === 'red') room.pk.red += 20;
        sendRoomState(room.id);
        break;
      }

      case 'rtc_signal': {
        const target = clients.get(msg.targetId);
        if (target && target.ws.readyState === 1) {
          target.ws.send(JSON.stringify({
            type: 'rtc_signal',
            fromId: clientId,
            signal: msg.signal
          }));
        }
        break;
      }
    }
  });

  ws.on('close', () => {
    const client = clients.get(clientId);
    const prevRoom = client ? client.roomId : null;
    leaveCurrentSeat(clientId);
    clients.delete(clientId);
    if (prevRoom) {
      broadcastToRoom(prevRoom, { type: 'peer_left', peerId: clientId });
      sendRoomState(prevRoom);
      broadcastRoomsList();
    }
  });
});


// ---------- SALARY WITHDRAWAL (50% DEDUCTION ON SUPPORT) ----------
app.post('/api/salary/withdraw', (req, res) => {
  const { uid, name, contact, gender, grossSupport, method, details } = req.body || {};
  const acc = findAccountByKeyOrUid(contact || uid);
  const actualGender = acc ? (acc.gender || 'male') : gender;
  if (actualGender !== 'female') {
    return res.status(403).json({ error: 'عذراً، ميزة سحب الرواتب مخصصة لحسابات البنات فقط.' });
  }
  const gross = Number(grossSupport);
  if (!Number.isFinite(gross) || gross < 20000) {
    return res.status(400).json({ error: 'الحد الأدنى للسحب هو 20,000 عملة دعم ($1 صافي بعد خصم 50%).' });
  }
  const netCoins = Math.floor(gross * 0.5);
  const netUsd = Number((netCoins / 10000).toFixed(2));
  const item = {
    id: 'W_' + Math.random().toString(36).slice(2, 8).toUpperCase(),
    uid: String(uid || ''),
    name: String(name || 'مستخدم').slice(0, 32),
    contact: String(contact || '').slice(0, 64),
    grossSupport: gross,
    deductionPercent: 50,
    netCoins,
    netUsd,
    method: String(method || 'حوالة').slice(0, 40),
    details: String(details || '').slice(0, 140),
    status: 'قيد المراجعة',
    createdAt: new Date().toISOString()
  };
  salaryWithdrawals.unshift(item);
  res.json({ ok: true, withdrawal: item });
});

app.post('/api/admin/withdraw/status', requireAdmin, (req, res) => {
  const { id, status } = req.body || {};
  const w = salaryWithdrawals.find(x => x.id === id);
  if (!w) return res.status(404).json({ error: 'الطلب غير موجود' });
  w.status = status === 'approved' ? 'تم التسليم ✅' : 'مرفوض ❌';
  res.json({ ok: true, withdrawal: w });
});

// ---------- ADMIN DASHBOARD API ----------
const ADMIN_PIN = process.env.ADMIN_PIN || '1234';
let totalRechargedCoins = 0;

function requireAdmin(req, res, next) {
  const pin = req.headers['x-admin-pin'] || '';
  if (pin !== ADMIN_PIN) {
    return res.status(401).json({ error: 'رمز الإدارة غير صحيح' });
  }
  next();
}

app.post('/api/admin/login', (req, res) => {
  const { pin } = req.body || {};
  if (String(pin) === ADMIN_PIN) {
    return res.json({ ok: true });
  }
  return res.status(401).json({ error: 'رمز الإدارة غير صحيح' });
});

app.get('/api/admin/overview', requireAdmin, (req, res) => {
  const usersList = Array.from(accounts.values()).map(u => ({
    uid: u.uid || '50000000',
    gender: u.gender || 'male',
    dob: u.dob || '',
    country: u.country || '',
    verified: Boolean(u.verified),
    contact: u.contact,
    name: u.name,
    coins: u.coins || 0,
    banned: Boolean(u.banned),
    createdAt: u.createdAt
  }));
  res.json({
    stats: {
      roomsCount: rooms.size,
      onlineCount: clients.size,
      usersCount: accounts.size,
      totalRechargedCoins
    },
    rooms: getRoomSummaryList(),
    users: usersList,
    withdrawals: salaryWithdrawals
  });
});

app.post('/api/admin/topup', requireAdmin, (req, res) => {
  const { contact, amount } = req.body || {};
  const key = String(contact || '').trim().toLowerCase();
  const amt = Number(amount);
  if (!key || !Number.isFinite(amt) || amt <= 0) {
    return res.status(400).json({ error: 'أدخل البريد/الرقم وكمية عملات صحيحة.' });
  }
  let acc = findAccountByKeyOrUid(key);
  if (!acc) {
    acc = { uid: genUid(), verified: false, contact: key, name: key, passwordHash: hashPass('1234'), avatar: '😎', coins: 0, banned: false, createdAt: new Date().toISOString() };
    accounts.set(key, acc);
  }
  acc.coins = (acc.coins || 0) + amt;
  totalRechargedCoins += amt;

  // Notify any connected WebSocket client matching this contact or name
  for (const c of clients.values()) {
    if ((c.contact === acc.contact || c.uid === acc.uid || c.name === acc.name) && c.ws.readyState === 1) {
      c.ws.send(JSON.stringify({ type: 'admin_topup', amount: amt, newBalance: acc.coins }));
    }
  }
  res.json({ ok: true, contact: key, coins: acc.coins });
});

app.post('/api/admin/toggle-ban', requireAdmin, (req, res) => {
  const key = String((req.body || {}).contact || '').trim().toLowerCase();
  const acc = accounts.get(key);
  if (!acc) return res.status(404).json({ error: 'المستخدم غير موجود' });
  acc.banned = !acc.banned;
  res.json({ ok: true, banned: acc.banned });
});

app.post('/api/admin/toggle-verify', requireAdmin, (req, res) => {
  const key = String((req.body || {}).contact || (req.body || {}).uid || '').trim().toLowerCase();
  const acc = findAccountByKeyOrUid(key);
  if (!acc) return res.status(404).json({ error: 'المستخدم غير موجود' });
  acc.verified = !acc.verified;
  for (const c of clients.values()) {
    if ((c.contact === acc.contact || c.uid === acc.uid || c.name === acc.name) && c.ws.readyState === 1) {
      c.verified = acc.verified;
      c.ws.send(JSON.stringify({ type: 'admin_verify', verified: acc.verified }));
    }
  }
  res.json({ ok: true, verified: acc.verified });
});

app.post('/api/admin/rooms/delete', requireAdmin, (req, res) => {
  const roomId = Number((req.body || {}).roomId);
  if (!rooms.has(roomId)) return res.status(404).json({ error: 'الغرفة غير موجودة' });
  rooms.delete(roomId);
  broadcastRoomsList();
  res.json({ ok: true });
});

app.post('/api/admin/rooms/announce', requireAdmin, (req, res) => {
  const { roomId, text } = req.body || {};
  const room = rooms.get(Number(roomId));
  if (!room || !text) return res.status(400).json({ error: 'بيانات ناقصة' });
  room.messages.push({ sender: 'الإدارة', text: `📢 إعلان الإدارة: ${String(text).slice(0, 200)}`, system: true });
  sendRoomState(room.id);
  res.json({ ok: true });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`SoulChat server running at http://localhost:${PORT}`);
});
