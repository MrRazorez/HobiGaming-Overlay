import { useState, useRef, useEffect } from 'react';
import { useSocket } from './useSocket.js';

const MAX_MEMES = 4;
const MAX_AUDIOS = 4;

const MemeVideo = ({ url, onDone }) => {
  const ref = useRef(null);

  useEffect(() => {
    const v = ref.current;
    return () => {
      if (!v) return;
      v.pause();
      v.removeAttribute('src');
      v.load();
    };
  }, []);

  return (
    <video
      ref={ref}
      className='meme'
      src={url}
      autoPlay
      playsInline
      disablePictureInPicture
      onEnded={onDone}
      onError={onDone}
    />
  );
}

export default function Overlay() {
  const [memes, setMemes] = useState([]);
  const audios = useRef(new Set());
  const seq = useRef(0);

  const removeMeme = (id) => setMemes((list) => list.filter((m) => m.id !== id));

  const playSound = (url) => {
    if (audios.current.size >= MAX_AUDIOS) {
      const oldest = audios.current.values().next().value;
      oldest.pause();
      audios.current.delete(oldest);
    }
    const a = new Audio(url);
    const done = () => audios.current.delete(a);
    audios.current.add(a);
    a.onended = done;
    a.onerror = done;
    a.play().catch((err) => {
      console.warn('Audio gagal diputar:', err);
      done();
    });
  };

  useSocket((msg) => {
    if (msg.type === 'play') {
      const { item } = msg;
      if (item.type === 'sound') {
        playSound(item.url);
      } else {
        const id = ++seq.current;
        setMemes((list) => [...list, { id, url: item.url }].slice(-MAX_MEMES));
      }
    }

    if (msg.type === 'stop') {
      audios.current.forEach((a) => a.pause());
      audios.current.clear();
      setMemes([]);
    }
  });

  return (
    <div className='stage'>
      {memes.map((m) => (
        <MemeVideo key={m.id} url={m.url} onDone={() => removeMeme(m.id)} />
      ))}
    </div>
  );
}