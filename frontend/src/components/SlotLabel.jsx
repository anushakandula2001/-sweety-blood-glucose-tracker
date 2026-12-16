import { Coffee, Moon, Salad, Sunrise } from 'lucide-react';
import { slotLabel } from '../lib/glucose.js';

const ICONS = { morning: Sunrise, after_breakfast: Coffee, after_lunch: Salad, after_dinner: Moon };

export function SlotIcon({ slot }) {
  const Icon = ICONS[slot];
  return Icon && <Icon aria-hidden="true" />;
}

export function SlotLabel({ slot }) {
  return (
    <span className="slot-label">
      <SlotIcon slot={slot} />
      {slotLabel(slot)}
    </span>
  );
}
