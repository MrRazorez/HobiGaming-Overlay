import { useEffect, useRef } from 'react';

const MIN_DELAY = 1000;
const MAX_DELAY = 10000;

export const useSocket = (onMessage, onOpen) => {
  const wsRef = useRef(null);
  const handlerRef = useRef(onMessage);
  const openRef = useRef(onOpen);
  handlerRef.current = onMessage;
  openRef.current = onOpen;

  useEffect(() => {
    let closed = false;
    let timer = null;
    let delay = MIN_DELAY;

    const detach = (ws) => {
      if (!ws) return;
      ws.onopen = ws.onmessage = ws.onclose = ws.onerror = null;
      if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
        ws.close();
      }
    };

    const connect = () => {
      clearTimeout(timer);
      detach(wsRef.current);

      const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
      const ws = new WebSocket(`${proto}://${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        delay = MIN_DELAY;
        openRef.current?.();
      };
      ws.onmessage = (e) => {
        try {
          handlerRef.current?.(JSON.parse(e.data));
        } catch (err) {
          console.warn('Pesan WebSocket tidak valid:', err);
        }
      };
      ws.onclose = () => {
        if (closed) return;
        timer = setTimeout(connect, delay);
        delay = Math.min(delay * 2, MAX_DELAY);
      };
    };

    const revive = () => {
      if (closed) return;
      const ws = wsRef.current;
      if (!ws || ws.readyState === WebSocket.CLOSED || ws.readyState === WebSocket.CLOSING) {
        delay = MIN_DELAY;
        connect();
      }
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') revive();
    };

    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', revive);

    connect();
    return () => {
      closed = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', revive);
      detach(wsRef.current);
    };
  }, []);

  return wsRef;
};