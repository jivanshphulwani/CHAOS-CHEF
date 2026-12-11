import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import {
  Bell,
  Camera,
  Check,
  ChefHat,
  ChevronDown,
  ChevronUp,
  Coins,
  Copy,
  Hand,
  HelpCircle,
  Lock,
  LogOut,
  MessageSquare,
  Mic,
  Pause,
  Play,
  Plus,
  Settings,
  ShoppingBag,
  Sparkles,
  Users,
  Video,
} from 'lucide-react';
import {
  CAMERA_PRESETS,
  ChatMessage,
  CHEF_OUTFITS,
  INGREDIENTS,
  KITCHEN_LEVELS,
  PlayerInfo,
  PlayerRole,
  RECIPES,
  ROLE_COLORS,
  ROLE_LABELS,
  RoomGameState,
  Vec3,
} from './shared/gameTypes';
import {
  KitchenSceneManager,
  ProjectedBubble,
  ProjectedIngredientHint,
  ProjectedPing,
  ProjectedStationBar,
} from './engine/KitchenSceneManager';
import { soundEngine } from './audio/audioEngine';
import { WebRTCVoiceManager } from './multiplayer/webrtcVoice';
import {
  applyMatchResults,
  loadProgress,
  PlayerProgress,
  saveProgress,
} from './progression/playerProgress';
import { ChatVoicePanel } from './components/ChatVoicePanel';
import { LiveCoachPanel } from './components/LiveCoachPanel';
import {
  HowToPlayModal,
  ProgressionModal,
  ResultScreenModal,
  SettingsModal,
} from './components/Modals';

const RECONNECT_KEY = 'chaos_chef_reconnect_v1';

