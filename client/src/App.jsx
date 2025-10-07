import React, { useState, useEffect, useRef } from "react";
import io from "socket.io-client";
import Canvas from "./Canvas";
import Chat from "./Chat";

const BACKEND_URL = (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_BACKEND_URL)
  || (typeof process !== 'undefined' && process.env && process.env.REACT_APP_BACKEND_URL)
  || 'http://localhost:7000';
const socket = io(BACKEND_URL);

export default function App() {
  const [name, setName] = useState("");
  const [roomId, setRoomId] = useState("");
  const [players, setPlayers] = useState([]);
  const [joined, setJoined] = useState(false);
  const [messages, setMessages] = useState([]);
  const [drawer, setDrawer] = useState(null);
  const [blanks, setBlanks] = useState("");
  const [wordChoices, setWordChoices] = useState([]);
  const [selectedAvatar, setSelectedAvatar] = useState("🎨");
  const [timeLeftMs, setTimeLeftMs] = useState(0);
  const [myWord, setMyWord] = useState("");
  const [category, setCategory] = useState("");
  const [roundSummary, setRoundSummary] = useState(null);
  const [gameConfig, setGameConfig] = useState(null);
  const [gameOver, setGameOver] = useState(null);
  const [guessedPlayers, setGuessedPlayers] = useState([]);

  const ranks = React.useMemo(() => {
    const sorted = [...players].sort((a, b) => (b.score || 0) - (a.score || 0));
    const map = new Map();
    sorted.forEach((p, idx) => map.set(p.id, idx + 1));
    return map;
  }, [players]);

  const formatTime = (ms) => {
    const total = Math.ceil((ms || 0) / 1000);
    const mm = String(Math.floor(total / 60)).padStart(2, '0');
    const ss = String(total % 60).padStart(2, '0');
    return `${mm}:${ss}`;
  };

  // Dev tools: enable by adding ?dev=1 to the URL
  const isDevTools = typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('dev');
  const devMarkMeGuessed = () => {
    setGuessedPlayers((ids) => (ids.includes(socket.id) ? ids : [...ids, socket.id]));
    setPlayers((prev) => prev.map((p) => p.id === socket.id ? { ...p, guessed: true } : p));
  };

  useEffect(() => {
    socket.on("updatePlayers", setPlayers);

    socket.on("chatMessage", (msg) =>
      setMessages((m) => [...m, { type: "chat", ...msg }])
    );

    socket.on("correctGuess", ({ player }) => {
      setMessages((m) => [
        ...m,
        { type: "correct", message: `${player.name} guessed the word!` }
      ]);
      // Track guessed IDs
      setGuessedPlayers((ids) => (ids.includes(player.id) ? ids : [...ids, player.id]));
      // Also update players array for reliable UI rendering
      setPlayers((prev) => prev.map((p) => p.id === player.id ? { ...p, guessed: true } : p));
    });

    socket.on("roundStarted", ({ drawer, blanks, durationMs, timeLeftMs, category }) => {
      setDrawer(drawer);
      setBlanks(blanks);
      setWordChoices([]);
      setMyWord("");
      setRoundSummary(null);
      setGuessedPlayers([]);
      // Clear guessed flags on players at round start
      setPlayers((prev) => prev.map((p) => ({ ...p, guessed: false })));
      setCategory(category || "");
      setTimeLeftMs(timeLeftMs ?? durationMs ?? 0);
    });

    socket.on("yourWord", ({ word }) => setMyWord(word));

    socket.on("blanksUpdate", ({ blanks }) => setBlanks(blanks));
    socket.on("timer", ({ timeLeftMs }) => setTimeLeftMs(timeLeftMs));
    socket.on("roundEnded", ({ word, reason, summary }) => {
      setMessages((m) => [
        ...m,
        { type: "system", message: `Round ended (${reason}). The word was: ${word.toUpperCase()}` }
      ]);
      setBlanks("");
      setTimeLeftMs(0);
      setGuessedPlayers([]);
      setRoundSummary(summary || null);
    });

    socket.on("gameConfigured", (cfg) => setGameConfig(cfg));
    socket.on("gameOver", ({ summary }) => {
      setGameOver(summary || {});
      setRoundSummary(null);
    });

    socket.on("chooseWord", (choices) => {
      setWordChoices(choices);
      // Ensure we know we are the drawer before roundStarted arrives
      setDrawer(socket.id);
    });

    socket.on("drawerAssigned", ({ drawer }) => setDrawer(drawer));

    return () => {
      socket.off("updatePlayers");
      socket.off("chatMessage");
      socket.off("correctGuess");
      socket.off("roundStarted");
      socket.off("blanksUpdate");
      socket.off("timer");
      socket.off("roundEnded");
      socket.off("chooseWord");
      socket.off("yourWord");
      socket.off("drawerAssigned");
      socket.off("gameConfigured");
      socket.off("gameOver");
    };
  }, []);

  const createRoom = () =>
    socket.emit("createRoom", name, ({ roomId, players }) => {
      setRoomId(roomId);
      setPlayers(players);
      setJoined(true);
      // Auto-start round when room is created
      setTimeout(() => socket.emit("startRound", roomId), 1000);
    });

  const joinRoom = () =>
    socket.emit("joinRoom", { roomId, name }, (res) => {
      if (res.error) return alert(res.error);
      setPlayers(res.players);
      setJoined(true);
      // Auto-start round if not already started
      setTimeout(() => socket.emit("startRound", roomId), 1000);
    });

  const avatarOptions = ["🎨", "🎭", "🎪", "🎯", "🎲", "🎮", "🎸", "🎺"];

  return (
    <div className="app">
      {!joined ? (
        <div className="join">
          <h1 className="logo">skribbl.io</h1>
          
          <div className="join-card">
            <div className="avatar-picker">
              {avatarOptions.map((avatar) => (
                <div
                  key={avatar}
                  className={`avatar-option ${selectedAvatar === avatar ? 'selected' : ''}`}
                  onClick={() => setSelectedAvatar(avatar)}
                >
                  {avatar}
                </div>
              ))}
            </div>
            
            <div className="input-group">
              <input 
                placeholder="Enter your name" 
                value={name} 
                onChange={(e) => setName(e.target.value)}
                maxLength={16}
              />
            </div>
            
            <div className="input-group">
              <input 
                placeholder="Room ID (leave empty to create new room)" 
                value={roomId} 
                onChange={(e) => setRoomId(e.target.value.trim())}
                maxLength={6}
              />
            </div>
            
            <div className="button-group">
              <button 
                className="btn-primary"
                onClick={roomId ? joinRoom : createRoom}
                disabled={!name.trim()}
              >
                {roomId ? "🚀 Join Room" : "✨ Create Room"}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="game">
          {gameOver && (
            <div className="overlay">
              <div className="final-modal">
                <h2>🏆 Game Over</h2>
                <p>Winners</p>
                {(() => {
                  const final = (gameOver?.scores || []).slice().sort((a,b)=> (b.score||0)-(a.score||0));
                  const top3 = final.slice(0,3);
                  const rest = final.slice(3);
                  return (
                    <div>
                      <div className="podium">
                        {top3.map((p, idx) => (
                          <div key={p.id || idx} className={`podium-slot place-${idx+1}`}>
                            <div className="podium-rank">{idx===0?'🥇':idx===1?'🥈':'🥉'}</div>
                            <div className="podium-name">{p.name}</div>
                            <div className="podium-score">{p.score} pts</div>
                          </div>
                        ))}
                      </div>
                      {rest.length>0 && (
                        <div className="final-list">
                          {rest.map((p, i) => (
                            <div key={p.id || i} className="final-row">
                              <span>#{i+4}</span>
                              <span>{p.name}</span>
                              <span>{p.score} pts</span>
                            </div>
                          ))}
                        </div>
                      )}
                      <div style={{textAlign:'center', marginTop:'1rem'}}>
                        <button className="btn-primary" onClick={() => { setGameOver(null); socket.emit('startRound', roomId); }}>Play Again</button>
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>
          )}

          <div className="sidebar">
            <h3>👥 Players ({players.length})</h3>
            <ul className="players-list">
              {players.map((p) => (
                <li
                  key={p.id}
                  className={`player-item ${(p.guessed || guessedPlayers.includes(p.id)) ? 'guessed' : ''}`}
                  style={(p.guessed || guessedPlayers.includes(p.id)) ? { background: '#d4edda', borderLeft: '4px solid #28a745', transform: 'none' } : undefined}
                >
                  <img src={p.avatar} className="player-avatar" alt={p.name} />
                  <div className="player-info">
                    <div className="player-name">{(p.guessed || guessedPlayers.includes(p.id)) && <span className="guessed-chip">Guessed!</span>} 
                      <span className="rank-badge">#{ranks.get(p.id) || '-'}</span> {p.name} {p.id === drawer && "✏️"}
                    </div>
                    <div className="player-score">{p.score} points</div>
                  </div>
                </li>
              ))}
            </ul>

            {socket.id === drawer && wordChoices.length > 0 && (
              <div className="word-choices">
                <h4>🎯 Pick a word:</h4>
                {wordChoices.map((w, idx) => (
                  <button 
                    key={idx} 
                    className="word-choice-btn"
                    onClick={() => socket.emit("wordChosen", { roomId, word: w })}
                  >
                    {w}
                  </button>
                ))}
              </div>
            )}

            {wordChoices.length === 0 && !blanks && (
              <div className="waiting-message" style={{padding: '1rem', background: '#e3f2fd', borderRadius: '8px', margin: '1rem 0'}}>
                <p>🕐 Waiting for game to start...</p>
                <button 
                  onClick={() => socket.emit("startRound", roomId)}
                  style={{padding: '0.5rem 1rem', background: '#4facfe', color: 'white', border: 'none', borderRadius: '6px', cursor: 'pointer'}}
                >
                  🎮 Start Game
                </button>
              </div>
            )}

            {socket.id === drawer ? (
              myWord ? (
                <div className="current-word" style={{background:'#fff3cd', borderColor:'#ffecb5'}}>
                  Your word: {myWord.toUpperCase()}
                </div>
              ) : null
            ) : (
              blanks && (
                <div className="current-word">
                  {blanks}
                </div>
              )
            )}

            {category && (
              <div style={{marginTop: '0.25rem', fontWeight: 600, color:'#555'}}>
                Category: {category.charAt(0).toUpperCase()+category.slice(1)}
              </div>
            )}

            <div style={{marginTop: '0.5rem', fontWeight: 700}}>
              ⏳ Time left: {formatTime(timeLeftMs)}
            </div>

            <div className="room-info">
              <div>🏠 Room</div>
              <div className="room-id">{roomId}</div>
            </div>

            {isDevTools && (
              <div className="dev-tools" style={{ marginTop: '0.5rem' }}>
                <button className="btn-secondary" onClick={devMarkMeGuessed}>Dev: Mark me guessed</button>
              </div>
            )}
          </div>

          <Canvas socket={socket} roomId={roomId} isDrawer={socket.id === drawer} />

          <Chat socket={socket} roomId={roomId} name={name} messages={messages} />
        </div>
      )}
      {/* Footer / Developer info - show only on join screen */}
      {(!roomId || !name) && (
      <footer className="footer" style={{
        marginTop: '1rem', padding: '12px 16px', borderRadius: 12,
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        background: 'var(--bg-elev)', color: 'var(--muted)'
      }}>
        <div>
          <strong style={{ color: 'var(--text)' }}>Skribbl Clone</strong> · A realtime drawing and guessing game
        </div>
        <div>
          Developer: <strong style={{ color: 'var(--text)' }}>Jai Gowda</strong>
          <span style={{ margin: '0 8px' }}>·</span>
          Email: <a href="mailto:jaigowda65@gmail.com" style={{ color: 'var(--accent-2)' }}>jaigowda65@gmail.com</a>
          <span style={{ margin: '0 8px' }}>·</span>
          Phone: <a href="tel:+917015656565" style={{ color: 'var(--accent)' }}>+91 70156 56565</a>
        </div>
      </footer>
      )}
    </div>
  );
}
