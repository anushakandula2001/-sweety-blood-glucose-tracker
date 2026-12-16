import { CircleDashed, Moon, Salad, Sunrise, Utensils } from 'lucide-react';
import { contextLabel } from '../lib/glucose.js';

const ICONS = { fasting: Sunrise, before_meal: Utensils, after_meal: Salad, bedtime: Moon, other: CircleDashed };

export function ContextIcon({ context }) {
  const Icon = ICONS[context] ?? CircleDashed;
  return <Icon aria-hidden="true" />;
}

export function ContextLabel({ context }) {
  return (
    <span className="context-label">
      <ContextIcon context={context} />
      {contextLabel(context)}
    </span>
  );
}
