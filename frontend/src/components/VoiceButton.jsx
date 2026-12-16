import { Mic } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { parseSpokenNumber, Recognition } from '../lib/speech.js';

const ERRORS = {
  'not-allowed': 'Allow the microphone for this site to speak your reading.',
  'service-not-allowed': 'Voice entry is switched off in this browser.',
  network: 'Voice entry needs an internet connection.',
};

/** Fills in a spoken number. It never saves: the patient still sees and confirms the value. */
export function VoiceButton({ onNumber }) {
  const [listening, setListening] = useState(false);
  const [message, setMessage] = useState('');
  const recognition = useRef(null);
  useEffect(() => () => recognition.current?.abort(), []);
  if (!Recognition) return null;

  function listen() {
    if (listening) {
      recognition.current.stop();
      return;
    }
    const session = new Recognition();
    recognition.current = session;
    session.lang = navigator.language?.startsWith('en') ? navigator.language : 'en';
    session.onresult = (event) => {
      const said = event.results[0][0].transcript;
      const number = parseSpokenNumber(said);
      if (number) onNumber(number);
      setMessage(number ? `Heard ${number}. Check it before saving.` : `Heard “${said}”. Try saying only the number.`);
    };
    session.onerror = ({ error }) => {
      if (error !== 'aborted') setMessage(ERRORS[error] ?? 'Nothing was heard. Please try again.');
    };
    session.onend = () => setListening(false);
    setMessage('Listening. Say the number on your meter.');
    setListening(true);
    session.start();
  }

  return (
    <div className="voice">
      <button type="button" className="button button-secondary voice-button" aria-pressed={listening} onClick={listen}>
        <Mic aria-hidden="true" />
        {listening ? 'Stop' : 'Speak'}
      </button>
      <p className="field-hint voice-message" role="status">
        {message}
        {listening && ' Your browser may send the sound to its maker to turn it into text.'}
      </p>
    </div>
  );
}
