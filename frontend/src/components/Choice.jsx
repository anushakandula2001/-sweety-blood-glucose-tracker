import { useId } from 'react';

/** One choice out of a few, shown as buttons. Underneath they are ordinary radio buttons. An option may have a short `note`. */
export function Choice({ label, name, options, value, error, onChange, className = '' }) {
  const id = useId();
  return (
    <fieldset className={`choice ${className}`} aria-describedby={error ? `${id}-error` : undefined}>
      <legend>{label}</legend>
      <div className="choice-options">
        {options.map((option) => (
          <label key={option.value}>
            <input type="radio" name={name ?? id} value={option.value} checked={value === option.value} onChange={() => onChange(option.value)} />
            <span>
              {option.icon}
              {option.label}
              {option.note && <small>{option.note}</small>}
            </span>
          </label>
        ))}
      </div>
      {error && (
        <p className="field-error" id={`${id}-error`} role="alert">
          {error}
        </p>
      )}
    </fieldset>
  );
}
