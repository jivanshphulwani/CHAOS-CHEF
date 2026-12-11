export type PlayerRole = 'left_hand' | 'right_hand' | 'camera';

export type IngredientType =
  | 'bun'
  | 'patty'
  | 'lettuce'
  | 'tomato'
  | 'cheese'
  | 'dough'
  | 'bread'
  | 'potato'
  | 'flour'
  | 'egg'
  | 'milk'
  | 'icecream'
  | 'strawberry';

export type RecipeId =
  | 'burger'
  | 'pizza'
  | 'sandwich'
  | 'fries'
  | 'pancakes'
  | 'milkshake';

export type ItemPrepState =
  | 'raw'
  | 'chopped'
  | 'cooking'
  | 'cooked'
  | 'burnt'
  | 'blended';

export type StationId =
  | 'fridge'
  | 'produce'
  | 'bakery'
  | 'cutting_board'
  | 'assembly_plate'
  | 'stove_pan'
  | 'fryer'
  | 'oven'
  | 'blender'
  | 'sink'
  | 'trash'
  | 'serving_pass';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface KitchenItem {
  id: string;
  type: IngredientType | 'plate' | 'dish';
  dishId?: RecipeId;
  state: ItemPrepState;
  cookProgress: number; // 0 to 1
  burnProgress: number; // 0 to 1
  chopProgress: number; // 0 to 1
  position: Vec3;
  heldBy: 'left_hand' | 'right_hand' | null;
  stationId: StationId | null;
  platedIngredients?: string[]; // e.g. ['bun', 'patty:cooked', 'lettuce:chopped', 'tomato:chopped']
}

export interface StationState {
  id: StationId;
  label: string;
  position: Vec3;
  radius: number;
  activeItemIds: string[];
  isRunning: boolean;
  progress: number;
  dirtyPlates: number;
}

export interface CustomerOrder {
  id: string;
  seatIndex: number;
  customerName: string;
  shirtColor: string;
  hairColor: string;
  recipeId: RecipeId;
  patience: number; // 0 to 1 (1 = full, 0 = angry leave)
  maxPatience: number;
  status: 'entering' | 'seated' | 'happy' | 'angry' | 'leaving';
  arrivedAt: number;
}

export interface CameraState {
  yaw: number;
  pitch: number;
  zoom: number;
  focusX: number;
  focusY: number;
  focusZ: number;
}

export interface HandState {
  position: Vec3;
  holdingItemId: string | null;
  actionState: 'idle' | 'grabbing' | 'chopping' | 'cooking' | 'waving';
  actionTimer: number;
}

export interface CameraPing {
  x: number;
  y: number;
  z: number;
  label: string;
  expiresAt: number;
}

export interface PlayerInfo {
  id: string;
  name: string;
  role: PlayerRole;
  connected: boolean;
  ready: boolean;
  isHost: boolean;
  muted: boolean;
  speaking: boolean;
  reconnectToken?: string;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderRole: PlayerRole | 'system';
  text: string;
  timestamp: number;
}

export interface KitchenLevel {
  id: string;
  name: string;
  subtitle: string;
  difficulty: 'Relaxed' | 'Spicy' | 'Inferno';
  durationSec: number;
  maxCustomers: number;
  patienceRate: number;
  recipes: RecipeId[];
  unlockCost: number;
  accentColor: string;
}

export interface ChefOutfit {
  id: string;
  name: string;
  apronColor: string;
  hatBandColor: string;
  neckerchiefColor: string;
  cost: number;
}

export interface AchievementDef {
  id: string;
  title: string;
  description: string;
  rewardCoins: number;
  target: number;
}

export interface DailyChallengeDef {
  id: string;
  title: string;
  description: string;
  target: number;
  rewardCoins: number;
  metric: 'orders' | 'burgers' | 'score' | 'no_burn';
}

export interface RoomGameState {
  roomCode: string;
  isPublic: boolean;
  levelId: string;
  outfitId: string;
  phase: 'waiting' | 'countdown' | 'playing' | 'paused' | 'finished';
  pauseReason: string | null;
  countdownSec: number;
  timeRemaining: number;
  score: number;
  coinsEarned: number;
  ordersCompleted: number;
  ordersFailed: number;
  itemsBurnt: number;
  combo: number;
  players: PlayerInfo[];
  leftHand: HandState;
  rightHand: HandState;
  camera: CameraState;
  ping: CameraPing | null;
  items: KitchenItem[];
  assemblyParts: { type: IngredientType; state: ItemPrepState }[];
  assemblyTargetRecipe: RecipeId | null;
  customers: CustomerOrder[];
  lastEvent: { type: string; message: string; timestamp: number } | null;
}

