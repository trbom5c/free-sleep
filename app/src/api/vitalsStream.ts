// Live vitals via Server-Sent Events (fetch-based: EventSource cannot
// send the Authorization header). Appends rows as they land in the DB.
import { useEffect, useRef, useState } from 'react';
import type { VitalsRecord } from './vitals.ts';

export function useVitalsStream(side: string, enabled = true): { records: VitalsRecord[]; live: boolean } {
  const [records, setRecords] = useState<VitalsRecord[]>([]);
  const [live, setLive] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setRecords([]);
    let cancelled = false;

    const connect = async () => {
      try {
        const token = localStorage.getItem('free_sleep_auth_token');
        const response = await fetch(`/api/metrics/vitals/stream?side=${encodeURIComponent(side)}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          signal: controller.signal,
        });
        if (!response.ok || !response.body) throw new Error(`stream ${response.status}`);
        setLive(true);
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        for (;;) {
          const { done, value } = await reader.read();
          if (done || cancelled) break;
          buffer += decoder.decode(value, { stream: true });
          const events = buffer.split('\n\n');
          buffer = events.pop() ?? '';
          for (const event of events) {
            const line = event.split('\n').find((l) => l.startsWith('data: '));
            if (!line) continue;
            try {
              const row = JSON.parse(line.slice(6)) as VitalsRecord;
              setRecords((prev) => (prev.length > 1200 ? [...prev.slice(-1200), row] : [...prev, row]));
            } catch { /* partial frame */ }
          }
        }
      } catch {
        setLive(false);
        if (!cancelled && !controller.signal.aborted) {
          setTimeout(connect, 5000); // reconnect with backoff
        }
      }
    };

    connect();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [side, enabled]);

  return { records, live };
}
