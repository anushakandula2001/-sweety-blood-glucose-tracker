const WORDS = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30,
  forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};

/** The first number in what was said, as text for the value field, or null. Accepts digits and English words. */
export function parseSpokenNumber(transcript) {
  const text = transcript.toLowerCase().replaceAll('-', ' ').replace(/(\d)\s*point\s*(\d)/, '$1.$2');
  const digits = text.match(/\d+([.,]\d+)?/);
  if (digits) return digits[0].replace(',', '.');

  // Digit by digit: "one two three", "one oh five".
  const spelled = text.match(/\b(one|two|three|four|five|six)((\s+(oh|o|zero|one|two|three|four|five|six|seven|eight|nine)){1,2})\b(?!\s+(point|hundred))/);
  if (spelled) return spelled[0].split(/\s+/).map((word) => WORDS[word] ?? 0).join('');

  let total = null;
  let last = Infinity;
  let decimals = null;
  for (const word of text.split(/[^a-z]+/)) {
    if (decimals !== null && WORDS[word] < 10) {
      decimals += WORDS[word];
    } else if (word === 'point' && total !== null) {
      decimals = '';
    } else if (word === 'hundred') {
      total = (total || 1) * 100;
      last = Infinity;
    } else if (word === 'a' || word === 'and') {
      continue;
    } else if (word in WORDS) {
      const value = WORDS[word];
      // "one twenty" and "two oh five" style: a single digit followed by a ten means hundreds.
      if (total !== null && total < 10 && value >= 10) total = total * 100 + value;
      else if (total === null || value < last) total = (total ?? 0) + value;
      else break;
      last = value < 20 ? 0 : 10; // only a ten can be followed by more
    } else if (total !== null) {
      break;
    }
  }
  if (total === null) return null;
  return decimals ? `${total}.${decimals}` : String(total);
}

export const Recognition = typeof window === 'undefined' ? undefined : (window.SpeechRecognition ?? window.webkitSpeechRecognition);
export const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window;

/** Reads text aloud with the device's own voice. */
export function speak(text, onEnd) {
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text.replaceAll('mg/dL', 'milligrams per decilitre').replaceAll('mmol/L', 'millimoles per litre').replaceAll('–', ' to '));
  utterance.lang = 'en';
  utterance.rate = 0.9;
  utterance.onend = onEnd;
  utterance.onerror = onEnd;
  window.speechSynthesis.speak(utterance);
}
export const stopSpeaking = () => window.speechSynthesis.cancel();
