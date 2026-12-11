import 'dotenv/config';
import http from 'http';
import path from 'path';
import express from 'express';
import { Server as SocketIOServer } from 'socket.io';
import { WebSocketServer, WebSocket } from 'ws';
import { GoogleGenAI, type LiveServerMessage, Modality } from '@google/genai';
import { ChaosChefServerEngine } from './server/gameEngine.ts';
import type { CameraPing, CameraState, Vec3 } from './src/shared/gameTypes.ts';

const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

// Dedicated module-scope Live API client (v1beta required for gemini-4-live)
const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY || '',
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

async function bootstrap() {
  const app = express();
  app.use(express.json());

  const engine = new ChaosChefServerEngine();

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      activeRooms: engine.rooms.size,
      liveApiConfigured: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  app.get('/api/rooms/public', (_req, res) => {
    const list: {
      roomCode: string;
      levelId: string;
      playersCount: number;
      phase: string;
    }[] = [];
    for (const r of engine.rooms.values()) {
      if (r.state.isPublic && (r.state.phase === 'waiting' || r.state.phase === 'paused')) {
        list.push({
          roomCode: r.state.roomCode,
          levelId: r.state.levelId,
          playersCount: r.state.players.filter((p) => p.connected).length,
          phase: r.state.phase,
        });
      }
    }
    res.json({ rooms: list });
  });

  const server = http.createServer(app);

  // Socket.IO for 3-player authoritative multiplayer, chat, and WebRTC signaling
  const io = new SocketIOServer(server, {
    path: '/socket.io',
    cors: {
      origin: '*',
      methods: ['GET', 'POST'],
    },
  });

  // WebSocketServer for Gemini Live API (/live) — handled via noServer so Socket.IO & /live coexist cleanly
  const liveWss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (req, socket, head) => {
    const reqUrl = req.url || '';
    if (reqUrl.startsWith('/live')) {
      liveWss.handleUpgrade(req, socket, head, (ws) => {
        liveWss.emit('connection', ws, req);
      });
    }
    // Note: /socket.io upgrades are handled automatically by Socket.IO's attached listener
  });

  liveWss.on('connection', async (clientWs: WebSocket) => {
    if (!process.env.GEMINI_API_KEY) {
      clientWs.send(
        JSON.stringify({
          error: 'GEMINI_API_KEY is not configured in environment secrets.',
        })
      );
      clientWs.close();
      return;
    }

    let session: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
    let closed = false;

    try {
      session = await liveAi.live.connect({
        model: 'gemini-4-live',
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Puck' } },
          },
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          systemInstruction:
            'You are Chef Remy, the upbeat, witty AI Sous-Chef Coach in the 3-player cooperative cooking game CHAOS CHEF. ' +
            'In CHAOS CHEF, three human players control ONE single chef together: Player 1 controls the Left Hand, Player 2 controls the Right Hand (who chops & tends heat), and Player 3 controls the Camera. ' +
            'Give short, punchy, enthusiastic kitchen callouts and recipe instructions! ' +
            'Recipes: Burger (Bun + Cooked Patty + Chopped Lettuce + Chopped Tomato), Pizza (Dough + Chopped Tomato + Cheese -> Bake in Oven), Sandwich (Bread + Cheese + Chopped Lettuce + Chopped Tomato), Crispy Fries (Chopped Potato -> Deep Fryer), Golden Pancakes (Cooked Flour + Egg + Milk), Berry Milkshake (Milk + Ice Cream + Chopped Strawberry -> Blender). ' +
            'Keep answers concise (1 to 3 sentences) so players can listen while cooking.',
        },
        callbacks: {
          onopen: () => {
            if (!closed && clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(JSON.stringify({ ready: true }));
            }
          },
          onmessage: (message: LiveServerMessage) => {
            if (closed || clientWs.readyState !== WebSocket.OPEN) return;
            const content = message.serverContent;
            if (content?.inputTranscription?.text) {
              clientWs.send(
                JSON.stringify({ inputTranscript: content.inputTranscription.text })
              );
            }
            if (content?.outputTranscription?.text) {
              clientWs.send(
                JSON.stringify({ outputTranscript: content.outputTranscription.text })
              );
            }
            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                clientWs.send(JSON.stringify({ audio: part.inlineData.data }));
              }
            }
            if (content?.interrupted) {
              clientWs.send(JSON.stringify({ interrupted: true }));
            }
          },
          onerror: (err) => {
            if (!closed && clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(
                JSON.stringify({
                  error: err instanceof Error ? err.message : 'Live API session error',
                })
              );
            }
          },
          onclose: () => {
            if (!closed && clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(JSON.stringify({ closed: true }));
            }
          },
        },
      });
    } catch (err) {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(
          JSON.stringify({
            error: err instanceof Error ? err.message : 'Failed to start Gemini Live session',
          })
        );
        clientWs.close();
      }
      return;
    }

    clientWs.on('message', (raw) => {
      if (!session || closed) return;
      try {
        const msg = JSON.parse(raw.toString()) as {
          audio?: string;
          text?: string;
          context?: string;
        };
        if (msg.audio) {
          session.sendRealtimeInput({
            audio: { data: msg.audio, mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (msg.text) {
          session.sendRealtimeInput({ text: msg.text });
        } else if (msg.context) {
          session.sendContextUpdate({
            systemInstruction:
              `You are Chef Remy in CHAOS CHEF. Keep replies under 2 sentences. Current live kitchen context: ${msg.context}`,
          });
        }
      } catch {
        // Ignore malformed client frames
      }
    });

    clientWs.on('close', () => {
      closed = true;
      try {
        session?.close();
      } catch {
        // Ignore close errors
      }
    });
  });

  // Socket.IO Multiplayer Handlers
  io.on('connection', (socket) => {
    socket.on(
      'room:create',
      (
        payload: { playerName: string; isPublic: boolean; levelId: string; outfitId: string },
        ack?: (res: unknown) => void
      ) => {
        engine.handleDisconnect(socket.id);
        const { room, player } = engine.createRoom({
          socketId: socket.id,
          playerName: payload?.playerName || 'Chef 1',
          isPublic: Boolean(payload?.isPublic),
          levelId: payload?.levelId || 'bistro_sunny',
          outfitId: payload?.outfitId || 'classic_white',
        });
        socket.join(room.state.roomCode);
        ack?.({
          ok: true,
          roomCode: room.state.roomCode,
          player,
          state: room.state,
          chatHistory: room.chatHistory,
        });
        io.to(room.state.roomCode).emit('room:state', room.state);
      }
    );

    socket.on(
      'room:quick_play',
      (
        payload: { playerName: string; levelId: string; outfitId: string },
        ack?: (res: unknown) => void
      ) => {
        engine.handleDisconnect(socket.id);
        const { room, player } = engine.findOrCreatePublicRoom({
          socketId: socket.id,
          playerName: payload?.playerName || 'Chef',
          levelId: payload?.levelId || 'bistro_sunny',
          outfitId: payload?.outfitId || 'classic_white',
        });
        socket.join(room.state.roomCode);
        ack?.({
          ok: true,
          roomCode: room.state.roomCode,
          player,
          state: room.state,
          chatHistory: room.chatHistory,
        });
        io.to(room.state.roomCode).emit('room:state', room.state);
        io.to(room.state.roomCode).emit('chat:history', room.chatHistory);
      }
    );

    socket.on(
      'room:join',
      (
        payload: { roomCode: string; playerName: string },
        ack?: (res: unknown) => void
      ) => {
        engine.handleDisconnect(socket.id);
        const joined = engine.joinRoom(
          payload?.roomCode || '',
          socket.id,
          payload?.playerName || 'Chef'
        );
        if (!joined) {
          ack?.({
            ok: false,
            error: 'Room not found or already full (3/3 players).',
          });
          return;
        }
        socket.join(joined.room.state.roomCode);
        ack?.({
          ok: true,
          roomCode: joined.room.state.roomCode,
          player: joined.player,
          state: joined.room.state,
          chatHistory: joined.room.chatHistory,
        });
        io.to(joined.room.state.roomCode).emit('room:state', joined.room.state);
        io.to(joined.room.state.roomCode).emit('chat:history', joined.room.chatHistory);
      }
    );

    socket.on(
      'room:reconnect',
      (
        payload: { roomCode: string; reconnectToken: string },
        ack?: (res: unknown) => void
      ) => {
        const res = engine.reconnectPlayer(
          payload?.roomCode || '',
          socket.id,
          payload?.reconnectToken || ''
        );
        if (!res) {
          ack?.({ ok: false, error: 'Session expired.' });
          return;
        }
        socket.join(res.room.state.roomCode);
        ack?.({
          ok: true,
          roomCode: res.room.state.roomCode,
          player: res.player,
          state: res.room.state,
          chatHistory: res.room.chatHistory,
        });
        io.to(res.room.state.roomCode).emit('room:state', res.room.state);
        io.to(res.room.state.roomCode).emit('chat:history', res.room.chatHistory);
      }
    );

    socket.on('room:settings', (payload: { levelId?: string; outfitId?: string }) => {
      const room = engine.updateRoomSettings(socket.id, payload?.levelId, payload?.outfitId);
      if (room) {
        io.to(room.state.roomCode).emit('room:state', room.state);
      }
    });

    socket.on('room:start', (_payload: unknown, ack?: (res: unknown) => void) => {
      const res = engine.startGame(socket.id);
      ack?.({ ok: res.ok, error: res.error });
      if (res.ok && res.room) {
        io.to(res.room.state.roomCode).emit('room:state', res.room.state);
        io.to(res.room.state.roomCode).emit('chat:history', res.room.chatHistory);
      }
    });

    socket.on('room:pause_toggle', () => {
      const room = engine.togglePause(socket.id);
      if (room) {
        io.to(room.state.roomCode).emit('room:state', room.state);
      }
    });

    socket.on('room:open_slot', () => {
      const code = engine.socketToRoom.get(socket.id);
      if (!code) return;
      const room = engine.rooms.get(code);
      if (!room) return;
      const player = room.state.players.find((p) => p.id === socket.id);
      if (!player) return;
      room.state.pauseReason = `Open replacement slot! Share code ${code} so a friend can take the disconnected role.`;
      io.to(code).emit('room:state', room.state);
    });

    socket.on('room:leave', () => {
      const code = engine.socketToRoom.get(socket.id);
      if (code) socket.leave(code);
      const res = engine.handleDisconnect(socket.id);
      if (res) {
        io.to(res.room.state.roomCode).emit('room:state', res.room.state);
        io.to(res.room.state.roomCode).emit('chat:history', res.room.chatHistory);
      }
    });

    // Authoritative Player Controls
    socket.on('hand:move', (pos: Vec3) => {
      if (pos && typeof pos.x === 'number' && typeof pos.y === 'number' && typeof pos.z === 'number') {
        engine.moveHand(socket.id, pos);
      }
    });

    socket.on('hand:grab_or_drop', () => {
      const changed = engine.grabOrDrop(socket.id);
      if (changed) {
        const code = engine.socketToRoom.get(socket.id);
        const room = code ? engine.rooms.get(code) : null;
        if (room) io.to(room.state.roomCode).emit('room:state', room.state);
      }
    });

    socket.on('hand:action', () => {
      const changed = engine.performHandAction(socket.id);
      if (changed) {
        const code = engine.socketToRoom.get(socket.id);
        const room = code ? engine.rooms.get(code) : null;
        if (room) io.to(room.state.roomCode).emit('room:state', room.state);
      }
    });

    socket.on('camera:update', (cam: Partial<CameraState>) => {
      engine.updateCamera(socket.id, cam || {});
    });

    socket.on('camera:ping', (ping: Omit<CameraPing, 'expiresAt'>) => {
      if (ping && typeof ping.x === 'number') {
        const ok = engine.sendCameraPing(socket.id, ping);
        if (ok) {
          const code = engine.socketToRoom.get(socket.id);
          const room = code ? engine.rooms.get(code) : null;
          if (room) io.to(room.state.roomCode).emit('room:state', room.state);
        }
      }
    });

    // Live Team Text Chat & Moderation
    socket.on('chat:send', (text: string) => {
      if (typeof text !== 'string') return;
      const msg = engine.addChatMessage(socket.id, text);
      if (msg) {
        const code = engine.socketToRoom.get(socket.id);
        if (code) io.to(code).emit('chat:message', msg);
      }
    });

    socket.on('chat:report', (payload: { targetId: string; reason: string }) => {
      if (payload?.targetId) {
        engine.reportPlayer(socket.id, payload.targetId, payload.reason || 'Inappropriate behavior');
      }
    });

    // Voice & WebRTC Signaling
    socket.on('voice:state', (payload: { muted: boolean; speaking: boolean }) => {
      const code = engine.socketToRoom.get(socket.id);
      if (!code) return;
      const room = engine.rooms.get(code);
      if (!room) return;
      const p = room.state.players.find((pl) => pl.id === socket.id);
      if (!p) return;
      p.muted = Boolean(payload?.muted);
      p.speaking = Boolean(payload?.speaking);
      io.to(code).emit('room:state', room.state);
    });

    socket.on('webrtc:offer', (payload: { to: string; sdp: unknown }) => {
      if (payload?.to) {
        io.to(payload.to).emit('webrtc:offer', { from: socket.id, sdp: payload.sdp });
      }
    });

    socket.on('webrtc:answer', (payload: { to: string; sdp: unknown }) => {
      if (payload?.to) {
        io.to(payload.to).emit('webrtc:answer', { from: socket.id, sdp: payload.sdp });
      }
    });

    socket.on('webrtc:ice-candidate', (payload: { to: string; candidate: unknown }) => {
      if (payload?.to) {
        io.to(payload.to).emit('webrtc:ice-candidate', {
          from: socket.id,
          candidate: payload.candidate,
        });
      }
    });

    socket.on('disconnect', () => {
      const res = engine.handleDisconnect(socket.id);
      if (res) {
        io.to(res.room.state.roomCode).emit('room:state', res.room.state);
        io.to(res.room.state.roomCode).emit('chat:history', res.room.chatHistory);
        io.to(res.room.state.roomCode).emit('webrtc:peer-left', { peerId: socket.id });
      }
    });
  });

  // 20Hz Authoritative Simulation Loop
  setInterval(() => {
    const activeRooms = engine.tickAll(0.05);
    for (const room of activeRooms) {
      io.to(room.state.roomCode).emit('room:state', room.state);
    }
  }, 50);

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`CHAOS CHEF server listening on http://0.0.0.0:${PORT}`);
  });
}

bootstrap();
