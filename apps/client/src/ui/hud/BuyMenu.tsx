import { useEffect } from 'react';
import { SHOP_ITEMS, WEAPONS } from '@pixelstrike/content';
import type { ShopCategory } from '@pixelstrike/sim';
import { useHud } from '../../stores/hud';
import { useUi } from '../../stores/ui';

const CATEGORIES: { id: ShopCategory; label: string }[] = [
  { id: 'sidearm', label: 'Sidearm' },
  { id: 'smg', label: 'SMG' },
  { id: 'shotgun', label: 'Shotgun' },
  { id: 'rifle', label: 'Rifle' },
  { id: 'sniper', label: 'Sniper' },
  { id: 'armor', label: 'Armour' },
];

function statLine(weaponId?: string, armor?: number): string {
  if (armor !== undefined) return `+${armor} armour · absorbs half of each hit`;
  const w = weaponId ? WEAPONS.get(weaponId) : undefined;
  if (!w) return '';
  const pellets = w.pellets ? ` x${w.pellets}` : '';
  return `${w.damage.body}${pellets} body · ${w.damage.head}${pellets} head · ${w.magazine} rounds · ${w.automatic ? 'auto' : 'semi'}`;
}

/**
 * Buy menu. Every purchase is a request: the authority (server online, local world offline)
 * checks the phase and credits and the HUD updates from its answer.
 */
export function BuyMenu() {
  const open = useUi((s) => s.buyOpen);
  const session = useUi((s) => s.session);
  const money = useHud((s) => s.money);
  const free = useHud((s) => s.freeBuy);
  const canBuy = useHud((s) => s.canBuy);
  // Re-render when what you own changes so "owned" and affordability stay current.
  useHud((s) => s.loadout);
  useHud((s) => s.armor);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'KeyB' || e.code === 'Escape') {
        e.preventDefault();
        session?.closeBuyMenu();
      }
      const n = Number(e.key);
      if (n >= 1 && n <= SHOP_ITEMS.length) session?.buy(SHOP_ITEMS[n - 1]!.id);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, session]);

  useEffect(() => {
    if (open && !canBuy) session?.closeBuyMenu();
  }, [open, canBuy, session]);

  if (!open || !session) return null;
  let n = 0;
  return (
    <div className="buy-menu" onContextMenu={(e) => e.preventDefault()}>
      <div className="buy-panel">
        <header>
          <h2>Buy</h2>
          <span className="buy-money">{free ? 'Practice: everything is free' : `¤ ${money ?? 0}`}</span>
        </header>
        <div className="buy-grid">
          {CATEGORIES.map((cat) => (
            <section key={cat.id}>
              <h3>{cat.label}</h3>
              {SHOP_ITEMS.filter((i) => i.category === cat.id).map((item) => {
                const key = ++n;
                const blocked = session.buyBlocker(item.id);
                return (
                  <button key={item.id} className="buy-item" disabled={blocked !== null} title={blocked ?? ''} onClick={() => session.buy(item.id)}>
                    <span className="buy-key">{key}</span>
                    <span className="buy-name">{item.name}</span>
                    <span className="buy-price">{free || item.price === 0 ? 'Free' : `¤${item.price}`}</span>
                    <span className="buy-stats">{blocked ?? statLine(item.weaponId, item.armor)}</span>
                  </button>
                );
              })}
            </section>
          ))}
        </div>
        <footer>
          Click or press the number to buy · <b>B</b> or <b>Esc</b> to close
        </footer>
      </div>
    </div>
  );
}
