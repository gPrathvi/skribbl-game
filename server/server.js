const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const { nanoid } = require("nanoid");
const words = require("./words");

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

const rooms = {}; // In-memory room storage

// Utility to mask the word with underscores and any revealed letters
function buildBlanks(word, revealed = new Set()) {
  return word
    .split("")
    .map((ch, idx) => {
      if (ch === " ") return "  "; // keep spaces
      return revealed.has(idx) ? ch.toUpperCase() + " " : "_ ";
    })
    .join("");
}


const ROUND_DURATION_MS = 75000; // 75 seconds per round (default)
const HINT_EVERY_MS = 15000; // reveal a letter every 15s (default)

function getRankBasePoints(rank, totalGuessers) {
  // Rank 1 gets up to 100, then decrease towards 30
  if (totalGuessers <= 1) return 100;
  const maxBase = 100;
  const minBase = 30;
  const step = (maxBase - minBase) / Math.max(1, totalGuessers - 1);
  const base = Math.round(maxBase - (rank - 1) * step);
  return Math.max(minBase, base);
}
const TICK_MS = 1000; // emit timer updates every second

function pickUniqueWord(candidates, used) {
  const pool = candidates.filter(w => !used.includes(w.toLowerCase()));
  if (pool.length === 0) return candidates[Math.floor(Math.random() * candidates.length)];
  return pool[Math.floor(Math.random() * pool.length)];
}

function startRoundForRoom(roomId) {
  const room = rooms[roomId];
  if (!room) return;
  const players = Object.values(room.players);
  if (players.length === 0) return;

  // Initialize drawer order if empty or out of sync
  const allIds = Object.keys(room.players);
  if (!room.game.drawerOrder.length) {
    room.game.drawerOrder = [...allIds];
    room.game.drawerIndex = 0;
  } else {
    // Remove players who left and append new players at the end (stable order)
    room.game.drawerOrder = room.game.drawerOrder.filter((id) => allIds.includes(id));
    const newJoinees = allIds.filter((id) => !room.game.drawerOrder.includes(id));
    room.game.drawerOrder.push(...newJoinees);
    if (room.game.drawerIndex >= room.game.drawerOrder.length) {
      room.game.drawerIndex = 0;
    }
  }

  // If game not started, reset counters
  if (!room.game.inProgress) {
    room.game.inProgress = true;
    room.game.currentRound = 1;
    // Reset used words for a fresh game
    room.game.usedWords = [];
    // dynamic rounds: each player draws 5 times by default
    const playerCount = Object.keys(room.players).length;
    room.game.roundsMax = room.game.roundsMax || playerCount * 5;
    room.game.roundDurationMs = room.game.roundDurationMs || ROUND_DURATION_MS;
    room.game.hintEveryMs = room.game.hintEveryMs || HINT_EVERY_MS;
    io.to(roomId).emit("gameConfigured", {
      roundsMax: room.game.roundsMax,
      roundDurationMs: room.game.roundDurationMs,
      hintEveryMs: room.game.hintEveryMs,
    });
  }

  // Pick next drawer in order
  const drawerId = room.game.drawerOrder[room.game.drawerIndex % room.game.drawerOrder.length];
  room.game.drawerIndex = (room.game.drawerIndex + 1) % room.game.drawerOrder.length;
  room.drawer = drawerId;

  const used = room.game.usedWords || [];
  // Choose a category first for this round (for category hint)
  const cats = Object.keys(words.categories || {});
  const chosenCategory = cats.length ? cats[Math.floor(Math.random() * cats.length)] : null;
  room.round = room.round || {};
  if (chosenCategory) room.round.category = chosenCategory;

  const poolEasy = chosenCategory ? (words.categories[chosenCategory]?.easy || words.easy) : words.easy;
  const poolMedium = chosenCategory ? (words.categories[chosenCategory]?.medium || words.medium) : words.medium;
  const poolHard = chosenCategory ? (words.categories[chosenCategory]?.hard || words.hard) : words.hard;

  const wordChoices = [
    pickUniqueWord(poolEasy, used),
    pickUniqueWord(poolMedium, used),
    pickUniqueWord(poolHard, used),
  ];

  // Reset any previous round data
  if (room.round) {
    if (room.round.hintTimer) clearInterval(room.round.hintTimer);
    if (room.round.hintTimeouts && Array.isArray(room.round.hintTimeouts)) {
      room.round.hintTimeouts.forEach((t) => clearTimeout(t));
    }
    if (room.round.tickTimer) clearInterval(room.round.tickTimer);
    if (room.round.endTimer) clearTimeout(room.round.endTimer);
  }
  room.word = null;
  room.round = null;

  // Preserve category for this round so we can include it after word is chosen
  room.currentCategory = chosenCategory || null;

  // Inform everyone who the drawer is now
  io.to(roomId).emit("drawerAssigned", { drawer: room.drawer });
  // Prompt the drawer to choose a word
  io.to(room.drawer).emit("chooseWord", wordChoices);
}

