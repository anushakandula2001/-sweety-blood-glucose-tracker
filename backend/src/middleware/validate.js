import { invalid } from '../lib/errors.js';

/** Parses `input`, returning clean data or throwing a 400 with one message per field. */
export function parse(schema, input) {
  const result = schema.safeParse(input ?? {});
  if (result.success) return result.data;
  const fields = {};
  for (const issue of result.error.issues) {
    if (issue.code === 'unrecognized_keys') {
      for (const key of issue.keys) fields[key] ??= 'This field is not allowed.';
    } else {
      fields[issue.path.join('.') || 'body'] ??= issue.message;
    }
  }
  throw invalid(fields);
}
