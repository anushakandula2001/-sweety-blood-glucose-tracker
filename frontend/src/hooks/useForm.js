import { useState } from 'react';

const withoutEmpty = (errors) => Object.fromEntries(Object.entries(errors).filter(([, message]) => message));

/**
 * State for one form. `validate` returns { field: message }; `submit` may throw an ApiError,
 * whose field messages appear beside their fields and whose other messages appear on top.
 */
export function useForm({ initial, validate, submit }) {
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(event) {
    event.preventDefault();
    if (submitting) return;
    const form = event.currentTarget;
    const showErrors = (found) => {
      setErrors(found);
      const first = [...form.elements].find((element) => found[element.name]);
      first?.focus();
      return Boolean(first);
    };

    setFormError(null);
    const found = withoutEmpty(validate(values));
    showErrors(found);
    if (Object.keys(found).length > 0) return;
    setSubmitting(true);
    try {
      await submit(values, () => setValues(initial));
    } catch (error) {
      if (!showErrors(error.fields ?? {})) setFormError(error.message);
    } finally {
      setSubmitting(false);
    }
  }

  function setValue(name, value) {
    setValues((current) => ({ ...current, [name]: value }));
    setErrors((current) => ({ ...current, [name]: undefined }));
  }

  /** Props for the <Field> called `name`. */
  const field = (name) => ({
    name,
    value: values[name],
    error: errors[name],
    onChange: (event) => setValue(name, event.target.value),
  });

  return { values, errors, setValue, field, formError, submitting, onSubmit };
}