function formatTime(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem.toString().padStart(2, '0')}`;
}

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<KitchenSceneManager | null>(null);
  const socketRef = useRef<Socket | null>(null);
  const voiceRef = useRef<WebRTCVoiceManager | null>(null);

  const [progress, setProgress] = useState<PlayerProgress>(() => loadProgress());
  const [playerName, setPlayerName] = useState(() => loadProgress().playerName);
  const [joinCode, setJoinCode] = useState('');
  const [roomState, setRoomState] = useState<RoomGameState | null>(null);
  const [localPlayerId, setLocalPlayerId] = useState<string | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [networkError, setNetworkError] = useState<string | null>(null);
  const [socketConnected, setSocketConnected] = useState(false);

  // Modals & HUD state
  const [showHowTo, setShowHowTo] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showProgression, setShowProgression] = useState(false);
  const [showLiveCoach, setShowLiveCoach] = useState(false);
  const [showChatDrawer, setShowChatDrawer] = useState(true);
  const [hudCollapsed, setHudCollapsed] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [unlockedRewards, setUnlockedRewards] = useState<string[]>([]);

  // Voice & Moderation UI state
  const [micActive, setMicActive] = useState(false);
  const [micMuted, setMicMuted] = useState(false);
  const [voicePermission, setVoicePermission] = useState<'prompt' | 'granted' | 'denied'>('prompt');
  const [blockedPeerIds, setBlockedPeerIds] = useState<string[]>([]);

  // Projected 3D overlays
  const [hudProjections, setHudProjections] = useState<{
    bubbles: ProjectedBubble[];
    stationBars: ProjectedStationBar[];
    ping: ProjectedPing | null;
    nearestHint: ProjectedIngredientHint | null;
  }>({ bubbles: [], stationBars: [], ping: null, nearestHint: null });

  const [toastMsg, setToastMsg] = useState<{ text: string; key: number } | null>(null);
  const lastEventTsRef = useRef<number>(0);
  const finishHandledRef = useRef<string | null>(null);

  const localPlayer: PlayerInfo | undefined = useMemo(
    () => roomState?.players.find((p) => p.id === localPlayerId),
    [roomState, localPlayerId]
  );
  const localRole: PlayerRole | null = localPlayer?.role ?? null;

  // Refs for game-loop keyboard steering without stale closures
  const roomStateRef = useRef<RoomGameState | null>(null);
  roomStateRef.current = roomState;
  const localRoleRef = useRef<PlayerRole | null>(null);
  localRoleRef.current = localRole;
  const localHandPosRef = useRef<Vec3>({ x: 0, y: 1.15, z: -0.55 });
  const heldKeysRef = useRef<Record<string, boolean>>({});

  // Sync audio preferences
  useEffect(() => {
    soundEngine.musicVolume = progress.musicVolume;
    soundEngine.sfxVolume = progress.sfxVolume;
    soundEngine.muted = progress.muted;
    soundEngine.applyVolumes();
  }, [progress.musicVolume, progress.sfxVolume, progress.muted]);

  // Initialize Three.js Kitchen Scene ONCE
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;
    const manager = new KitchenSceneManager(mount);
    sceneRef.current = manager;

    manager.onHudProjection = (proj) => {
      setHudProjections(proj);
    };

    manager.onCameraChange = (cam) => {
      socketRef.current?.emit('camera:update', cam);
    };

    manager.onCameraPing = (pos, label) => {
      soundEngine.playClick();
      socketRef.current?.emit('camera:ping', { ...pos, label });
    };

    manager.onPointerMoveHand = (pos) => {
      const role = localRoleRef.current;
      if (role !== 'left_hand' && role !== 'right_hand') return;
      localHandPosRef.current = pos;
      socketRef.current?.emit('hand:move', pos);
    };

    return () => {
      manager.dispose();
      sceneRef.current = null;
    };
  }, []);

  // Initialize Socket.IO & WebRTC Voice
  useEffect(() => {
    const socket = io({ path: '/socket.io', reconnection: true });
    socketRef.current = socket;

    const voice = new WebRTCVoiceManager(socket, () => {
      setMicActive(voice.micActive);
      setMicMuted(voice.micMuted);
      setVoicePermission(voice.permissionState);
    });
    voiceRef.current = voice;

    socket.on('connect', () => {
      setSocketConnected(true);
      setLocalPlayerId(socket.id || null);

      // Attempt automatic session reconnect if tab reloaded mid-match
      try {
        const saved = sessionStorage.getItem(RECONNECT_KEY);
        if (saved) {
          const parsed = JSON.parse(saved) as { roomCode: string; reconnectToken: string };
          socket.emit('room:reconnect', parsed, (res: {
            ok: boolean;
            player?: PlayerInfo;
            state?: RoomGameState;
            chatHistory?: ChatMessage[];
          }) => {
            if (res?.ok && res.state && res.player) {
              setRoomState(res.state);
              setChatMessages(res.chatHistory || []);
              sessionStorage.setItem(
                RECONNECT_KEY,
                JSON.stringify({
                  roomCode: res.state.roomCode,
                  reconnectToken: res.player.reconnectToken,
                })
              );
            } else {
              sessionStorage.removeItem(RECONNECT_KEY);
            }
          });
        }
      } catch {
        // Ignore storage errors
      }
    });

    socket.on('disconnect', () => {
      setSocketConnected(false);
    });

    socket.on('room:state', (state: RoomGameState) => {
      setRoomState(state);
      sceneRef.current?.setGameState(state);

      // Sync WebRTC peers if mic is already enabled
      void voice.syncTeammates(state.players.filter((p) => p.connected).map((p) => p.id));

      // Sound & toast reactions to authoritative events
      if (state.lastEvent && state.lastEvent.timestamp > lastEventTsRef.current) {
        lastEventTsRef.current = state.lastEvent.timestamp;
        setToastMsg({ text: state.lastEvent.message, key: state.lastEvent.timestamp });
        switch (state.lastEvent.type) {
          case 'grab':
          case 'pass':
          case 'assemble':
            soundEngine.playGrab();
            break;
          case 'chop':
          case 'chop_done':
            soundEngine.playChop();
            break;
          case 'cook_start':
          case 'stir':
            soundEngine.playSizzle();
            break;
          case 'cook_done':
          case 'bell':
            soundEngine.playDing();
            break;
          case 'new_order':
            soundEngine.playOrderIn();
            break;
          case 'serve_success':
          case 'plated':
            soundEngine.playSuccess();
            sceneRef.current?.spawnBurst(0.55, 1.2, 1.38, 0xfbbf24, 14);
            break;
          case 'burn_warn':
          case 'burnt':
          case 'serve_wrong':
          case 'customer_angry':
          case 'warn':
            soundEngine.playWarning();
            break;
        }
      }
    });

    socket.on('chat:history', (history: ChatMessage[]) => {
      setChatMessages(history);
    });

    socket.on('chat:message', (msg: ChatMessage) => {
      setChatMessages((prev) => [...prev.slice(-79), msg]);
    });

    return () => {
      voice.dispose();
      socket.disconnect();
      socketRef.current = null;
    };
  }, []);

  // Update Three.js showcase mode, role, and outfit
  useEffect(() => {
    const manager = sceneRef.current;
    if (!manager) return;

    if (!roomState || roomState.phase === 'waiting') {
      manager.setShowcaseMode(true);
      manager.setLocalRole(null);
      manager.applyOutfit(roomState?.outfitId || progress.selectedOutfit);
    } else {
      manager.setShowcaseMode(false);
      manager.setLocalRole(localRole);
    }
  }, [roomState, localRole, progress.selectedOutfit]);

  // Sync localHandPosRef when server state updates
  useEffect(() => {
    if (!roomState) return;
    if (localRole === 'left_hand') {
      localHandPosRef.current = { ...roomState.leftHand.position };
    } else if (localRole === 'right_hand') {
      localHandPosRef.current = { ...roomState.rightHand.position };
    }
  }, [roomState?.phase, localRole]);

  // Handle Match Results & Progression Unlocking once per finished match
  useEffect(() => {
    if (!roomState || roomState.phase !== 'finished') {
      finishHandledRef.current = null;
      return;
    }
    const matchKey = `${roomState.roomCode}_${roomState.score}_${roomState.ordersCompleted}`;
    if (finishHandledRef.current === matchKey) return;
    finishHandledRef.current = matchKey;

    setProgress((prev) => {
      const { next, newlyUnlockedAchievements, newlyCompletedDailies } = applyMatchResults(prev, {
        score: roomState.score,
        coinsEarned: roomState.coinsEarned,
        ordersCompleted: roomState.ordersCompleted,
        itemsBurnt: roomState.itemsBurnt,
      });
      setUnlockedRewards([...newlyUnlockedAchievements, ...newlyCompletedDailies]);
      return next;
    });
  }, [roomState]);

  // Continuous 25Hz keyboard movement loop for Hands & Camera
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      heldKeysRef.current[e.code] = true;

      const state = roomStateRef.current;
      const role = localRoleRef.current;
      if (!state) return;

      if (e.code === 'Escape' && (state.phase === 'playing' || state.phase === 'paused')) {
        socketRef.current?.emit('room:pause_toggle');
        return;
      }

      if (state.phase !== 'playing') return;

      if (e.code === 'Space') {
        e.preventDefault();
        if (role === 'left_hand' || role === 'right_hand') {
          socketRef.current?.emit('hand:grab_or_drop');
        } else if (role === 'camera') {
          const cam = sceneRef.current?.getCurrentCameraState();
          if (cam) {
            socketRef.current?.emit('camera:ping', {
              x: cam.focusX,
              y: 1.05,
              z: cam.focusZ,
              label: 'Focus Here!',
            });
          }
        }
      } else if (e.code === 'KeyF') {
        if (role === 'left_hand' || role === 'right_hand') {
          socketRef.current?.emit('hand:action');
        }
      } else if (role === 'camera') {
        const presetKeys: Record<string, string> = {
          Digit1: 'overview',
          Digit2: 'fridge',
          Digit3: 'prep',
          Digit4: 'cook',
          Digit5: 'pass',
        };
        const pId = presetKeys[e.code];
        if (pId && CAMERA_PRESETS[pId]) {
          const preset = CAMERA_PRESETS[pId];
          const cam = {
            yaw: preset.yaw,
            pitch: preset.pitch,
            zoom: preset.zoom,
            focusX: preset.focusX,
            focusY: 1.0,
            focusZ: preset.focusZ,
          };
          sceneRef.current?.setLocalCameraPreview(cam);
          socketRef.current?.emit('camera:update', cam);
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      heldKeysRef.current[e.code] = false;
    };

    const onBlur = () => {
      heldKeysRef.current = {};
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);

    let lastTime = performance.now();
    let emitAcc = 0;
    let rafId = 0;

    const loop = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      const state = roomStateRef.current;
      const role = localRoleRef.current;
      const keys = heldKeysRef.current;

      if (state && state.phase === 'playing' && role) {
        if (role === 'left_hand' || role === 'right_hand') {
          let ix = 0;
          let iz = 0;
          let iy = 0;
          if (keys['KeyW'] || keys['ArrowUp']) iz -= 1;
          if (keys['KeyS'] || keys['ArrowDown']) iz += 1;
          if (keys['KeyA'] || keys['ArrowLeft']) ix -= 1;
          if (keys['KeyD'] || keys['ArrowRight']) ix += 1;
          if (keys['KeyE']) iy += 1;
          if (keys['KeyQ']) iy -= 1;

          if (ix !== 0 || iz !== 0 || iy !== 0) {
            // Rotate WASD vector by camera yaw so W always pushes away from viewer!
            const yaw = state.camera.yaw;
            const cos = Math.cos(yaw);
            const sin = Math.sin(yaw);
            const worldDx = ix * cos + iz * sin;
            const worldDz = -ix * sin + iz * cos;
            const len = Math.hypot(worldDx, worldDz) || 1;
            const speed = 2.4;

            const cur = localHandPosRef.current;
            const nextPos: Vec3 = {
              x:
                role === 'left_hand'
                  ? Math.max(-1.9, Math.min(0.95, cur.x + (ix !== 0 || iz !== 0 ? (worldDx / len) * speed * dt : 0)))
                  : Math.max(-0.95, Math.min(1.9, cur.x + (ix !== 0 || iz !== 0 ? (worldDx / len) * speed * dt : 0))),
              y: Math.max(0.88, Math.min(1.65, cur.y + iy * 1.4 * dt)),
              z: Math.max(-1.75, Math.min(1.65, cur.z + (ix !== 0 || iz !== 0 ? (worldDz / len) * speed * dt : 0))),
            };
            localHandPosRef.current = nextPos;
            emitAcc += dt;
            if (emitAcc >= 0.04) {
              emitAcc = 0;
              socketRef.current?.emit('hand:move', nextPos);
            }
          }
        } else if (role === 'camera') {
          let dYaw = 0;
          let dPitch = 0;
          let dZoom = 0;
          if (keys['KeyA'] || keys['ArrowLeft']) dYaw -= 1.8 * dt;
          if (keys['KeyD'] || keys['ArrowRight']) dYaw += 1.8 * dt;
          if (keys['KeyW'] || keys['ArrowUp']) dPitch += 1.1 * dt;
          if (keys['KeyS'] || keys['ArrowDown']) dPitch -= 1.1 * dt;
          if (keys['Equal'] || keys['KeyE']) dZoom -= 3.2 * dt;
          if (keys['Minus'] || keys['KeyQ']) dZoom += 3.2 * dt;

          if (dYaw !== 0 || dPitch !== 0 || dZoom !== 0) {
            const cur = sceneRef.current?.getCurrentCameraState() || state.camera;
            const nextCam = {
              yaw: cur.yaw + dYaw,
              pitch: Math.max(0.25, Math.min(1.25, cur.pitch + dPitch)),
              zoom: Math.max(3.0, Math.min(9.5, cur.zoom + dZoom)),
              focusX: cur.focusX,
              focusY: cur.focusY,
              focusZ: cur.focusZ,
            };
            sceneRef.current?.setLocalCameraPreview(nextCam);
            emitAcc += dt;
            if (emitAcc >= 0.04) {
              emitAcc = 0;
              socketRef.current?.emit('camera:update', nextCam);
            }
          }
        }
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  const persistName = (name: string) => {
    setPlayerName(name);
    setProgress((prev) => {
      const next = { ...prev, playerName: name };
      saveProgress(next);
      return next;
    });
  };

  const handleRoomAck = useCallback(
    (res: {
      ok: boolean;
      error?: string;
      player?: PlayerInfo;
      state?: RoomGameState;
      chatHistory?: ChatMessage[];
    }) => {
      if (!res?.ok || !res.state || !res.player) {
        setNetworkError(res?.error || 'Could not enter room.');
        soundEngine.playWarning();
        return;
      }
      setNetworkError(null);
      setRoomState(res.state);
      setChatMessages(res.chatHistory || []);
      soundEngine.startMusic();
      soundEngine.playClick();
      sessionStorage.setItem(
        RECONNECT_KEY,
        JSON.stringify({
          roomCode: res.state.roomCode,
          reconnectToken: res.player.reconnectToken,
        })
      );
    },
    []
  );

  const handleQuickPlay = () => {
    soundEngine.playClick();
    soundEngine.startMusic();
    socketRef.current?.emit(
      'room:quick_play',
      {
        playerName: playerName.trim() || 'Chef',
        levelId: progress.selectedLevel,
        outfitId: progress.selectedOutfit,
      },
      handleRoomAck
    );
  };

  const handleCreatePrivate = () => {
    soundEngine.playClick();
    soundEngine.startMusic();
    socketRef.current?.emit(
      'room:create',
      {
        playerName: playerName.trim() || 'Chef',
        isPublic: false,
        levelId: progress.selectedLevel,
        outfitId: progress.selectedOutfit,
      },
      handleRoomAck
    );
  };

  const handleJoinByCode = (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCode.trim()) return;
    soundEngine.playClick();
    soundEngine.startMusic();
    socketRef.current?.emit(
      'room:join',
      { roomCode: joinCode.trim().toUpperCase(), playerName: playerName.trim() || 'Chef' },
      handleRoomAck
    );
  };

  const handleLeaveRoom = () => {
    soundEngine.playClick();
    socketRef.current?.emit('room:leave');
    sessionStorage.removeItem(RECONNECT_KEY);
    voiceRef.current?.dispose();
    setMicActive(false);
    setRoomState(null);
    setChatMessages([]);
  };

  const handleStartMatch = () => {
    soundEngine.playClick();
    socketRef.current?.emit('room:start', {}, (res: { ok: boolean; error?: string }) => {
      if (!res?.ok && res?.error) {
        setNetworkError(res.error);
        soundEngine.playWarning();
      } else {
        setNetworkError(null);
      }
    });
  };

  const handleSelectOrBuyOutfit = (outfitId: string) => {
    soundEngine.playClick();
    const outfit = CHEF_OUTFITS.find((o) => o.id === outfitId);
    if (!outfit) return;
    setProgress((prev) => {
      const owned = prev.unlockedOutfits.includes(outfitId);
      if (owned) {
        const next = { ...prev, selectedOutfit: outfitId };
        saveProgress(next);
        socketRef.current?.emit('room:settings', { outfitId });
        return next;
      }
      if (prev.coins < outfit.cost) return prev;
      const next = {
        ...prev,
        coins: prev.coins - outfit.cost,
        unlockedOutfits: [...prev.unlockedOutfits, outfitId],
        selectedOutfit: outfitId,
      };
      saveProgress(next);
      socketRef.current?.emit('room:settings', { outfitId });
      soundEngine.playSuccess();
      return next;
    });
  };

  const handleSelectOrBuyLevel = (levelId: string) => {
    soundEngine.playClick();
    const lvl = KITCHEN_LEVELS.find((l) => l.id === levelId);
    if (!lvl) return;
    setProgress((prev) => {
      const owned = prev.unlockedLevels.includes(levelId);
      if (owned) {
        const next = { ...prev, selectedLevel: levelId };
        saveProgress(next);
        socketRef.current?.emit('room:settings', { levelId });
        return next;
      }
      if (prev.coins < lvl.unlockCost) return prev;
      const next = {
        ...prev,
        coins: prev.coins - lvl.unlockCost,
        unlockedLevels: [...prev.unlockedLevels, levelId],
        selectedLevel: levelId,
      };
      saveProgress(next);
      socketRef.current?.emit('room:settings', { levelId });
      soundEngine.playSuccess();
      return next;
    });
  };

  const liveContextSummary = useMemo(() => {
    if (!roomState) return 'Player is in the main menu preparing to play.';
    const orders = roomState.customers
      .filter((c) => c.status === 'seated')
      .map((c) => `${c.customerName} wants ${RECIPES[c.recipeId].name}`)
      .join('; ');
    return `Room ${roomState.roomCode}, phase=${roomState.phase}, timeLeft=${Math.round(
      roomState.timeRemaining
    )}s, score=${roomState.score}, activeOrders=[${orders || 'none'}], assemblyPlate=[${roomState.assemblyParts
      .map((p) => `${p.type}(${p.state})`)
      .join(', ')}]`;
  }, [roomState]);

  const connectedPlayersCount = roomState?.players.filter((p) => p.connected).length ?? 0;

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#1b1410] text-[#fff8ef]">
      {/* Isolated 3D WebGL Mount Container */}
      <div ref={canvasMountRef} className="absolute inset-0 z-0" />

      {/* ============================================================
          SCREEN 1: MAIN MENU (LIVE 3D KITCHEN BACKDROP)
         ============================================================ */}
      {!roomState && (
        <div className="relative z-10 flex h-full w-full flex-col justify-between p-6 md:p-10 pointer-events-none">
          {/* Top bar */}
          <div className="flex items-center justify-between pointer-events-auto">
            <div className="flex items-center gap-3 rounded-xl border border-white/15 bg-[#1b1410]/90 px-4 py-2">
              <Coins className="h-4 w-4 text-[#fbbf24]" />
              <span className="font-mono-tabular text-sm font-bold text-[#fbbf24]">
                {progress.coins} coins
              </span>
              <span className="text-white/25">·</span>
              <span className="text-xs text-[#d6c7b8] font-mono-tabular">
                Best {progress.bestScore}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  soundEngine.playClick();
                  setShowLiveCoach(true);
                }}
                className="flex items-center gap-2 rounded-xl border border-[#fbbf24]/40 bg-[#2a1d14]/95 px-3.5 py-2 text-xs font-semibold text-[#fde68a] hover:bg-[#3a281c] transition-colors whitespace-nowrap shrink-0"
              >
                <Mic className="h-4 w-4 text-[#fbbf24]" /> Chef Remy Live Voice
              </button>
              <button
                onClick={() => {
                  soundEngine.playClick();
                  setShowProgression(true);
                }}
                className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#1b1410]/90 px-3.5 py-2 text-xs font-semibold hover:bg-[#2a1f19] transition-colors whitespace-nowrap shrink-0"
              >
                <ShoppingBag className="h-4 w-4 text-[#38bdf8]" /> Wardrobe &amp; Levels
              </button>
              <button
                onClick={() => {
                  soundEngine.playClick();
                  setShowHowTo(true);
                }}
                className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#1b1410]/90 px-3.5 py-2 text-xs font-semibold hover:bg-[#2a1f19] transition-colors whitespace-nowrap shrink-0"
              >
                <HelpCircle className="h-4 w-4 text-[#f97316]" /> How to Play
              </button>
              <button
                onClick={() => {
                  soundEngine.playClick();
                  setShowSettings(true);
                }}
                className="rounded-xl border border-white/15 bg-[#1b1410]/90 p-2 hover:bg-[#2a1f19] transition-colors"
                aria-label="Settings"
              >
                <Settings className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Left Hero Lockup over Calm Negative Space */}
          <div className="my-auto max-w-md rounded-2xl border border-white/15 bg-[#1a130f]/92 p-6 md:p-7 shadow-2xl pointer-events-auto space-y-5">
            <div className="flex items-center gap-3.5">
              <svg
                viewBox="0 0 64 64"
                className="h-14 w-14 shrink-0"
                aria-hidden="true"
              >
                <rect width="64" height="64" rx="16" fill="#f97316" />
                <path
                  d="M20 30c-4 0-7-3-7-7 0-3.5 2.5-6.4 5.8-6.9C20.2 12.6 25.6 10 32 10s11.8 2.6 13.2 6.1C48.5 16.6 51 19.5 51 23c0 4-3 7-7 7v11H20V30z"
                  fill="#fff8ef"
                />
                <rect x="20" y="40" width="24" height="6" rx="2" fill="#dc2626" />
                <path
                  d="M17 51l10-5m20 5l-10-5"
                  stroke="#fbbf24"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                />
              </svg>
              <div>
                <h1 className="font-display text-4xl font-extrabold tracking-tight leading-none text-white">
                  CHAOS CHEF
                </h1>
                <p className="mt-1 text-xs font-medium text-[#d6c7b8]">
                  3 Players · 1 Chef · 100% Kitchen Mayhem
                </p>
              </div>
            </div>

            {networkError && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3.5 py-2.5 text-xs text-rose-200">
                {networkError}
              </div>
            )}

            <div className="space-y-3">
              <label className="block">
                <span className="text-xs font-semibold text-[#cbb9a7]">Your Chef Name</span>
                <input
                  type="text"
                  value={playerName}
                  maxLength={18}
                  onChange={(e) => persistName(e.target.value)}
                  placeholder="Enter chef name..."
                  className="mt-1 w-full rounded-xl border border-white/15 bg-[#120c09] px-3.5 py-2.5 text-sm text-white placeholder-[#7a6b5d] focus:border-[#f97316] focus:outline-none"
                />
              </label>

              <button
                onClick={handleQuickPlay}
                disabled={!socketConnected}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#f97316] py-3.5 text-base font-bold text-white shadow-lg hover:bg-[#ea580c] disabled:opacity-50 transition-colors"
              >
                <Play className="h-5 w-5 fill-current" />
                Play Public Match
              </button>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  onClick={handleCreatePrivate}
                  disabled={!socketConnected}
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 py-2.5 text-xs font-semibold hover:bg-white/10 transition-colors whitespace-nowrap"
                >
                  <Plus className="h-4 w-4 text-[#fbbf24]" /> Create Private Room
                </button>
                <form onSubmit={handleJoinByCode} className="flex gap-1.5">
                  <input
                    type="text"
                    value={joinCode}
                    maxLength={6}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                    placeholder="CODE"
                    className="w-full min-w-0 rounded-xl border border-white/15 bg-[#120c09] px-2.5 py-2 text-center font-mono-tabular text-xs font-bold uppercase tracking-widest text-white placeholder-[#7a6b5d] focus:border-[#38bdf8] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!socketConnected || joinCode.trim().length < 4}
                    className="rounded-xl bg-[#38bdf8] px-3 py-2 text-xs font-bold text-[#0f172a] hover:bg-[#7dd3fc] disabled:opacity-40 transition-colors shrink-0"
                  >
                    Join
                  </button>
                </form>
              </div>
            </div>

            <div className="border-t border-white/10 pt-3 flex items-center justify-between text-xs text-[#a69584]">
              <span>
                Kitchen:{' '}
                <strong className="text-white">
                  {KITCHEN_LEVELS.find((l) => l.id === progress.selectedLevel)?.name}
                </strong>
              </span>
              <span>{socketConnected ? 'Server Ready' : 'Connecting...'}</span>
            </div>
          </div>

          {/* Flat control hint line */}
          <div className="text-center text-xs text-[#d6c7b8]/90">
            Player 1: Left Hand (WASD + Space) · Player 2: Right Hand (WASD + Space + F Chop/Cook) · Player 3: Camera Director (Drag + Scroll + Click Ping)
          </div>
        </div>
      )}

      {/* ============================================================
          SCREEN 2: WAITING ROOM (STRICT 3-PLAYER LOBBY)
         ============================================================ */}
      {roomState && roomState.phase === 'waiting' && (
        <div className="relative z-10 flex h-full w-full items-center justify-center p-4 md:p-8 bg-black/55">
          <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* Left 2 Columns: Slots & Settings */}
            <div className="lg:col-span-2 rounded-2xl border border-white/15 bg-[#1b1410] p-6 shadow-2xl space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
                <div>
                  <div className="text-xs font-semibold text-[#d6c7b8]">
                    {roomState.isPublic ? 'Public Matchmaking Room' : 'Private Co-Op Room'}
                  </div>
                  <h2 className="font-display text-2xl font-extrabold text-white">
                    Waiting for 3 Chefs ({connectedPlayersCount}/3)
                  </h2>
                </div>

                <div className="flex items-center gap-2">
                  <div className="rounded-xl border border-[#fbbf24]/40 bg-[#120c09] px-4 py-2 text-center">
                    <div className="text-[10px] text-[#b5a392]">ROOM CODE</div>
                    <div className="font-mono-tabular text-xl font-bold tracking-widest text-[#fbbf24]">
                      {roomState.roomCode}
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      void navigator.clipboard.writeText(roomState.roomCode);
                      setCopiedCode(true);
                      soundEngine.playClick();
                      setTimeout(() => setCopiedCode(false), 1800);
                    }}
                    className="rounded-xl border border-white/15 bg-white/5 p-3 hover:bg-white/10 transition-colors"
                    title="Copy Room Code"
                  >
                    {copiedCode ? <Check className="h-5 w-5 text-emerald-400" /> : <Copy className="h-5 w-5" />}
                  </button>
                </div>
              </div>

              {/* 3 Player Role Slots */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {(['left_hand', 'right_hand', 'camera'] as PlayerRole[]).map((role) => {
                  const occupant = roomState.players.find((p) => p.role === role);
                  const isMe = occupant?.id === localPlayerId;
                  return (
                    <div
                      key={role}
                      className={`rounded-xl border p-4 transition-colors ${
                        occupant
                          ? 'border-white/20 bg-[#241b16]'
                          : 'border-dashed border-white/15 bg-[#130e0b]'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-2">
                        <span
                          className="text-xs font-bold"
                          style={{ color: ROLE_COLORS[role] }}
                        >
                          {ROLE_LABELS[role]}
                        </span>
                        {role === 'camera' ? (
                          <Camera className="h-4 w-4 text-[#a855f7]" />
                        ) : (
                          <Hand
                            className="h-4 w-4"
                            style={{ color: ROLE_COLORS[role] }}
                          />
                        )}
                      </div>

                      {occupant ? (
                        <div>
                          <div className="font-display font-bold text-white truncate">
                            {occupant.name} {isMe ? '(You)' : ''}
                          </div>
                          <div className="mt-1 text-xs text-emerald-400">
                            {occupant.isHost ? 'Host · Ready' : 'Connected · Ready'}
                          </div>
                        </div>
                      ) : (
                        <div className="text-xs text-[#8a7968]">
                          Waiting for player to join...
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Host Level & Outfit Controls */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-white/10 bg-[#140e0b] p-4">
                <div>
                  <label className="text-xs font-semibold text-[#b5a392]">Kitchen Restaurant</label>
                  <select
                    value={roomState.levelId}
                    disabled={!localPlayer?.isHost}
                    onChange={(e) => {
                      socketRef.current?.emit('room:settings', { levelId: e.target.value });
                    }}
                    className="mt-1 w-full rounded-lg border border-white/15 bg-[#1f1712] px-3 py-2 text-xs text-white disabled:opacity-60"
                  >
                    {KITCHEN_LEVELS.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name} ({l.difficulty})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-semibold text-[#b5a392]">Shared Chef Outfit</label>
                  <select
                    value={roomState.outfitId}
                    disabled={!localPlayer?.isHost}
                    onChange={(e) => {
                      socketRef.current?.emit('room:settings', { outfitId: e.target.value });
                    }}
                    className="mt-1 w-full rounded-lg border border-white/15 bg-[#1f1712] px-3 py-2 text-xs text-white disabled:opacity-60"
                  >
                    {CHEF_OUTFITS.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {networkError && (
                <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3.5 py-2 text-xs text-rose-200">
                  {networkError}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <button
                  onClick={handleLeaveRoom}
                  className="flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-semibold hover:bg-white/10 transition-colors"
                >
                  <LogOut className="h-4 w-4" /> Leave Room
                </button>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setShowLiveCoach(true)}
                    className="flex items-center gap-1.5 rounded-xl border border-[#fbbf24]/40 bg-[#2a1d14] px-3.5 py-2.5 text-xs font-semibold text-[#fde68a] hover:bg-[#3a281c] transition-colors"
                  >
                    <Sparkles className="h-4 w-4" /> Ask Chef Remy
                  </button>
                  <button
                    onClick={handleStartMatch}
                    disabled={!localPlayer?.isHost || connectedPlayersCount !== 3}
                    className="flex items-center gap-2 rounded-xl bg-[#f97316] px-6 py-3 text-sm font-bold text-white hover:bg-[#ea580c] disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
                  >
                    <Users className="h-4 w-4" />
                    {connectedPlayersCount < 3
                      ? `Need ${3 - connectedPlayersCount} More Player${3 - connectedPlayersCount === 1 ? '' : 's'}`
                      : localPlayer?.isHost
                      ? 'Start Kitchen Shift'
                      : 'Waiting for Host to Start'}
                  </button>
                </div>
              </div>
            </div>

            {/* Right Column: Live Lobby Chat & Voice */}
            <ChatVoicePanel
              messages={chatMessages}
              players={roomState.players}
              localPlayerId={localPlayerId}
              micActive={micActive}
              micMuted={micMuted}
              voicePermission={voicePermission}
              blockedPeerIds={blockedPeerIds}
              onSendMessage={(txt) => socketRef.current?.emit('chat:send', txt)}
              onEnableMic={() =>
                void voiceRef.current?.enableMic(roomState.players.map((p) => p.id))
              }
              onToggleMicMute={() => voiceRef.current?.toggleMute()}
              onToggleBlockPeer={(id) => {
                const nextBlocked = !blockedPeerIds.includes(id);
                voiceRef.current?.setPeerBlocked(id, nextBlocked);
                setBlockedPeerIds((prev) =>
                  nextBlocked ? [...prev, id] : prev.filter((x) => x !== id)
                );
              }}
              onReportPeer={(id, reason) =>
                socketRef.current?.emit('chat:report', { targetId: id, reason })
              }
            />
          </div>
        </div>
      )}

      {/* ============================================================
          SCREEN 3: ACTIVE 3D GAME SCREEN HUD
         ============================================================ */}
      {roomState && roomState.phase !== 'waiting' && (
        <div className="relative z-10 h-full w-full pointer-events-none">
          {/* Projected 3D Customer Thought Bubbles */}
          {hudProjections.bubbles.map(
            (b) =>
              b.visible && (
                <div
                  key={b.id}
                  style={{ transform: `translate(${b.x - 72}px, ${b.y - 68}px)` }}
                  className="absolute top-0 left-0 w-36 rounded-xl border border-white/20 bg-[#1c1410]/95 px-2.5 py-1.5 text-center shadow-lg"
                >
                  <div className="text-[11px] font-bold text-white truncate">
                    {RECIPES[b.customer.recipeId].name}
                  </div>
                  <div className="mt-1 h-1.5 w-full rounded-full bg-white/15 overflow-hidden">
                    <div
                      className="h-full transition-all"
                      style={{
                        width: `${Math.round(b.customer.patience * 100)}%`,
                        backgroundColor:
                          b.customer.patience > 0.5
                            ? '#22c55e'
                            : b.customer.patience > 0.25
                            ? '#f59e0b'
                            : '#ef4444',
                      }}
                    />
                  </div>
                </div>
              )
          )}

          {/* Projected Station Cooking / Chopping Progress Bars */}
          {hudProjections.stationBars.map(
            (bar) =>
              bar.visible && (
                <div
                  key={bar.id}
                  style={{ transform: `translate(${bar.x - 44}px, ${bar.y - 28}px)` }}
                  className="absolute top-0 left-0 w-22 rounded-lg border border-white/20 bg-[#140e0b]/95 px-2 py-1 text-center"
                >
                  <div className="text-[10px] font-bold text-white">{bar.label}</div>
                  <div className="mt-0.5 h-1.5 w-full rounded-full bg-white/15 overflow-hidden">
                    <div
                      className="h-full"
                      style={{
                        width: `${Math.round(
                          (bar.state === 'cooked' ? bar.burnProgress : bar.progress) * 100
                        )}%`,
                        backgroundColor:
                          bar.state === 'burnt'
                            ? '#ef4444'
                            : bar.state === 'cooked'
                            ? '#f97316'
                            : '#22c55e',
                      }}
                    />
                  </div>
                </div>
              )
          )}

          {/* Projected Camera Ping */}
          {hudProjections.ping?.visible && (
            <div
              style={{
                transform: `translate(${hudProjections.ping.x - 52}px, ${hudProjections.ping.y - 36}px)`,
              }}
              className="absolute top-0 left-0 rounded-lg border border-[#a855f7] bg-[#3b0764]/95 px-2.5 py-1 text-[11px] font-bold text-white shadow-lg"
            >
              {hudProjections.ping.label}
            </div>
          )}

          {/* Projected Nearest Ingredient Bin Tooltip */}
          {hudProjections.nearestHint?.visible && (
            <div
              style={{
                transform: `translate(${hudProjections.nearestHint.x - 56}px, ${hudProjections.nearestHint.y - 26}px)`,
              }}
              className="absolute top-0 left-0 rounded-lg border border-white/25 bg-[#1b1410]/95 px-2.5 py-1 text-[11px] font-semibold text-[#fde68a]"
            >
              Grab {hudProjections.nearestHint.name} [Space]
            </div>
          )}

          {/* TOP HUD CLUSTER */}
          <div className="flex items-start justify-between gap-4 p-4">
            {/* Top-Left: Active Order Tickets */}
            <div className="flex flex-col gap-2 max-w-xs pointer-events-auto">
              {roomState.customers
                .filter((c) => c.status === 'seated')
                .map((c) => {
                  const rec = RECIPES[c.recipeId];
                  return (
                    <div
                      key={c.id}
                      className="rounded-xl border border-white/15 bg-[#1b1410]/92 px-3.5 py-2.5 shadow-lg"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span className="font-display text-xs font-bold text-white">
                          {rec.name}
                        </span>
                        <span className="font-mono-tabular text-[11px] text-[#fbbf24]">
                          +{rec.rewardCoins}c
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-[#cbb9a7]">{rec.stepsSummary}</p>
                      <div className="mt-1.5 h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                        <div
                          className="h-full"
                          style={{
                            width: `${Math.round(c.patience * 100)}%`,
                            backgroundColor:
                              c.patience > 0.5 ? '#22c55e' : c.patience > 0.25 ? '#f59e0b' : '#ef4444',
                          }}
                        />
                      </div>
                    </div>
                  );
                })}

              {roomState.assemblyParts.length > 0 && (
                <div className="rounded-xl border border-[#38bdf8]/40 bg-[#14202b]/92 px-3 py-2 text-[11px]">
                  <span className="font-bold text-[#38bdf8]">Assembly Plate: </span>
                  <span className="text-white">
                    {roomState.assemblyParts
                      .map((p) => `${INGREDIENTS[p.type].name}`)
                      .join(' + ')}
                  </span>
                </div>
              )}
            </div>

            {/* Top-Center: Timer, Score, Coins, Combo */}
            <div className="flex items-center gap-4 rounded-2xl border border-white/15 bg-[#1b1410]/92 px-5 py-2.5 shadow-lg pointer-events-auto">
              <div className="text-center">
                <div className="text-[10px] text-[#a69584]">TIME</div>
                <div
                  className={`font-mono-tabular text-xl font-bold ${
                    roomState.timeRemaining <= 25 ? 'text-rose-400' : 'text-white'
                  }`}
                >
                  {formatTime(roomState.timeRemaining)}
                </div>
              </div>
              <div className="h-7 w-px bg-white/10" />
              <div className="text-center">
                <div className="text-[10px] text-[#a69584]">SCORE</div>
                <div className="font-mono-tabular text-xl font-bold text-white">
                  {roomState.score}
                </div>
              </div>
              <div className="h-7 w-px bg-white/10" />
              <div className="text-center">
                <div className="text-[10px] text-[#a69584]">COINS</div>
                <div className="font-mono-tabular text-xl font-bold text-[#fbbf24]">
                  {roomState.coinsEarned}
                </div>
              </div>
              <div className="h-7 w-px bg-white/10" />
              <div className="text-center">
                <div className="text-[10px] text-[#a69584]">COMBO</div>
                <div className="font-mono-tabular text-xl font-bold text-emerald-400">
                  x{roomState.combo}
                </div>
              </div>
            </div>

            {/* Top-Right: Role Badges, Live Coach & Pause */}
            <div className="flex flex-col items-end gap-2 pointer-events-auto">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setShowLiveCoach(true)}
                  className="flex items-center gap-1.5 rounded-xl border border-[#fbbf24]/40 bg-[#2a1d14]/95 px-3 py-2 text-xs font-semibold text-[#fde68a] hover:bg-[#3a281c] transition-colors"
                >
                  <Mic className="h-3.5 w-3.5" /> Chef Remy
                </button>
                <button
                  onClick={() => setShowSettings(true)}
                  className="rounded-xl border border-white/15 bg-[#1b1410]/92 p-2 hover:bg-[#2a1f19] transition-colors"
                  aria-label="Audio Settings"
                >
                  <Settings className="h-4 w-4" />
                </button>
                <button
                  onClick={() => socketRef.current?.emit('room:pause_toggle')}
                  className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#1b1410]/92 px-3 py-2 text-xs font-semibold hover:bg-[#2a1f19] transition-colors"
                >
                  <Pause className="h-3.5 w-3.5" /> Pause
                </button>
              </div>

              <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#1b1410]/92 px-3 py-1.5 text-[11px]">
                {roomState.players.map((p) => (
                  <div key={p.id} className="flex items-center gap-1.5">
                    <span
                      className="h-2.5 w-2.5 rounded-sm"
                      style={{
                        backgroundColor: p.connected ? ROLE_COLORS[p.role] : '#64748b',
                      }}
                    />
                    <span className={p.id === localPlayerId ? 'font-bold text-white' : 'text-[#cbb9a7]'}>
                      {p.name}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Live Event Toast */}
          {toastMsg && (
            <div className="pointer-events-none fixed top-20 left-1/2 -translate-x-1/2 rounded-xl border border-[#fbbf24]/30 bg-[#1b1410]/95 px-4 py-1.5 text-xs font-semibold text-[#fde68a] shadow-lg">
              {toastMsg.text}
            </div>
          )}

          {/* Countdown Overlay */}
          {roomState.phase === 'countdown' && (
            <div className="fixed inset-0 flex flex-col items-center justify-center bg-black/45">
              <div className="font-display text-7xl font-extrabold text-[#fbbf24] font-mono-tabular">
                {Math.max(1, Math.ceil(roomState.countdownSec))}
              </div>
              <p className="mt-2 text-sm font-semibold text-white">
                You are controlling: {localRole ? ROLE_LABELS[localRole] : 'Observer'}
              </p>
            </div>
          )}

          {/* Collapsible Bottom Action Dock */}
          <div className="fixed bottom-4 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5 pointer-events-auto">
            <button
              onClick={() => setHudCollapsed((v) => !v)}
              className="flex items-center gap-1 rounded-lg border border-white/15 bg-[#1b1410]/95 px-3 py-1 text-[11px] font-medium text-[#d6c7b8] hover:text-white"
            >
              {hudCollapsed ? (
                <>
                  <ChevronUp className="h-3.5 w-3.5" /> Show Controls
                </>
              ) : (
                <>
                  <ChevronDown className="h-3.5 w-3.5" /> Hide Controls
                </>
              )}
            </button>

            {!hudCollapsed && (
              <div className="flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-white/15 bg-[#1b1410]/95 px-4 py-2.5 shadow-2xl">
                {localRole && (
                  <div
                    className="flex items-center gap-1.5 pr-2 border-r border-white/10 text-xs font-bold"
                    style={{ color: ROLE_COLORS[localRole] }}
                  >
                    <ChefHat className="h-4 w-4" />
                    {ROLE_LABELS[localRole]}
                  </div>
                )}

                {(localRole === 'left_hand' || localRole === 'right_hand') && (
                  <>
                    <button
                      onClick={() => socketRef.current?.emit('hand:grab_or_drop')}
                      className="rounded-xl bg-[#f97316] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#ea580c] transition-colors whitespace-nowrap"
                    >
                      Grab / Drop (Space)
                    </button>
                    <button
                      onClick={() => socketRef.current?.emit('hand:action')}
                      className="rounded-xl bg-white/10 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/20 transition-colors whitespace-nowrap"
                    >
                      {localRole === 'right_hand' ? 'Chop / Cook (F)' : 'Ring Bell / Wave (F)'}
                    </button>
                    <span className="text-[11px] text-[#b5a392] hidden sm:inline">
                      WASD Move · Q/E Height
                    </span>
                  </>
                )}

                {localRole === 'camera' && (
                  <>
                    {Object.entries(CAMERA_PRESETS).map(([key, p], idx) => (
                      <button
                        key={key}
                        onClick={() => {
                          const cam = {
                            yaw: p.yaw,
                            pitch: p.pitch,
                            zoom: p.zoom,
                            focusX: p.focusX,
                            focusY: 1.0,
                            focusZ: p.focusZ,
                          };
                          sceneRef.current?.setLocalCameraPreview(cam);
                          socketRef.current?.emit('camera:update', cam);
                        }}
                        className="rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-semibold hover:bg-[#a855f7] transition-colors whitespace-nowrap"
                      >
                        {idx + 1}. {p.label}
                      </button>
                    ))}
                    <span className="text-[11px] text-[#c084fc] flex items-center gap-1">
                      <Video className="h-3.5 w-3.5" /> Drag Orbit · Click Station to Ping
                    </span>
                  </>
                )}

                <button
                  onClick={() => setShowChatDrawer((v) => !v)}
                  className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold hover:bg-white/10 transition-colors whitespace-nowrap"
                >
                  <MessageSquare className="h-3.5 w-3.5 text-[#38bdf8]" />
                  {showChatDrawer ? 'Hide Chat' : 'Team Chat'}
                </button>
              </div>
            )}
          </div>

          {/* Bottom-Right Collapsible Team Chat & Voice Drawer */}
          {showChatDrawer && (
            <div className="fixed bottom-4 right-4 w-80 pointer-events-auto hidden md:block">
              <ChatVoicePanel
                messages={chatMessages}
                players={roomState.players}
                localPlayerId={localPlayerId}
                micActive={micActive}
                micMuted={micMuted}
                voicePermission={voicePermission}
                blockedPeerIds={blockedPeerIds}
                onSendMessage={(txt) => socketRef.current?.emit('chat:send', txt)}
                onEnableMic={() =>
                  void voiceRef.current?.enableMic(roomState.players.map((p) => p.id))
                }
                onToggleMicMute={() => voiceRef.current?.toggleMute()}
                onToggleBlockPeer={(id) => {
                  const nextBlocked = !blockedPeerIds.includes(id);
                  voiceRef.current?.setPeerBlocked(id, nextBlocked);
                  setBlockedPeerIds((prev) =>
                    nextBlocked ? [...prev, id] : prev.filter((x) => x !== id)
                  );
                }}
                onReportPeer={(id, reason) =>
                  socketRef.current?.emit('chat:report', { targetId: id, reason })
                }
              />
            </div>
          )}

          {/* Pause / Disconnect Recovery Modal */}
          {roomState.phase === 'paused' && (
            <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4 pointer-events-auto">
              <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#1d1510] p-6 text-center shadow-2xl space-y-4">
                <h2 className="font-display text-2xl font-bold text-white">Kitchen Paused</h2>
                <p className="text-sm text-[#cbb9a7]">
                  {roomState.pauseReason || 'Shift paused.'}
                </p>

                <div className="rounded-xl border border-white/10 bg-[#140e0b] p-3 text-xs">
                  Room Code:{' '}
                  <span className="font-mono-tabular font-bold text-[#fbbf24]">
                    {roomState.roomCode}
                  </span>
                  {connectedPlayersCount < 3 && (
                    <p className="mt-1 text-[#a69584]">
                      Share this code so the disconnected player can reconnect or a new friend can step into the open role.
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap justify-center gap-2.5 pt-2">
                  <button
                    onClick={handleLeaveRoom}
                    className="rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-semibold hover:bg-white/10"
                  >
                    Leave Kitchen
                  </button>
                  {connectedPlayersCount < 3 ? (
                    <button
                      onClick={() => socketRef.current?.emit('room:open_slot')}
                      className="flex items-center gap-1.5 rounded-xl bg-[#38bdf8] px-4 py-2.5 text-xs font-bold text-[#0f172a] hover:bg-[#7dd3fc]"
                    >
                      <Bell className="h-3.5 w-3.5" /> Open Replacement Slot
                    </button>
                  ) : (
                    <button
                      onClick={() => socketRef.current?.emit('room:pause_toggle')}
                      className="flex items-center gap-1.5 rounded-xl bg-[#f97316] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#ea580c]"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" /> Resume Cooking
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Result Screen */}
          {roomState.phase === 'finished' && (
            <div className="pointer-events-auto">
              <ResultScreenModal
                state={roomState}
                unlockedRewards={unlockedRewards}
                isHost={Boolean(localPlayer?.isHost)}
                onPlayAgain={handleStartMatch}
                onLeave={handleLeaveRoom}
              />
            </div>
          )}
        </div>
      )}

      {/* Global Modals */}
      <HowToPlayModal open={showHowTo} onClose={() => setShowHowTo(false)} />
      <SettingsModal
        open={showSettings}
        onClose={() => setShowSettings(false)}
        musicVolume={progress.musicVolume}
        sfxVolume={progress.sfxVolume}
        muted={progress.muted}
        onChangeAudio={(audio) => {
          setProgress((prev) => {
            const next = { ...prev, ...audio };
            saveProgress(next);
            return next;
          });
        }}
      />
      <ProgressionModal
        open={showProgression}
        onClose={() => setShowProgression(false)}
        progress={progress}
        onSelectOrBuyOutfit={handleSelectOrBuyOutfit}
        onSelectOrBuyLevel={handleSelectOrBuyLevel}
      />
      <LiveCoachPanel
        open={showLiveCoach}
        onClose={() => setShowLiveCoach(false)}
        liveContextSummary={liveContextSummary}
      />
    </div>
  );
}