function buildRoundSummary(room) {
  const guessedDetails = room.round ? Array.from(room.round.guessedOrder || []) : [];
  const totalGuessers = Object.keys(room.players).filter((pid) => pid !== room.drawer).length;
  return {
    word: room.word,
    drawer: room.drawer,
    guessedDetails, // [{playerId, points, rank, atMs}]
    totalGuessers,
    scores: Object.values(room.players).map(p => ({ id: p.id, name: p.name, score: p.score })),
    round: room.game?.currentRound || 0,
    roundsMax: room.game?.roundsMax || 0,
  };
}

function endRound(roomId, reason = "time") {
  const room = rooms[roomId];
  if (!room) return;

  if (room.round) {
    if (room.round.hintTimer) clearInterval(room.round.hintTimer);
    if (room.round.hintTimeouts && Array.isArray(room.round.hintTimeouts)) {
      room.round.hintTimeouts.forEach((t) => clearTimeout(t));
    }
    if (room.round.tickTimer) clearInterval(room.round.tickTimer);
    if (room.round.endTimer) clearTimeout(room.round.endTimer);
  }

  // Reveal the word to everyone + summary
  const summary = buildRoundSummary(room);
  io.to(roomId).emit("roundEnded", {
    word: room.word,
    reason,
    summary,
  });

  // Progress rounds and check for game over
  if (room.game && room.game.inProgress) {
    room.game.currentRound += 1;
    if (room.game.currentRound > room.game.roundsMax) {
      room.game.inProgress = false;
      io.to(roomId).emit("gameOver", { summary });
      return;
    }
  }

  // Prepare next round after short pause
  setTimeout(() => startRoundForRoom(roomId), 3000);
}

