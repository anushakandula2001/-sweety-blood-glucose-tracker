export function checkEmail(email) {
  if (!email.trim()) return 'Enter your email address.';
  return /^\S+@\S+\.\S+$/.test(email.trim()) ? undefined : 'Enter a valid email address.';
}
export const checkRequired = (value, message) => (value.trim() ? undefined : message);
export function checkNewPassword(password) {
  if (password.length < 10) return 'Use at least 10 characters.';
  // The limit of bcrypt, in bytes: an accented letter or an emoji takes more than one.
  return new TextEncoder().encode(password.normalize('NFKC')).length > 72 ? 'Use 72 characters or fewer.' : undefined;
}
