import { toast } from 'sonner';
import { useAuth } from '../context/auth.js';
import { flushOutbox, outbox } from '../lib/device.js';

export function useLogOut() {
  const { user, logOut } = useAuth();
  return async () => {
    await flushOutbox(user.id);
    const waiting = outbox.list(user.id).length;
    const question = `${waiting === 1 ? '1 reading has' : `${waiting} readings have`} not been saved to your account yet. Log out and delete ${waiting === 1 ? 'it' : 'them'} from this device?`;
    if (waiting > 0 && !window.confirm(question)) return;
    await logOut().catch((error) => toast.error(`You are still logged in. ${error.message}`));
  };
}
