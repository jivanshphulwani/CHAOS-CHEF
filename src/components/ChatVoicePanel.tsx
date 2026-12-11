import { useEffect, useRef, useState } from 'react';
import { Flag, Mic, MicOff, Send, ShieldBan, Volume2, VolumeX } from 'lucide-react';
import {
  ChatMessage,
  PlayerInfo,
  ROLE_COLORS,
  ROLE_LABELS,
} from '../shared/gameTypes';

interface ChatVoicePanelProps {
  messages: ChatMessage[];
  players: PlayerInfo[];
  localPlayerId: string | null;
  micActive: boolean;
  micMuted: boolean;
  voicePermission: 'prompt' | 'granted' | 'denied';
  blockedPeerIds: string[];
  onSendMessage: (text: string) => void;
  onEnableMic: () => void;
  onToggleMicMute: () => void;
  onToggleBlockPeer: (peerId: string) => void;
  onReportPeer: (peerId: string, reason: string) => void;
}

export function ChatVoicePanel({
  messages,
  players,
  localPlayerId,
  micActive,
  micMuted,
  voicePermission,
  blockedPeerIds,
  onSendMessage,
  onEnableMic,
  onToggleMicMute,
  onToggleBlockPeer,
  onReportPeer,
}: ChatVoicePanelProps) {
  const [text, setText] = useState('');
  const [reportedId, setReportedId] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    onSendMessage(text.trim());
    setText('');
  };

  return (
    <div className="flex flex-col rounded-2xl border border-white/15 bg-[#1b1410]/95 text-[#fff8ef] shadow-xl overflow-hidden">
      {/* Voice Controls Bar */}
      <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-[#251b16] px-3.5 py-2.5">
        <div className="flex items-center gap-2 text-xs font-semibold">
          <Volume2 className="h-4 w-4 text-[#fbbf24]" />
          <span>Team Voice &amp; Chat</span>
        </div>
        {!micActive ? (
          <button
            onClick={onEnableMic}
            className="flex items-center gap-1.5 rounded-lg bg-[#f97316] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#ea580c] transition-colors whitespace-nowrap shrink-0"
          >
            <Mic className="h-3.5 w-3.5" />
            {voicePermission === 'denied' ? 'Mic Blocked' : 'Join Voice'}
          </button>
        ) : (
          <button
            onClick={onToggleMicMute}
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              micMuted
                ? 'bg-rose-600 text-white hover:bg-rose-500'
                : 'bg-emerald-600 text-white hover:bg-emerald-500'
            }`}
          >
            {micMuted ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
            {micMuted ? 'Muted' : 'Mic On'}
          </button>
        )}
      </div>

      {/* Teammate Moderation & Voice Status */}
      <div className="divide-y divide-white/5 border-b border-white/10 bg-[#18120e] px-3 py-1.5">
        {players.map((p) => {
          const isMe = p.id === localPlayerId;
          const blocked = blockedPeerIds.includes(p.id);
          return (
            <div key={p.id} className="flex items-center justify-between py-1 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="inline-block h-2.5 w-2.5 rounded-sm shrink-0"
                  style={{ backgroundColor: ROLE_COLORS[p.role] }}
                />
                <span className="truncate font-medium text-white">
                  {p.name}
                  {isMe ? ' (You)' : ''}
                </span>
                <span className="text-[11px] text-[#a69584] whitespace-nowrap">
                  {ROLE_LABELS[p.role]}
                </span>
              </div>
              {!isMe && (
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    onClick={() => onToggleBlockPeer(p.id)}
                    title={blocked ? 'Unblock player' : 'Mute & block player'}
                    className={`rounded p-1 transition-colors ${
                      blocked
                        ? 'bg-rose-500/20 text-rose-300'
                        : 'text-[#a69584] hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    {blocked ? <VolumeX className="h-3.5 w-3.5" /> : <ShieldBan className="h-3.5 w-3.5" />}
                  </button>
                  <button
                    onClick={() => {
                      onReportPeer(p.id, 'Disruptive chat or voice');
                      setReportedId(p.id);
                      setTimeout(() => setReportedId(null), 2000);
                    }}
                    title="Report player"
                    className="rounded p-1 text-[#a69584] hover:bg-white/10 hover:text-amber-300 transition-colors"
                  >
                    <Flag className="h-3.5 w-3.5" />
                  </button>
                  {reportedId === p.id && (
                    <span className="text-[10px] text-amber-300">Reported</span>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Chat Messages */}
      <div
        ref={scrollRef}
        className="chaos-scroll h-44 overflow-y-auto px-3 py-2.5 space-y-2 text-xs"
      >
        {messages
          .filter((m) => !blockedPeerIds.includes(m.senderId))
          .map((m) => (
            <div key={m.id} className="leading-snug">
              {m.senderRole === 'system' ? (
                <span className="text-[#c5b4a2] italic">{m.text}</span>
              ) : (
                <>
                  <span
                    className="font-bold mr-1.5"
                    style={{ color: ROLE_COLORS[m.senderRole] }}
                  >
                    {m.senderName}:
                  </span>
                  <span className="text-[#fff8ef] break-words">{m.text}</span>
                </>
              )}
            </div>
          ))}
      </div>

      {/* Input */}
      <form onSubmit={handleSubmit} className="flex gap-1.5 border-t border-white/10 bg-[#140e0b] p-2">
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Message team..."
          maxLength={200}
          className="flex-1 min-w-0 rounded-lg border border-white/10 bg-[#1f1712] px-2.5 py-1.5 text-xs text-white placeholder-[#8a7968] focus:border-[#f97316] focus:outline-none"
        />
        <button
          type="submit"
          className="rounded-lg bg-[#f97316] px-2.5 py-1.5 text-white hover:bg-[#ea580c] transition-colors shrink-0"
          aria-label="Send message"
        >
          <Send className="h-3.5 w-3.5" />
        </button>
      </form>
    </div>
  );
}
