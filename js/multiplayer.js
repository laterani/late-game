/**
 * Module Chơi Chung Với Bạn Bè (Tạo Bàn / Vào Bàn Trực Tuyến Không Cần Tài Khoản)
 * - Hỗ trợ kết nối ngang hàng P2P qua Internet bằng PeerJS (WebRTC DataChannel) — tương thích 100% GitHub Pages.
 * - Hỗ trợ kết nối nội bộ tức thì qua BroadcastChannel (chơi thử nhiều tab trên cùng máy kể cả khi mở file:// ngoại tuyến).
 * - Chủ bàn (Host) điều phối bộ bài chuẩn xác và CHỈ gửi bài riêng của từng người cho đúng ghế đó (chống lộ bài).
 * - Các ghế còn trống được lấp tự động bằng Bot để 2 hoặc 3 người bạn vẫn chơi đủ bàn 4 tụ ngay lập tức.
 */
(function (global) {
  'use strict';

  const TLMN = (global.TLMN = global.TLMN || {});
  const PEER_PREFIX = 'tlmn-bmclassic-2012-';

  let mode = 'solo'; // 'solo' | 'host' | 'guest'
  let roomCode = '';
  let mySeat = 0;
  let localClientId = 'cli_' + Math.random().toString(36).slice(2, 10);

  // Kết nối PeerJS (Internet)
  let peer = null;
  let hostConn = null; // Dùng cho Guest nối tới Host
  const guestConns = new Map(); // Dùng cho Host: clientId -> { conn, transport, seat, profile }

  // Kết nối BroadcastChannel (Nhiều tab cùng trình duyệt / file://)
  let bcChannel = null;

  // Callbacks kết nối với Game & UI
  let handlers = {
    onRosterChanged: null,
    onGuestAction: null,
    onSnapshotReceived: null,
    onStatusMessage: null,
    onModeChanged: null,
    onChatReceived: null
  };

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

  function emitStatus(text, isError) {
    if (typeof handlers.onStatusMessage === 'function') {
      handlers.onStatusMessage(text, Boolean(isError));
    }
  }

  function notifyModeChange() {
    if (typeof handlers.onModeChanged === 'function') {
      handlers.onModeChanged({ mode, roomCode, mySeat });
    }
  }

  /**
   * Rời bàn hiện tại, quay về chế độ Chơi đơn cùng 3 Bot
   */
  function leaveRoom() {
    if (mode === 'guest') {
      sendToHost({ type: 'LEAVE_ROOM', clientId: localClientId });
    } else if (mode === 'host') {
      broadcastFromHost({ type: 'ROOM_CLOSED', reason: 'Chủ bàn đã đóng phòng.' });
    }

    cleanupConnections();
    mode = 'solo';
    roomCode = '';
    mySeat = 0;
    notifyModeChange();
    emitStatus('Đã quay về bàn chơi đơn cùng 3 Bot.', false);
  }

  function cleanupConnections() {
    guestConns.clear();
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
    mode = 'host';
    mySeat = 0;
    roomCode = generateRoomCode();
    notifyModeChange();

    // 1. Khởi tạo kênh nội bộ BroadcastChannel (hỗ trợ test nhiều tab ngay lập tức)
    setupHostBroadcastChannel(roomCode);

    // 2. Khởi tạo PeerJS WebRTC nếu có thư viện PeerJS & mạng Internet
    if (typeof global.Peer === 'function') {
      try {
        peer = new global.Peer(PEER_PREFIX + roomCode, {
          debug: 0
        });

        peer.on('open', () => {
          emitStatus(`Đã mở bàn #${roomCode}! Gửi mã bàn hoặc link mời cho bạn bè để cùng vào chơi.`, false);
        });

        peer.on('connection', (conn) => {
          conn.on('data', (msg) => handleHostIncomingMessage(msg, 'webrtc', conn));
          conn.on('close', () => handleGuestDisconnectByConn(conn));
          conn.on('error', () => handleGuestDisconnectByConn(conn));
        });

        peer.on('error', (err) => {
          if (err && err.type === 'unavailable-id') {
            // Trùng mã hiếm gặp -> tạo lại mã mới
            createRoom(hostProfile);
            return;
          }
          emitStatus(
            `Bàn #${roomCode} đang hoạt động ở chế độ nội bộ (không kết nối được máy chủ tín hiệu Internet).`,
            false
          );
        });
      } catch (_) {
        emitStatus(`Đã mở bàn nội bộ #${roomCode} (chơi nhiều tab trên cùng trình duyệt).`, false);
      }
    } else {
      emitStatus(`Đã mở bàn nội bộ #${roomCode} (chơi nhiều tab trên cùng trình duyệt).`, false);
    }

    triggerRosterUpdate();
    return roomCode;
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
      emitStatus('Vui lòng nhập đúng Mã bàn (ví dụ: BM6824).', true);
      return;
    }

    cleanupConnections();
    mode = 'guest';
    roomCode = cleanCode;
    let joinedConfirmed = false;

    emitStatus(`Đang kết nối vào bàn #${cleanCode}...`, false);

    // 1. Thử kết nối tức thì qua BroadcastChannel (nếu chủ bàn mở ở tab khác trên cùng máy)
    if (typeof global.BroadcastChannel === 'function') {
      bcChannel = new global.BroadcastChannel('tlmn_bc_' + cleanCode);
      bcChannel.onmessage = (ev) => {
        const msg = ev.data;
        if (!msg || msg.targetClientId && msg.targetClientId !== localClientId) return;
        if (msg.fromHost) {
          if (msg.type === 'JOIN_ACCEPTED') {
            joinedConfirmed = true;
            mySeat = msg.assignedSeat;
            notifyModeChange();
            emitStatus(`Đã vào bàn #${cleanCode} thành công (Ghế số ${mySeat + 1})!`, false);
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

    // 2. Đồng thời mở kết nối PeerJS WebRTC qua Internet (nếu sau 280ms chưa khớp nội bộ)
    global.setTimeout(() => {
      if (joinedConfirmed || mode !== 'guest') return;

      if (typeof global.Peer !== 'function') {
        emitStatus(
          'Không tìm thấy bàn nội bộ cùng máy và thư viện WebRTC chưa sẵn sàng (kiểm tra kết nối mạng).',
          true
        );
        return;
      }

      try {
        peer = new global.Peer({ debug: 0 });
        peer.on('open', () => {
          if (joinedConfirmed || mode !== 'guest') return;
          const conn = peer.connect(PEER_PREFIX + cleanCode, { reliable: true });
          hostConn = conn;

          conn.on('open', () => {
            conn.send({
              type: 'JOIN_REQUEST',
              clientId: localClientId,
              profile: guestProfile
            });
          });

          conn.on('data', (msg) => {
            if (msg && msg.type === 'JOIN_ACCEPTED') {
              joinedConfirmed = true;
              mySeat = msg.assignedSeat;
              notifyModeChange();
              emitStatus(`Đã vào bàn #${cleanCode} qua Internet (Ghế số ${mySeat + 1})!`, false);
            }
            handleGuestIncomingMessage(msg);
          });

          conn.on('close', () => {
            if (mode === 'guest') {
              emitStatus('Kết nối tới chủ bàn đã đóng.', true);
              leaveRoom();
            }
          });
        });

        peer.on('error', () => {
          if (!joinedConfirmed) {
            emitStatus(`Không tìm thấy bàn #${cleanCode} hoặc chủ bàn đã thoát.`, true);
          }
        });
      } catch (_) {
        if (!joinedConfirmed) {
          emitStatus('Không thể khởi tạo kết nối P2P.', true);
        }
      }
    }, 260);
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

  function findAvailableSeat() {
    const occupied = new Set([0]);
    for (const info of guestConns.values()) {
      occupied.add(info.seat);
    }
    for (let s = 1; s <= 3; s++) {
      if (!occupied.has(s)) return s;
    }
    return -1;
  }

  function handleHostIncomingMessage(msg, transport, conn) {
    if (!msg || mode !== 'host') return;

    if (msg.type === 'JOIN_REQUEST') {
      // Kiểm tra nếu clientId đã ở trong phòng thì cập nhật lại kênh
      let assignedSeat = -1;
      if (guestConns.has(msg.clientId)) {
        assignedSeat = guestConns.get(msg.clientId).seat;
      } else {
        assignedSeat = findAvailableSeat();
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

      const cleanProfile = {
        name: String((msg.profile && msg.profile.name) || `Bạn Bè ${assignedSeat}`).trim().slice(0, 18),
        gender: msg.profile && msg.profile.gender === 'female' ? 'female' : 'male'
      };

      guestConns.set(msg.clientId, {
        clientId: msg.clientId,
        transport,
        conn,
        seat: assignedSeat,
        profile: cleanProfile
      });

      sendDirectToGuest(transport, conn, msg.clientId, {
        fromHost: true,
        targetClientId: msg.clientId,
        type: 'JOIN_ACCEPTED',
        assignedSeat,
        roomCode
      });

      emitStatus(`${cleanProfile.name} vừa vào bàn (Ghế ${assignedSeat + 1})!`, false);
      triggerRosterUpdate();
      return;
    }

    if (msg.type === 'LEAVE_ROOM') {
      if (guestConns.has(msg.clientId)) {
        const g = guestConns.get(msg.clientId);
        guestConns.delete(msg.clientId);
        emitStatus(`${g.profile.name} đã rời bàn (Bot tự động thay thế).`, false);
        triggerRosterUpdate();
      }
      return;
    }

    if (msg.type === 'PLAYER_ACTION') {
      const guest = guestConns.get(msg.clientId);
      if (!guest) return;
      if (typeof handlers.onGuestAction === 'function') {
        handlers.onGuestAction(guest.seat, msg);
      }
    }
  }

  function handleGuestDisconnectByConn(conn) {
    for (const [cid, info] of guestConns.entries()) {
      if (info.conn === conn) {
        guestConns.delete(cid);
        emitStatus(`${info.profile.name} bị mất kết nối (Bot tiếp quản ghế ${info.seat + 1}).`, false);
        triggerRosterUpdate();
        break;
      }
    }
  }

  function handleGuestIncomingMessage(msg) {
    if (!msg || mode !== 'guest') return;
    if (msg.type === 'JOIN_REJECTED') {
      emitStatus(msg.reason || 'Không thể vào bàn.', true);
      leaveRoom();
      return;
    }
    if (msg.type === 'ROOM_CLOSED') {
      emitStatus(msg.reason || 'Chủ bàn đã đóng phòng.', true);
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
        handlers.onChatReceived(msg.seat, msg.text);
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

  function broadcastChatFromHost(seat, text) {
    if (mode !== 'host') return;
    broadcastFromHost({
      type: 'QUICK_CHAT',
      seat,
      text
    });
  }

  /**
   * Khách gửi hành động (PLAY / PASS / CHAT) lên Chủ bàn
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

  function triggerRosterUpdate() {
    if (typeof handlers.onRosterChanged === 'function') {
      const seatsMap = {};
      for (const g of guestConns.values()) {
        seatsMap[g.seat] = g.profile;
      }
      handlers.onRosterChanged(seatsMap);
    }
  }

  function getConnectedFriendsCount() {
    return guestConns.size;
  }

  function getShareableInviteLink() {
    if (!roomCode) return '';
    try {
      const url = new URL(global.location.href);
      url.searchParams.set('room', roomCode);
      return url.toString();
    } catch (_) {
      return global.location.href + '?room=' + roomCode;
    }
  }

  function getState() {
    return {
      mode,
      roomCode,
      mySeat,
      friendsCount: guestConns.size,
      inviteLink: getShareableInviteLink()
    };
  }

  TLMN.Multiplayer = {
    setHandlers,
    createRoom,
    joinRoom,
    leaveRoom,
    syncStateFromHost,
    broadcastChatFromHost,
    sendToHost,
    getConnectedFriendsCount,
    getShareableInviteLink,
    getState
  };
})(window);
