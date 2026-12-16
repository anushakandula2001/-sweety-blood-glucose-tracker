import { useAuth } from '../context/auth.js';
import { useForm } from '../hooks/useForm.js';
import { api } from '../lib/api.js';
import { fromMgdl, SLOTS, toMgdl } from '../lib/glucose.js';
import { Alert } from './Alert.jsx';
import { Choice } from './Choice.jsx';
import { Field } from './Field.jsx';
import { SlotLabel } from './SlotLabel.jsx';

const UNITS = [
  { value: 'mg/dL', label: 'mg/dL' },
  { value: 'mmol/L', label: 'mmol/L' },
];
const LIMITS = { targetLow: [50, 130], targetHigh: [100, 300] };
// In the form the plan is { slot: time }, with an empty time for a slot without a planned check.
const SUGGESTED = Object.fromEntries(SLOTS.map((slot) => [slot.value, slot.usual]));
const timesOf = (plan) => Object.fromEntries(SLOTS.map(({ value }) => [value, plan.find((check) => check.slot === value)?.time ?? '']));
const planOf = (times) => SLOTS.filter(({ value }) => times[value]).map(({ value }) => ({ time: times[value], slot: value }));

function validate({ unit, targetLow, targetHigh, plan }, user) {
  const errors = {};
  const low = toMgdl(targetLow, unit, user.targetLow);
  const high = toMgdl(targetHigh, unit, user.targetHigh);
  for (const [name, value] of Object.entries({ targetLow: low, targetHigh: high })) {
    const [min, max] = LIMITS[name];
    if (!(value >= min && value <= max)) errors[name] = `Enter ${fromMgdl(min, unit)} to ${fromMgdl(max, unit)}.`;
  }
  if (!errors.targetLow && !errors.targetHigh && low >= high) errors.targetHigh = 'This must be above the lowest value.';
  const planned = planOf(plan);
  if (new Set(planned.map((check) => check.time)).size < planned.length) errors.plan = 'Give each check its own time.';
  return errors;
}

/** Unit, target range and daily plan: used both when starting out and in Settings. */
export function PreferencesForm({ submitLabel, suggestPlan = false, onSaved }) {
  const { user, setUser } = useAuth();
  const form = useForm({
    initial: {
      unit: user.unit,
      targetLow: fromMgdl(user.targetLow, user.unit),
      targetHigh: fromMgdl(user.targetHigh, user.unit),
      plan: suggestPlan && user.plan.length === 0 ? SUGGESTED : timesOf(user.plan),
    },
    validate: (values) => validate(values, user),
    async submit({ unit, targetLow, targetHigh, plan }) {
      const { user: saved } = await api.put('/account/preferences', {
        unit,
        targetLow: toMgdl(targetLow, unit, user.targetLow),
        targetHigh: toMgdl(targetHigh, unit, user.targetHigh),
        plan: planOf(plan),
      });
      setUser(saved);
      onSaved();
    },
  });
  const { unit, plan } = form.values;

  function changeUnit(next) {
    for (const name of ['targetLow', 'targetHigh']) {
      const value = toMgdl(form.values[name], unit, user[name]);
      if (Number.isFinite(value)) form.setValue(name, fromMgdl(value, next));
    }
    form.setValue('unit', next);
  }

  return (
    <form onSubmit={form.onSubmit} noValidate>
      {form.formError && <Alert>{form.formError}</Alert>}
      <Choice label="Unit" options={UNITS} value={unit} onChange={changeUnit} />
      <fieldset>
        <legend>Target range ({unit})</legend>
        <p className="field-hint">Most adults use 70–180 mg/dL (3.9–10.0 mmol/L). Use your care team’s numbers if they differ.</p>
        <div className="field-row">
          <Field label="Lowest" inputMode="decimal" autoComplete="off" maxLength={5} {...form.field('targetLow')} />
          <Field label="Highest" inputMode="decimal" autoComplete="off" maxLength={5} {...form.field('targetHigh')} />
        </div>
      </fieldset>
      <fieldset>
        <legend>Daily plan</legend>
        <p className="field-hint">When you usually check. Leave a time empty if you do not check then.</p>
        <ul className="plan-rows">
          {SLOTS.map(({ value }) => (
            <li key={value}>
              <label htmlFor={`plan-${value}`}>
                <SlotLabel slot={value} />
              </label>
              <input id={`plan-${value}`} type="time" value={plan[value]} onChange={(event) => form.setValue('plan', { ...plan, [value]: event.target.value })} />
            </li>
          ))}
        </ul>
        {form.errors.plan && (
          <p className="field-error" role="alert">
            {form.errors.plan}
          </p>
        )}
      </fieldset>
      <button type="submit" className="button" disabled={form.submitting}>
        {form.submitting ? 'Saving…' : submitLabel}
      </button>
    </form>
  );
}