io.on("connection", (socket) => {
  console.log("New user connected:", socket.id);

  // Create a room
  socket.on("createRoom", (name, callback) => {
    const roomId = nanoid(6);
    console.log(`🎮 Creating room ${roomId} for player ${name}`);
    
    rooms[roomId] = {
      players: {},
      drawer: null,
      word: null,
      strokes: [],
      game: {
        roundsMax: 6,
        currentRound: 0,
        drawerOrder: [],
        drawerIndex: 0,
        inProgress: false,
        roundDurationMs: null,
        hintEveryMs: null,
        usedWords: [],
      },
    };

    rooms[roomId].players[socket.id] = {
      id: socket.id,
      name: name || "Guest",
      score: 0,
      avatar: `https://avatars.dicebear.com/api/bottts/${socket.id}.svg`
    };

    socket.join(roomId);
    console.log(`✅ Room ${roomId} created with player ${name}`);
    console.log(`📋 Available rooms:`, Object.keys(rooms));
    
    callback({ roomId, players: Object.values(rooms[roomId].players) });
  });

  // Join a room
  socket.on("joinRoom", ({ roomId, name }, callback) => {
    console.log(`🔍 Player ${name} trying to join room ${roomId}`);
    console.log(`📋 Available rooms:`, Object.keys(rooms));
    
    const room = rooms[roomId];
    if (!room) {
      console.log(`❌ Room ${roomId} not found!`);
      return callback({ error: `Room ${roomId} not found. Available rooms: ${Object.keys(rooms).join(', ') || 'None'}` });
    }
    
    if (Object.keys(room.players).length >= 12) {
      console.log(`❌ Room ${roomId} is full!`);
      return callback({ error: "Room full" });
    }

    // Add only the new player
    room.players[socket.id] = {
      id: socket.id,
      name: name || "Guest",
      score: 0,
      avatar: `https://avatars.dicebear.com/api/bottts/${socket.id}.svg`
    };

    socket.join(roomId);
    console.log(`✅ Player ${name} joined room ${roomId}`);

    // Emit updated player list (creator and others stay)
    io.to(roomId).emit("updatePlayers", Object.values(room.players));

    callback({ roomId, players: Object.values(room.players) });
  });

  // Start round
  socket.on("startRound", (roomId) => {
    startRoundForRoom(roomId);
  });

  // Drawer chooses a word
  socket.on("wordChosen", ({ roomId, word }) => {
    const room = rooms[roomId];
    if (!room) return;
    room.word = (word || "").toLowerCase();
    if (room.game && room.game.usedWords && !room.game.usedWords.includes(room.word)) {
      room.game.usedWords.push(room.word);
    }

    // Initialize round state
    const startTime = Date.now();
    const endTime = startTime + (room.game?.roundDurationMs || ROUND_DURATION_MS);
    const revealed = new Set();
    const guessed = new Set();

    room.round = {
      startTime,
      endTime,
      revealed,
      guessed,
      hintTimer: null,
      tickTimer: null,
      endTimer: null,
      category: room.currentCategory || null,
    };

    // Reset canvas for new round
    room.strokes = [];
    io.to(roomId).emit("updateCanvas", []);

    // Emit round start info
    const roundDuration = (room.game?.roundDurationMs || ROUND_DURATION_MS);
    io.to(roomId).emit("roundStarted", {
      drawer: room.drawer,
      blanks: buildBlanks(room.word, revealed),
      durationMs: roundDuration,
      timeLeftMs: roundDuration,
      category: room.round.category,
    });

    // Hint schedule - reveal limited letters later in the round
    const maxHints = room.word.length > 12 ? 3 : 2;
    const hintFractions = maxHints === 3 ? [0.5, 0.7, 0.85] : [0.5, 0.75];
    room.round.hintTimeouts = hintFractions.slice(0, maxHints).map((frac) => {
      const delay = Math.max(0, Math.floor((room.game?.roundDurationMs || ROUND_DURATION_MS) * frac));
      return setTimeout(() => {
        const indices = room.word
          .split("")
          .map((ch, idx) => ({ ch, idx }))
          .filter(({ ch, idx }) => ch !== " " && !revealed.has(idx));
        if (indices.length === 0) return; // nothing left to reveal
        const pick = indices[Math.floor(Math.random() * indices.length)];
        revealed.add(pick.idx);
        io.to(roomId).emit("blanksUpdate", {
          blanks: buildBlanks(room.word, revealed),
        });
      }, delay);
    });

    // Tick timer - countdown updates
    room.round.tickTimer = setInterval(() => {
      const now = Date.now();
      const timeLeftMs = Math.max(0, endTime - now);
      io.to(roomId).emit("timer", { timeLeftMs });
    }, TICK_MS);

    // Secret word for the drawer
    io.to(room.drawer).emit("yourWord", { word: room.word });

    // End timer - finish the round
    room.round.endTimer = setTimeout(() => endRound(roomId, "time"), (room.game?.roundDurationMs || ROUND_DURATION_MS));
  });

  // Chat / Guess
  socket.on("sendMessage", ({ roomId, message, name }) => {
    const room = rooms[roomId];
    if (!room) return;

    const msg = (message || "").trim();
    if (!msg) return;

    if (room.word && msg.toLowerCase() === room.word) {
      const totalGuessers = Object.keys(room.players).filter((pid) => pid !== room.drawer).length;
      // Drawer cannot guess or reveal the word
      if (socket.id === room.drawer) {
        io.to(roomId).emit("chatMessage", { name, message: "[redacted]" });
        return;
      }

      // Ignore duplicate guesses from same user
      if (room.round && room.round.guessed.has(socket.id)) return;
      if (room.round) room.round.guessed.add(socket.id);

      // Ranking-based scoring similar to skribbl
      const now = Date.now();
      const timeLeftMs = room.round ? Math.max(0, room.round.endTime - now) : 0;
      const rank = (room.round?.guessedOrder?.length || 0) + 1;
      const base = getRankBasePoints(rank, totalGuessers);
      const timeBonus = Math.round((timeLeftMs / (room.game?.roundDurationMs || ROUND_DURATION_MS)) * 50); // up to +50
      const points = base + timeBonus;
      room.players[socket.id].score += points;

      // Track order for summary
      if (!room.round.guessedOrder) room.round.guessedOrder = [];
      room.round.guessedOrder.push({ playerId: socket.id, points, rank, atMs: now });

      // Emit system message without revealing the word in chat
      io.to(roomId).emit("correctGuess", {
        player: room.players[socket.id],
        points,
        timeLeftMs,
        rank,
      });

      // Update players list with new scores
      io.to(roomId).emit("updatePlayers", Object.values(room.players));

      // If all non-drawers guessed, end round early
      const guessedCount = room.round ? room.round.guessed.size : 0;
      if (guessedCount >= totalGuessers && totalGuessers > 0) {
        endRound(roomId, "all-guessed");
      }
    } else {
      // Redact correct word if accidentally typed by drawer
      const display = msg.toLowerCase() === room.word ? "[redacted]" : msg;
      io.to(roomId).emit("chatMessage", { name, message: display });
    }
  });

  // Drawing (only drawer can draw)
  socket.on("draw", ({ roomId, stroke }) => {
    const room = rooms[roomId];
    if (!room) return;
    if (socket.id !== room.drawer) return; // ignore non-drawers
    room.strokes.push(stroke);
    socket.to(roomId).emit("draw", stroke);
  });

  // Undo
  socket.on("undo", (roomId) => {
    const room = rooms[roomId];
    if (!room) return;
    room.strokes.pop();
    io.to(roomId).emit("updateCanvas", room.strokes);
  });

  // Clear canvas
  socket.on("clearCanvas", (roomId) => {
    const room = rooms[roomId];
    if (!room) return;
    room.strokes = [];
    io.to(roomId).emit("updateCanvas", []);
  });

  // Disconnect
  socket.on("disconnect", () => {
    for (const roomId in rooms) {
      const room = rooms[roomId];
      if (room.players[socket.id]) {
        delete room.players[socket.id];

        // Reassign drawer if necessary
        if (room.drawer === socket.id) {
          const remainingPlayers = Object.keys(room.players);
          room.drawer = remainingPlayers.length > 0 ? remainingPlayers[0] : null;

          // Notify new drawer to pick a word
          if (room.drawer) {
            io.to(room.drawer).emit("chooseWord", [
              words.easy[Math.floor(Math.random() * words.easy.length)],
              words.medium[Math.floor(Math.random() * words.medium.length)],
              words.hard[Math.floor(Math.random() * words.hard.length)]
            ]);
          }
        }

        // Update all remaining players
        io.to(roomId).emit("updatePlayers", Object.values(room.players));
      }
    }
    console.log("User disconnected:", socket.id);
  });
});

// Start server
const PORT = process.env.PORT || 7000;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`✅ Server running on port ${PORT}`);
});

