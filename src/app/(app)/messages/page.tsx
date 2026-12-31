"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/client";

type Message = {
  id: string;
  client_name: string | null;
  kind: string;
  body: string;
  status: string;
  created_at: string;
  direction: string;
};

export default function MessagesPage() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [mode, setMode] = useState("dry-run");
  const [phone, setPhone] = useState("5550101001");
  const [body, setBody] = useState("C");
  const [reply, setReply] = useState("");

  async function load() {
    const data = await api<{ messages: Message[]; mode: string }>("/api/messages");
    setMessages(data.messages);
    setMode(data.mode);
  }

  useEffect(() => {
    load().catch(() => undefined);
  }, []);

  return (
    <div className="stack">
      <h1 className="display" style={{ margin: 0, fontSize: 28 }}>
        Messages
      </h1>
      <div className="banner banner-dry">
        SMS mode: {mode}. {mode === "dry-run" ? "Outbound texts are logged here and not sent." : "Twilio is live."}
      </div>
      {mode === "dry-run" ? (
        <div className="card">
          <label className="field"><span>Simulate client phone</span><input value={phone} onChange={(e) => setPhone(e.target.value)} /></label>
          <label className="field"><span>Reply (C, YES, or STOP)</span><input value={body} onChange={(e) => setBody(e.target.value)} /></label>
          <button
            className="btn btn-secondary"
            style={{ width: "100%" }}
            onClick={async () => {
              const data = await api<{ reply: string }>("/api/simulate-reply", {
                method: "POST",
                body: JSON.stringify({ phone, body }),
              });
              setReply(data.reply);
              await load();
            }}
          >
            Simulate reply
          </button>
          {reply ? <div className="muted">{reply}</div> : null}
        </div>
      ) : null}
      {messages.map((message) => (
        <div key={message.id} className="card">
          <div className="spread">
            <strong>{message.client_name || "Unknown"} · {message.kind}</strong>
            <span className="muted">{message.status}</span>
          </div>
          <div>{message.body}</div>
        </div>
      ))}
    </div>
  );
}
