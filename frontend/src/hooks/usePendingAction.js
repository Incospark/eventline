import { useRef, useState } from 'react';

export function usePendingAction() {
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);

  const run = async (work) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    try {
      return await work();
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  };

  return { pending, run };
}
