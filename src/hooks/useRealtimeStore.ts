import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  DailyPageMetric,
  PagePlatform,
  SalesPage,
  ServerEvent,
  StaffMember,
  StoreData,
  TelegramAutoMode,
  TelegramAutoScheduleConfig,
} from '../types.ts';

export type EntryInput = Omit<DailyPageMetric, 'id' | 'updatedAt'>;
export type BatchEntryItemInput = Omit<EntryInput, 'date' | 'staffId'>;
export type BatchEntryInput = {
  date: string;
  staffId: string;
  items: BatchEntryItemInput[];
};
export type StaffInput = {
  name: string;
  role: string;
  phone: string;
  status: 'active' | 'off';
};
export type PageInput = {
  name: string;
  platform: PagePlatform;
  staffId: string;
  category: string;
  isActive: boolean;
};

export function useRealtimeStore() {
  const [data, setData] = useState<StoreData>({
    staff: [],
    pages: [],
    entries: [],
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [activeClients, setActiveClients] = useState(1);
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const reconnectAttemptRef = useRef(0);

  const applyServerEvent = useCallback((event: ServerEvent) => {
    setLastSyncAt(new Date().toISOString());
    switch (event.type) {
      case 'sync:init': {
        setData({
          staff: event.payload.staff,
          pages: event.payload.pages,
          entries: event.payload.entries,
          telegramAutoConfig: event.payload.telegramAutoConfig,
        });
        setActiveClients(event.payload.activeClients);
        setLoading(false);
        break;
      }
      case 'presence:count': {
        setActiveClients(event.payload.count);
        break;
      }
      case 'entry:created': {
        setData((prev) => {
          if (prev.entries.some((e) => e.id === event.payload.id)) return prev;
          return { ...prev, entries: [event.payload, ...prev.entries] };
        });
        break;
      }
      case 'entries:batch_created': {
        setData((prev) => {
          const existingIds = new Set(prev.entries.map((e) => e.id));
          const fresh = event.payload.filter((e) => !existingIds.has(e.id));
          if (fresh.length === 0) return prev;
          return { ...prev, entries: [...fresh, ...prev.entries] };
        });
        break;
      }
      case 'entry:updated': {
        setData((prev) => ({
          ...prev,
          entries: prev.entries.map((e) =>
            e.id === event.payload.id ? event.payload : e,
          ),
        }));
        break;
      }
      case 'entry:deleted': {
        setData((prev) => ({
          ...prev,
          entries: prev.entries.filter((e) => e.id !== event.payload.id),
        }));
        break;
      }
      case 'staff:created': {
        setData((prev) => {
          if (prev.staff.some((s) => s.id === event.payload.id)) return prev;
          return { ...prev, staff: [...prev.staff, event.payload] };
        });
        break;
      }
      case 'staff:updated': {
        setData((prev) => ({
          ...prev,
          staff: prev.staff.map((s) =>
            s.id === event.payload.id ? event.payload : s,
          ),
        }));
        break;
      }
      case 'staff:deleted': {
        setData((prev) => ({
          ...prev,
          staff: prev.staff.filter((s) => s.id !== event.payload.id),
        }));
        break;
      }
      case 'page:created': {
        setData((prev) => {
          if (prev.pages.some((p) => p.id === event.payload.id)) return prev;
          return { ...prev, pages: [...prev.pages, event.payload] };
        });
        break;
      }
      case 'page:updated': {
        setData((prev) => ({
          ...prev,
          pages: prev.pages.map((p) =>
            p.id === event.payload.id ? event.payload : p,
          ),
        }));
        break;
      }
      case 'page:deleted': {
        setData((prev) => ({
          ...prev,
          pages: prev.pages.filter((p) => p.id !== event.payload.id),
        }));
        break;
      }
      case 'telegram:config_updated': {
        setData((prev) => ({
          ...prev,
          telegramAutoConfig: event.payload,
        }));
        break;
      }
    }
  }, []);

  const fetchInitialState = useCallback(async () => {
    try {
      const res = await fetch('/api/state');
      if (!res.ok) throw new Error('មិនអាចទាញយកទិន្នន័យបានទេ។');
      const json = (await res.json()) as StoreData & { activeClients?: number };
      setData({
        staff: json.staff ?? [],
        pages: json.pages ?? [],
        entries: json.entries ?? [],
        telegramAutoConfig: json.telegramAutoConfig,
      });
      if (typeof json.activeClients === 'number') {
        setActiveClients(json.activeClients);
      }
      setError(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'មានបញ្ហាក្នុងការភ្ជាប់ទៅម៉ាស៊ីនមេ។',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let unmounted = false;
    void fetchInitialState();

    const connectWebSocket = () => {
      if (unmounted) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws`;
      const socket = new WebSocket(wsUrl);
      wsRef.current = socket;

      socket.onopen = () => {
        if (unmounted) return;
        setWsConnected(true);
        reconnectAttemptRef.current = 0;
      };

      socket.onmessage = (msg) => {
        try {
          const event = JSON.parse(msg.data) as ServerEvent;
          applyServerEvent(event);
        } catch {
          // ignore malformed messages
        }
      };

      socket.onclose = () => {
        if (unmounted) return;
        setWsConnected(false);
        const attempt = reconnectAttemptRef.current;
        reconnectAttemptRef.current = Math.min(attempt + 1, 5);
        const delay = Math.min(1000 * Math.pow(1.6, attempt), 8000);
        reconnectTimerRef.current = window.setTimeout(connectWebSocket, delay);
      };

      socket.onerror = () => {
        socket.close();
      };
    };

    connectWebSocket();

    return () => {
      unmounted = true;
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      if (wsRef.current) {
        wsRef.current.close();
      }
    };
  }, [applyServerEvent, fetchInitialState]);

  const requestJson = async <T,>(url: string, options: RequestInit): Promise<T> => {
    const res = await fetch(url, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers ?? {}),
      },
    });
    const body = await res.json();
    if (!res.ok) {
      throw new Error(body.error || 'ប្រតិបត្តិការមិនជោគជ័យ។');
    }
    return body as T;
  };

  const createEntry = async (input: EntryInput): Promise<DailyPageMetric> => {
    const created = await requestJson<DailyPageMetric>('/api/entries', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    applyServerEvent({ type: 'entry:created', payload: created });
    return created;
  };

  const createEntriesBatch = async (
    input: BatchEntryInput,
  ): Promise<DailyPageMetric[]> => {
    const created = await requestJson<DailyPageMetric[]>('/api/entries/batch', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    applyServerEvent({ type: 'entries:batch_created', payload: created });
    return created;
  };

  const updateEntry = async (
    id: string,
    patch: Partial<EntryInput>,
  ): Promise<DailyPageMetric> => {
    const previous = data.entries.find((e) => e.id === id);
    if (previous) {
      const optimistic: DailyPageMetric = {
        ...previous,
        ...patch,
        updatedAt: new Date().toISOString(),
      };
      setData((prev) => ({
        ...prev,
        entries: prev.entries.map((e) => (e.id === id ? optimistic : e)),
      }));
    }
    try {
      const updated = await requestJson<DailyPageMetric>(`/api/entries/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      applyServerEvent({ type: 'entry:updated', payload: updated });
      return updated;
    } catch (err) {
      if (previous) {
        setData((prev) => ({
          ...prev,
          entries: prev.entries.map((e) => (e.id === id ? previous : e)),
        }));
      }
      throw err;
    }
  };

  const deleteEntry = async (id: string): Promise<void> => {
    await requestJson(`/api/entries/${id}`, { method: 'DELETE' });
    applyServerEvent({ type: 'entry:deleted', payload: { id } });
  };

  const createStaff = async (input: StaffInput): Promise<StaffMember> => {
    const created = await requestJson<StaffMember>('/api/staff', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    applyServerEvent({ type: 'staff:created', payload: created });
    return created;
  };

  const updateStaff = async (
    id: string,
    patch: Partial<StaffInput>,
  ): Promise<StaffMember> => {
    const updated = await requestJson<StaffMember>(`/api/staff/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    applyServerEvent({ type: 'staff:updated', payload: updated });
    return updated;
  };

  const deleteStaff = async (id: string): Promise<void> => {
    await requestJson(`/api/staff/${id}`, { method: 'DELETE' });
    applyServerEvent({ type: 'staff:deleted', payload: { id } });
  };

  const createPage = async (input: PageInput): Promise<SalesPage> => {
    const created = await requestJson<SalesPage>('/api/pages', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    applyServerEvent({ type: 'page:created', payload: created });
    return created;
  };

  const updatePage = async (
    id: string,
    patch: Partial<PageInput>,
  ): Promise<SalesPage> => {
    const updated = await requestJson<SalesPage>(`/api/pages/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    applyServerEvent({ type: 'page:updated', payload: updated });
    return updated;
  };

  const deletePage = async (id: string): Promise<void> => {
    await requestJson(`/api/pages/${id}`, { method: 'DELETE' });
    applyServerEvent({ type: 'page:deleted', payload: { id } });
  };

  const updateTelegramAutoConfig = async (
    patch: Partial<TelegramAutoScheduleConfig>,
  ): Promise<TelegramAutoScheduleConfig> => {
    const res = await requestJson<{ ok: boolean; config: TelegramAutoScheduleConfig }>(
      '/api/telegram/auto-config',
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      },
    );
    applyServerEvent({ type: 'telegram:config_updated', payload: res.config });
    return res.config;
  };

  const triggerTelegramAutoSend = async (options?: {
    date?: string;
    mode?: TelegramAutoMode;
    scale?: 2 | 3;
  }): Promise<{
    ok: boolean;
    sentCount: number;
    date: string;
    summary: string;
    config: TelegramAutoScheduleConfig;
  }> => {
    const res = await fetch('/api/telegram/auto-send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(options ?? {}),
    });
    const body = (await res.json()) as {
      ok: boolean;
      sentCount: number;
      date: string;
      summary: string;
      error?: string;
      config: TelegramAutoScheduleConfig;
    };
    if (body.config) {
      applyServerEvent({ type: 'telegram:config_updated', payload: body.config });
    }
    if (!res.ok) {
      throw new Error(body.error || body.summary || 'ការផ្ញើស្វ័យប្រវត្តិបរាជ័យ។');
    }
    return body;
  };

  return {
    data,
    loading,
    error,
    wsConnected,
    activeClients,
    lastSyncAt,
    refresh: fetchInitialState,
    createEntry,
    createEntriesBatch,
    updateEntry,
    deleteEntry,
    createStaff,
    updateStaff,
    deleteStaff,
    createPage,
    updatePage,
    deletePage,
    updateTelegramAutoConfig,
    triggerTelegramAutoSend,
  };
}
