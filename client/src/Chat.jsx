import React, { useState } from "react";

export default function Chat({ socket, roomId, name, messages }) {
  const [text, setText] = useState("");

  const send = (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    socket.emit("sendMessage", { roomId, message: text, name });
    setText("");
  };

  return (
    <div className="chat">
      <div className="chat-header">
        💬 Chat & Guesses
      </div>
      
      <div className="messages">
       {messages.map((m, i) => (
         <div key={i} className={`message ${m.type === "system" ? "system" : m.type === 'correct' ? 'correct' : ''}`}>
           {m.type !== "system" && m.name && (
             <div className="message-author">{m.name}</div>
           )}
           <div>
             {m.type === "system" ? (
               <span>{m.message}</span>
             ) : (
               <span>{m.message}</span>
             )}
           </div>
         </div>
       ))}
        {messages.length === 0 && (
          <div className="message system">
            Welcome! Start chatting or guessing words here 🎨
          </div>
        )}
      </div>
      
      <form className="chat-form" onSubmit={send}>
        <input 
          className="chat-input"
          value={text} 
          onChange={(e) => setText(e.target.value)} 
          placeholder="Type your guess or chat..." 
          maxLength={100}
        />
        <button className="chat-send" type="submit" disabled={!text.trim()}>
          Send
        </button>
      </form>
    </div>
  );
}