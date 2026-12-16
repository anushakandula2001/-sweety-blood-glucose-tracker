import { Angry, BedDouble, Candy, CookingPot, Footprints, Thermometer } from 'lucide-react';
import { TAGS } from '../lib/words.js';

const ICONS = { active: Footprints, large_meal: CookingPot, sweet_food: Candy, poor_sleep: BedDouble, stress: Angry, unwell: Thermometer };

/** What was going on around a reading. Any number may be chosen. */
export function TagPicker({ value, onChange }) {
  return (
    <fieldset className="choice choice-grid">
      <legend>
        Anything unusual? <span className="muted">(optional)</span>
      </legend>
      <div className="choice-options">
        {TAGS.map((tag) => {
          const Icon = ICONS[tag.value];
          return (
          <label key={tag.value}>
            <input
              type="checkbox"
              checked={value.includes(tag.value)}
              onChange={(event) => onChange(event.target.checked ? [...value, tag.value] : value.filter((item) => item !== tag.value))}
            />
            <span>
              <Icon aria-hidden="true" />
              {tag.label}
            </span>
          </label>
          );
        })}
      </div>
    </fieldset>
  );
}
