import { useEffect, useReducer, useState } from 'react';
import { apiMessage } from '../services/api';

const pending = { loading: true, data: null, error: null };

export function useResource(load) {
  const [result, setResult] = useState(null);
  const [revision, refresh] = useReducer((current) => current + 1, 0);

  useEffect(() => {
    const abort = new AbortController();
    load(abort.signal).then((data) => {
      if (!abort.signal.aborted) setResult({ load, revision, loading: false, data, error: null });
    }).catch((error) => {
      if (!abort.signal.aborted) {
        setResult({ load, revision, loading: false, data: null, error: apiMessage(error) });
      }
    });
    return () => abort.abort();
  }, [load, revision]);

  const state = result?.load === load && result.revision === revision ? result : pending;
  return { ...state, refresh };
}
