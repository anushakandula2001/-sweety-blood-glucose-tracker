export function checkEmail(email) {
  if (!email.trim()) return 'Enter your email address.';
  return /^\S+@\S+\.\S+$/.test(email.trim()) ? undefined : 'Enter a valid email address.';
}
export const checkRequired = (value, message) => (value.trim() ? undefined : message);
export function checkNewPassword(password) {
  if (password.length < 10) return 'Use at least 10 characters.';
  return password.length > 128 ? 'Use 128 characters or fewer.' : undefined;
}
