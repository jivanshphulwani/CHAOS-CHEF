import { ACHIEVEMENTS, DAILY_CHALLENGES } from '../shared/gameTypes';

export interface PlayerProgress {
  playerName: string;
  coins: number;
  totalOrders: number;
  bestScore: number;
  unlockedOutfits: string[];
  selectedOutfit: string;
  unlockedLevels: string[];
  selectedLevel: string;
  unlockedAchievements: string[];
  dailyDate: string;
  dailyOrders: number;
  dailyBestScore: number;
  claimedDailyIds: string[];
  musicVolume: number;
  sfxVolume: number;
  muted: boolean;
}

const STORAGE_KEY = 'chaos_chef_progress_v1';

function todayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

export function loadProgress(): PlayerProgress {
  const defaults: PlayerProgress = {
    playerName: 'Chef Buddy',
    coins: 100,
    totalOrders: 0,
    bestScore: 0,
    unlockedOutfits: ['classic_white'],
    selectedOutfit: 'classic_white',
    unlockedLevels: ['bistro_sunny'],
    selectedLevel: 'bistro_sunny',
    unlockedAchievements: [],
    dailyDate: todayKey(),
    dailyOrders: 0,
    dailyBestScore: 0,
    claimedDailyIds: [],
    musicVolume: 0.35,
    sfxVolume: 0.7,
    muted: false,
  };

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<PlayerProgress>;
    const merged: PlayerProgress = { ...defaults, ...parsed };
    if (merged.dailyDate !== todayKey()) {
      merged.dailyDate = todayKey();
      merged.dailyOrders = 0;
      merged.dailyBestScore = 0;
      merged.claimedDailyIds = [];
    }
    return merged;
  } catch {
    return defaults;
  }
}

export function saveProgress(p: PlayerProgress): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(p));
  } catch {
    // Ignore storage quota errors
  }
}

export function applyMatchResults(
  prev: PlayerProgress,
  summary: {
    score: number;
    coinsEarned: number;
    ordersCompleted: number;
    itemsBurnt: number;
  }
): {
  next: PlayerProgress;
  newlyUnlockedAchievements: string[];
  newlyCompletedDailies: string[];
} {
  const next: PlayerProgress = {
    ...prev,
    coins: prev.coins + summary.coinsEarned,
    totalOrders: prev.totalOrders + summary.ordersCompleted,
    bestScore: Math.max(prev.bestScore, summary.score),
    dailyOrders: prev.dailyOrders + summary.ordersCompleted,
    dailyBestScore: Math.max(prev.dailyBestScore, summary.score),
    unlockedAchievements: [...prev.unlockedAchievements],
    claimedDailyIds: [...prev.claimedDailyIds],
  };

  const newlyUnlockedAchievements: string[] = [];
  const checkAch = (id: string, condition: boolean) => {
    if (condition && !next.unlockedAchievements.includes(id)) {
      const def = ACHIEVEMENTS.find((a) => a.id === id);
      if (def) {
        next.unlockedAchievements.push(id);
        next.coins += def.rewardCoins;
        newlyUnlockedAchievements.push(def.title);
      }
    }
  };

  checkAch('first_plate', summary.ordersCompleted >= 1);
  checkAch('ten_orders', next.totalOrders >= 10);
  checkAch('high_roller', summary.score >= 600);
  checkAch('fire_safety', summary.ordersCompleted >= 1 && summary.itemsBurnt === 0);

  const newlyCompletedDailies: string[] = [];
  for (const dc of DAILY_CHALLENGES) {
    if (next.claimedDailyIds.includes(dc.id)) continue;
    const met =
      (dc.metric === 'orders' && next.dailyOrders >= dc.target) ||
      (dc.metric === 'score' && next.dailyBestScore >= dc.target);
    if (met) {
      next.claimedDailyIds.push(dc.id);
      next.coins += dc.rewardCoins;
      newlyCompletedDailies.push(dc.title);
    }
  }

  saveProgress(next);
  return { next, newlyUnlockedAchievements, newlyCompletedDailies };
}
