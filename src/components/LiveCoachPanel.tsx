import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Send, Sparkles, Volume2, X } from 'lucide-react';
import { GeminiLiveCoachClient } from '../ai/geminiLiveCoach';

interface LiveCoachPanelProps {
  open: boolean;
  onClose: () => void;
  liveContextSummary: string;
}

interface TranscriptLine {
  id: string;
  speaker: 'you' | 'chef_remy';
  text: string;
}

export function LiveCoachPanel({ open, onClose, liveContextSummary }: LiveCoachPanelProps) {
  const [status, setStatus] = useState<'disconnected' | 'connecting' | 'connected' | 'error'>('disconnected');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [transcripts, setTranscripts] = useState<TranscriptLine[]>([
    {
      id: 'intro',
      speaker: 'chef_remy',
      text: 'Bonjour! Tap Start Voice Conversation to ask me any recipe or kitchen coordination question in real time!',
    },
  ]);
  const [textInput, setTextInput] = useState('');
  const clientRef = useRef<GeminiLiveCoachClient | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [transcripts]);

  useEffect(() => {
    if (status === 'connected' && liveContextSummary) {
      clientRef.current?.sendContext(liveContextSummary);
    }
  }, [liveContextSummary, status]);

  useEffect(() => {
    return () => {
      clientRef.current?.disconnect();
      clientRef.current = null;
    };
  }, []);

  const toggleVoice = async () => {
    if (status === 'connected' || status === 'connecting') {
      clientRef.current?.disconnect();
      setStatus('disconnected');
      return;
    }

    setErrorMsg(null);
    const client = new GeminiLiveCoachClient({
      onStatus: (s, err) => {
        setStatus(s);
        if (err) setErrorMsg(err);
      },
      onTranscript: (speaker, text) => {
        setTranscripts((prev) => {
          const last = prev[prev.length - 1];
          if (last && last.speaker === speaker && last.id !== 'intro') {
            return [...prev.slice(0, -1), { ...last, text: last.text + ' ' + text }];
          }
          return [...prev.slice(-24), { id: `${Date.now()}_${Math.random()}`, speaker, text }];
        });
      },
    });
    clientRef.current = client;
    await client.connect();
  };

  const handleSendText = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = textInput.trim();
    if (!trimmed || status !== 'connected') return;
    clientRef.current?.sendText(trimmed);
    setTextInput('');
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
      <div className="w-full max-w-lg rounded-2xl border border-[#f59e0b]/30 bg-[#1e1612] text-[#fff8ef] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4 bg-[#281d17]">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#f97316] text-white">
              <Volume2 className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-display text-lg font-bold tracking-tight">Chef Remy Live Voice</h3>
              <p className="text-xs text-[#d6c7b8]">Real-time Sous-Chef Audio Conversation</p>
            </div>
          </div>
          <button
            onClick={() => {
              clientRef.current?.disconnect();
              onClose();
            }}
            className="rounded-lg p-2 text-[#d6c7b8] hover:bg-white/10 hover:text-white transition-colors"
            aria-label="Close Live Coach"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#150f0c] p-3">
            <div className="text-xs">
              <span className="font-semibold text-[#fbbf24]">
                {status === 'connected'
                  ? 'Live Audio Active (Speak naturally)'
                  : status === 'connecting'
                  ? 'Connecting voice stream...'
                  : status === 'error'
                  ? 'Connection Issue'
                  : 'Voice Idle'}
              </span>
              {errorMsg && <p className="mt-0.5 text-rose-400">{errorMsg}</p>}
            </div>
            <button
              onClick={toggleVoice}
              className={`flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                status === 'connected'
                  ? 'bg-rose-600 hover:bg-rose-500 text-white'
                  : 'bg-[#f97316] hover:bg-[#ea580c] text-white'
              }`}
            >
              {status === 'connected' ? (
                <>
                  <MicOff className="h-4 w-4" /> Stop Voice
                </>
              ) : (
                <>
                  <Mic className="h-4 w-4" /> Start Voice Conversation
                </>
              )}
            </button>
          </div>

          <div
            ref={listRef}
            className="chaos-scroll h-56 overflow-y-auto rounded-xl border border-white/10 bg-[#140e0b] p-3.5 space-y-2.5"
          >
            {transcripts.map((t) => (
              <div
                key={t.id}
                className={`flex flex-col ${t.speaker === 'you' ? 'items-end' : 'items-start'}`}
              >
                <span className="mb-0.5 text-[11px] font-medium text-[#b5a392]">
                  {t.speaker === 'you' ? 'You' : 'Chef Remy'}
                </span>
                <div
                  className={`max-w-[85%] rounded-xl px-3.5 py-2 text-sm leading-relaxed ${
                    t.speaker === 'you'
                      ? 'bg-[#38bdf8]/20 text-[#e0f2fe]'
                      : 'bg-[#2b2019] text-[#fff8ef] border border-white/10'
                  }`}
                >
                  {t.text}
                </div>
              </div>
            ))}
          </div>

          <form onSubmit={handleSendText} className="flex gap-2">
            <input
              type="text"
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              disabled={status !== 'connected'}
              placeholder={
                status === 'connected'
                  ? 'Ask Chef Remy via text or speak into mic...'
                  : 'Start Voice Conversation first to chat with Chef Remy'
              }
              className="flex-1 rounded-xl border border-white/10 bg-[#140e0b] px-3.5 py-2.5 text-sm text-white placeholder-[#8a7968] focus:border-[#f97316] focus:outline-none disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={status !== 'connected' || !textInput.trim()}
              className="flex items-center gap-1.5 rounded-xl bg-[#f97316] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#ea580c] disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
            >
              <Send className="h-4 w-4" /> Send
            </button>
          </form>

          <div className="flex items-center gap-2 text-xs text-[#b5a392]">
            <Sparkles className="h-3.5 w-3.5 text-[#fbbf24]" />
            <span>Try asking: &ldquo;How do we make the Brick-Oven Pizza?&rdquo; or &ldquo;Who cuts the lettuce?&rdquo;</span>
          </div>
        </div>
      </div>
    </div>
  );
}
