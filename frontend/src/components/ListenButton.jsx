import { Square, Volume2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { canSpeak, speak, stopSpeaking } from '../lib/speech.js';

/** Reads `text` aloud. Hidden where the browser has no voice. */
export function ListenButton({ text, label = 'Listen' }) {
  const [speaking, setSpeaking] = useState(false);
  useEffect(() => (speaking ? stopSpeaking : undefined), [speaking]);
  if (!canSpeak) return null;

  function toggle() {
    if (speaking) {
      setSpeaking(false);
    } else {
      setSpeaking(true);
      speak(text, () => setSpeaking(false));
    }
  }
  return (
    <button type="button" className="button button-quiet listen" onClick={toggle}>
      {speaking ? <Square aria-hidden="true" /> : <Volume2 aria-hidden="true" />}
      {speaking ? 'Stop' : label}
    </button>
  );
}
