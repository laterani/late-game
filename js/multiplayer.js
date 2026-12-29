/**
 * Module Chơi Chung Với Bạn Bè (Tạo Bàn / Vào Bàn Trực Tuyến Không Cần Tài Khoản)
 * - Hỗ trợ kết nối ngang hàng P2P qua Internet bằng PeerJS (WebRTC DataChannel) — tương thích 100% GitHub Pages.
 * - Hỗ trợ kết nối nội bộ tức thì qua BroadcastChannel (chơi thử nhiều tab trên cùng máy kể cả khi mở file:// ngoại tuyến).
 * - Tích hợp Heartbeat (Ping/Pong), tự động kết nối lại khi rớt mạng (Auto-Reconnect) và danh sách người trong phòng trực tiếp.
 * - Chủ bàn (Host) điều phối bộ bài chuẩn xác và CHỈ gửi bài riêng của từng người cho đúng ghế đó (chống lộ bài).
 */
(function (global) {
  'use strict';

  const TLMN = (global.TLMN = global.TLMN || {});
  const PEER_PREFIX = 'tlmn-bmclassic-2012-';
  const CLIENT_ID_KEY = 'tlmn_session_client_id_v1';

  let mode = 'solo'; // 'solo' | 'host' | 'guest'
  let connectionState = 'offline'; // 'offline' | 'connecting' | 'connected' | 'reconnecting' | 'disconnected'
  let roomCode = '';
  let mySeat = 0;
  let localClientId = initStableClientId();

  // Kết nối PeerJS (Internet)
  let peer = null;
  let hostConn = null; // Dùng cho Guest nối tới Host
  const guestConns = new Map(); // Dùng cho Host: clientId -> { clientId, conn, transport, seat, profile, lastSeen }
  const disconnectedSeatMemory = new Map(); // clientId -> seat (giữ ghế để bạn rớt mạng vào lại đúng chỗ)

  // Kết nối BroadcastChannel (Nhiều tab cùng trình duyệt / file://)
  let bcChannel = null;

  // Quản lý Heartbeat & Auto-Reconnect
  let heartbeatIntervalId = null;
  let reconnectTimerId = null;
  let reconnectAttempts = 0;
  const MAX_RECONNECT_ATTEMPTS = 5;
  let intentionalLeave = false;
  let lastGuestProfile = null;
  let hostDisplayName = 'Chủ Bàn';
  let lastHostPongAt = 0;

  // Callbacks kết nối với Game & UI
  let handlers = {
    onRosterChanged: null,
    onGuestAction: null,
    onSnapshotReceived: null,
    onStatusMessage: null,
    onToastMessage: null,
    onModeChanged: null,
    onChatReceived: null
  };

  function initStableClientId() {
    try {
      if (global.sessionStorage) {
        const existing = global.sessionStorage.getItem(CLIENT_ID_KEY);
        if (existing) return existing;
        const created = 'cli_' + Math.random().toString(36).slice(2, 10);
        global.sessionStorage.setItem(CLIENT_ID_KEY, created);
        return created;
      }
    } catch (_) {}
    return 'cli_' + Math.random().toString(36).slice(2, 10);
  }

  function setHandlers(newHandlers) {
    handlers = Object.assign(handlers, newHandlers);
  }

  function generateRoomCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = 'BM';
    for (let i = 0; i < 4; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    return code;
  }

  function emitStatus(text, isError, showOnTableToast) {
    if (typeof handlers.onStatusMessage === 'function') {
      handlers.onStatusMessage(text, Boolean(isError));
    }
    if (showOnTableToast && typeof handlers.onToastMessage === 'function') {
      handlers.onToastMessage(text, isError ? 'error' : 'info');
    }
  }

  function setConnectionState(nextState) {
    if (connectionState !== nextState) {
      connectionState = nextState;
      notifyModeChange();
    }
  }

  function notifyModeChange() {
    if (typeof handlers.onModeChanged === 'function') {
      handlers.onModeChanged({ mode, roomCode, mySeat, connectionState });
    }
  }

  /**
   * Rời bàn hiện tại chủ động, quay về chế độ Chơi đơn cùng 3 Bot
   */
  function leaveRoom() {
    intentionalLeave = true;
    if (mode === 'guest') {
      sendToHost({ type: 'LEAVE_ROOM', clientId: localClientId });
    } else if (mode === 'host') {
      broadcastFromHost({ type: 'ROOM_CLOSED', reason: 'Chủ bàn đã đóng phòng.' });
    }

    cleanupConnections();
    mode = 'solo';
    connectionState = 'offline';
    roomCode = '';
    mySeat = 0;
    notifyModeChange();
    emitStatus('Đã quay về bàn chơi đơn cùng 3 Bot.', false, false);
  }

  function clearTimers() {
    if (heartbeatIntervalId) {
      global.clearInterval(heartbeatIntervalId);
      heartbeatIntervalId = null;
    }
    if (reconnectTimerId) {
      global.clearTimeout(reconnectTimerId);
      reconnectTimerId = null;
    }
  }

  function cleanupConnections() {
    clearTimers();
    guestConns.clear();
    disconnectedSeatMemory.clear();
    if (hostConn) {
      try { hostConn.close(); } catch (_) {}
      hostConn = null;
    }
    if (peer) {
      try { peer.destroy(); } catch (_) {}
      peer = null;
    }
    if (bcChannel) {
      try { bcChannel.close(); } catch (_) {}
      bcChannel = null;
    }
  }

  /**
   * Chủ bàn tạo phòng chơi mới
   */
  function createRoom(hostProfile) {
    cleanupConnections();
    intentionalLeave = false;
    reconnectAttempts = 0;
    hostDisplayName = String((hostProfile && hostProfile.name) || 'Chủ Bàn').trim().slice(0, 18) || 'Chủ Bàn';
    mode = 'host';
    mySeat = 0;
    roomCode = generateRoomCode();
    connectionState = 'connecting';
    notifyModeChange();

    // 1. Khởi tạo kênh nội bộ BroadcastChannel (hỗ trợ nhiều tab ngay lập tức)
    setupHostBroadcastChannel(roomCode);

    // 2. Khởi tạo PeerJS WebRTC nếu có thư viện PeerJS & mạng Internet
    if (typeof global.Peer === 'function') {
      try {
        peer = new global.Peer(PEER_PREFIX + roomCode, { debug: 0 });

        peer.on('open', () => {
          const wasReconnecting = reconnectAttempts > 0;
          reconnectAttempts = 0;
          setConnectionState('connected');
          if (wasReconnecting) {
            emitStatus(`Đã khôi phục kết nối máy chủ phòng #${roomCode}!`, false, true);
          } else {
            emitStatus(`Đã mở bàn #${roomCode}! Gửi mã bàn hoặc link mời cho bạn bè để cùng vào chơi.`, false, true);
          }
        });

        peer.on('connection', (conn) => {
          conn.on('data', (msg) => handleHostIncomingMessage(msg, 'webrtc', conn));
          conn.on('close', () => handleGuestDisconnectByConn(conn));
          conn.on('error', () => handleGuestDisconnectByConn(conn));
        });

        peer.on('disconnected', () => {
          if (intentionalLeave || mode !== 'host' || !peer || peer.destroyed) return;
          scheduleHostSignalingReconnect();
        });

        peer.on('error', (err) => {
          if (err && err.type === 'unavailable-id') {
            createRoom(hostProfile);
            return;
          }
          if (mode === 'host' && !intentionalLeave) {
            setConnectionState('connected');
            emitStatus(
              `Bàn #${roomCode} đang hoạt động ở chế độ nội bộ (chưa nối được máy chủ tín hiệu Internet).`,
              false,
              true
            );
          }
        });
      } catch (_) {
        setConnectionState('connected');
        emitStatus(`Đã mở bàn nội bộ #${roomCode} (chơi nhiều tab trên cùng trình duyệt).`, false, true);
      }
    } else {
      setConnectionState('connected');
      emitStatus(`Đã mở bàn nội bộ #${roomCode} (chơi nhiều tab trên cùng trình duyệt).`, false, true);
    }

    startHostHeartbeat();
    triggerRosterUpdate({ changeType: 'init', seat: 0, profile: hostProfile });
    return roomCode;
  }

  function scheduleHostSignalingReconnect() {
    if (reconnectTimerId || intentionalLeave || mode !== 'host' || !peer || peer.destroyed) return;
    if (reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) {
      setConnectionState('disconnected');
      emitStatus(
        `Máy chủ tín hiệu PeerJS bị gián đoạn. Các người chơi đã kết nối vẫn tiếp tục chơi bình thường.`,
        true,
        true
      );
      return;
    }
    reconnectAttempts++;
    setConnectionState('reconnecting');
    emitStatus(
      `Mất kết nối máy chủ phòng — Đang tự kết nối lại (lần ${reconnectAttempts}/${MAX_RECONNECT_ATTEMPTS})...`,
      false,
      true
    );
    const delay = Math.min(8000, 1500 * reconnectAttempts);
    reconnectTimerId = global.setTimeout(() => {
      reconnectTimerId = null;
      if (peer && !peer.destroyed && peer.disconnected) {
        try { peer.reconnect(); } catch (_) {}
      }
    }, delay);
  }

  function startHostHeartbeat() {
    if (heartbeatIntervalId) global.clearInterval(heartbeatIntervalId);
    heartbeatIntervalId = global.setInterval(() => {
      if (mode !== 'host') return;
      const now = Date.now();
      broadcastFromHost({ type: 'PING', ts: now });

      for (const [cid, info] of Array.from(guestConns.entries())) {
        if (info.transport === 'webrtc' && now - info.lastSeen > 15000) {
          handleGuestLost(cid, info);
        }
      }
    }, 4000);
  }

  /**
   * Khách tham gia vào bàn của bạn bè bằng Mã bàn (6 ký tự)
   */
  function joinRoom(rawCode, guestProfile) {
    const cleanCode = String(rawCode || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');

    if (cleanCode.length < 4) {
      emitStatus('Vui lòng nhập đúng Mã bàn (ví dụ: BM6824).', true, false);
      return;
    }

    cleanupConnections();
    intentionalLeave = false;
    reconnectAttempts = 0;
    lastGuestProfile = Object.assign({}, guestProfile);
    mode = 'guest';
    roomCode = cleanCode;
    connectionState = 'connecting';
    notifyModeChange();

    emitStatus(`Đang kết nối vào bàn #${cleanCode}...`, false, false);
    attemptGuestConnect(cleanCode, guestProfile, false);
  }

  function attemptGuestConnect(cleanCode, guestProfile, isRetry) {
    if (intentionalLeave || mode !== 'guest') return;
    let joinedConfirmed = false;

    // 1. Kênh nội bộ BroadcastChannel (cùng máy)
    if (!isRetry && typeof global.BroadcastChannel === 'function') {
      if (bcChannel) {
        try { bcChannel.close(); } catch (_) {}
      }
      bcChannel = new global.BroadcastChannel('tlmn_bc_' + cleanCode);
      bcChannel.onmessage = (ev) => {
        const msg = ev.data;
        if (!msg || (msg.targetClientId && msg.targetClientId !== localClientId)) return;
        if (msg.fromHost) {
          lastHostPongAt = Date.now();
          if (msg.type === 'JOIN_ACCEPTED') {
            joinedConfirmed = true;
            onGuestJoinConfirmed(msg, cleanCode, isRetry, false);
          }
          handleGuestIncomingMessage(msg);
        }
      };

      bcChannel.postMessage({
        type: 'JOIN_REQUEST',
        clientId: localClientId,
        profile: guestProfile
      });
    }

    // 2. PeerJS WebRTC qua Internet
    global.setTimeout(() => {
      if (joinedConfirmed || intentionalLeave || mode !== 'guest') return;

      if (typeof global.Peer !== 'function') {
        if (!isRetry) {
          setConnectionState('disconnected');
          emitStatus(
            'Không tìm thấy bàn nội bộ cùng máy và thư viện WebRTC chưa sẵn sàng (kiểm tra kết nối mạng).',
            true,
            true
          );
        }
        return;
      }

      if (peer) {
        try { peer.destroy(); } catch (_) {}
        peer = null;
      }

      try {
        peer = new global.Peer({ debug: 0 });
        let attemptTimedOut = false;

        const connectWatchdog = global.setTimeout(() => {
          if (!joinedConfirmed && mode === 'guest' && !intentionalLeave) {
            attemptTimedOut = true;
            scheduleGuestReconnect(cleanCode);
          }
        }, 6500);

        peer.on('open', () => {
          if (joinedConfirmed || attemptTimedOut || intentionalLeave || mode !== 'guest') return;
          const conn = peer.connect(PEER_PREFIX + cleanCode, { reliable: true });
          hostConn = conn;

          conn.on('open', () => {
            lastHostPongAt = Date.now();
            conn.send({
              type: 'JOIN_REQUEST',
              clientId: localClientId,
              profile: guestProfile
            });
          });

          conn.on('data', (msg) => {
            lastHostPongAt = Date.now();
            if (msg && msg.type === 'JOIN_ACCEPTED') {
              global.clearTimeout(connectWatchdog);
              joinedConfirmed = true;
              onGuestJoinConfirmed(msg, cleanCode, isRetry, true);
            }
            handleGuestIncomingMessage(msg);
          });

          conn.on('close', () => {
            global.clearTimeout(connectWatchdog);
            if (!intentionalLeave && mode === 'guest') {
              scheduleGuestReconnect(cleanCode);
            }
          });

          conn.on('error', () => {
            global.clearTimeout(connectWatchdog);
            if (!intentionalLeave && mode === 'guest') {
              scheduleGuestReconnect(cleanCode);
            }
          });
        });

        peer.on('error', () => {
          global.clearTimeout(connectWatchdog);
          if (!joinedConfirmed && !intentionalLeave && mode === 'guest') {
            scheduleGuestReconnect(cleanCode);
          }
        });
      } catch (_) {
        if (!joinedConfirmed && !intentionalLeave) {
          scheduleGuestReconnect(cleanCode);
        }
      }
    }, isRetry ? 40 : 240);
  }

  function onGuestJoinConfirmed(msg, cleanCode, wasRetry, isInternet) {
    reconnectAttempts = 0;
    mySeat = msg.assignedSeat;
    lastHostPongAt = Date.now();
    setConnectionState('connected');
    startGuestHeartbeat(cleanCode);

    const assignedLabel = msg.assignedName ? ` với tên "${msg.assignedName}"` : '';
    if (wasRetry || msg.isReconnect) {
      emitStatus(`Đã kết nối lại vào bàn #${cleanCode}${assignedLabel} (Ghế số ${mySeat + 1})!`, false, true);
    } else {
      emitStatus(
        `Đã vào bàn #${cleanCode}${isInternet ? ' qua Internet' : ''}${assignedLabel} (Ghế số ${mySeat + 1})!`,
        false,
        true
      );
    }
  }

  function startGuestHeartbeat(cleanCode) {
    if (heartbeatIntervalId) global.clearInterval(heartbeatIntervalId);
    heartbeatIntervalId = global.setInterval(() => {
      if (mode !== 'guest' || intentionalLeave || connectionState !== 'connected') return;
      sendToHost({ type: 'PONG' });
      if (hostConn && Date.now() - lastHostPongAt > 14000) {
        scheduleGuestReconnect(cleanCode);
      }
    }, 4000);
  }

  function scheduleGuestReconnect(cleanCode) {
    if (intentionalLeave || mode !== 'guest' || reconnectTimerId) return;

    if (reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) {
      setConnectionState('disconnected');
      emitStatus(
        `Mất kết nối tới bàn #${cleanCode} và không thể tự nối lại. Kiểm tra mạng hoặc bấm Kết nối lại trong mục Chơi Cùng Bạn.`,
        true,
        true
      );
      return;
    }

    reconnectAttempts++;
    setConnectionState('reconnecting');
    emitStatus(
      `Mất kết nối tới chủ bàn #${cleanCode} — Đang tự kết nối lại (lần ${reconnectAttempts}/${MAX_RECONNECT_ATTEMPTS})...`,
      true,
      true
    );

    const delay = Math.min(7000, 1800 * reconnectAttempts);
    reconnectTimerId = global.setTimeout(() => {
      reconnectTimerId = null;
      if (!intentionalLeave && mode === 'guest' && lastGuestProfile) {
        attemptGuestConnect(cleanCode, lastGuestProfile, true);
      }
    }, delay);
  }

  function setupHostBroadcastChannel(code) {
    if (typeof global.BroadcastChannel !== 'function') return;
    bcChannel = new global.BroadcastChannel('tlmn_bc_' + code);
    bcChannel.onmessage = (ev) => {
      const msg = ev.data;
      if (!msg || msg.fromHost) return;
      handleHostIncomingMessage(msg, 'bc', null);
    };
  }

  function findAvailableSeat(clientId) {
    const occupied = new Set([0]);
    for (const info of guestConns.values()) {
      occupied.add(info.seat);
    }

    // Ưu tiên trả lại đúng ghế cũ nếu bạn vừa rớt mạng kết nối lại
    if (disconnectedSeatMemory.has(clientId)) {
      const remembered = disconnectedSeatMemory.get(clientId);
      if (!occupied.has(remembered)) {
        return remembered;
      }
    }

    for (let s = 1; s <= 3; s++) {
      if (!occupied.has(s)) return s;
    }
    return -1;
  }

  function handleHostIncomingMessage(msg, transport, conn) {
    if (!msg || mode !== 'host') return;

    if (msg.type === 'PONG') {
      const g = guestConns.get(msg.clientId);
      if (g) g.lastSeen = Date.now();
      return;
    }

    if (msg.type === 'JOIN_REQUEST') {
      let assignedSeat = -1;
      let isReconnect = false;

      if (guestConns.has(msg.clientId)) {
        assignedSeat = guestConns.get(msg.clientId).seat;
        isReconnect = true;
      } else {
        if (disconnectedSeatMemory.has(msg.clientId)) {
          isReconnect = true;
        }
        assignedSeat = findAvailableSeat(msg.clientId);
      }

      if (assignedSeat === -1) {
        sendDirectToGuest(transport, conn, msg.clientId, {
          fromHost: true,
          targetClientId: msg.clientId,
          type: 'JOIN_REJECTED',
          reason: 'Bàn đã đủ 4 người chơi thật!'
        });
        return;
      }

      disconnectedSeatMemory.delete(msg.clientId);

      // Thu thập toàn bộ tên người chơi đang có trong bàn (Chủ bàn + các khách khác) để chống trùng tên 100%
      const usedHumanNames = new Set([TLMN.Constants.normalizeNameKey(hostDisplayName)]);
      for (const [cid, info] of guestConns.entries()) {
        if (cid !== msg.clientId && info.profile && info.profile.name) {
          usedHumanNames.add(TLMN.Constants.normalizeNameKey(info.profile.name));
        }
      }

      const requestedName =
        String((msg.profile && msg.profile.name) || `Bạn Bè ${assignedSeat}`).trim().slice(0, 18) ||
        `Bạn Bè ${assignedSeat}`;
      const uniqueGuestName = TLMN.Constants.makeUniqueName(requestedName, usedHumanNames, 18);

      const cleanProfile = {
        clientId: msg.clientId,
        name: uniqueGuestName,
        gender:
          msg.profile && ['mixed', 'male', 'female'].includes(msg.profile.gender)
            ? msg.profile.gender
            : 'mixed'
      };

      guestConns.set(msg.clientId, {
        clientId: msg.clientId,
        transport,
        conn,
        seat: assignedSeat,
        profile: cleanProfile,
        lastSeen: Date.now()
      });

      sendDirectToGuest(transport, conn, msg.clientId, {
        fromHost: true,
        targetClientId: msg.clientId,
        type: 'JOIN_ACCEPTED',
        assignedSeat,
        assignedName: uniqueGuestName,
        roomCode,
        isReconnect
      });

      emitStatus(
        isReconnect
          ? `${cleanProfile.name} đã kết nối lại vào Ghế ${assignedSeat + 1}!`
          : `${cleanProfile.name} vừa vào bàn (Ghế ${assignedSeat + 1})!`,
        false,
        true
      );
      triggerRosterUpdate({
        changeType: isReconnect ? 'reconnect' : 'join',
        seat: assignedSeat,
        profile: cleanProfile
      });
      return;
    }

    if (msg.type === 'LEAVE_ROOM') {
      if (guestConns.has(msg.clientId)) {
        const g = guestConns.get(msg.clientId);
        guestConns.delete(msg.clientId);
        disconnectedSeatMemory.delete(msg.clientId);
        emitStatus(`${g.profile.name} đã rời bàn (Bot tiếp quản ghế ${g.seat + 1}).`, false, true);
        triggerRosterUpdate({
          changeType: 'leave',
          seat: g.seat,
          profile: g.profile
        });
      }
      return;
    }

    if (msg.type === 'PLAYER_ACTION') {
      const guest = guestConns.get(msg.clientId);
      if (!guest) return;
      guest.lastSeen = Date.now();
      if (typeof handlers.onGuestAction === 'function') {
        handlers.onGuestAction(guest.seat, msg);
      }
    }
  }

  function handleGuestDisconnectByConn(conn) {
    for (const [cid, info] of guestConns.entries()) {
      if (info.conn === conn) {
        handleGuestLost(cid, info);
        break;
      }
    }
  }

  function handleGuestLost(cid, info) {
    guestConns.delete(cid);
    disconnectedSeatMemory.set(cid, info.seat);
    emitStatus(
      `${info.profile.name} bị mất kết nối — Bot tạm đánh thay ghế ${info.seat + 1} (chờ bạn nối lại).`,
      true,
      true
    );
    triggerRosterUpdate({
      changeType: 'disconnect',
      seat: info.seat,
      profile: info.profile
    });
  }

  function handleGuestIncomingMessage(msg) {
    if (!msg || mode !== 'guest') return;
    if (msg.type === 'PING') {
      lastHostPongAt = Date.now();
      sendToHost({ type: 'PONG' });
      return;
    }
    if (msg.type === 'JOIN_REJECTED') {
      intentionalLeave = true;
      emitStatus(msg.reason || 'Không thể vào bàn.', true, true);
      leaveRoom();
      return;
    }
    if (msg.type === 'ROOM_CLOSED') {
      intentionalLeave = true;
      emitStatus(msg.reason || 'Chủ bàn đã đóng phòng.', true, true);
      leaveRoom();
      return;
    }
    if (msg.type === 'GAME_SNAPSHOT') {
      if (typeof handlers.onSnapshotReceived === 'function') {
        handlers.onSnapshotReceived(msg.snapshot);
      }
      return;
    }
    if (msg.type === 'QUICK_CHAT') {
      if (typeof handlers.onChatReceived === 'function') {
        handlers.onChatReceived(msg.seat, msg.chatPayload || { text: msg.text });
      }
    }
  }

  function sendDirectToGuest(transport, conn, clientId, payload) {
    const packet = Object.assign({ fromHost: true, targetClientId: clientId }, payload);
    if (transport === 'webrtc' && conn && conn.open) {
      try { conn.send(packet); } catch (_) {}
    } else if (transport === 'bc' && bcChannel) {
      try { bcChannel.postMessage(packet); } catch (_) {}
    }
  }

  function broadcastFromHost(payload) {
    for (const g of guestConns.values()) {
      sendDirectToGuest(g.transport, g.conn, g.clientId, payload);
    }
  }

  /**
   * Host gửi trạng thái bàn riêng biệt cho từng khách (chỉ gửi bài trên tay của đúng khách đó)
   */
  function syncStateFromHost(buildSnapshotForSeatFn) {
    if (mode !== 'host') return;
    for (const g of guestConns.values()) {
      const snapshot = buildSnapshotForSeatFn(g.seat);
      sendDirectToGuest(g.transport, g.conn, g.clientId, {
        type: 'GAME_SNAPSHOT',
        snapshot
      });
    }
  }

  function broadcastChatFromHost(seat, chatPayload) {
    if (mode !== 'host') return;
    const normalized =
      typeof chatPayload === 'string' ? { text: chatPayload } : Object.assign({}, chatPayload);
    broadcastFromHost({
      type: 'QUICK_CHAT',
      seat,
      text: normalized.text || '',
      chatPayload: normalized
    });
  }

  /**
   * Khách gửi hành động (PLAY / PASS / CHAT / PONG) lên Chủ bàn
   */
  function sendToHost(payload) {
    if (mode !== 'guest') return;
    const packet = Object.assign({ clientId: localClientId }, payload);
    if (hostConn && hostConn.open) {
      try { hostConn.send(packet); } catch (_) {}
    } else if (bcChannel) {
      try { bcChannel.postMessage(packet); } catch (_) {}
    }
  }

  function triggerRosterUpdate(changeDetail) {
    if (typeof handlers.onRosterChanged === 'function') {
      const seatsMap = {};
      for (const g of guestConns.values()) {
        seatsMap[g.seat] = g.profile;
      }
      handlers.onRosterChanged(seatsMap, changeDetail || null);
    }
  }

  function getConnectedFriendsBySeat() {
    const seatsMap = {};
    for (const g of guestConns.values()) {
      seatsMap[g.seat] = g.profile;
    }
    return seatsMap;
  }

  function getConnectedFriendsCount() {
    return guestConns.size;
  }

  function getShareableInviteLink() {
    if (!roomCode) return '';
    try {
      const url = new URL(global.location.href);
      url.searchParams.set('room', roomCode);
      url.searchParams.delete('game');
      url.searchParams.delete('caroRoom');
      return url.toString();
    } catch (_) {
      return global.location.href + '?room=' + roomCode;
    }
  }

  function getState() {
    return {
      mode,
      connectionState,
      roomCode,
      mySeat,
      friendsCount: guestConns.size,
      inviteLink: getShareableInviteLink()
    };
  }

  function updateHostName(newHostName) {
    hostDisplayName = String(newHostName || 'Chủ Bàn').trim().slice(0, 18) || 'Chủ Bàn';
  }

  TLMN.Multiplayer = {
    setHandlers,
    createRoom,
    joinRoom,
    leaveRoom,
    updateHostName,
    syncStateFromHost,
    broadcastChatFromHost,
    sendToHost,
    getConnectedFriendsBySeat,
    getConnectedFriendsCount,
    getShareableInviteLink,
    getState
  };
})(window);
