import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { DocumentData, QueryDocumentSnapshot } from 'firebase/firestore';
import {
  ChevronLeft,
  ChevronRight,
  Coins,
  Crown,
  Flame,
  Hammer,
  Home,
  RefreshCw,
  Sparkles,
  Swords,
  Trees,
  Trophy,
  X,
} from 'lucide-react';
import { fetchLeaderboardPage } from '../firebase';
import { CLASSES } from '../game/classes';
import { getSpriteBank } from '../game/sprites';
import { LeaderboardEntry, LeaderboardFilter } from '../game/types';

interface LeaderboardModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUid: string | null;
}

interface FilterOption {
  id: LeaderboardFilter;
  label: string;
  shortLabel: string;
  icon: React.ReactNode;
}

const FILTER_OPTIONS: FilterOption[] = [
  { id: 'fame', label: 'Most Fame', shortLabel: 'Fame', icon: <Flame className="w-3.5 h-3.5" /> },
  { id: 'level', label: 'Character Level', shortLabel: 'Level', icon: <Swords className="w-3.5 h-3.5" /> },
  { id: 'gold', label: 'Most Gold', shortLabel: 'Gold', icon: <Coins className="w-3.5 h-3.5" /> },
  { id: 'miningLevel', label: 'Mining Level', shortLabel: 'Mining', icon: <Hammer className="w-3.5 h-3.5" /> },
  { id: 'woodcuttingLevel', label: 'Woodcutting', shortLabel: 'Woodcut', icon: <Trees className="w-3.5 h-3.5" /> },
  { id: 'enchantingLevel', label: 'Enchanting', shortLabel: 'Enchant', icon: <Sparkles className="w-3.5 h-3.5" /> },
  { id: 'housingTier', label: 'House Tier', shortLabel: 'House', icon: <Home className="w-3.5 h-3.5" /> },
];

function getRankStyling(rank: number): {
  rowClass: string;
  badgeClass: string;
  badgeText: string;
} {
  if (rank === 1) {
    return {
      rowClass:
        'bg-gradient-to-r from-yellow-950/60 via-[#1f1a0a] to-yellow-950/30 border-yellow-400/80 shadow-[inset_0_0_0_1px_rgba(250,204,21,0.25)]',
      badgeClass: 'bg-yellow-400 text-slate-950 border-yellow-200 font-extrabold',
      badgeText: '#1 GOLD',
    };
  }
  if (rank === 2) {
    return {
      rowClass:
        'bg-gradient-to-r from-slate-700/40 via-[#181d29] to-slate-800/30 border-slate-300/75',
      badgeClass: 'bg-slate-200 text-slate-950 border-white font-extrabold',
      badgeText: '#2 SILVER',
    };
  }
  if (rank === 3) {
    return {
      rowClass:
        'bg-gradient-to-r from-orange-950/55 via-[#1c130d] to-amber-950/30 border-amber-500/75',
      badgeClass: 'bg-amber-600 text-white border-amber-300 font-extrabold',
      badgeText: '#3 BRONZE',
    };
  }
  return {
    rowClass: 'bg-[#0e111a] border-[#242a3d] hover:border-[#37405c]',
    badgeClass: 'bg-[#141826] text-slate-400 border-[#293148] font-bold',
    badgeText: `#${rank}`,
  };
}

function formatPrimaryMetric(entry: LeaderboardEntry, filter: LeaderboardFilter): string {
  switch (filter) {
    case 'fame':
      return `${entry.fame.toLocaleString()} Fame`;
    case 'level':
      return `Lv ${entry.level}`;
    case 'gold':
      return `${entry.gold.toLocaleString()}g`;
    case 'miningLevel':
      return entry.miningLevel > 0 ? `Mining Lv ${entry.miningLevel}` : 'Not Learned';
    case 'woodcuttingLevel':
      return entry.woodcuttingLevel > 0 ? `Woodcutting Lv ${entry.woodcuttingLevel}` : 'Not Learned';
    case 'enchantingLevel':
      return entry.enchantingLevel > 0 ? `Enchanting Lv ${entry.enchantingLevel}` : 'Not Learned';
    case 'housingTier':
      return `Tier ${entry.housingTier} Estate`;
  }
}

