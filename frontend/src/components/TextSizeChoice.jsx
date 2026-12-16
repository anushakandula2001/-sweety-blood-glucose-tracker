import { useTextSize } from '../hooks/useDeviceSetting.js';
import { Choice } from './Choice.jsx';

const SIZES = [
  { value: 'standard', label: <span className="size-standard">Standard</span> },
  { value: 'large', label: <span className="size-large">Large</span> },
  { value: 'largest', label: <span className="size-largest">Largest</span> },
];

export function TextSizeChoice() {
  const [size, setSize] = useTextSize();
  return <Choice label="Text size" options={SIZES} value={size} onChange={setSize} />;
}
