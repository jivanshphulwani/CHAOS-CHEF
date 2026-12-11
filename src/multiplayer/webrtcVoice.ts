import type { Socket } from 'socket.io-client';

const ICE_CONFIG: RTCConfiguration = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
};

export class WebRTCVoiceManager {
  private socket: Socket;
  private localStream: MediaStream | null = null;
  private peers = new Map<string, RTCPeerConnection>();
  private audioElements = new Map<string, HTMLAudioElement>();
  private blockedPeers = new Set<string>();

  public micActive = false;
  public micMuted = false;
  public permissionState: 'prompt' | 'granted' | 'denied' = 'prompt';
  public connectedPeersCount = 0;

  private onStatusChange?: () => void;

  constructor(socket: Socket, onStatusChange?: () => void) {
    this.socket = socket;
    this.onStatusChange = onStatusChange;
    this.registerSignaling();
  }

  private registerSignaling(): void {
    this.socket.on('webrtc:offer', async ({ from, sdp }: { from: string; sdp: RTCSessionDescriptionInit }) => {
      const pc = this.getOrCreatePeer(from);
      await pc.setRemoteDescription(new RTCSessionDescription(sdp));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      this.socket.emit('webrtc:answer', { to: from, sdp: answer });
    });

    this.socket.on('webrtc:answer', async ({ from, sdp }: { from: string; sdp: RTCSessionDescriptionInit }) => {
      const pc = this.peers.get(from);
      if (!pc) return;
      await pc.setRemoteDescription(new RTCSessionDescription(sdp));
    });

    this.socket.on('webrtc:ice-candidate', async ({ from, candidate }: { from: string; candidate: RTCIceCandidateInit }) => {
      const pc = this.peers.get(from);
      if (pc && candidate) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch {
          // Ignore stale candidates
        }
      }
    });

    this.socket.on('webrtc:peer-left', ({ peerId }: { peerId: string }) => {
      this.removePeer(peerId);
    });
  }

  public async enableMic(teammateIds: string[]): Promise<boolean> {
    try {
      if (!this.localStream) {
        this.localStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
      }
      this.permissionState = 'granted';
      this.micActive = true;
      this.micMuted = false;
      this.localStream.getAudioTracks().forEach((t) => (t.enabled = true));
      this.socket.emit('voice:state', { muted: false, speaking: false });

      for (const peerId of teammateIds) {
        if (peerId !== this.socket.id) {
          await this.connectToPeer(peerId);
        }
      }
      this.onStatusChange?.();
      return true;
    } catch {
      this.permissionState = 'denied';
      this.micActive = false;
      this.onStatusChange?.();
      return false;
    }
  }

  public toggleMute(): boolean {
    if (!this.localStream) return true;
    this.micMuted = !this.micMuted;
    this.localStream.getAudioTracks().forEach((t) => {
      t.enabled = !this.micMuted;
    });
    this.socket.emit('voice:state', { muted: this.micMuted, speaking: !this.micMuted });
    this.onStatusChange?.();
    return this.micMuted;
  }

  public setPeerBlocked(peerId: string, blocked: boolean): void {
    if (blocked) this.blockedPeers.add(peerId);
    else this.blockedPeers.delete(peerId);

    const el = this.audioElements.get(peerId);
    if (el) el.muted = blocked;
  }

  public isPeerBlocked(peerId: string): boolean {
    return this.blockedPeers.has(peerId);
  }

  public async syncTeammates(teammateIds: string[]): Promise<void> {
    if (!this.micActive || !this.localStream) return;
    for (const id of teammateIds) {
      if (id !== this.socket.id && !this.peers.has(id) && (this.socket.id || '') < id) {
        await this.connectToPeer(id);
      }
    }
  }

  private getOrCreatePeer(peerId: string): RTCPeerConnection {
    const existing = this.peers.get(peerId);
    if (existing) return existing;

    const pc = new RTCPeerConnection(ICE_CONFIG);
    if (this.localStream) {
      this.localStream.getTracks().forEach((track) => {
        pc.addTrack(track, this.localStream!);
      });
    }

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        this.socket.emit('webrtc:ice-candidate', { to: peerId, candidate: e.candidate });
      }
    };

    pc.ontrack = (e) => {
      let audio = this.audioElements.get(peerId);
      if (!audio) {
        audio = document.createElement('audio');
        audio.autoplay = true;
        audio.muted = this.blockedPeers.has(peerId);
        this.audioElements.set(peerId, audio);
      }
      audio.srcObject = e.streams[0];
    };

    pc.onconnectionstatechange = () => {
      this.connectedPeersCount = Array.from(this.peers.values()).filter(
        (p) => p.connectionState === 'connected'
      ).length;
      this.onStatusChange?.();
    };

    this.peers.set(peerId, pc);
    return pc;
  }

  private async connectToPeer(peerId: string): Promise<void> {
    const pc = this.getOrCreatePeer(peerId);
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    this.socket.emit('webrtc:offer', { to: peerId, sdp: offer });
  }

  private removePeer(peerId: string): void {
    const pc = this.peers.get(peerId);
    if (pc) {
      pc.close();
      this.peers.delete(peerId);
    }
    const audio = this.audioElements.get(peerId);
    if (audio) {
      audio.srcObject = null;
      this.audioElements.delete(peerId);
    }
    this.connectedPeersCount = Array.from(this.peers.values()).filter(
      (p) => p.connectionState === 'connected'
    ).length;
    this.onStatusChange?.();
  }

  public dispose(): void {
    for (const id of Array.from(this.peers.keys())) {
      this.removePeer(id);
    }
    if (this.localStream) {
      this.localStream.getTracks().forEach((t) => t.stop());
      this.localStream = null;
    }
    this.micActive = false;
  }
}