export const LeaderboardModal: React.FC<LeaderboardModalProps> = ({
  isOpen,
  onClose,
  currentUid,
}) => {
  const sprites = useMemo(() => getSpriteBank(), []);
  const [filter, setFilter] = useState<LeaderboardFilter>('fame');
  const [pageIndex, setPageIndex] = useState(0);
  const [cursors, setCursors] = useState<(QueryDocumentSnapshot<DocumentData> | null)[]>([null]);
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [nextCursor, setNextCursor] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [hasNextPage, setHasNextPage] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadPage = useCallback(
    async (
      targetFilter: LeaderboardFilter,
      targetPageIdx: number,
      afterDoc: QueryDocumentSnapshot<DocumentData> | null
    ) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await fetchLeaderboardPage(targetFilter, afterDoc);
        setEntries(res.entries);
        setNextCursor(res.lastDoc);
        setHasNextPage(res.hasNextPage);
        setPageIndex(targetPageIdx);
      } catch (err) {
        setErrorMsg(
          err instanceof Error && !err.message.startsWith('{')
            ? err.message
            : 'Could not load leaderboard rankings right now.'
        );
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (!isOpen) return;
    setFilter('fame');
    setCursors([null]);
    void loadPage('fame', 0, null);
  }, [isOpen, loadPage]);

  if (!isOpen) return null;

  const handleSelectFilter = (nextFilter: LeaderboardFilter) => {
    if (loading || nextFilter === filter) return;
    setFilter(nextFilter);
    setCursors([null]);
    void loadPage(nextFilter, 0, null);
  };

  const handleNextPage = () => {
    if (loading || !hasNextPage || !nextCursor) return;
    const nextIdx = pageIndex + 1;
    setCursors((prev) => {
      const copy = prev.slice(0, nextIdx);
      copy[nextIdx] = nextCursor;
      return copy;
    });
    void loadPage(filter, nextIdx, nextCursor);
  };

  const handlePrevPage = () => {
    if (loading || pageIndex <= 0) return;
    const prevIdx = pageIndex - 1;
    const prevCursor = cursors[prevIdx] ?? null;
    void loadPage(filter, prevIdx, prevCursor);
  };

  const handleRefresh = () => {
    if (loading) return;
    const currentCursor = cursors[pageIndex] ?? null;
    void loadPage(filter, pageIndex, currentCursor);
  };

  const activeFilterMeta = FILTER_OPTIONS.find((f) => f.id === filter) ?? FILTER_OPTIONS[0];
  const rankOffset = pageIndex * 25;

  return (
    <div
      onMouseDown={(e) => e.stopPropagation()}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-[2px] p-4"
    >
      <div className="w-full max-w-4xl max-h-[88vh] bg-[#121521] border border-amber-500/60 shadow-2xl flex flex-col overflow-hidden text-slate-100">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 bg-[#0a0c13] border-b border-amber-500/35">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={sprites.dataUrls['prop_leaderboard_sign']}
              alt="Hall of Legends"
              className="w-10 h-10 pixelated bg-[#161a28] border border-amber-400/60 p-1 shrink-0"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Trophy className="w-4 h-4 text-yellow-400 shrink-0" />
                <h2 className="text-base font-bold text-white truncate">
                  Hall of Legends — Realm Leaderboard
                </h2>
              </div>
              <p className="text-xs font-mono text-slate-400 truncate">
                Ranked across every post-tutorial hero · Up to 25 players per page
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={loading}
              onClick={handleRefresh}
              className="px-2.5 py-1.5 text-xs font-mono bg-[#181c2b] hover:bg-[#22283d] border border-[#323a52] text-slate-200 cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-white hover:bg-[#1e2436] cursor-pointer"
              aria-label="Close Leaderboard"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Filter Tabs (Zero Pills, Crisp Rectangular RPG Tabs) */}
        <div className="flex flex-wrap items-center gap-1.5 px-4 py-2.5 bg-[#0d1018] border-b border-[#242a3d]">
          {FILTER_OPTIONS.map((opt) => {
            const active = opt.id === filter;
            return (
              <button
                key={opt.id}
                type="button"
                disabled={loading}
                onClick={() => handleSelectFilter(opt.id)}
                className={`px-2.5 py-1.5 text-xs font-mono border cursor-pointer flex items-center gap-1.5 transition-colors ${
                  active
                    ? 'bg-amber-500/20 border-amber-400 text-amber-200 font-bold'
                    : 'bg-[#141826] border-[#262d42] text-slate-400 hover:text-white hover:border-[#3b4666]'
                }`}
              >
                {opt.icon}
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>

        {/* Rankings List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          {errorMsg && (
            <div className="px-3 py-2 text-xs font-mono bg-red-950/70 border border-red-500/70 text-red-200">
              {errorMsg}
            </div>
          )}

          {loading ? (
            <div className="py-12 text-center text-xs font-mono text-slate-400">
              Loading {activeFilterMeta.label} rankings...
            </div>
          ) : entries.length === 0 ? (
            <div className="py-12 text-center text-xs font-mono text-slate-400">
              No heroes recorded yet. Enter the Nexus after completing the Tutorial to claim #1!
            </div>
          ) : (
            entries.map((entry, idx) => {
              const globalRank = rankOffset + idx + 1;
              const style = getRankStyling(globalRank);
              const cls = CLASSES[entry.classId] ?? CLASSES.wizard;
              const spriteKey = entry.prestiged
                ? `${cls.spritePrefix}_prestige_down_0`
                : `${cls.spritePrefix}_down_0`;
              const isSelf = currentUid !== null && entry.uid === currentUid;

              return (
                <div
                  key={entry.id}
                  className={`px-3 py-2.5 border flex flex-wrap items-center justify-between gap-3 ${style.rowClass}`}
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div
                      className={`w-20 py-1 text-center text-[11px] font-mono border shrink-0 tabular-nums ${style.badgeClass}`}
                    >
                      {style.badgeText}
                    </div>

                    <div className="w-9 h-9 shrink-0 bg-[#090b10] border border-[#252b3d] flex items-center justify-center">
                      <img
                        src={sprites.dataUrls[spriteKey]}
                        alt={cls.name}
                        className="w-7 h-7 pixelated"
                      />
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {entry.role === 'admin' && (
                          <span className="px-1 py-0.5 text-[9px] font-mono font-bold bg-rose-950/80 border border-rose-400/70 text-rose-200 flex items-center gap-0.5">
                            <Crown className="w-2.5 h-2.5 text-yellow-300" />
                            ADMIN
                          </span>
                        )}
                        <span className="text-sm font-bold text-white truncate">
                          {entry.username}
                        </span>
                        {isSelf && (
                          <span className="px-1 py-0.5 text-[9px] font-mono bg-sky-950/80 border border-sky-400/60 text-sky-200">
                            YOU
                          </span>
                        )}
                        {entry.prestiged && (
                          <span className="px-1 py-0.5 text-[9px] font-mono bg-orange-950/80 border border-orange-400/70 text-orange-300">
                            PRESTIGE
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-mono text-slate-400 truncate">
                        Lv {entry.level} {entry.prestiged ? cls.prestigeName : cls.name}
                      </div>
                    </div>
                  </div>

                  {/* Secondary Summary Columns + Highlighted Sorted Metric */}
                  <div className="flex items-center gap-3 sm:gap-4 text-[11px] font-mono tabular-nums shrink-0">
                    <div className="hidden md:flex items-center gap-3 text-slate-400">
                      <span>{entry.fame.toLocaleString()} Fame</span>
                      <span className="text-amber-300/90">{entry.gold.toLocaleString()}g</span>
                      <span>
                        M{entry.miningLevel}/W{entry.woodcuttingLevel}/E{entry.enchantingLevel}
                      </span>
                      <span>House T{entry.housingTier}</span>
                    </div>

                    <div
                      className={`px-2.5 py-1 border font-bold text-xs min-w-[122px] text-right ${
                        globalRank === 1
                          ? 'bg-yellow-500/20 border-yellow-400 text-yellow-200'
                          : globalRank === 2
                          ? 'bg-slate-400/20 border-slate-300 text-slate-100'
                          : globalRank === 3
                          ? 'bg-amber-600/25 border-amber-400 text-amber-200'
                          : 'bg-[#141826] border-[#2c344d] text-amber-300'
                      }`}
                    >
                      {formatPrimaryMetric(entry, filter)}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Pagination Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 bg-[#0a0c13] border-t border-[#242a3d] text-xs font-mono">
          <div className="text-slate-400 tabular-nums">
            Page <strong className="text-white">{pageIndex + 1}</strong> ·{' '}
            {entries.length > 0
              ? `Showing ranks #${rankOffset + 1}–#${rankOffset + entries.length}`
              : '0 entries on this page'}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={loading || pageIndex <= 0}
              onClick={handlePrevPage}
              className="px-3 py-1.5 bg-[#151927] hover:bg-[#1f2538] disabled:bg-[#0e111a] disabled:text-slate-600 text-slate-200 border border-[#313952] disabled:border-[#1f2536] cursor-pointer disabled:cursor-not-allowed flex items-center gap-1"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Previous Page</span>
            </button>
            <button
              type="button"
              disabled={loading || !hasNextPage}
              onClick={handleNextPage}
              className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 disabled:bg-[#151927] disabled:text-slate-600 text-slate-950 font-bold border border-amber-300 disabled:border-[#1f2536] cursor-pointer disabled:cursor-not-allowed flex items-center gap-1"
            >
              <span>Next Page</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