export interface IngredientSpec {
  id: IngredientType;
  name: string;
  color: string;
  station: 'fridge' | 'produce' | 'bakery';
  binPosition: Vec3;
  needsChop: boolean;
  cookTarget: 'stove_pan' | 'fryer' | 'oven' | null;
}

export interface RecipeSpec {
  id: RecipeId;
  name: string;
  rewardScore: number;
  rewardCoins: number;
  stepsSummary: string;
  requiredParts: { type: IngredientType; state: ItemPrepState }[];
  cookAfterAssembly: 'oven' | 'blender' | null;
  accentColor: string;
}

export const ROLE_LABELS: Record<PlayerRole, string> = {
  left_hand: 'Left Hand',
  right_hand: 'Right Hand',
  camera: 'Camera Director',
};

export const ROLE_COLORS: Record<PlayerRole, string> = {
  left_hand: '#38bdf8',
  right_hand: '#f97316',
  camera: '#a855f7',
};

export const INGREDIENTS: Record<IngredientType, IngredientSpec> = {
  patty: {
    id: 'patty',
    name: 'Beef Patty',
    color: '#9a3412',
    station: 'fridge',
    binPosition: { x: -1.55, y: 1.02, z: 0.72 },
    needsChop: false,
    cookTarget: 'stove_pan',
  },
  cheese: {
    id: 'cheese',
    name: 'Cheddar',
    color: '#facc15',
    station: 'fridge',
    binPosition: { x: -1.55, y: 1.02, z: 0.36 },
    needsChop: false,
    cookTarget: null,
  },
  egg: {
    id: 'egg',
    name: 'Egg',
    color: '#fef3c7',
    station: 'fridge',
    binPosition: { x: -1.55, y: 1.02, z: 0.0 },
    needsChop: false,
    cookTarget: null,
  },
  milk: {
    id: 'milk',
    name: 'Milk',
    color: '#f8fafc',
    station: 'fridge',
    binPosition: { x: -1.55, y: 1.02, z: -0.36 },
    needsChop: false,
    cookTarget: null,
  },
  icecream: {
    id: 'icecream',
    name: 'Ice Cream',
    color: '#fbcfe8',
    station: 'fridge',
    binPosition: { x: -1.55, y: 1.02, z: -0.72 },
    needsChop: false,
    cookTarget: null,
  },
  lettuce: {
    id: 'lettuce',
    name: 'Lettuce',
    color: '#22c55e',
    station: 'produce',
    binPosition: { x: -1.55, y: 1.02, z: -1.08 },
    needsChop: true,
    cookTarget: null,
  },
  tomato: {
    id: 'tomato',
    name: 'Tomato',
    color: '#ef4444',
    station: 'produce',
    binPosition: { x: -1.25, y: 1.02, z: -1.48 },
    needsChop: true,
    cookTarget: null,
  },
  potato: {
    id: 'potato',
    name: 'Potato',
    color: '#d97706',
    station: 'produce',
    binPosition: { x: -0.9, y: 1.02, z: -1.48 },
    needsChop: true,
    cookTarget: 'fryer',
  },
  strawberry: {
    id: 'strawberry',
    name: 'Strawberry',
    color: '#f43f5e',
    station: 'produce',
    binPosition: { x: -0.55, y: 1.02, z: -1.48 },
    needsChop: true,
    cookTarget: null,
  },
  bun: {
    id: 'bun',
    name: 'Burger Bun',
    color: '#eab308',
    station: 'bakery',
    binPosition: { x: -1.15, y: 1.02, z: 1.15 },
    needsChop: false,
    cookTarget: null,
  },
  bread: {
    id: 'bread',
    name: 'Sandwich Bread',
    color: '#fde68a',
    station: 'bakery',
    binPosition: { x: -0.78, y: 1.02, z: 1.15 },
    needsChop: false,
    cookTarget: null,
  },
  dough: {
    id: 'dough',
    name: 'Pizza Dough',
    color: '#fef08a',
    station: 'bakery',
    binPosition: { x: -0.4, y: 1.02, z: 1.15 },
    needsChop: false,
    cookTarget: null,
  },
  flour: {
    id: 'flour',
    name: 'Pancake Flour',
    color: '#f1f5f9',
    station: 'bakery',
    binPosition: { x: -0.02, y: 1.02, z: 1.15 },
    needsChop: false,
    cookTarget: 'stove_pan',
  },
};

