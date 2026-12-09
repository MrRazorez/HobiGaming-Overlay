import { memo, useEffect, useState, useCallback, useRef } from 'react';
import { useSocket } from './useSocket.js';

const Tile = memo(({ item, active, onPress }) => {
  return (
    <button
      className={`tile ${item.type} ${active ? 'on' : ''}`}
      onClick={() => onPress(item)}
    >
      <span className='icon'>{item.type === 'meme' ? '🎬' : '🔊'}</span>
      <span className='label'>{item.label}</span>
    </button>
  );
});

export default function Remote() {
  const [items, setItems] = useState([]);
  const [error, setError] = useState('');
  const [active, setActive] = useState(null);
  const lastList = useRef('');
  const activeTimer = useRef(null);

  const load = useCallback(async (force = false) => {
    try {
      const res = await fetch(force ? '/api/items?refresh=1' : '/api/items');
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const text = await res.text();
      if (text !== lastList.current) {
        lastList.current = text;
        setItems(JSON.parse(text));
      }
      setError('');
    } catch {
      setError('Gagal memuat daftar file.');
    }
  }, []);

  useEffect(() => {
    load();
    return () => clearTimeout(activeTimer.current);
  }, [load]);

  const ws = useSocket(
    (msg) => {
      if (msg.type === 'items-changed') load();
    },
    () => load()
  );

  const send = useCallback(
    (obj) => {
      const sock = ws.current;
      if (sock && sock.readyState === WebSocket.OPEN) {
        sock.send(JSON.stringify(obj));
      }
    },
    [ws]
  );

  const press = useCallback(
    (item) => {
      send({ type: 'play', file: item.file });
      setActive(item.file);
      if (navigator.vibrate) navigator.vibrate(30);
      clearTimeout(activeTimer.current);
      activeTimer.current = setTimeout(() => setActive(null), 200);
    },
    [send]
  );

  return (
    <div className='remote'>
      <header>
        <h1>Remote</h1>
        <div>
          <button className='ctl' onClick={() => load(true)}>Refresh</button>
          <button className='ctl stop' onClick={() => send({ type: 'stop' })}>Stop</button>
        </div>
      </header>

      {error && <p className='err'>{error}</p>}
      {!error && items.length === 0 && <p>Folder masih kosong. Tambahkan file .wav atau .webm.</p>}

      <div className='grid'>
        {items.map((it) => (
          <Tile key={it.file} item={it} active={active === it.file} onPress={press} />
        ))}
      </div>
    </div>
  );
}