import React, { useEffect, useMemo, useState } from 'react';
import { Lock, Shield, X } from 'lucide-react';
import { getItem, getItemGoldValue, getRareGlowClass } from '../game/items';
import { getSpriteBank } from '../game/sprites';
import { ItemDefinition } from '../game/types';

interface VaultModalProps {
  isOpen: boolean;
  onClose: () => void;
  vaultSlotsUnlocked: number;
  vaultItems: (string | null)[];
  inventory: (ItemDefinition | null)[];
  onDepositFromInventory: (invIdx: number, vaultIdx: number) => Promise<void>;
  onWithdrawToInventory: (vaultIdx: number, invIdx: number) => Promise<void>;
}

function tierColor(tier: string): string {
  if (tier === 'G') return 'text-yellow-300';
  if (tier === 'MR') return 'text-fuchsia-300';
  if (tier === 'UR' || tier === 'UT') return 'text-cyan-300';
  if (tier === 'R') return 'text-emerald-300';
  if (tier === 'KEY') return 'text-amber-300';
  if (tier === 'T8') return 'text-pink-300';
  if (tier === 'T7') return 'text-red-300';
  if (tier === 'T6') return 'text-orange-300';
  if (tier === 'T5') return 'text-indigo-300';
  if (tier === 'T4') return 'text-rose-300';
  if (tier === 'T3') return 'text-purple-300';
  if (tier === 'T2') return 'text-sky-300';
  if (tier === 'T1') return 'text-amber-300';
  return 'text-slate-300';
}