export const RECIPES: Record<RecipeId, RecipeSpec> = {
  burger: {
    id: 'burger',
    name: 'Classic Burger',
    rewardScore: 150,
    rewardCoins: 35,
    stepsSummary: 'Bun + Cooked Patty + Chopped Lettuce + Chopped Tomato',
    requiredParts: [
      { type: 'bun', state: 'raw' },
      { type: 'patty', state: 'cooked' },
      { type: 'lettuce', state: 'chopped' },
      { type: 'tomato', state: 'chopped' },
    ],
    cookAfterAssembly: null,
    accentColor: '#ea580c',
  },
  pizza: {
    id: 'pizza',
    name: 'Brick-Oven Pizza',
    rewardScore: 180,
    rewardCoins: 45,
    stepsSummary: 'Dough + Chopped Tomato + Cheese -> Bake in Oven',
    requiredParts: [
      { type: 'dough', state: 'raw' },
      { type: 'tomato', state: 'chopped' },
      { type: 'cheese', state: 'raw' },
    ],
    cookAfterAssembly: 'oven',
    accentColor: '#dc2626',
  },
  sandwich: {
    id: 'sandwich',
    name: 'Club Sandwich',
    rewardScore: 120,
    rewardCoins: 28,
    stepsSummary: 'Bread + Cheese + Chopped Lettuce + Chopped Tomato',
    requiredParts: [
      { type: 'bread', state: 'raw' },
      { type: 'cheese', state: 'raw' },
      { type: 'lettuce', state: 'chopped' },
      { type: 'tomato', state: 'chopped' },
    ],
    cookAfterAssembly: null,
    accentColor: '#16a34a',
  },
  fries: {
    id: 'fries',
    name: 'Crispy Fries',
    rewardScore: 110,
    rewardCoins: 25,
    stepsSummary: 'Potato -> Chop -> Fry in Fryer -> Plate',
    requiredParts: [{ type: 'potato', state: 'cooked' }],
    cookAfterAssembly: null,
    accentColor: '#ca8a04',
  },
  pancakes: {
    id: 'pancakes',
    name: 'Golden Pancakes',
    rewardScore: 160,
    rewardCoins: 38,
    stepsSummary: 'Cooked Flour + Egg + Milk on Plate',
    requiredParts: [
      { type: 'flour', state: 'cooked' },
      { type: 'egg', state: 'raw' },
      { type: 'milk', state: 'raw' },
    ],
    cookAfterAssembly: null,
    accentColor: '#d97706',
  },
  milkshake: {
    id: 'milkshake',
    name: 'Berry Milkshake',
    rewardScore: 140,
    rewardCoins: 32,
    stepsSummary: 'Milk + Ice Cream + Chopped Strawberry -> Blend',
    requiredParts: [
      { type: 'milk', state: 'raw' },
      { type: 'icecream', state: 'raw' },
      { type: 'strawberry', state: 'chopped' },
    ],
    cookAfterAssembly: 'blender',
    accentColor: '#ec4899',
  },
};

export const STATION_COORDS: Record<StationId, { position: Vec3; radius: number; label: string }> = {
  fridge: { position: { x: -1.55, y: 1.0, z: 0.0 }, radius: 0.9, label: 'Cold Fridge' },
  produce: { position: { x: -1.0, y: 1.0, z: -1.48 }, radius: 0.95, label: 'Produce Bins' },
  bakery: { position: { x: -0.55, y: 1.0, z: 1.15 }, radius: 0.95, label: 'Bakery Rack' },
  cutting_board: { position: { x: -0.05, y: 0.98, z: -1.42 }, radius: 0.48, label: 'Cutting Board' },
  assembly_plate: { position: { x: 0.65, y: 0.98, z: -1.42 }, radius: 0.48, label: 'Assembly Plate' },
  stove_pan: { position: { x: 1.38, y: 0.98, z: -1.2 }, radius: 0.52, label: 'Stove Skillet' },
  fryer: { position: { x: 1.55, y: 0.98, z: -0.45 }, radius: 0.48, label: 'Deep Fryer' },
  oven: { position: { x: 1.55, y: 0.98, z: 0.25 }, radius: 0.52, label: 'Brick Oven' },
  blender: { position: { x: 1.55, y: 0.98, z: 0.92 }, radius: 0.48, label: 'Blender' },
  sink: { position: { x: 1.12, y: 0.98, z: 1.35 }, radius: 0.48, label: 'Wash Sink' },
  trash: { position: { x: -1.55, y: 0.72, z: 1.28 }, radius: 0.48, label: 'Trash Bin' },
  serving_pass: { position: { x: 0.55, y: 1.0, z: 1.38 }, radius: 0.6, label: 'Serving Pass' },
};

