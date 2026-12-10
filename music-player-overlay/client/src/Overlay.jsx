import { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { fmt } from './util.js';

const FADE_MS = 500;

const params = new URLSearchParams(location.search);
const POS = params.get('pos')?.toLowerCase() === 'right' ? 'right' : 'left';

const EMPTY = { track: null, cur: 0, dur: 0 };

export default function Overlay() {
    const vidRefs = useRef([null, null]);
    const [decks, setDecks] = useState([EMPTY, EMPTY]);
    const [front, setFront] = useState(null);
    const [visible, setVisible] = useState(false);
    const [crossing, setCrossing] = useState(false);

    useEffect(() => {
        const vids = vidRefs.current;
        const socket = io({ query: { role: 'overlay' } });

        let active = null;
        let shown = null;
        let xfade = null;
        let fading = false;
        let baseVolume = 1;
        const files = [null, null];
        const pending = [
            { startAt: 0, autoplay: true, defer: false },
            { startAt: 0, autoplay: true, defer: false },
        ];
        let hideTimer = null;
        let fadeTimer = null;
        let guardTimer = null;
        let rampTimer = null;

        const patch = (i, p) =>
            setDecks((d) => d.map((x, k) => (k === i ? { ...x, ...p } : x)));

        const tryPlay = (i) =>
            vids[i].play().catch((e) => console.warn('play() ditolak:', e.name));

        const clearDeck = (i) => {
            vids[i].pause();
            vids[i].removeAttribute('src');
            vids[i].load();
            files[i] = null;
            patch(i, EMPTY);
        };

        const stopTimers = () => {
            clearInterval(rampTimer);
            clearTimeout(fadeTimer);
            clearTimeout(guardTimer);
            xfade = null;
            fading = false;
        };

        const beginDissolve = () => {
            if (!xfade) return;
            const { out, inn, track } = xfade;
            xfade = null;
            clearTimeout(guardTimer);

            const audioFade = !vids[out].paused && !vids[out].ended;
            const fromVol = vids[out].volume;

            fading = true;
            vids[inn].volume = audioFade ? 0 : baseVolume;
            patch(inn, { track });
            if (pending[inn].autoplay) tryPlay(inn);

            shown = inn;
            setFront(inn);
            setCrossing(true);

            if (audioFade) {
                const t0 = performance.now();
                rampTimer = setInterval(() => {
                    const t = Math.min(1, (performance.now() - t0) / FADE_MS);
                    vids[inn].volume = baseVolume * Math.sin((t * Math.PI) / 2);
                    vids[out].volume = fromVol * Math.cos((t * Math.PI) / 2);
                }, 30);
            }

            fadeTimer = setTimeout(() => {
                clearInterval(rampTimer);
                fading = false;
                vids[inn].volume = baseVolume;
                clearDeck(out);
                setCrossing(false);
            }, FADE_MS + 30);
        };

        socket.on('load', (d) => {
            clearTimeout(hideTimer);
            baseVolume = d.volume;
            const file = d.track.file;

            if (active !== null && files[active] === file) {
                vids[active].currentTime = d.startAt || 0;
                if (!fading) vids[active].volume = baseVolume;
                if (d.autoplay) tryPlay(active);
                return;
            }

            stopTimers();

            const out = shown;
            const inn = out === null ? 0 : 1 - out;

            [0, 1].forEach((i) => { if (i !== out && files[i]) clearDeck(i); });

            files[inn] = file;
            pending[inn] = { startAt: d.startAt || 0, autoplay: d.autoplay, defer: out !== null };
            vids[inn].volume = out === null ? baseVolume : 0;
            vids[inn].src = `/media/${encodeURIComponent(file)}`;
            vids[inn].load();

            active = inn;
            setVisible(true);

            if (out === null) {
                shown = inn;
                patch(inn, { track: d.track, cur: 0, dur: 0 });
                setFront(inn);
                return;
            }

            xfade = { out, inn, track: d.track };
            guardTimer = setTimeout(beginDissolve, 1500);
        });

        socket.on('play', () => { if (active !== null) tryPlay(active); });
        socket.on('pause', () => vids.forEach((v) => v.pause()));
        socket.on('seek', (t) => { if (active !== null) vids[active].currentTime = t; });
        socket.on('volume', (x) => {
            baseVolume = x;
            if (!fading && active !== null) vids[active].volume = x;
        });
        socket.on('stop', () => {
            stopTimers();
            vids.forEach((v) => v.pause());
            active = null;
            setVisible(false);
            hideTimer = setTimeout(() => {
                clearDeck(0);
                clearDeck(1);
                shown = null;
                setFront(null);
                setCrossing(false);
            }, FADE_MS + 50);
        });

        vids.forEach((v, i) => {
            v.onloadedmetadata = () => {
                const p = pending[i];
                if (p.startAt) v.currentTime = p.startAt;
                if (p.autoplay && !p.defer) tryPlay(i);
            };
            v.onloadeddata = () => {
                if (xfade && xfade.inn === i) beginDissolve();
            };

            const report = () => {
                const dur = v.duration || 0;
                patch(i, { cur: v.currentTime, dur });
                if (i !== active || !files[i]) return;
                socket.emit('progress', {
                    file: files[i],
                    currentTime: v.currentTime,
                    duration: dur,
                    playing: !v.paused && !v.ended,
                });
            };
            v.ontimeupdate = report;
            v.onplay = report;
            v.onpause = report;
            v.onended = () => { if (i === active) socket.emit('ended'); };
        });

        return () => {
            stopTimers();
            clearTimeout(hideTimer);
            socket.close();
        };
    }, []);

    return (
        <div
            className={`ov ${POS === 'right' ? 'right' : ''} ${visible ? 'show' : ''} ${crossing ? 'crossing' : ''}`}
            style={{ '--fade': `${FADE_MS}ms` }}
        >
            {decks.map((d, i) => {
                const pct = d.dur ? (d.cur / d.dur) * 100 : 0;
                return (
                    <div key={i} className={`deck ${front === i ? 'on' : ''}`}>
                        <video
                            ref={(el) => { vidRefs.current[i] = el; }}
                            className="ov-cover"
                            playsInline
                        />
                        <div className="ov-info">
                            <div className="ov-title">{d.track?.title}</div>
                            {d.track?.artist && <div className="ov-artist">{d.track.artist}</div>}
                            <div className="ov-time">{fmt(d.cur)} / {fmt(d.dur)}</div>
                            <div className="ov-bar"><div style={{ width: `${pct}%` }} /></div>
                        </div>
                    </div>
                );
            })}
        </div>
    );
}