export const VaultModal: React.FC<VaultModalProps> = ({
  isOpen,
  onClose,
  vaultSlotsUnlocked,
  vaultItems,
  inventory,
  onDepositFromInventory,
  onWithdrawToInventory,
}) => {
  const sprites = useMemo(() => getSpriteBank(), []);
  const [hoveredItem, setHoveredItem] = useState<ItemDefinition | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setHoveredItem(null);
      setBusy(false);
      setNotice(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const unlockedCount = Math.min(10, Math.max(6, vaultSlotsUnlocked));
  const usedUnlockedCount = vaultItems
    .slice(0, unlockedCount)
    .filter((id) => typeof id === 'string' && id.length > 0).length;

  const handleDeposit = async (invIdx: number) => {
    if (busy || !inventory[invIdx]) return;
    const openVaultIdx = vaultItems.findIndex(
      (id, i) => i < unlockedCount && !id
    );
    if (openVaultIdx === -1) {
      setNotice('All 6 unlocked Vault slots are full!');
      return;
    }
    setNotice(null);
    setBusy(true);
    try {
      await onDepositFromInventory(invIdx, openVaultIdx);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Could not store item in Vault.');
    } finally {
      setBusy(false);
    }
  };

  const handleWithdraw = async (vaultIdx: number) => {
    if (busy || vaultIdx >= unlockedCount || !vaultItems[vaultIdx]) return;
    const openInvIdx = inventory.findIndex((x) => x === null);
    if (openInvIdx === -1) {
      setNotice('Your character inventory is full!');
      return;
    }
    setNotice(null);
    setBusy(true);
    try {
      await onWithdrawToInventory(vaultIdx, openInvIdx);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Could not withdraw item from Vault.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-[2px] p-4">
      <div className="w-full max-w-2xl bg-[#141722] border border-[#363d54] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 bg-[#0e1018] border-b border-[#262c3f]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 bg-[#171b29] border border-amber-500/40 flex items-center justify-center">
              <Shield className="w-5 h-5 text-amber-400" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white leading-tight">
                Universal Account Vault
              </h2>
              <p className="text-xs font-mono text-slate-400">
                4 starter chests shared across all characters ({usedUnlockedCount}/{unlockedCount} active · 10 max)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white bg-[#1a1e2c] border border-[#2d3348] hover:border-slate-400 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* 4 Starter Vault Chests (6 unlocked + 4 expansion slots) */}
            <div className="bg-[#0d1018] border border-[#252b3d] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                  4 Starter Vault Chests
                </span>
                <span className="text-[11px] font-mono text-slate-400">
                  Click item to withdraw
                </span>
              </div>

              <div className="grid grid-cols-5 gap-1.5">
                {Array.from({ length: 10 }, (_, idx) => {
                  const locked = idx >= unlockedCount;
                  const itemId = !locked ? vaultItems[idx] : null;
                  const item = itemId ? getItem(itemId) ?? null : null;

                  if (locked) {
                    return (
                      <div
                        key={`vault_locked_${idx}`}
                        onMouseEnter={() => setHoveredItem(null)}
                        title="Locked Vault Slot — Expandable via upcoming Vault Pass"
                        className="relative aspect-square bg-[#080a0f] border border-[#232635] flex flex-col items-center justify-center gap-0.5 opacity-80 select-none"
                      >
                        <Lock className="w-4 h-4 text-slate-500" />
                        <span className="text-[8px] font-mono uppercase text-slate-500">
                          Locked
                        </span>
                      </div>
                    );
                  }

                  const glowClass = getRareGlowClass(item?.tier);
                  return (
                    <button
                      key={`vault_${idx}`}
                      type="button"
                      disabled={!item || busy}
                      onClick={() => handleWithdraw(idx)}
                      onMouseEnter={() => setHoveredItem(item)}
                      onMouseLeave={() => setHoveredItem(null)}
                      className={`relative aspect-square border flex items-center justify-center transition-colors ${glowClass} ${
                        item
                          ? 'bg-[#121622] border-amber-500/50 hover:border-sky-400 cursor-pointer'
                          : 'bg-[#090b10] border-[#262d40] cursor-default'
                      }`}
                    >
                      {item ? (
                        <>
                          <img
                            src={sprites.dataUrls[item.spriteId]}
                            alt={item.name}
                            className="relative z-10 w-7 h-7 pixelated"
                          />
                          <span className={`relative z-10 absolute bottom-0.5 right-1 text-[8px] font-mono font-bold ${tierColor(item.tier)}`}>
                            {item.tier}
                          </span>
                        </>
                      ) : (
                        <span className="text-[9px] font-mono text-slate-700">{idx + 1}</span>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="bg-[#111521] border border-[#272e44] px-2.5 py-2 flex items-center gap-2 text-[11px] font-mono text-slate-400">
                <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span>
                  4 Universal Vault chests give 6 starter slots; slots 7–10 unlock via Vault Expansion.
                </span>
              </div>
            </div>

            {/* Character Inventory */}
            <div className="bg-[#0d1018] border border-[#252b3d] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                  Character Inventory
                </span>
                <span className="text-[11px] font-mono text-slate-400">
                  Click item to deposit
                </span>
              </div>

              <div className="grid grid-cols-4 gap-1.5">
                {inventory.map((item, idx) => {
                  const glowClass = getRareGlowClass(item?.tier);
                  return (
                    <button
                      key={`inv_${idx}`}
                      type="button"
                      disabled={!item || busy}
                      onClick={() => handleDeposit(idx)}
                      onMouseEnter={() => setHoveredItem(item)}
                      onMouseLeave={() => setHoveredItem(null)}
                      className={`relative aspect-square border flex items-center justify-center transition-colors ${glowClass} ${
                        item
                          ? 'bg-[#121622] border-[#2e354a] hover:border-amber-400 cursor-pointer'
                          : 'bg-[#090b10] border-[#1f2434] cursor-default'
                      }`}
                    >
                      {item ? (
                        <>
                          <img
                            src={sprites.dataUrls[item.spriteId]}
                            alt={item.name}
                            className="relative z-10 w-7 h-7 pixelated"
                          />
                          <span className={`relative z-10 absolute bottom-0.5 right-1 text-[8px] font-mono font-bold ${tierColor(item.tier)}`}>
                            {item.tier}
                          </span>
                        </>
                      ) : (
                        <span className="text-[10px] font-mono text-slate-700">{idx + 1}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {notice && (
            <div className="text-xs font-mono text-amber-200 bg-amber-950/50 border border-amber-600/60 px-3 py-1.5">
              {notice}
            </div>
          )}

          {/* Inspector Footer */}
          <div className="h-[54px] overflow-hidden bg-[#0b0d14] border border-[#23293c] px-3.5 py-2 flex items-center justify-between gap-4">
            {hoveredItem ? (
              <>
                <div className="min-w-0">
                  <div className="text-xs font-semibold">
                    <span className={tierColor(hoveredItem.tier)}>{hoveredItem.name}</span>
                    <span className="font-mono text-[11px] text-slate-400 ml-2">
                      {hoveredItem.tier} · {hoveredItem.category.toUpperCase()}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400 truncate">
                    {hoveredItem.description}
                  </div>
                </div>
                <div className="text-xs font-mono font-bold text-amber-300 shrink-0 tabular-nums">
                  {getItemGoldValue(hoveredItem)}g
                </div>
              </>
            ) : (
              <div className="text-xs font-mono text-slate-500">
                Hover an item to inspect details, or click to transfer between Inventory and Vault.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
