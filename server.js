/**
 * Máy chủ Node.js + Socket.io tùy chọn (Kế thừa từ simieeeee/caro-multiplayer-game - MIT License)
 * LƯU Ý:
 * - Dự án KHÔNG BẮT BUỘC chạy máy chủ này: Bạn có thể mở trực tiếp `index.html` hoặc host tĩnh trên GitHub Pages
 *   (cả Tiến Lên Miền Nam và Cờ Caro đều đã hỗ trợ chơi Online P2P qua WebRTC & BroadcastChannel).
 * - Nếu muốn tự host máy chủ Express + Socket.io riêng (Render / Railway / VPS), chạy:
 *   `npm install` rồi `npm start` -> Mở `http://localhost:3000`
 */
'use strict';

const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = socketIo(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
  },
  pingTimeout: 60000,
  pingInterval: 25000,
  upgradeTimeout: 30000,
  maxHttpBufferSize: 1e6,
  connectionStateRecovery: {
    maxDisconnectionDuration: 2 * 60 * 1000,
    skipMiddlewares: true
  }
});

app.use(express.static(__dirname));

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.get('/caro', (req, res) => {
  res.redirect('/?game=caro');
});

app.get('/ping', (req, res) => {
  res.status(200).send('pong');
});

app.get('/health', (req, res) => {
  res.json({
    status: 'OK',
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
    caroRooms: gameRooms.size,
    activeConnections: io.engine.clientsCount || 0
  });
});

const BOARD_CONFIGS = {
  3: { size: 3, winCondition: 3 },
  5: { size: 5, winCondition: 4 },
  10: { size: 10, winCondition: 5 },
  15: { size: 15, winCondition: 5 }
};

const gameRooms = new Map();

// Tự động dọn phòng Caro không hoạt động sau 30 phút
setInterval(() => {
  const now = Date.now();
  for (const [roomId, room] of gameRooms.entries()) {
    if (room.players.length === 0 && now - room.lastActivity > 30 * 60 * 1000) {
      gameRooms.delete(roomId);
    }
  }
}, 30 * 60 * 1000);

class CaroGameRoom {
  constructor(roomId) {
    this.roomId = roomId;
    this.players = [];
    this.gameBoard = [];
    this.currentPlayer = 'X';
    this.gameActive = false;
    this.boardSize = 10;
    this.winCondition = 5;
    this.scores = { X: 0, O: 0 };
    this.lastActivity = Date.now();
  }

  updateActivity() {
    this.lastActivity = Date.now();
  }

  addPlayer(socket, playerName) {
    this.updateActivity();
    if (this.players.length >= 2) return null;

    const usedSymbols = new Set(this.players.map((p) => p.symbol));
    const playerSymbol = usedSymbols.has('X') ? 'O' : 'X';
    const usedNames = new Set(
      this.players.map((p) => p.name.trim().replace(/\s+/g, ' ').toLowerCase())
    );

    let cleanName = String(playerName || 'Kỳ Thủ').trim().replace(/\s+/g, ' ').slice(0, 20) || 'Kỳ Thủ';
    if (usedNames.has(cleanName.toLowerCase())) {
      const root = cleanName.replace(/\s*\(\d+\)$/, '').trim().slice(0, 16) || cleanName.slice(0, 16);
      cleanName = `${root} (2)`;
    }

    const player = {
      id: socket.id,
      name: cleanName,
      symbol: playerSymbol,
      socket
    };
    this.players.push(player);
    return { id: player.id, name: player.name, symbol: player.symbol };
  }

  removePlayer(socketId) {
    this.updateActivity();
    this.players = this.players.filter((p) => p.id !== socketId);
    this.gameActive = false;
    if (this.players.length > 0) {
      this.broadcast('playerDisconnected', {
        message: 'Người chơi cùng phòng đã rời bàn.'
      });
    }
  }

  startGame() {
    this.updateActivity();
    this.gameBoard = new Array(this.boardSize * this.boardSize).fill('');
    this.gameActive = true;
    this.currentPlayer = 'X';
    this.broadcast('gameStarted', {
      players: this.players.map((p) => ({ name: p.name, symbol: p.symbol })),
      boardSize: this.boardSize,
      winCondition: this.winCondition,
      currentPlayer: this.currentPlayer
    });
  }

