// Real-time Gemini Live API (gemini-4-live) Voice Coach Client
// Uses 16kHz PCM mic capture and gapless 24kHz PCM audio output scheduling

function float32ToPcm16Base64(float32: Float32Array): string {
  const int16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    int16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  const bytes = new Uint8Array(int16.buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64Pcm16ToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const int16 = new Int16Array(bytes.buffer);
  const float32 = new Float32Array(int16.length);
  for (let i = 0; i < int16.length; i++) {
    float32[i] = int16[i] / 0x8000;
  }
  return float32;
}

export interface LiveCoachCallbacks {
  onStatus: (status: 'disconnected' | 'connecting' | 'connected' | 'error', errorMsg?: string) => void;
  onTranscript: (speaker: 'you' | 'chef_remy', text: string) => void;
}

export class GeminiLiveCoachClient {
  private ws: WebSocket | null = null;
  private inputCtx: AudioContext | null = null;
  private outputCtx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private processor: ScriptProcessorNode | null = null;
  private nextStartTime = 0;
  private activeSources = new Set<AudioBufferSourceNode>();
  private callbacks: LiveCoachCallbacks;

  constructor(callbacks: LiveCoachCallbacks) {
    this.callbacks = callbacks;
  }

  public async connect(): Promise<void> {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) return;
    this.callbacks.onStatus('connecting');

    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
        },
      });
    } catch {
      this.callbacks.onStatus('error', 'Microphone permission is required for Live Voice Coach.');
      return;
    }

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/live`);
    this.ws = ws;

    this.inputCtx = new AudioContext({ sampleRate: 16000 });
    this.outputCtx = new AudioContext({ sampleRate: 24000 });
    this.nextStartTime = this.outputCtx.currentTime;

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data) as {
          ready?: boolean;
          audio?: string;
          inputTranscript?: string;
          outputTranscript?: string;
          interrupted?: boolean;
          error?: string;
        };

        if (msg.ready) {
          this.callbacks.onStatus('connected');
          this.startMicStreaming();
        } else if (msg.error) {
          this.callbacks.onStatus('error', msg.error);
        } else if (msg.interrupted) {
          this.stopPlayback();
        } else if (msg.audio) {
          this.playPcmChunk(msg.audio);
        } else if (msg.inputTranscript) {
          this.callbacks.onTranscript('you', msg.inputTranscript);
        } else if (msg.outputTranscript) {
          this.callbacks.onTranscript('chef_remy', msg.outputTranscript);
        }
      } catch {
        // Ignore malformed packets
      }
    };

    ws.onerror = () => {
      this.callbacks.onStatus('error', 'Voice connection interrupted.');
    };

    ws.onclose = () => {
      this.cleanupAudio();
      this.callbacks.onStatus('disconnected');
    };
  }

  private startMicStreaming(): void {
    if (!this.inputCtx || !this.stream || !this.ws) return;
    if (this.inputCtx.state === 'suspended') {
      void this.inputCtx.resume();
    }
    const source = this.inputCtx.createMediaStreamSource(this.stream);
    const processor = this.inputCtx.createScriptProcessor(4096, 1, 1);
    this.processor = processor;

    processor.onaudioprocess = (e) => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
      const pcmBase64 = float32ToPcm16Base64(e.inputBuffer.getChannelData(0));
      this.ws.send(JSON.stringify({ audio: pcmBase64 }));
    };

    source.connect(processor);
    processor.connect(this.inputCtx.destination);
  }

  private playPcmChunk(base64Audio: string): void {
    if (!this.outputCtx) return;
    if (this.outputCtx.state === 'suspended') {
      void this.outputCtx.resume();
    }
    const float32 = base64Pcm16ToFloat32(base64Audio);
    const buffer = this.outputCtx.createBuffer(1, float32.length, 24000);
    buffer.getChannelData(0).set(float32);

    const src = this.outputCtx.createBufferSource();
    src.buffer = buffer;
    src.connect(this.outputCtx.destination);

    const now = this.outputCtx.currentTime;
    const startAt = Math.max(now, this.nextStartTime);
    src.start(startAt);
    this.nextStartTime = startAt + buffer.duration;

    this.activeSources.add(src);
    src.onended = () => {
      this.activeSources.delete(src);
    };
  }

  private stopPlayback(): void {
    for (const src of this.activeSources) {
      try {
        src.stop();
      } catch {
        // Ignore already stopped
      }
    }
    this.activeSources.clear();
    if (this.outputCtx) {
      this.nextStartTime = this.outputCtx.currentTime;
    }
  }

  public sendContext(contextText: string): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ context: contextText }));
    }
  }

  public sendText(text: string): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ text }));
      this.callbacks.onTranscript('you', text);
    }
  }

  private cleanupAudio(): void {
    this.stopPlayback();
    if (this.processor) {
      this.processor.disconnect();
      this.processor = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.inputCtx) {
      void this.inputCtx.close();
      this.inputCtx = null;
    }
    if (this.outputCtx) {
      void this.outputCtx.close();
      this.outputCtx = null;
    }
  }

  public disconnect(): void {
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.cleanupAudio();
    this.callbacks.onStatus('disconnected');
  }
}
