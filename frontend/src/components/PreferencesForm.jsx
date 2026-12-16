import { Plus, X } from 'lucide-react';
import { useAuth } from '../context/auth.js';
import { useForm } from '../hooks/useForm.js';
import { api } from '../lib/api.js';
import { CONTEXTS, fromMgdl, MAX_PER_DAY, toMgdl } from '../lib/glucose.js';
import { Alert } from './Alert.jsx';
import { Choice } from './Choice.jsx';
import { Field } from './Field.jsx';

const UNITS = [
  { value: 'mg/dL', label: 'mg/dL' },
  { value: 'mmol/L', label: 'mmol/L' },
];
const LIMITS = { targetLow: [50, 130], targetHigh: [100, 300] };
const SUGGESTED = [
  { time: '07:00', context: 'fasting' },
  { time: '13:00', context: 'before_meal' },
  { time: '20:00', context: 'after_meal' },
  { time: '22:30', context: 'bedtime' },
];

function validate({ unit, targetLow, targetHigh, plan }, user) {
  const errors = {};
  const low = toMgdl(targetLow, unit, user.targetLow);
  const high = toMgdl(targetHigh, unit, user.targetHigh);
  for (const [name, value] of Object.entries({ targetLow: low, targetHigh: high })) {
    const [min, max] = LIMITS[name];
    if (!(value >= min && value <= max)) errors[name] = `Enter ${fromMgdl(min, unit)} to ${fromMgdl(max, unit)}.`;
  }
  if (!errors.targetLow && !errors.targetHigh && low >= high) errors.targetHigh = 'This must be above the lowest value.';
  if (plan.some((check) => !check.time)) errors.plan = 'Give each check a time.';
  else if (new Set(plan.map((check) => check.time)).size < plan.length) errors.plan = 'Give each check its own time.';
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
      plan: suggestPlan && user.plan.length === 0 ? SUGGESTED : user.plan,
    },
    validate: (values) => validate(values, user),
    async submit({ unit, targetLow, targetHigh, plan }) {
      const { user: saved } = await api.put('/account/preferences', {
        unit,
        targetLow: toMgdl(targetLow, unit, user.targetLow),
        targetHigh: toMgdl(targetHigh, unit, user.targetHigh),
        plan,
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
  const changeCheck = (index, changes) => form.setValue('plan', plan.with(index, { ...plan[index], ...changes }));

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
        <p className="field-hint">When you usually check, up to {MAX_PER_DAY} times a day. Today shows what is still to do.</p>
        <ul className="plan-rows">
          {plan.map((check, index) => (
            <li key={index}>
              <input type="time" aria-label={`Check ${index + 1} time`} value={check.time} onChange={(event) => changeCheck(index, { time: event.target.value })} />
              <select aria-label={`Check ${index + 1} moment`} value={check.context} onChange={(event) => changeCheck(index, { context: event.target.value })}>
                {CONTEXTS.map(({ value, label }) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
              <button type="button" className="icon-button" aria-label={`Remove check ${index + 1}`} onClick={() => form.setValue('plan', plan.toSpliced(index, 1))}>
                <X aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
        {form.errors.plan && (
          <p className="field-error" role="alert">
            {form.errors.plan}
          </p>
        )}
        {plan.length < MAX_PER_DAY && (
          <button
            type="button"
            className="button button-quiet"
            onClick={() => {
              const free = SUGGESTED.find((check) => !plan.some(({ time }) => time === check.time));
              form.setValue('plan', [...plan, free]);
            }}
          >
            <Plus aria-hidden="true" />
            Add a check
          </button>
        )}
      </fieldset>
      <button type="submit" className="button" disabled={form.submitting}>
        {form.submitting ? 'Saving…' : submitLabel}
      </button>
    </form>
  );
}
