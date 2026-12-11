import {
  INGREDIENTS,
  KITCHEN_LEVELS,
  RECIPES,
  STATION_COORDS,
} from '../src/shared/gameTypes.ts';
import type {
  CameraPing,
  CameraState,
  ChatMessage,
  CustomerOrder,
  IngredientType,
  ItemPrepState,
  KitchenItem,
  PlayerInfo,
  PlayerRole,
  RecipeId,
  RoomGameState,
  StationId,
  Vec3,
} from '../src/shared/gameTypes.ts';

const CUSTOMER_NAMES = [
  'Chef Luigi',
  'Maya',
  'Captain Barnaby',
  'Elena',
  'Professor Pip',
  'Sunny',
  'Marco',
  'Zoe',
];

const SHIRT_COLORS = ['#ef4444', '#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899'];
const HAIR_COLORS = ['#292524', '#78350f', '#fbbf24', '#dc2626', '#475569'];

const PROFANITY_LIST = ['damn', 'hell', 'shit', 'fuck', 'bitch', 'asshole', 'bastard'];

function sanitizeChatText(raw: string): string {
  let clean = raw.trim().slice(0, 220);
  for (const word of PROFANITY_LIST) {
    const regex = new RegExp(`\\b${word}\\b`, 'gi');
    clean = clean.replace(regex, '***');
  }
  return clean;
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

function generateId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

function distXZ(a: Vec3, b: Vec3): number {
  const dx = a.x - b.x;
  const dz = a.z - b.z;
  return Math.sqrt(dx * dx + dz * dz);
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export interface RoomInternal {
  state: RoomGameState;
  chatHistory: ChatMessage[];
  reports: { reporterId: string; targetId: string; reason: string; timestamp: number }[];
  customerSpawnCooldown: number;
  lastTickMs: number;
  tickAccumulator: number;
}

export class ChaosChefServerEngine {
  public rooms = new Map<string, RoomInternal>();
  public socketToRoom = new Map<string, string>();

  public createRoom(options: {
    socketId: string;
    playerName: string;
    isPublic: boolean;
    levelId: string;
    outfitId: string;
  }): { room: RoomInternal; player: PlayerInfo } {
    let code = generateRoomCode();
    while (this.rooms.has(code)) {
      code = generateRoomCode();
    }

    const level = KITCHEN_LEVELS.find((l) => l.id === options.levelId) ?? KITCHEN_LEVELS[0];
    const token = generateId('tok');
    const hostPlayer: PlayerInfo = {
      id: options.socketId,
      name: (options.playerName || 'Chef 1').trim().slice(0, 18) || 'Chef 1',
      role: 'left_hand',
      connected: true,
      ready: true,
      isHost: true,
      muted: false,
      speaking: false,
      reconnectToken: token,
    };

    const state: RoomGameState = {
      roomCode: code,
      isPublic: options.isPublic,
      levelId: level.id,
      outfitId: options.outfitId || 'classic_white',
      phase: 'waiting',
      pauseReason: null,
      countdownSec: 3,
      timeRemaining: level.durationSec,
      score: 0,
      coinsEarned: 0,
      ordersCompleted: 0,
      ordersFailed: 0,
      itemsBurnt: 0,
      combo: 1,
      players: [hostPlayer],
      leftHand: {
        position: { x: -0.65, y: 1.15, z: -0.55 },
        holdingItemId: null,
        actionState: 'idle',
        actionTimer: 0,
      },
      rightHand: {
        position: { x: 0.65, y: 1.15, z: -0.55 },
        holdingItemId: null,
        actionState: 'idle',
        actionTimer: 0,
      },
      camera: {
        yaw: 0.0,
        pitch: 0.62,
        zoom: 5.8,
        focusX: 0,
        focusY: 1.0,
        focusZ: 0,
      },
      ping: null,
      items: [],
      assemblyParts: [],
      assemblyTargetRecipe: null,
      customers: [],
      lastEvent: null,
    };

    const room: RoomInternal = {
      state,
      chatHistory: [
        {
          id: generateId('msg'),
          senderId: 'system',
          senderName: 'Kitchen Host',
          senderRole: 'system',
          text: `Room ${code} opened. Need 3 players (Left Hand, Right Hand, Camera) to start!`,
          timestamp: Date.now(),
        },
      ],
      reports: [],
      customerSpawnCooldown: 1.0,
      lastTickMs: Date.now(),
      tickAccumulator: 0,
    };

    this.rooms.set(code, room);
    this.socketToRoom.set(options.socketId, code);
    return { room, player: hostPlayer };
  }

  public findOrCreatePublicRoom(options: {
    socketId: string;
    playerName: string;
    levelId: string;
    outfitId: string;
  }): { room: RoomInternal; player: PlayerInfo; created: boolean } {
    for (const room of this.rooms.values()) {
      if (
        room.state.isPublic &&
        (room.state.phase === 'waiting' || (room.state.phase === 'paused' && room.state.players.some((p) => !p.connected)))
      ) {
        if (room.state.players.length < 3) {
          const joined = this.joinRoom(room.state.roomCode, options.socketId, options.playerName);
          if (joined) return { ...joined, created: false };
        } else {
          // Check for open disconnected slot if room allows replacement
          const disconnectedIdx = room.state.players.findIndex((p) => !p.connected);
          if (disconnectedIdx !== -1) {
            const joined = this.replaceDisconnectedPlayer(room.state.roomCode, options.socketId, options.playerName);
            if (joined) return { ...joined, created: false };
          }
        }
      }
    }

    const created = this.createRoom({
      socketId: options.socketId,
      playerName: options.playerName,
      isPublic: true,
      levelId: options.levelId,
      outfitId: options.outfitId,
    });
    return { ...created, created: true };
  }

  public joinRoom(
    rawCode: string,
    socketId: string,
    playerName: string
  ): { room: RoomInternal; player: PlayerInfo } | null {
    const code = rawCode.trim().toUpperCase();
    const room = this.rooms.get(code);
    if (!room) return null;

    const existing = room.state.players.find((p) => p.id === socketId);
    if (existing) {
      return { room, player: existing };
    }

    // If paused with an open disconnected slot, allow replacement
    if (room.state.phase === 'paused') {
      const replaced = this.replaceDisconnectedPlayer(code, socketId, playerName);
      if (replaced) return replaced;
    }

    if (room.state.players.length >= 3) {
      return null;
    }

    const takenRoles = new Set(room.state.players.map((p) => p.role));
    const roleOrder: PlayerRole[] = ['left_hand', 'right_hand', 'camera'];
    const assignedRole = roleOrder.find((r) => !takenRoles.has(r));
    if (!assignedRole) return null;

    const cleanName = (playerName || `Chef ${room.state.players.length + 1}`).trim().slice(0, 18);
    const player: PlayerInfo = {
      id: socketId,
      name: cleanName,
      role: assignedRole,
      connected: true,
      ready: true,
      isHost: false,
      muted: false,
      speaking: false,
      reconnectToken: generateId('tok'),
    };

    room.state.players.push(player);
    this.socketToRoom.set(socketId, code);

    room.chatHistory.push({
      id: generateId('msg'),
      senderId: 'system',
      senderName: 'Kitchen Host',
      senderRole: 'system',
      text: `${player.name} joined as ${assignedRole.replace('_', ' ').toUpperCase()}.`,
      timestamp: Date.now(),
    });

    return { room, player };
  }

  public replaceDisconnectedPlayer(
    code: string,
    newSocketId: string,
    playerName: string
  ): { room: RoomInternal; player: PlayerInfo } | null {
    const room = this.rooms.get(code);
    if (!room) return null;
    const slot = room.state.players.find((p) => !p.connected);
    if (!slot) return null;

    slot.id = newSocketId;
    slot.name = (playerName || 'Substitute Chef').trim().slice(0, 18);
    slot.connected = true;
    slot.ready = true;
    slot.reconnectToken = generateId('tok');
    this.socketToRoom.set(newSocketId, code);

    room.chatHistory.push({
      id: generateId('msg'),
      senderId: 'system',
      senderName: 'Kitchen Host',
      senderRole: 'system',
      text: `${slot.name} stepped in to control ${slot.role.replace('_', ' ')}!`,
      timestamp: Date.now(),
    });

    // If all 3 connected now, resume!
    if (room.state.players.length === 3 && room.state.players.every((p) => p.connected)) {
      room.state.phase = 'playing';
      room.state.pauseReason = null;
    }

    return { room, player: slot };
  }

  public reconnectPlayer(
    code: string,
    newSocketId: string,
    reconnectToken: string
  ): { room: RoomInternal; player: PlayerInfo } | null {
    const room = this.rooms.get(code.trim().toUpperCase());
    if (!room) return null;
    const slot = room.state.players.find((p) => p.reconnectToken === reconnectToken);
    if (!slot) return null;

    this.socketToRoom.delete(slot.id);
    slot.id = newSocketId;
    slot.connected = true;
    this.socketToRoom.set(newSocketId, room.state.roomCode);

    room.chatHistory.push({
      id: generateId('msg'),
      senderId: 'system',
      senderName: 'Kitchen Host',
      senderRole: 'system',
      text: `${slot.name} reconnected!`,
      timestamp: Date.now(),
    });

    if (
      room.state.phase === 'paused' &&
      room.state.players.length === 3 &&
      room.state.players.every((p) => p.connected)
    ) {
      room.state.phase = 'playing';
      room.state.pauseReason = null;
    }

    return { room, player: slot };
  }

  public handleDisconnect(socketId: string): { room: RoomInternal; leftPlayer: PlayerInfo } | null {
    const code = this.socketToRoom.get(socketId);
    if (!code) return null;
    this.socketToRoom.delete(socketId);

    const room = this.rooms.get(code);
    if (!room) return null;

    const player = room.state.players.find((p) => p.id === socketId);
    if (!player) return null;

    if (room.state.phase === 'waiting' || room.state.phase === 'finished') {
      room.state.players = room.state.players.filter((p) => p.id !== socketId);
      if (room.state.players.length === 0) {
        this.rooms.delete(code);
        return null;
      }
      if (player.isHost && room.state.players.length > 0) {
        room.state.players[0].isHost = true;
      }
      room.chatHistory.push({
        id: generateId('msg'),
        senderId: 'system',
        senderName: 'Kitchen Host',
        senderRole: 'system',
        text: `${player.name} left the lobby.`,
        timestamp: Date.now(),
      });
      return { room, leftPlayer: player };
    }

    // Active match: mark disconnected and PAUSE!
    player.connected = false;
    if (room.state.phase === 'playing' || room.state.phase === 'countdown') {
      room.state.phase = 'paused';
      room.state.pauseReason = `${player.name} (${player.role.replace('_', ' ')}) disconnected. Waiting to reconnect or be replaced.`;
    }

    room.chatHistory.push({
      id: generateId('msg'),
      senderId: 'system',
      senderName: 'Kitchen Host',
      senderRole: 'system',
      text: `${player.name} disconnected — match paused.`,
      timestamp: Date.now(),
    });

    // If ALL 3 players disconnected, clean up room after saving nothing
    if (room.state.players.every((p) => !p.connected)) {
      this.rooms.delete(code);
      return null;
    }

    return { room, leftPlayer: player };
  }

  public startGame(socketId: string): { ok: boolean; error?: string; room?: RoomInternal } {
    const code = this.socketToRoom.get(socketId);
    if (!code) return { ok: false, error: 'Room not found' };
    const room = this.rooms.get(code);
    if (!room) return { ok: false, error: 'Room not found' };

    const player = room.state.players.find((p) => p.id === socketId);
    if (!player || !player.isHost) {
      return { ok: false, error: 'Only the host can start the kitchen shift.' };
    }

    // Strict 3-player rule
    if (room.state.players.length !== 3 || !room.state.players.every((p) => p.connected)) {
      return { ok: false, error: 'Exactly 3 connected players are required to start.' };
    }

    const level = KITCHEN_LEVELS.find((l) => l.id === room.state.levelId) ?? KITCHEN_LEVELS[0];
    room.state.phase = 'countdown';
    room.state.countdownSec = 3;
    room.state.timeRemaining = level.durationSec;
    room.state.score = 0;
    room.state.coinsEarned = 0;
    room.state.ordersCompleted = 0;
    room.state.ordersFailed = 0;
    room.state.itemsBurnt = 0;
    room.state.combo = 1;
    room.state.items = [];
    room.state.assemblyParts = [];
    room.state.assemblyTargetRecipe = null;
    room.state.customers = [];
    room.state.pauseReason = null;
    room.state.leftHand = {
      position: { x: -0.65, y: 1.15, z: -0.55 },
      holdingItemId: null,
      actionState: 'idle',
      actionTimer: 0,
    };
    room.state.rightHand = {
      position: { x: 0.65, y: 1.15, z: -0.55 },
      holdingItemId: null,
      actionState: 'idle',
      actionTimer: 0,
    };
    room.customerSpawnCooldown = 0.8;

    this.spawnCustomer(room);

    room.chatHistory.push({
      id: generateId('msg'),
      senderId: 'system',
      senderName: 'Kitchen Host',
      senderRole: 'system',
      text: `Shift starting at ${level.name}! Coordinate hands and camera!`,
      timestamp: Date.now(),
    });

    return { ok: true, room };
  }

  public togglePause(socketId: string): RoomInternal | null {
    const code = this.socketToRoom.get(socketId);
    if (!code) return null;
    const room = this.rooms.get(code);
    if (!room) return null;
    const player = room.state.players.find((p) => p.id === socketId);
    if (!player) return null;

    if (room.state.phase === 'playing') {
      room.state.phase = 'paused';
      room.state.pauseReason = `Paused by ${player.name}`;
    } else if (room.state.phase === 'paused') {
      if (room.state.players.length === 3 && room.state.players.every((p) => p.connected)) {
        room.state.phase = 'playing';
        room.state.pauseReason = null;
      }
    }
    return room;
  }

  public updateRoomSettings(socketId: string, levelId?: string, outfitId?: string): RoomInternal | null {
    const code = this.socketToRoom.get(socketId);
    if (!code) return null;
    const room = this.rooms.get(code);
    if (!room || room.state.phase !== 'waiting') return null;
    const player = room.state.players.find((p) => p.id === socketId);
    if (!player || !player.isHost) return null;

    if (levelId && KITCHEN_LEVELS.some((l) => l.id === levelId)) {
      room.state.levelId = levelId;
      const lvl = KITCHEN_LEVELS.find((l) => l.id === levelId)!;
      room.state.timeRemaining = lvl.durationSec;
    }
    if (outfitId) {
      room.state.outfitId = outfitId;
    }
    return room;
  }

  public moveHand(socketId: string, target: Vec3): boolean {
    const code = this.socketToRoom.get(socketId);
    if (!code) return false;
    const room = this.rooms.get(code);
    if (!room || room.state.phase !== 'playing') return false;

    const player = room.state.players.find((p) => p.id === socketId);
    if (!player) return false;

    if (player.role === 'left_hand') {
      room.state.leftHand.position = {
        x: clamp(target.x, -1.9, 0.95),
        y: clamp(target.y, 0.85, 1.75),
        z: clamp(target.z, -1.75, 1.65),
      };
      if (room.state.leftHand.holdingItemId) {
        const item = room.state.items.find((i) => i.id === room.state.leftHand.holdingItemId);
        if (item) {
          item.position = {
            x: room.state.leftHand.position.x,
            y: room.state.leftHand.position.y - 0.1,
            z: room.state.leftHand.position.z,
          };
        }
      }
      return true;
    }

    if (player.role === 'right_hand') {
      room.state.rightHand.position = {
        x: clamp(target.x, -0.95, 1.9),
        y: clamp(target.y, 0.85, 1.75),
        z: clamp(target.z, -1.75, 1.65),
      };
      if (room.state.rightHand.holdingItemId) {
        const item = room.state.items.find((i) => i.id === room.state.rightHand.holdingItemId);
        if (item) {
          item.position = {
            x: room.state.rightHand.position.x,
            y: room.state.rightHand.position.y - 0.1,
            z: room.state.rightHand.position.z,
          };
        }
      }
      return true;
    }

    // Camera role cannot move hands!
    return false;
  }

  public updateCamera(socketId: string, cam: Partial<CameraState>): boolean {
    const code = this.socketToRoom.get(socketId);
    if (!code) return false;
    const room = this.rooms.get(code);
    if (!room || (room.state.phase !== 'playing' && room.state.phase !== 'countdown')) return false;

    const player = room.state.players.find((p) => p.id === socketId);
    if (!player || player.role !== 'camera') return false;

    if (typeof cam.yaw === 'number') room.state.camera.yaw = cam.yaw;
    if (typeof cam.pitch === 'number') room.state.camera.pitch = clamp(cam.pitch, 0.25, 1.25);
    if (typeof cam.zoom === 'number') room.state.camera.zoom = clamp(cam.zoom, 3.0, 9.5);
    if (typeof cam.focusX === 'number') room.state.camera.focusX = clamp(cam.focusX, -1.6, 1.6);
    if (typeof cam.focusY === 'number') room.state.camera.focusY = clamp(cam.focusY, 0.6, 1.6);
    if (typeof cam.focusZ === 'number') room.state.camera.focusZ = clamp(cam.focusZ, -1.6, 1.6);
    return true;
  }

  public sendCameraPing(socketId: string, ping: Omit<CameraPing, 'expiresAt'>): boolean {
    const code = this.socketToRoom.get(socketId);
    if (!code) return false;
    const room = this.rooms.get(code);
    if (!room || room.state.phase !== 'playing') return false;
    const player = room.state.players.find((p) => p.id === socketId);
    if (!player || player.role !== 'camera') return false;

    room.state.ping = {
      x: clamp(ping.x, -2.2, 2.2),
      y: clamp(ping.y, 0.8, 1.8),
      z: clamp(ping.z, -2.2, 2.2),
      label: ping.label.slice(0, 24),
      expiresAt: Date.now() + 3500,
    };
    return true;
  }

  public grabOrDrop(socketId: string): boolean {
    const code = this.socketToRoom.get(socketId);
    if (!code) return false;
    const room = this.rooms.get(code);
    if (!room || room.state.phase !== 'playing') return false;

    const player = room.state.players.find((p) => p.id === socketId);
    if (!player || (player.role !== 'left_hand' && player.role !== 'right_hand')) return false;

    const handKey = player.role;
    const otherHandKey = handKey === 'left_hand' ? 'right_hand' : 'left_hand';
    const hand = handKey === 'left_hand' ? room.state.leftHand : room.state.rightHand;
    const otherHand = handKey === 'left_hand' ? room.state.rightHand : room.state.leftHand;

    hand.actionState = 'grabbing';
    hand.actionTimer = 0.22;

    if (!hand.holdingItemId) {
      // 1. Check nearby loose items on counters/stations
      let closestItem: KitchenItem | null = null;
      let closestDist = 0.52;
      for (const item of room.state.items) {
        if (item.heldBy === handKey) continue;
        const d = distXZ(hand.position, item.position);
        if (d < closestDist) {
          closestDist = d;
          closestItem = item;
        }
      }

      if (closestItem) {
        if (closestItem.heldBy === otherHandKey) {
          // Hand-to-hand pass!
          otherHand.holdingItemId = null;
          this.emitEvent(room, 'pass', 'Hand-to-hand pass!');
        }
        closestItem.heldBy = handKey;
        closestItem.stationId = null;
        closestItem.position = {
          x: hand.position.x,
          y: hand.position.y - 0.1,
          z: hand.position.z,
        };
        hand.holdingItemId = closestItem.id;
        return true;
      }

      // 2. Check ingredient bins (fridge, produce, bakery)
      let closestBin: IngredientType | null = null;
      let binDist = 0.42;
      for (const spec of Object.values(INGREDIENTS)) {
        const d = distXZ(hand.position, spec.binPosition);
        if (d < binDist) {
          binDist = d;
          closestBin = spec.id;
        }
      }

      if (closestBin) {
        const newItem: KitchenItem = {
          id: generateId('itm'),
          type: closestBin,
          state: 'raw',
          cookProgress: 0,
          burnProgress: 0,
          chopProgress: 0,
          position: {
            x: hand.position.x,
            y: hand.position.y - 0.1,
            z: hand.position.z,
          },
          heldBy: handKey,
          stationId: null,
        };
        room.state.items.push(newItem);
        hand.holdingItemId = newItem.id;
        this.emitEvent(room, 'grab', `Grabbed ${INGREDIENTS[closestBin].name}`);
        return true;
      }

      return false;
    }

    // Hand IS holding an item -> Drop / Place / Serve / Trash
    const heldItem = room.state.items.find((i) => i.id === hand.holdingItemId);
    if (!heldItem) {
      hand.holdingItemId = null;
      return false;
    }

    // Find nearest special station
    let nearestStation: StationId | null = null;
    let nearestDist = 0.56;
    const interactiveStations: StationId[] = [
      'trash',
      'serving_pass',
      'cutting_board',
      'assembly_plate',
      'stove_pan',
      'fryer',
      'oven',
      'blender',
      'sink',
    ];
    for (const stId of interactiveStations) {
      const st = STATION_COORDS[stId];
      const d = distXZ(hand.position, st.position);
      if (d < Math.min(nearestDist, st.radius)) {
        nearestDist = d;
        nearestStation = stId;
      }
    }

    if (nearestStation === 'trash') {
      room.state.items = room.state.items.filter((i) => i.id !== heldItem.id);
      hand.holdingItemId = null;
      this.emitEvent(room, 'trash', 'Tossed item into trash');
      return true;
    }

    if (nearestStation === 'sink') {
      if (heldItem.state === 'burnt') {
        room.state.items = room.state.items.filter((i) => i.id !== heldItem.id);
        hand.holdingItemId = null;
        this.emitEvent(room, 'sink', 'Scrubbed burnt mess in sink');
        return true;
      }
    }

    if (nearestStation === 'serving_pass') {
      if (heldItem.type === 'dish' && (heldItem.state === 'cooked' || heldItem.state === 'blended') && heldItem.dishId) {
        const matchingCustomer = room.state.customers.find(
          (c) => c.status === 'seated' && c.recipeId === heldItem.dishId
        );
        if (matchingCustomer) {
          const recipe = RECIPES[heldItem.dishId];
          const tipBonus = Math.round(matchingCustomer.patience * 40);
          const pts = recipe.rewardScore * room.state.combo + tipBonus;
          const coins = recipe.rewardCoins + Math.floor(tipBonus / 8);

          room.state.score += pts;
          room.state.coinsEarned += coins;
          room.state.ordersCompleted += 1;
          room.state.combo = Math.min(5, room.state.combo + 1);
          matchingCustomer.status = 'happy';
          room.state.items = room.state.items.filter((i) => i.id !== heldItem.id);
          hand.holdingItemId = null;
          this.emitEvent(room, 'serve_success', `Served ${recipe.name}! +${pts} pts (+${coins} coins)`);
          return true;
        } else {
          this.emitEvent(room, 'serve_wrong', 'No customer ordered that dish!');
        }
      } else {
        this.emitEvent(room, 'serve_wrong', 'Finish cooking and plating first!');
      }
      // Drop on pass counter if not consumed
      heldItem.heldBy = null;
      heldItem.stationId = 'serving_pass';
      heldItem.position = { ...STATION_COORDS.serving_pass.position, y: 1.03 };
      hand.holdingItemId = null;
      return true;
    }

    if (nearestStation === 'assembly_plate') {
      if (heldItem.type !== 'plate' && heldItem.type !== 'dish') {
        const ingType = heldItem.type as IngredientType;
        if (heldItem.state === 'burnt') {
          this.emitEvent(room, 'warn', 'Cannot plate burnt food! Toss it in trash.');
          return false;
        }

        // Check if this ingredient + state fits any recipe (prioritizing active customer orders)
        const activeOrderRecipes = room.state.customers
          .filter((c) => c.status === 'seated')
          .map((c) => c.recipeId);
        const allCandidateRecipes: RecipeId[] = [
          ...activeOrderRecipes,
          ...(Object.keys(RECIPES) as RecipeId[]).filter((r) => !activeOrderRecipes.includes(r)),
        ];

        const matchesAnyRecipe = allCandidateRecipes.some((rId) => {
          const spec = RECIPES[rId];
          // Must also be compatible with existing assemblyParts
          const existingMatch = room.state.assemblyParts.every((p) =>
            spec.requiredParts.some((rp) => rp.type === p.type && rp.state === p.state)
          );
          if (!existingMatch) return false;
          const needsThis = spec.requiredParts.some((rp) => rp.type === ingType && rp.state === heldItem.state);
          const alreadyHas = room.state.assemblyParts.some((p) => p.type === ingType);
          return needsThis && !alreadyHas;
        });

        if (!matchesAnyRecipe) {
          const spec = INGREDIENTS[ingType];
          if (spec.needsChop && heldItem.state === 'raw') {
            this.emitEvent(room, 'warn', `Chop ${spec.name} on Cutting Board first!`);
          } else if (spec.cookTarget && heldItem.state !== 'cooked') {
            this.emitEvent(room, 'warn', `Cook ${spec.name} first!`);
          } else {
            this.emitEvent(room, 'warn', `${spec.name} does not fit current plate!`);
          }
          return false;
        }

        room.state.assemblyParts.push({ type: ingType, state: heldItem.state });
        room.state.items = room.state.items.filter((i) => i.id !== heldItem.id);
        hand.holdingItemId = null;

        // Check if assembly matches a complete recipe!
        const completedRecipe = (Object.keys(RECIPES) as RecipeId[]).find((rId) => {
          const req = RECIPES[rId].requiredParts;
          if (req.length !== room.state.assemblyParts.length) return false;
          return req.every((rp) =>
            room.state.assemblyParts.some((ap) => ap.type === rp.type && ap.state === rp.state)
          );
        });

        if (completedRecipe) {
          const spec = RECIPES[completedRecipe];
          const needsPostCook = spec.cookAfterAssembly !== null;
          const dishItem: KitchenItem = {
            id: generateId('dish'),
            type: 'dish',
            dishId: completedRecipe,
            state: needsPostCook ? 'raw' : 'cooked',
            cookProgress: needsPostCook ? 0 : 1,
            burnProgress: 0,
            chopProgress: 1,
            position: { ...STATION_COORDS.assembly_plate.position, y: 1.03 },
            heldBy: null,
            stationId: 'assembly_plate',
            platedIngredients: room.state.assemblyParts.map((p) => p.type),
          };
          room.state.items.push(dishItem);
          room.state.assemblyParts = [];
          room.state.assemblyTargetRecipe = null;
          this.emitEvent(
            room,
            'plated',
            needsPostCook
              ? `${spec.name} prepped! Move to ${spec.cookAfterAssembly === 'oven' ? 'Oven' : 'Blender'}!`
              : `${spec.name} plated! Take to Serving Pass!`
          );
        } else {
          this.emitEvent(room, 'assemble', `Added ${INGREDIENTS[ingType].name} to plate`);
        }
        return true;
      }
    }

    if (nearestStation === 'cutting_board') {
      heldItem.heldBy = null;
      heldItem.stationId = 'cutting_board';
      heldItem.position = { ...STATION_COORDS.cutting_board.position, y: 1.03 };
      hand.holdingItemId = null;
      this.emitEvent(room, 'place', 'Placed on Cutting Board (Right Hand chops)');
      return true;
    }

    if (nearestStation === 'stove_pan') {
      if (heldItem.type === 'patty' || heldItem.type === 'flour') {
        heldItem.heldBy = null;
        heldItem.stationId = 'stove_pan';
        heldItem.position = { ...STATION_COORDS.stove_pan.position, y: 1.04 };
        if (heldItem.state === 'raw') heldItem.state = 'cooking';
        hand.holdingItemId = null;
        this.emitEvent(room, 'cook_start', 'Sizzling on the Stove!');
        return true;
      }
      this.emitEvent(room, 'warn', 'Stove skillet is for Patties & Pancake Flour!');
      return false;
    }

    if (nearestStation === 'fryer') {
      if (heldItem.type === 'potato' && heldItem.state === 'chopped') {
        heldItem.heldBy = null;
        heldItem.stationId = 'fryer';
        heldItem.position = { ...STATION_COORDS.fryer.position, y: 1.04 };
        heldItem.state = 'cooking';
        hand.holdingItemId = null;
        this.emitEvent(room, 'cook_start', 'Frying crispy fries!');
        return true;
      }
      this.emitEvent(room, 'warn', 'Chop Potato on Cutting Board before frying!');
      return false;
    }

    if (nearestStation === 'oven') {
      if (heldItem.type === 'dish' && heldItem.dishId === 'pizza' && heldItem.state === 'raw') {
        heldItem.heldBy = null;
        heldItem.stationId = 'oven';
        heldItem.position = { ...STATION_COORDS.oven.position, y: 1.04 };
        heldItem.state = 'cooking';
        hand.holdingItemId = null;
        this.emitEvent(room, 'cook_start', 'Baking Pizza in Brick Oven!');
        return true;
      }
      this.emitEvent(room, 'warn', 'Assemble Dough + Chopped Tomato + Cheese on Plate first!');
      return false;
    }

    if (nearestStation === 'blender') {
      if (heldItem.type === 'dish' && heldItem.dishId === 'milkshake' && heldItem.state === 'raw') {
        heldItem.heldBy = null;
        heldItem.stationId = 'blender';
        heldItem.position = { ...STATION_COORDS.blender.position, y: 1.04 };
        heldItem.state = 'cooking';
        hand.holdingItemId = null;
        this.emitEvent(room, 'cook_start', 'Blending Berry Milkshake!');
        return true;
      }
      this.emitEvent(room, 'warn', 'Combine Milk + Ice Cream + Chopped Strawberry on Plate first!');
      return false;
    }

    // Default: drop item on counter near hand
    heldItem.heldBy = null;
    heldItem.stationId = null;
    heldItem.position = {
      x: hand.position.x,
      y: 1.02,
      z: hand.position.z,
    };
    hand.holdingItemId = null;
    return true;
  }

  public performHandAction(socketId: string): boolean {
    const code = this.socketToRoom.get(socketId);
    if (!code) return false;
    const room = this.rooms.get(code);
    if (!room || room.state.phase !== 'playing') return false;

    const player = room.state.players.find((p) => p.id === socketId);
    if (!player) return false;

    if (player.role === 'left_hand') {
      // Left hand can wave/ring bell or clear assembly plate if stuck
      room.state.leftHand.actionState = 'waving';
      room.state.leftHand.actionTimer = 0.35;
      if (
        distXZ(room.state.leftHand.position, STATION_COORDS.serving_pass.position) < 0.65
      ) {
        this.emitEvent(room, 'bell', 'Order Up! Ding!');
      }
      return true;
    }

    if (player.role === 'right_hand') {
      const hand = room.state.rightHand;
      // Check Cutting Board
      if (distXZ(hand.position, STATION_COORDS.cutting_board.position) < 0.62) {
        const boardItem = room.state.items.find(
          (i) => i.stationId === 'cutting_board' && !i.heldBy
        );
        if (boardItem && boardItem.state === 'raw') {
          const spec = INGREDIENTS[boardItem.type as IngredientType];
          if (spec && spec.needsChop) {
            hand.actionState = 'chopping';
            hand.actionTimer = 0.25;
            boardItem.chopProgress = Math.min(1, boardItem.chopProgress + 0.34);
            if (boardItem.chopProgress >= 1) {
              boardItem.state = 'chopped';
              this.emitEvent(room, 'chop_done', `Chopped ${spec.name}!`);
            } else {
              this.emitEvent(room, 'chop', `Chopping ${spec.name}...`);
            }
            return true;
          }
        }
      }

      // Check Cooking tools (stir/flip/speed up + cool burn slightly!)
      const cookStations: StationId[] = ['stove_pan', 'fryer', 'oven', 'blender'];
      for (const st of cookStations) {
        if (distXZ(hand.position, STATION_COORDS[st].position) < 0.62) {
          const cookingItem = room.state.items.find((i) => i.stationId === st && !i.heldBy);
          if (cookingItem && cookingItem.state !== 'burnt') {
            hand.actionState = 'cooking';
            hand.actionTimer = 0.3;
            if (cookingItem.state === 'cooking') {
              cookingItem.cookProgress = Math.min(1, cookingItem.cookProgress + 0.16);
            } else if (cookingItem.state === 'cooked') {
              cookingItem.burnProgress = Math.max(0, cookingItem.burnProgress - 0.25);
            }
            this.emitEvent(room, 'stir', 'Flipped & tended!');
            return true;
          }
        }
      }

      hand.actionState = 'waving';
      hand.actionTimer = 0.25;
      return true;
    }

    return false;
  }

  public addChatMessage(socketId: string, text: string): ChatMessage | null {
    const code = this.socketToRoom.get(socketId);
    if (!code) return null;
    const room = this.rooms.get(code);
    if (!room) return null;
    const player = room.state.players.find((p) => p.id === socketId);
    if (!player) return null;

    const clean = sanitizeChatText(text);
    if (!clean) return null;

    const msg: ChatMessage = {
      id: generateId('msg'),
      senderId: player.id,
      senderName: player.name,
      senderRole: player.role,
      text: clean,
      timestamp: Date.now(),
    };
    room.chatHistory.push(msg);
    if (room.chatHistory.length > 80) {
      room.chatHistory.shift();
    }
    return msg;
  }

  public reportPlayer(socketId: string, targetId: string, reason: string): boolean {
    const code = this.socketToRoom.get(socketId);
    if (!code) return false;
    const room = this.rooms.get(code);
    if (!room) return false;
    room.reports.push({
      reporterId: socketId,
      targetId,
      reason: reason.slice(0, 120),
      timestamp: Date.now(),
    });
    return true;
  }

  public tickAll(dtSec: number): RoomInternal[] {
    const updatedRooms: RoomInternal[] = [];
    const now = Date.now();

    for (const room of this.rooms.values()) {
      const s = room.state;

      // Clear expired ping
      if (s.ping && now > s.ping.expiresAt) {
        s.ping = null;
      }

      // Decay hand animations
      for (const h of [s.leftHand, s.rightHand]) {
        if (h.actionTimer > 0) {
          h.actionTimer = Math.max(0, h.actionTimer - dtSec);
          if (h.actionTimer === 0) h.actionState = 'idle';
        }
      }

      if (s.phase === 'countdown') {
        s.countdownSec -= dtSec;
        if (s.countdownSec <= 0) {
          s.countdownSec = 0;
          s.phase = 'playing';
          this.emitEvent(room, 'start', 'COOKING STARTED!');
        }
        updatedRooms.push(room);
        continue;
      }

      if (s.phase !== 'playing') {
        continue;
      }

      // Match timer
      s.timeRemaining = Math.max(0, s.timeRemaining - dtSec);
      if (s.timeRemaining <= 0) {
        s.phase = 'finished';
        this.emitEvent(room, 'finish', 'Time is up! Great teamwork!');
        updatedRooms.push(room);
        continue;
      }

      // Update cooking stations
      for (const item of s.items) {
        if (item.heldBy) continue;
        if (
          item.stationId === 'stove_pan' ||
          item.stationId === 'fryer' ||
          item.stationId === 'oven' ||
          item.stationId === 'blender'
        ) {
          if (item.state === 'cooking') {
            const cookRate = item.stationId === 'blender' ? 0.28 : 0.18;
            item.cookProgress += dtSec * cookRate;
            if (item.cookProgress >= 1) {
              item.cookProgress = 1;
              item.state = item.stationId === 'blender' ? 'blended' : 'cooked';
              this.emitEvent(room, 'cook_done', 'Food is ready! Take it off the heat!');
            }
          } else if (item.state === 'cooked' && item.stationId !== 'blender') {
            item.burnProgress += dtSec * 0.11;
            if (item.burnProgress >= 0.45 && item.burnProgress - dtSec * 0.11 < 0.45) {
              this.emitEvent(room, 'burn_warn', 'Smoke alert! Food is about to burn!');
            }
            if (item.burnProgress >= 1) {
              item.burnProgress = 1;
              item.state = 'burnt';
              s.itemsBurnt += 1;
              this.emitEvent(room, 'burnt', 'Oh no! Something burnt!');
            }
          }
        }
      }

      // Update customers
      const level = KITCHEN_LEVELS.find((l) => l.id === s.levelId) ?? KITCHEN_LEVELS[0];
      for (let i = s.customers.length - 1; i >= 0; i--) {
        const c = s.customers[i];
        if (c.status === 'entering') {
          c.status = 'seated';
        } else if (c.status === 'seated') {
          c.patience = Math.max(0, c.patience - dtSec * level.patienceRate);
          if (c.patience <= 0) {
            c.status = 'angry';
            s.ordersFailed += 1;
            s.combo = 1;
            this.emitEvent(room, 'customer_angry', `${c.customerName} stormed out!`);
          }
        } else if (c.status === 'happy' || c.status === 'angry') {
          c.status = 'leaving';
        } else if (c.status === 'leaving') {
          // Keep briefly for animation then remove
          if (now - c.arrivedAt > 1200) {
            s.customers.splice(i, 1);
          }
        }
      }

      // Spawn new customers
      room.customerSpawnCooldown -= dtSec;
      const activeCount = s.customers.filter((c) => c.status === 'seated' || c.status === 'entering').length;
      if (activeCount < level.maxCustomers && room.customerSpawnCooldown <= 0) {
        this.spawnCustomer(room);
        room.customerSpawnCooldown = 4.5;
      }

      updatedRooms.push(room);
    }

    return updatedRooms;
  }

  private spawnCustomer(room: RoomInternal): void {
    const level = KITCHEN_LEVELS.find((l) => l.id === room.state.levelId) ?? KITCHEN_LEVELS[0];
    const usedSeats = new Set(room.state.customers.map((c) => c.seatIndex));
    const seatIndex = [0, 1, 2].find((idx) => !usedSeats.has(idx));
    if (seatIndex === undefined) return;

    const recipeId = level.recipes[Math.floor(Math.random() * level.recipes.length)];
    const customer: CustomerOrder = {
      id: generateId('cust'),
      seatIndex,
      customerName: CUSTOMER_NAMES[Math.floor(Math.random() * CUSTOMER_NAMES.length)],
      shirtColor: SHIRT_COLORS[Math.floor(Math.random() * SHIRT_COLORS.length)],
      hairColor: HAIR_COLORS[Math.floor(Math.random() * HAIR_COLORS.length)],
      recipeId,
      patience: 1,
      maxPatience: 1,
      status: 'seated',
      arrivedAt: Date.now(),
    };
    room.state.customers.push(customer);
    this.emitEvent(room, 'new_order', `${customer.customerName} ordered ${RECIPES[recipeId].name}!`);
  }

  private emitEvent(room: RoomInternal, type: string, message: string): void {
    room.state.lastEvent = {
      type,
      message,
      timestamp: Date.now(),
    };
  }
}
