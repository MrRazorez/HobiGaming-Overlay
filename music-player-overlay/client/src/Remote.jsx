import { useEffect, useMemo, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { fmt } from './util.js';

const Row = ({ t, active, past, onPlay, onMore, moreIcon = '⋯' }) => {
    return (
        <li className={`${active ? 'active' : ''} ${past ? 'past' : ''}`}>
            <div className="row-main" onClick={onPlay}>
                <div className="row-title">{t.title}</div>
                {t.artist && <div className="row-artist">{t.artist}</div>}
            </div>
            {onMore && <button className="row-btn" onClick={onMore}>{moreIcon}</button>}
        </li>
    );
}

const SeekBar = ({ time, duration, disabled, onSeek }) => {
    const inputRef = useRef(null);
    const seekRef = useRef(onSeek);
    const timer = useRef(null);
    const [draft, setDraft] = useState(null);

    seekRef.current = onSeek;

    const hold = (ms) => {
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setDraft(null), ms);
    };

    useEffect(() => {
        const el = inputRef.current;
        const commit = () => {
            const v = Number(el.value);
            seekRef.current(v);
            setDraft({ v, settling: true });
            hold(2000);
        };
        el.addEventListener('change', commit);
        return () => {
            el.removeEventListener('change', commit);
            clearTimeout(timer.current);
        };
    }, []);

    useEffect(() => {
        if (draft?.settling && Math.abs(time - draft.v) < 2) {
            clearTimeout(timer.current);
            setDraft(null);
        }
    }, [time, draft]);

    const shown = draft ? draft.v : time;

    return (
        <>
            <input
                ref={inputRef}
                type="range" min="0" max={duration || 1} step="1" value={shown}
                disabled={disabled}
                onChange={(e) => {
                    setDraft({ v: Number(e.target.value), settling: false });
                    hold(10000);
                }}
            />
            <div className="rc-times"><span>{fmt(shown)}</span><span>{fmt(duration)}</span></div>
        </>
    );
}