  makeMove(socketId, index) {
    this.updateActivity();
    const player = this.players.find((p) => p.id === socketId);
    if (!player || !this.gameActive || player.symbol !== this.currentPlayer) return false;
    if (index < 0 || index >= this.gameBoard.length || this.gameBoard[index] !== '') return false;

    this.gameBoard[index] = this.currentPlayer;
    const winResult = this.checkWin(index);

    if (winResult.isWin) {
      this.gameActive = false;
      this.scores[this.currentPlayer]++;
      this.broadcast('gameWon', {
        winner: player.name,
        winnerSymbol: this.currentPlayer,
        winningCells: winResult.winningCells,
        scores: this.scores,
        gameBoard: this.gameBoard,
        moveIndex: index
      });
    } else if (this.gameBoard.every((c) => c !== '')) {
      this.gameActive = false;
      this.broadcast('gameDraw', {
        gameBoard: this.gameBoard,
        moveIndex: index
      });
    } else {
      this.currentPlayer = this.currentPlayer === 'X' ? 'O' : 'X';
      this.broadcast('moveMade', {
        gameBoard: this.gameBoard,
        currentPlayer: this.currentPlayer,
        moveIndex: index,
        playerSymbol: player.symbol
      });
    }
    return true;
  }

  checkWin(lastMoveIndex) {
    const size = this.boardSize;
    const row = Math.floor(lastMoveIndex / size);
    const col = lastMoveIndex % size;
    const player = this.gameBoard[lastMoveIndex];
    const directions = [
      [0, 1],
      [1, 0],
      [1, 1],
      [1, -1]
    ];

    for (const [dx, dy] of directions) {
      const winningCells = [lastMoveIndex];

      for (let i = 1; i < this.winCondition; i++) {
        const nr = row + dx * i;
        const nc = col + dy * i;
        if (nr < 0 || nr >= size || nc < 0 || nc >= size) break;
        const idx = nr * size + nc;
        if (this.gameBoard[idx] === player) winningCells.push(idx);
        else break;
      }

      for (let i = 1; i < this.winCondition; i++) {
        const nr = row - dx * i;
        const nc = col - dy * i;
        if (nr < 0 || nr >= size || nc < 0 || nc >= size) break;
        const idx = nr * size + nc;
        if (this.gameBoard[idx] === player) winningCells.unshift(idx);
        else break;
      }

      if (winningCells.length >= this.winCondition) {
        return { isWin: true, winningCells: winningCells.slice(0, this.winCondition) };
      }
    }
    return { isWin: false };
  }

  resetGame() {
    this.updateActivity();
    this.gameBoard = new Array(this.boardSize * this.boardSize).fill('');
    this.gameActive = this.players.length === 2;
    this.currentPlayer = 'X';
    this.broadcast('gameReset', {
      gameBoard: this.gameBoard,
      currentPlayer: this.currentPlayer
    });
  }

  changeBoardSize(newSize) {
    if (!BOARD_CONFIGS[newSize]) return;
    this.updateActivity();
    this.boardSize = newSize;
    this.winCondition = BOARD_CONFIGS[newSize].winCondition;
    this.resetGame();
    this.broadcast('boardSizeChanged', {
      boardSize: this.boardSize,
      winCondition: this.winCondition
    });
  }

  broadcast(event, payload) {
    this.players.forEach((p) => {
      if (p.socket && p.socket.connected) {
        p.socket.emit(event, payload);
      }
    });
  }
}

io.on('connection', (socket) => {
  socket.on('joinRoom', (data) => {
    const roomId = data && typeof data.roomId === 'string' ? data.roomId.trim().toUpperCase() : '';
    const playerName = data && typeof data.playerName === 'string' ? data.playerName.trim() : '';
    if (!roomId || !playerName) {
      socket.emit('joinedRoom', { success: false, message: 'Thông tin phòng không hợp lệ.' });
      return;
    }

    if (!gameRooms.has(roomId)) {
      gameRooms.set(roomId, new CaroGameRoom(roomId));
    }

    const room = gameRooms.get(roomId);
    const player = room.addPlayer(socket, playerName);
    if (!player) {
      socket.emit('joinedRoom', { success: false, message: 'Phòng đã đủ 2 kỳ thủ!' });
      return;
    }

    socket.join(roomId);
    socket.roomId = roomId;

    socket.emit('joinedRoom', {
      success: true,
      player,
      roomId,
      playersCount: room.players.length
    });

    socket.to(roomId).emit('playerJoined', {
      player,
      playersCount: room.players.length
    });

    if (room.players.length === 2) {
      room.startGame();
    }
  });

  socket.on('makeMove', (data) => {
    const room = socket.roomId && gameRooms.get(socket.roomId);
    if (room && data && typeof data.index === 'number') {
      room.makeMove(socket.id, data.index);
    }
  });

  socket.on('resetGame', () => {
    const room = socket.roomId && gameRooms.get(socket.roomId);
    if (room) room.resetGame();
  });

  socket.on('changeBoardSize', (data) => {
    const room = socket.roomId && gameRooms.get(socket.roomId);
    if (room && data) room.changeBoardSize(parseInt(data.boardSize, 10));
  });

  socket.on('disconnect', () => {
    const room = socket.roomId && gameRooms.get(socket.roomId);
    if (room) room.removePlayer(socket.id);
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`Cổng Game Dân Gian (Tiến Lên Miền Nam & Cờ Caro) đang chạy tại http://localhost:${PORT}`);
});
