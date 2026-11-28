import { useCallback, useEffect, useRef, useState } from 'react';
import { API_BASE_URL, apiFetch } from './api';

export type LocationPhoto = { walkthrough_id: number; photo: string; photo_url: string; thumbnail_url: string; item_count: number };
export type LocationItem = {
  id: number; walkthrough_id: number; walkthrough_completed_at: string;
  description: string | null; vendor: string | null; manufacturer: string | null;
  manufacturer_part_number: string | null; vendor_part_number: string | null; part_number: string | null;
  size_specification: string | null;
};

export function useLocationPage<T>(customerId: number, location: string, section: 'photos' | 'items', active: boolean) {
  const [rows, setRows] = useState<T[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [itemCount, setItemCount] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const cursor = useRef<number | null>(0);
  const pending = useRef<Promise<T[]> | null>(null);
  const controller = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  const started = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      controller.current?.abort();
      controller.current = null;
      pending.current = null;
      if (cursor.current === 0) started.current = false;
    };
  }, []);

  const load = useCallback((): Promise<T[]> => {
    if (pending.current) return pending.current;
    const offset = cursor.current;
    if (offset === null || !mounted.current) return Promise.resolve([]);
    started.current = true;
    setLoading(true);
    setError('');
    const limit = section === 'photos' ? 16 : 40;
    const query = new URLSearchParams({ name: location, section, offset: String(offset), limit: String(limit) });
    const abort = new AbortController();
    controller.current = abort;
    const timeout = setTimeout(() => abort.abort(), 30000);
    const request = (async (): Promise<T[]> => {
      try {
        const response = await apiFetch(API_BASE_URL + '/api/customers/' + customerId + '/locations/page?' + query, { signal: abort.signal });
        const data = await response.json();
        if (!response.ok || !data.success || !Array.isArray(data.rows)) throw new Error(data.error || 'Location unavailable.');
        if (controller.current !== abort) return [];
        const next = offset + data.rows.length;
        cursor.current = data.rows.length > 0 && next < data.total ? next : null;
        setRows(previous => previous.concat(data.rows));
        setTotal(data.total);
        setItemCount(data.item_count);
        return data.rows;
      } catch (reason) {
        if (controller.current === abort) {
          setError(abort.signal.aborted ? 'The connection timed out.' :
            reason instanceof Error ? reason.message : 'Unable to load this location.');
        }
        return [];
      } finally {
        clearTimeout(timeout);
        if (controller.current === abort) {
          controller.current = null;
          pending.current = null;
          setLoading(false);
        }
      }
    })();
    pending.current = request;
    return request;
  }, [customerId, location, section]);

  useEffect(() => {
    if (active && !started.current) void load();
  }, [active, load]);

  return { rows, total, itemCount, error, loading, load, hasMore: cursor.current !== null };
}