export default function Remote() {
    const [tracks, setTracks] = useState([]);
    const [playlists, setPlaylists] = useState([]);
    const [st, setSt] = useState(null);
    const [queue, setQueue] = useState({ files: [], pos: -1 });
    const [tab, setTab] = useState('songs');
    const [openPl, setOpenPl] = useState(null);
    const [sheet, setSheet] = useState(null);
    const [q, setQ] = useState('');
    const sock = useRef(null);
    const bodyRef = useRef(null);

    const loadTracks = () =>
        fetch('/api/tracks').then((r) => r.json()).then(setTracks);

    useEffect(() => {
        loadTracks();
        const s = io({ query: { role: 'remote' } });
        sock.current = s;
        s.on('state', setSt);
        s.on('queue', setQueue);
        s.on('playlists', setPlaylists);
        s.on('tracks-changed', loadTracks);
        return () => s.close();
    }, []);

    useEffect(() => {
        bodyRef.current?.scrollTo(0, 0);
    }, [tab, openPl]);

    const send = (ev, data) => sock.current?.emit(ev, data);
    const act = (fn) => { fn(); setSheet(null); };

    const dur = st?.duration || 0;
    const activeFile = st?.track?.file;
    const pl = playlists.find((p) => p.id === openPl);
    const ctxName = playlists.find((p) => p.id === st?.activePlaylist)?.name;
    const filtered = tracks.filter((t) =>
        `${t.artist} ${t.title}`.toLowerCase().includes(q.toLowerCase())
    );

    const byFile = useMemo(() => new Map(tracks.map((t) => [t.file, t])), [tracks]);
    const qItems = useMemo(
        () => queue.files
            .map((file, i) => ({ file, i, t: byFile.get(file) }))
            .filter((x) => x.t),
        [queue, byFile]
    );
    const qCurrent = qItems.find((x) => x.i === queue.pos);
    const qUpcoming = qItems.filter((x) => x.i > queue.pos);
    const qPast = qItems.filter((x) => x.i < queue.pos);

    const tabs = [
        ['songs', 'Lagu'],
        ['playlists', 'Playlist'],
        ['queue', `Antrean${qUpcoming.length ? ` (${qUpcoming.length})` : ''}`],
    ];

    return (
        <div className="rc">
            <div className="rc-top">
                <div className="rc-now">
                    <div className="rc-label">
                        Sedang diputar{st?.track && ctxName ? ` • ${ctxName}` : ''}
                    </div>
                    <div className="rc-title">{st?.track?.title || '— Tidak ada lagu —'}</div>
                    {st?.track?.artist && <div className="rc-artist">{st.track.artist}</div>}

                    <SeekBar
                        time={st?.currentTime ?? 0}
                        duration={dur}
                        disabled={!st?.track}
                        onSeek={(t) => send('seek', t)}
                    />

                    <div className="rc-ctrl">
                        <button className={st?.shuffle ? 'on' : ''} onClick={() => send('shuffle')}>🔀</button>
                        <button onClick={() => send('prev')}>⏮</button>
                        <button className="big" onClick={() => send('toggle')}>{st?.playing ? '⏸' : '▶️'}</button>
                        <button onClick={() => send('next')}>⏭</button>
                        <button className={st?.loop !== 'off' ? 'on' : ''} onClick={() => send('loop')}>
                        {st?.loop === 'one' ? '🔂' : '🔁'}
                        </button>
                    </div>

                    <div className="rc-vol">
                        <button onClick={() => send('stop')}>⏹</button>
                        🔊
                        <input type="range" min="0" max="1" step="0.01" value={st?.volume ?? 1}
                                onChange={(e) => send('volume', Number(e.target.value))} />
                    </div>
                </div>

                <nav className="rc-tabs">
                    {tabs.map(([k, label]) => (
                        <button key={k} className={tab === k ? 'on' : ''}
                                onClick={() => { setTab(k); setOpenPl(null); }}>
                        {label}
                        </button>
                    ))}
                </nav>
            </div>

            <div className="rc-body" ref={bodyRef}>
                {tab === 'songs' && (
                    <>
                        <input className="rc-search" placeholder="Cari artis atau judul…"
                                value={q} onChange={(e) => setQ(e.target.value)} />
                        <ul className="rc-list">
                        {filtered.map((t) => (
                            <Row key={t.file} t={t} active={t.file === activeFile}
                                onPlay={() => send('play-track', { file: t.file, playlistId: null })}
                                onMore={() => setSheet({ track: t, plId: null })} />
                        ))}
                        {!filtered.length && (
                            <li className="empty">Tidak ada file .mp4 yang cocok di folder lagu</li>
                        )}
                        </ul>
                    </>
                )}

                {tab === 'playlists' && !pl && (
                    <>
                        <button className="rc-btn wide" onClick={() => {
                        const n = window.prompt('Nama playlist:');
                        if (n?.trim()) send('pl-create', n);
                        }}>＋ Playlist baru</button>
                        <ul className="rc-list">
                        {playlists.map((p) => (
                            <li key={p.id} className="clickable" onClick={() => setOpenPl(p.id)}>
                            <div className="row-main">
                                <div className="row-title">{p.name}</div>
                                <div className="row-artist">{p.tracks.length} lagu</div>
                            </div>
                            <span className="chev">›</span>
                            </li>
                        ))}
                        {!playlists.length && <li className="empty">Belum ada playlist</li>}
                        </ul>
                    </>
                )}

                {tab === 'playlists' && pl && (
                    <>
                        <div className="pl-head">
                        <button className="rc-btn" onClick={() => setOpenPl(null)}>‹ Kembali</button>
                        <h2>{pl.name}</h2>
                        </div>
                        <div className="pl-actions">
                        <button className="rc-btn primary" onClick={() => send('pl-play', pl.id)}>
                            ▶ Putar playlist
                        </button>
                        <button className="rc-btn" onClick={() => {
                            const n = window.prompt('Ganti nama playlist:', pl.name);
                            if (n?.trim()) send('pl-rename', { id: pl.id, name: n });
                        }}>✏️</button>
                        <button className="rc-btn" onClick={() => {
                            if (window.confirm(`Hapus playlist "${pl.name}"?`)) {
                            send('pl-delete', pl.id);
                            setOpenPl(null);
                            }
                        }}>🗑</button>
                        </div>
                        <ul className="rc-list">
                        {pl.tracks.map((t) => (
                            <Row key={t.file} t={t} active={t.file === activeFile}
                                onPlay={() => send('play-track', { file: t.file, playlistId: pl.id })}
                                onMore={() => setSheet({ track: t, plId: pl.id })} />
                        ))}
                        {!pl.tracks.length && (
                            <li className="empty">Playlist kosong. Tambahkan lewat menu ⋯ di tab Lagu.</li>
                        )}
                        </ul>
                    </>
                )}

                {tab === 'queue' && (
                    <>
                        <div className="rc-qhead">
                            <span>
                                {st?.shuffle ? '🔀 Acak, tanpa pengulangan' : '➡️ Berurutan'}
                                {ctxName ? ` • ${ctxName}` : ''}
                            </span>
                            {qCurrent && st?.track && (
                                <button className="rc-btn" onClick={() => send('queue-rebuild')}>
                                    {st?.shuffle ? 'Acak ulang' : 'Susun ulang'}
                                </button>
                            )}
                        </div>

                        {!qCurrent && (
                            <ul className="rc-list">
                                <li className="empty">
                                    Antrean kosong. Pilih lagu di tab Lagu atau Playlist, antrean dibuat otomatis.
                                </li>
                            </ul>
                        )}

                        {qCurrent && (
                            <>
                                <h4 className="rc-sec">
                                    {st?.track ? 'Sedang diputar' : 'Antrean tersimpan • tekan ▶ untuk melanjutkan'}
                                </h4>
                                <ul className="rc-list">
                                    <Row t={qCurrent.t} active={!!st?.track}
                                        onPlay={st?.track ? undefined : () => send('queue-jump', qCurrent.file)} />
                                </ul>

                                <h4 className="rc-sec">Berikutnya • {qUpcoming.length} lagu</h4>
                                <ul className="rc-list">
                                    {qUpcoming.map((x) => (
                                        <Row key={x.file} t={x.t}
                                            onPlay={() => send('queue-jump', x.file)}
                                            onMore={() => send('queue-remove', x.file)} moreIcon="✕" />
                                    ))}
                                    {!qUpcoming.length && (
                                        <li className="empty">
                                            Ini lagu terakhir. {st?.loop === 'all'
                                                ? 'Putaran baru dimulai otomatis.'
                                                : 'Aktifkan 🔁 untuk mengulang.'}
                                        </li>
                                    )}
                                </ul>

                                {qPast.length > 0 && (
                                    <>
                                        <h4 className="rc-sec">Sudah diputar • {qPast.length} lagu</h4>
                                        <ul className="rc-list">
                                            {qPast.map((x) => (
                                                <Row key={x.file} t={x.t} past
                                                    onPlay={() => send('queue-jump', x.file)} />
                                            ))}
                                        </ul>
                                    </>
                                )}
                            </>
                        )}
                    </>
                )}
            </div>

            {sheet && (
                <div className="sheet-bg" onClick={() => setSheet(null)}>
                    <div className="sheet" onClick={(e) => e.stopPropagation()}>
                        <div className="sheet-title">
                            {sheet.track.title}{sheet.track.artist && ` — ${sheet.track.artist}`}
                        </div>
                        <button onClick={() => act(() =>
                            send('play-track', { file: sheet.track.file, playlistId: sheet.plId }))}>
                            ▶ Putar sekarang
                        </button>
                        <button onClick={() => act(() => send('queue-next', sheet.track.file))}>
                            ⏭ Putar berikutnya
                        </button>
                        {sheet.plId && (
                            <button onClick={() => act(() =>
                            send('pl-remove', { id: sheet.plId, file: sheet.track.file }))}>
                            🗑 Hapus dari playlist ini
                            </button>
                        )}
                        <h4>Tambah ke playlist</h4>
                        {playlists.map((p) => (
                            <button key={p.id} onClick={() => act(() =>
                            send('pl-add', { id: p.id, file: sheet.track.file }))}>
                            📁 {p.name}
                            </button>
                        ))}
                        {!playlists.length && <div className="sheet-empty">Belum ada playlist</div>}
                    </div>
                </div>
            )}
        </div>
    );
}