export const KITCHEN_LEVELS: KitchenLevel[] = [
  {
    id: 'bistro_sunny',
    name: 'Sunny Street Bistro',
    subtitle: 'Cozy neighborhood corner serving burgers, sandwiches & crispy fries.',
    difficulty: 'Relaxed',
    durationSec: 180,
    maxCustomers: 2,
    patienceRate: 0.011,
    recipes: ['burger', 'sandwich', 'fries'],
    unlockCost: 0,
    accentColor: '#f59e0b',
  },
  {
    id: 'trattoria_blaze',
    name: 'Trattoria Blaze',
    subtitle: 'Brick oven pizzas and brunch pancakes join the dinner rush.',
    difficulty: 'Spicy',
    durationSec: 210,
    maxCustomers: 3,
    patienceRate: 0.015,
    recipes: ['burger', 'pizza', 'pancakes', 'fries'],
    unlockCost: 120,
    accentColor: '#ef4444',
  },
  {
    id: 'grand_chaos_palace',
    name: 'Grand Chaos Palace',
    subtitle: 'Full 6-dish banquet with berry milkshakes and impatient VIP diners.',
    difficulty: 'Inferno',
    durationSec: 240,
    maxCustomers: 3,
    patienceRate: 0.02,
    recipes: ['burger', 'pizza', 'sandwich', 'fries', 'pancakes', 'milkshake'],
    unlockCost: 280,
    accentColor: '#8b5cf6',
  },
];

export const CHEF_OUTFITS: ChefOutfit[] = [
  {
    id: 'classic_white',
    name: 'Classic Toque',
    apronColor: '#f8fafc',
    hatBandColor: '#dc2626',
    neckerchiefColor: '#dc2626',
    cost: 0,
  },
  {
    id: 'crimson_bistro',
    name: 'Crimson Bistro',
    apronColor: '#991b1b',
    hatBandColor: '#fbbf24',
    neckerchiefColor: '#fbbf24',
    cost: 75,
  },
  {
    id: 'sage_artisan',
    name: 'Sage Artisan',
    apronColor: '#166534',
    hatBandColor: '#fef3c7',
    neckerchiefColor: '#f59e0b',
    cost: 120,
  },
  {
    id: 'midnight_michelin',
    name: 'Midnight Executive',
    apronColor: '#1e293b',
    hatBandColor: '#38bdf8',
    neckerchiefColor: '#38bdf8',
    cost: 180,
  },
  {
    id: 'golden_master',
    name: 'Golden Masterchef',
    apronColor: '#d97706',
    hatBandColor: '#fef08a',
    neckerchiefColor: '#7c2d12',
    cost: 300,
  },
];

export const ACHIEVEMENTS: AchievementDef[] = [
  {
    id: 'first_plate',
    title: 'Three Heads, One Spatula',
    description: 'Serve your very first completed dish in a match.',
    rewardCoins: 40,
    target: 1,
  },
  {
    id: 'ten_orders',
    title: 'Kitchen Symphony',
    description: 'Serve 10 total customer orders across matches.',
    rewardCoins: 100,
    target: 10,
  },
  {
    id: 'high_roller',
    title: 'Five-Star Rush',
    description: 'Score 600+ points in a single shift.',
    rewardCoins: 120,
    target: 600,
  },
  {
    id: 'fire_safety',
    title: 'Zero Smoke Alarms',
    description: 'Finish a match with 0 burnt ingredients.',
    rewardCoins: 90,
    target: 1,
  },
];

export const DAILY_CHALLENGES: DailyChallengeDef[] = [
  {
    id: 'daily_orders',
    title: 'Lunch Rush Hero',
    description: 'Serve 4 orders in any kitchen shift today.',
    target: 4,
    rewardCoins: 80,
    metric: 'orders',
  },
  {
    id: 'daily_score',
    title: 'Tip Jar Overflow',
    description: 'Earn 450+ points in a single shift.',
    target: 450,
    rewardCoins: 100,
    metric: 'score',
  },
];

export const CAMERA_PRESETS: Record<string, { label: string; yaw: number; pitch: number; zoom: number; focusX: number; focusZ: number }> = {
  overview: { label: 'Overview', yaw: 0.0, pitch: 0.62, zoom: 5.8, focusX: 0, focusZ: 0 },
  fridge: { label: 'Fridge & Bins', yaw: -1.45, pitch: 0.56, zoom: 4.5, focusX: -0.9, focusZ: -0.3 },
  prep: { label: 'Board & Plate', yaw: 0.0, pitch: 0.72, zoom: 4.1, focusX: 0.25, focusZ: -1.1 },
  cook: { label: 'Stove & Oven', yaw: 1.35, pitch: 0.58, zoom: 4.6, focusX: 1.0, focusZ: -0.2 },
  pass: { label: 'Serving Pass', yaw: 3.14, pitch: 0.52, zoom: 5.2, focusX: 0.2, focusZ: 1.2 },
};
