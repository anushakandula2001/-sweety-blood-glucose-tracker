import { useId } from 'react';

/** One choice out of a few, shown as buttons. Underneath they are ordinary radio buttons. */
export function Choice({ label, options, value, onChange, className = '' }) {
  const name = useId();
  return (
    <fieldset className={`choice ${className}`}>
      <legend>{label}</legend>
      <div className="choice-options">
        {options.map((option) => (
          <label key={option.value}>
            <input type="radio" name={name} value={option.value} checked={value === option.value} onChange={() => onChange(option.value)} />
            <span>
              {option.icon}
              {option.label}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
