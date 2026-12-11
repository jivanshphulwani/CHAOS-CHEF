import { Award, Check, ChefHat, Coins, Flame, HelpCircle, Lock, RotateCcw, Settings, Star, Trophy, Volume2, VolumeX, X } from 'lucide-react';
import {
  ACHIEVEMENTS,
  CHEF_OUTFITS,
  DAILY_CHALLENGES,
  KITCHEN_LEVELS,
  RECIPES,
  RoomGameState,
} from '../shared/gameTypes';
import { PlayerProgress } from '../progression/playerProgress';

export function HowToPlayModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-2xl rounded-2xl border border-white/15 bg-[#1d1510] text-[#fff8ef] shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4 bg-[#261b15]">
          <div className="flex items-center gap-2.5">
            <HelpCircle className="h-5 w-5 text-[#f97316]" />
            <h2 className="font-display text-xl font-bold">How to Play CHAOS CHEF</h2>
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 hover:bg-white/10">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="chaos-scroll overflow-y-auto p-6 space-y-6 text-sm leading-relaxed">
          <p className="text-[#e7d9ca]">
            Three human players control <strong>one single chef</strong> together in real time. Nobody can play solo in a multiplayer shift—you must talk, signal, and pass ingredients across the kitchen!
          </p>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="rounded-xl border border-[#38bdf8]/30 bg-[#38bdf8]/10 p-4">
              <div className="font-display font-bold text-[#38bdf8] mb-1">1. Left Hand</div>
              <p className="text-xs text-[#dbeafe]">
                Move with <strong>WASD / Arrows</strong> (or drag on counter). Press <strong>Space</strong> to grab ingredients from the Fridge, Produce, or Bakery and pass them to the Right Hand or counters.
              </p>
            </div>
            <div className="rounded-xl border border-[#f97316]/30 bg-[#f97316]/10 p-4">
              <div className="font-display font-bold text-[#f97316] mb-1">2. Right Hand</div>
              <p className="text-xs text-[#ffedd5]">
                Move with <strong>WASD / Arrows</strong>. Press <strong>Space</strong> to grab/drop, and <strong>F</strong> to <strong>Chop</strong> on the Cutting Board or <strong>Flip &amp; Cook</strong> at the Stove, Fryer, Oven, and Blender!
              </p>
            </div>
            <div className="rounded-xl border border-[#a855f7]/30 bg-[#a855f7]/10 p-4">
              <div className="font-display font-bold text-[#c084fc] mb-1">3. Camera Director</div>
              <p className="text-xs text-[#f3e8ff]">
                <strong>Drag</strong> to orbit around the chef, <strong>Scroll</strong> to zoom, use quick station presets <strong>1–5</strong>, and <strong>Click</strong> any counter to drop a purple Beacon Ping for your teammates!
              </p>
            </div>
          </div>

          <div>
            <h3 className="font-display text-base font-bold text-[#fbbf24] mb-2">Kitchen Recipes</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {Object.values(RECIPES).map((r) => (
                <div key={r.id} className="rounded-xl border border-white/10 bg-[#140e0b] p-3">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-white">{r.name}</span>
                    <span className="font-mono-tabular text-xs text-[#fbbf24]">+{r.rewardCoins} coins</span>
                  </div>
                  <p className="mt-1 text-xs text-[#b5a392]">{r.stepsSummary}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function SettingsModal({
  open,
  onClose,
  musicVolume,
  sfxVolume,
  muted,
  onChangeAudio,
}: {
  open: boolean;
  onClose: () => void;
  musicVolume: number;
  sfxVolume: number;
  muted: boolean;
  onChangeAudio: (next: { musicVolume: number; sfxVolume: number; muted: boolean }) => void;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#1d1510] text-[#fff8ef] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4 bg-[#261b15]">
          <div className="flex items-center gap-2.5">
            <Settings className="h-5 w-5 text-[#f97316]" />
            <h2 className="font-display text-xl font-bold">Audio &amp; Settings</h2>
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 hover:bg-white/10">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="p-6 space-y-5 text-sm">
          <div className="flex items-center justify-between">
            <span className="font-medium">Master Audio</span>
            <button
              onClick={() => onChangeAudio({ musicVolume, sfxVolume, muted: !muted })}
              className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition-colors ${
                muted ? 'bg-rose-600 text-white' : 'bg-emerald-600 text-white'
              }`}
            >
              {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              {muted ? 'Muted' : 'Active'}
            </button>
          </div>

          <label className="block space-y-2">
            <div className="flex justify-between text-xs text-[#d6c7b8]">
              <span>Kitchen Music Volume</span>
              <span className="font-mono-tabular">{Math.round(musicVolume * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={musicVolume}
              onChange={(e) =>
                onChangeAudio({ musicVolume: Number(e.target.value), sfxVolume, muted })
              }
              className="w-full accent-[#f97316]"
            />
          </label>

          <label className="block space-y-2">
            <div className="flex justify-between text-xs text-[#d6c7b8]">
              <span>Cooking &amp; UI Effects Volume</span>
              <span className="font-mono-tabular">{Math.round(sfxVolume * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={sfxVolume}
              onChange={(e) =>
                onChangeAudio({ musicVolume, sfxVolume: Number(e.target.value), muted })
              }
              className="w-full accent-[#f97316]"
            />
          </label>
        </div>
      </div>
    </div>
  );
}

export function ProgressionModal({
  open,
  onClose,
  progress,
  onSelectOrBuyOutfit,
  onSelectOrBuyLevel,
}: {
  open: boolean;
  onClose: () => void;
  progress: PlayerProgress;
  onSelectOrBuyOutfit: (outfitId: string) => void;
  onSelectOrBuyLevel: (levelId: string) => void;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-3xl rounded-2xl border border-white/15 bg-[#1d1510] text-[#fff8ef] shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4 bg-[#261b15]">
          <div className="flex items-center gap-3">
            <ChefHat className="h-5 w-5 text-[#fbbf24]" />
            <h2 className="font-display text-xl font-bold">Wardrobe, Restaurants &amp; Challenges</h2>
          </div>
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-1.5 text-sm font-bold text-[#fbbf24] font-mono-tabular">
              <Coins className="h-4 w-4" />
              {progress.coins}
            </div>
            <button onClick={onClose} className="rounded-lg p-1.5 hover:bg-white/10">
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="chaos-scroll overflow-y-auto p-6 space-y-6">
          {/* Restaurants / Kitchen Levels */}
          <section>
            <h3 className="font-display text-base font-bold text-[#fff8ef] mb-3">Restaurants &amp; Difficulty</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {KITCHEN_LEVELS.map((lvl) => {
                const unlocked = progress.unlockedLevels.includes(lvl.id);
                const selected = progress.selectedLevel === lvl.id;
                const canAfford = progress.coins >= lvl.unlockCost;
                return (
                  <div
                    key={lvl.id}
                    className={`rounded-xl border p-4 flex flex-col justify-between transition-colors ${
                      selected
                        ? 'border-[#f97316] bg-[#f97316]/12'
                        : 'border-white/10 bg-[#140e0b]'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between text-xs text-[#b5a392] mb-1">
                        <span>{lvl.difficulty}</span>
                        <span className="font-mono-tabular">{lvl.recipes.length} recipes</span>
                      </div>
                      <div className="font-display font-bold text-white">{lvl.name}</div>
                      <p className="mt-1 text-xs text-[#b5a392]">{lvl.subtitle}</p>
                    </div>
                    <button
                      onClick={() => onSelectOrBuyLevel(lvl.id)}
                      disabled={!unlocked && !canAfford}
                      className={`mt-4 flex w-full items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-colors ${
                        selected
                          ? 'bg-[#f97316] text-white'
                          : unlocked
                          ? 'bg-white/10 hover:bg-white/20 text-white'
                          : canAfford
                          ? 'bg-amber-500 hover:bg-amber-400 text-black'
                          : 'bg-white/5 text-[#7a6b5d] cursor-not-allowed'
                      }`}
                    >
                      {selected ? (
                        <>
                          <Check className="h-3.5 w-3.5" /> Selected
                        </>
                      ) : unlocked ? (
                        'Select Kitchen'
                      ) : (
                        <>
                          <Lock className="h-3.5 w-3.5" /> Unlock ({lvl.unlockCost} coins)
                        </>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Chef Outfits */}
          <section>
            <h3 className="font-display text-base font-bold text-[#fff8ef] mb-3">Chef Outfits</h3>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              {CHEF_OUTFITS.map((outfit) => {
                const unlocked = progress.unlockedOutfits.includes(outfit.id);
                const selected = progress.selectedOutfit === outfit.id;
                const canAfford = progress.coins >= outfit.cost;
                return (
                  <button
                    key={outfit.id}
                    onClick={() => onSelectOrBuyOutfit(outfit.id)}
                    disabled={!unlocked && !canAfford}
                    className={`rounded-xl border p-3 text-left transition-colors ${
                      selected
                        ? 'border-[#38bdf8] bg-[#38bdf8]/15'
                        : 'border-white/10 bg-[#140e0b] hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 mb-2">
                      <span
                        className="h-5 w-5 rounded-md border border-white/20"
                        style={{ backgroundColor: outfit.apronColor }}
                      />
                      <span
                        className="h-5 w-2.5 rounded-sm"
                        style={{ backgroundColor: outfit.hatBandColor }}
                      />
                    </div>
                    <div className="text-xs font-bold text-white truncate">{outfit.name}</div>
                    <div className="mt-1 text-[11px] font-mono-tabular text-[#fbbf24]">
                      {selected ? 'Equipped' : unlocked ? 'Owned' : `${outfit.cost} coins`}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Daily Challenges & Achievements */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <section className="rounded-xl border border-white/10 bg-[#140e0b] p-4 space-y-3">
              <div className="flex items-center gap-2 font-display font-bold text-sm text-[#fbbf24]">
                <Flame className="h-4 w-4" /> Daily Challenges
              </div>
              {DAILY_CHALLENGES.map((dc) => {
                const done = progress.claimedDailyIds.includes(dc.id);
                const cur = dc.metric === 'orders' ? progress.dailyOrders : progress.dailyBestScore;
                return (
                  <div key={dc.id} className="text-xs border-t border-white/5 pt-2.5">
                    <div className="flex justify-between font-semibold text-white">
                      <span>{dc.title}</span>
                      <span className="font-mono-tabular text-[#fbbf24]">+{dc.rewardCoins}c</span>
                    </div>
                    <p className="text-[#a69584] mt-0.5">{dc.description}</p>
                    <div className="mt-1.5 flex items-center justify-between text-[11px] font-mono-tabular">
                      <span>
                        {Math.min(cur, dc.target)} / {dc.target}
                      </span>
                      <span className={done ? 'text-emerald-400 font-bold' : 'text-[#a69584]'}>
                        {done ? 'Claimed' : 'In Progress'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </section>

            <section className="rounded-xl border border-white/10 bg-[#140e0b] p-4 space-y-3">
              <div className="flex items-center gap-2 font-display font-bold text-sm text-[#38bdf8]">
                <Trophy className="h-4 w-4" /> Team Achievements
              </div>
              {ACHIEVEMENTS.map((ach) => {
                const done = progress.unlockedAchievements.includes(ach.id);
                return (
                  <div key={ach.id} className="flex items-start justify-between gap-2 text-xs border-t border-white/5 pt-2.5">
                    <div>
                      <div className={`font-semibold ${done ? 'text-emerald-300' : 'text-white'}`}>
                        {ach.title}
                      </div>
                      <p className="text-[#a69584]">{ach.description}</p>
                    </div>
                    <span className="font-mono-tabular text-[#fbbf24] shrink-0">
                      {done ? 'Done' : `+${ach.rewardCoins}c`}
                    </span>
                  </div>
                );
              })}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ResultScreenModal({
  state,
  unlockedRewards,
  isHost,
  onPlayAgain,
  onLeave,
}: {
  state: RoomGameState;
  unlockedRewards: string[];
  isHost: boolean;
  onPlayAgain: () => void;
  onLeave: () => void;
}) {
  const stars = state.score >= 550 ? 3 : state.score >= 250 ? 2 : state.ordersCompleted >= 1 ? 1 : 0;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-lg rounded-2xl border border-[#fbbf24]/30 bg-[#1d1510] text-[#fff8ef] shadow-2xl p-6 space-y-6 text-center">
        <div className="flex justify-center gap-2">
          {[1, 2, 3].map((idx) => (
            <Star
              key={idx}
              className={`h-10 w-10 ${
                idx <= stars ? 'text-[#fbbf24] fill-[#fbbf24]' : 'text-white/15'
              }`}
            />
          ))}
        </div>

        <div>
          <h2 className="font-display text-3xl font-extrabold tracking-tight">Shift Complete!</h2>
          <p className="mt-1 text-sm text-[#cbb9a7]">
            {stars === 3
              ? 'Michelin-level telepathy! All three limbs moved in harmony.'
              : stars >= 1
              ? 'Delicious chaos! Keep refining those hand-offs.'
              : 'The kitchen survived! Try calling out orders over voice.'}
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-left">
          <div className="rounded-xl border border-white/10 bg-[#140e0b] p-3">
            <div className="text-[11px] text-[#a69584]">Team Score</div>
            <div className="font-mono-tabular text-xl font-bold text-white">{state.score}</div>
          </div>
          <div className="rounded-xl border border-white/10 bg-[#140e0b] p-3">
            <div className="text-[11px] text-[#a69584]">Coins Earned</div>
            <div className="font-mono-tabular text-xl font-bold text-[#fbbf24]">+{state.coinsEarned}</div>
          </div>
          <div className="rounded-xl border border-white/10 bg-[#140e0b] p-3">
            <div className="text-[11px] text-[#a69584]">Dishes Served</div>
            <div className="font-mono-tabular text-xl font-bold text-emerald-400">{state.ordersCompleted}</div>
          </div>
          <div className="rounded-xl border border-white/10 bg-[#140e0b] p-3">
            <div className="text-[11px] text-[#a69584]">Burnt Items</div>
            <div className="font-mono-tabular text-xl font-bold text-rose-400">{state.itemsBurnt}</div>
          </div>
        </div>

        {unlockedRewards.length > 0 && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-left text-xs">
            <div className="flex items-center gap-1.5 font-bold text-emerald-300 mb-1">
              <Award className="h-4 w-4" /> Rewards Unlocked
            </div>
            <p className="text-emerald-100">{unlockedRewards.join(' · ')}</p>
          </div>
        )}

        <div className="flex items-center justify-center gap-3 pt-1">
          <button
            onClick={onLeave}
            className="rounded-xl border border-white/15 bg-white/5 px-5 py-3 text-sm font-semibold text-white hover:bg-white/10 transition-colors"
          >
            Back to Menu
          </button>
          <button
            onClick={onPlayAgain}
            disabled={!isHost}
            className="flex items-center gap-2 rounded-xl bg-[#f97316] px-6 py-3 text-sm font-bold text-white hover:bg-[#ea580c] disabled:opacity-50 transition-colors"
          >
            <RotateCcw className="h-4 w-4" />
            {isHost ? 'Play Again' : 'Waiting for Host...'}
          </button>
        </div>
      </div>
    </div>
  );
}
