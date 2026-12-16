/** An error that is safe to show to the client. */
export class AppError extends Error {
  constructor(status, code, message, fields) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

export const unauthenticated = () => new AppError(401, 'UNAUTHENTICATED', 'Please log in to continue.');
export const forbidden = (message) => new AppError(403, 'FORBIDDEN', message);
export const notFound = (message = 'Not found.') => new AppError(404, 'NOT_FOUND', message);
export const invalid = (fields) =>
  new AppError(400, 'VALIDATION_ERROR', 'Please correct the highlighted fields.', fields);
