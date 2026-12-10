import 'dotenv/config';
import express from 'express';
import http from 'http';
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { Server } from 'socket.io';
import qrcode from 'qrcode-terminal';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(__dirname, 'client', 'dist');
const PLAYLISTS_FILE = path.join(__dirname, 'playlists.json');
const STATE_FILE = path.join(__dirname, 'player-state.json');

const fail = (...lines) => {
    console.error('\n[ERROR]', ...lines, '\n');
    process.exit(1);
}

const REQUIRED = ['PORT', 'MUSIC_DIR', 'WIFI_INTERFACE'];
const missing = REQUIRED.filter((k) => !process.env[k]?.trim());
if (missing.length) {
    fail(
        'Konfigurasi .env belum lengkap. Variabel berikut wajib diisi:\n' +
        missing.map((k) => `  - ${k}`).join('\n') +
        '\n\nLihat contoh di file .env.example'
    );
}

const PORT = Number(process.env.PORT.trim());
if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
    fail(`PORT tidak valid: "${process.env.PORT}". Isi angka 1-65535.`);
}

const MUSIC_DIR = path.resolve(__dirname, process.env.MUSIC_DIR.trim());
if (!fs.existsSync(MUSIC_DIR)) {
    fs.mkdirSync(MUSIC_DIR, { recursive: true });
    console.log(`[INFO] Folder lagu belum ada, dibuat otomatis: ${MUSIC_DIR}`);
} else if (!fs.statSync(MUSIC_DIR).isDirectory()) {
    fail(`MUSIC_DIR menunjuk ke file, bukan folder: ${MUSIC_DIR}`);
}

const getWifiIp = () => {
    const nets = os.networkInterfaces();
    const name = process.env.WIFI_INTERFACE.trim();
    const isV4 = (n) => (n.family === 'IPv4' || n.family === 4) && !n.internal;

    const ip = nets[name]?.find(isV4)?.address;
    if (ip) return ip;

    const available = Object.entries(nets)
        .map(([n, list]) => [n, list.find(isV4)?.address])
        .filter(([, addr]) => addr)
        .map(([n, addr]) => `  - ${n}  (${addr})`)
        .join('\n');

    fail(
        `Adapter "${name}" tidak ditemukan atau belum punya alamat IPv4.\n` +
        `Adapter yang tersedia:\n${available || '  (tidak ada)'}\n\n` +
        'Salin salah satu nama di atas ke WIFI_INTERFACE di .env'
    );
}
const WIFI_IP = getWifiIp();

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const isLoopback = (addr = '') => {
    const a = addr.replace(/^::ffff:/, '');
    return a === '::1' || a.startsWith('127.');
};

app.use('/overlay', (req, res, next) => {
    if (isLoopback(req.socket.remoteAddress)) return next();
    res
        .status(403)
        .type('text')
        .send('403 - Overlay hanya bisa dibuka dari komputer ini (localhost).');
});

io.use((socket, next) => {
    const wantsOverlay = socket.handshake.query.role === 'overlay';
    if (wantsOverlay && !isLoopback(socket.request.socket.remoteAddress)) {
        return next(new Error('Overlay hanya boleh terhubung dari localhost'));
    }
    next();
});

const parseTrack = (file) => {
    const name = path.parse(file).name;
    const m = name.match(/^(.+?)\s[-–—]\s(.+)$/);
    return m
    ? { file, artist: m[1].trim(), title: m[2].trim() }
    : { file, artist: '', title: name.trim() };
}

const listTracks = () => {
    return fs
        .readdirSync(MUSIC_DIR)
        .filter((f) => f.toLowerCase().endsWith('.mp4'))
        .sort((a, b) => a.localeCompare(b))
        .map(parseTrack);
}

const trackExists = (file) => listTracks().some((t) => t.file === file);

const loadPlaylists = () => {
    if (!fs.existsSync(PLAYLISTS_FILE)) return [];
    try {
        const data = JSON.parse(fs.readFileSync(PLAYLISTS_FILE, 'utf8'));
        if (!Array.isArray(data)) throw new Error('format harus berupa array');
        return data
            .filter((p) => p && typeof p.id === 'string' && typeof p.name === 'string')
            .map((p) => ({
            id: p.id,
            name: p.name,
            files: Array.isArray(p.files) ? p.files.filter((f) => typeof f === 'string') : [],
        }));
    } catch(e) {
        const bak = PLAYLISTS_FILE + '.bak';
        fs.copyFileSync(PLAYLISTS_FILE, bak);
        console.warn(
            `[WARN] playlists.json rusak (${e.message}). Disalin ke ${path.basename(bak)}, memulai dengan daftar kosong.`
        );
        return [];
    }
}

let playlists = loadPlaylists();

const savePlaylists = () => {
    const tmp = PLAYLISTS_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(playlists, null, 2));
    fs.renameSync(tmp, PLAYLISTS_FILE);
}

const playlistsView = () => {
    const byFile = new Map(listTracks().map((t) => [t.file, t]));
    return playlists.map((p) => ({
        id: p.id,
        name: p.name,
        tracks: p.files.map((f) => byFile.get(f)).filter(Boolean),
    }));
}

const emitPlaylists = (to = io.to('remote')) => to.emit('playlists', playlistsView());

const persistPlaylists = () => {
    try {
        savePlaylists();
    } catch(e) {
        console.warn('[WARN] Gagal menyimpan playlists.json:', e.message);
    }
    emitPlaylists();
}

const findPl = (id) => playlists.find((p) => p.id === id);

app.get('/api/tracks', (req, res) => res.json(listTracks()));
app.use('/media', express.static(MUSIC_DIR));

app.use(express.static(DIST));
app.get(['/overlay', '/remote'], (req, res) =>
  res.sendFile(path.join(DIST, 'index.html'))
);
app.get('/', (req, res) => res.redirect('/remote'));

let watchTimer;
fs.watch(MUSIC_DIR, () => {
    clearTimeout(watchTimer);
    watchTimer = setTimeout(() => {
        io.emit('tracks-changed');
        emitPlaylists();
    }, 300);
});

const state = {
    track: null,
    playing: false,
    currentTime: 0,
    duration: 0,
    volume: 1,
    shuffle: false,
    loop: 'off',
    activePlaylist: null,
};

let queue = [];
let pos = -1;

const loadSaved = () => {
    if (!fs.existsSync(STATE_FILE)) return;
    try {
        const s = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
        if (!s || typeof s !== 'object' || Array.isArray(s)) {
            throw new Error('format tidak valid');
        }

        if (typeof s.shuffle === 'boolean') state.shuffle = s.shuffle;
        if (['off', 'all', 'one'].includes(s.loop)) state.loop = s.loop;
        if (typeof s.volume === 'number' && Number.isFinite(s.volume)) {
            state.volume = Math.min(1, Math.max(0, s.volume));
        }

        if (Array.isArray(s.queue)) {
            const exist = new Set(listTracks().map((t) => t.file));
            const savedPos = Number.isInteger(s.pos) ? s.pos : 0;
            const curFile = s.queue[savedPos];

            const seen = new Set();
            const kept = [];
            let keptBefore = 0;
            s.queue.forEach((f, i) => {
                if (typeof f !== 'string' || !exist.has(f) || seen.has(f)) return;
                seen.add(f);
                kept.push(f);
                if (i < savedPos) keptBefore++;
            });

            queue = kept;
            if (!kept.length) pos = -1;
            else if (kept.includes(curFile)) pos = kept.indexOf(curFile);
            else pos = Math.min(keptBefore, kept.length - 1);

            if (queue.length && typeof s.activePlaylist === 'string' && findPl(s.activePlaylist)) {
                state.activePlaylist = s.activePlaylist;
            }
        }

        if (queue.length) {
            console.log(`[INFO] Antrean tersimpan dipulihkan: ${queue.length} lagu. Tekan ▶ di remote untuk melanjutkan.`);
        }
    } catch (e) {
        try { fs.copyFileSync(STATE_FILE, STATE_FILE + '.bak'); } catch {}
        console.warn(
            `[WARN] player-state.json rusak (${e.message}). Disalin ke ${path.basename(STATE_FILE)}.bak, memulai dari kosong.`
        );
        queue = [];
        pos = -1;
    }
}

let dirty = false;
let saveTimer = null;

const saveNow = () => {
    clearTimeout(saveTimer);
    if (!dirty) return;
    dirty = false;
    try {
        const tmp = STATE_FILE + '.tmp';
        fs.writeFileSync(tmp, JSON.stringify({
            version: 1,
            shuffle: state.shuffle,
            loop: state.loop,
            volume: state.volume,
            activePlaylist: state.activePlaylist,
            queue,
            pos,
        }, null, 2));
        fs.renameSync(tmp, STATE_FILE);
    } catch (e) {
        console.warn('[WARN] Gagal menyimpan player-state.json:', e.message);
    }
}

const saveSoon = () => {
    dirty = true;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, 500);
}

loadSaved();

const toOverlay = (ev, data) => io.to('overlay').emit(ev, data);
const broadcast = () => io.to('remote').emit('state', state);

const emitQueue = (to) => {
    if (to) return to.emit('queue', { files: queue, pos });
    io.to('remote').emit('queue', { files: queue, pos });
    saveSoon();
}

const shuffled = (arr) => {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}

const contextFiles = (plId = state.activePlaylist) => {
    const all = listTracks().map((t) => t.file);
    const pl = plId && findPl(plId);
    if (!pl) return all;
    const exist = new Set(all);
    return [...new Set(pl.files.filter((f) => exist.has(f)))];
}

const buildQueue = (startFile) => {
    const files = contextFiles();

    if (state.shuffle) {
        return [startFile, ...shuffled(files.filter((f) => f !== startFile))];
    }

    const k = files.indexOf(startFile);
    if (k < 0) return [startFile, ...files];
    return [...files.slice(k), ...files.slice(0, k)];
}

const playAt = (i, dir = 1) => {
    const byFile = new Map(listTracks().map((t) => [t.file, t]));
    for (; i >= 0 && i < queue.length; i += dir) {
        const track = byFile.get(queue[i]);
        if (!track) continue;
        pos = i;
        state.track = track;
        state.playing = true;
        state.currentTime = 0;
        state.duration = 0;
        toOverlay('load', { track, autoplay: true, startAt: 0, volume: state.volume });
        broadcast();
        emitQueue();
        return true;
    }
    return false;
}

const stop = () => {
    state.track = null;
    state.playing = false;
    state.currentTime = 0;
    state.duration = 0;
    queue = [];
    pos = -1;
    toOverlay('stop');
    broadcast();
    emitQueue();
}

const startPlayback = (file, plId = null) => {
    state.activePlaylist = plId && findPl(plId) ? plId : null;
    queue = buildQueue(file);
    pos = 0;
    if (!playAt(0)) stop();
}

const newRound = () => {
    const files = contextFiles();
    if (!files.length) return false;

    if (state.shuffle) {
        queue = shuffled(files);
        if (queue.length > 1 && queue[0] === state.track?.file) {
            const j = 1 + Math.floor(Math.random() * (queue.length - 1));
            [queue[0], queue[j]] = [queue[j], queue[0]];
        }
    } else {
        queue = buildQueue(queue[0] ?? files[0]);
    }
    return playAt(0);
}

const next = (auto) => {
    if (!state.track) return;
    if (playAt(pos + 1, 1)) return;
    if (auto && state.loop !== 'all') return stop();
    if (!newRound()) stop();
}

io.on('connection', (socket) => {
    const role = socket.handshake.query.role === 'overlay' ? 'overlay' : 'remote';
    socket.join(role);

    if (role === 'overlay') {
        if (state.track) {
            socket.emit('load', {
            track: state.track,
            autoplay: state.playing,
            startAt: state.currentTime,
            volume: state.volume,
            });
        } else {
            socket.emit('stop');
        }
        socket.on('progress', (p) => {
            if (!state.track || p?.file !== state.track.file) return;
            state.currentTime = p.currentTime || 0;
            state.duration = p.duration || 0;
            state.playing = !!p.playing;
            broadcast();
        });
        socket.on('ended', () => {
            if (!state.track) return;
            if (state.loop === 'one') return void playAt(pos);
            next(true);
        });
        return;
    }

    socket.emit('state', state);
    emitQueue(socket);
    emitPlaylists(socket);

    socket.on('play-track', (p) => {
        const { file, playlistId } = p || {};
        if (!trackExists(file)) return;
        startPlayback(file, playlistId);
    });
    socket.on('toggle', () => {
        if (state.track) return void toOverlay(state.playing ? 'pause' : 'play');
        if (queue.length && !playAt(Math.max(pos, 0), 1)) stop();
    });
    socket.on('stop', stop);
    socket.on('seek', (t) => {
        if (!state.track || typeof t !== 'number') return;
        state.currentTime = t;
        toOverlay('seek', t);
        broadcast();
    });
    socket.on('volume', (v) => {
        state.volume = Math.min(1, Math.max(0, Number(v) || 0));
        toOverlay('volume', state.volume);
        broadcast();
        saveSoon();
    });
    socket.on('next', () => next(false));
    socket.on('prev', () => {
        if (!state.track) return;
        if (state.currentTime > 3 || !playAt(pos - 1, -1)) {
            state.currentTime = 0;
            toOverlay('seek', 0);
            broadcast();
        }
    });
    socket.on('shuffle', () => {
        state.shuffle = !state.shuffle;
        const cur = state.track?.file ?? queue[pos];
        if (cur) {
            queue = buildQueue(cur);
            pos = 0;
            emitQueue();
        }
        saveSoon();
        broadcast();
    });
    socket.on('loop', () => {
        state.loop = { off: 'all', all: 'one', one: 'off' }[state.loop];
        saveSoon();
        broadcast();
    });

    socket.on('queue-jump', (file) => {
        const i = queue.indexOf(file);
        if (i >= 0) playAt(i, 1);
    });
    socket.on('queue-next', (file) => {
        if (!trackExists(file)) return;
        if (!state.track) return startPlayback(file, null);
        if (file === state.track.file) return;
        const from = queue.indexOf(file);
        if (from >= 0) {
            queue.splice(from, 1);
            if (from < pos) pos--;
        }
        queue.splice(pos + 1, 0, file);
        emitQueue();
    });
    socket.on('queue-remove', (file) => {
        const i = queue.indexOf(file);
        if (i < 0 || i === pos) return;
        queue.splice(i, 1);
        if (i < pos) pos--;
        emitQueue();
    });
    socket.on('queue-rebuild', () => {
        if (!state.track) return;
        queue = buildQueue(state.track.file);
        pos = 0;
        emitQueue();
    });

    socket.on('pl-create', (name) => {
        name = String(name ?? '').trim().slice(0, 60);
        if (!name) return;
        playlists.push({ id: crypto.randomUUID(), name, files: [] });
        persistPlaylists();
    });
    socket.on('pl-rename', (p) => {
        const pl = findPl(p?.id);
        const name = String(p?.name ?? '').trim().slice(0, 60);
        if (!pl || !name) return;
        pl.name = name;
        persistPlaylists();
    });
    socket.on('pl-delete', (id) => {
        if (!findPl(id)) return;
        playlists = playlists.filter((p) => p.id !== id);
        if (state.activePlaylist === id) {
            state.activePlaylist = null;
            broadcast();
            saveSoon();
        }
        persistPlaylists();
    });
    socket.on('pl-add', (p) => {
        const pl = findPl(p?.id);
        if (!pl || !trackExists(p.file) || pl.files.includes(p.file)) return;
        pl.files.push(p.file);
        persistPlaylists();
    });
    socket.on('pl-remove', (p) => {
        const pl = findPl(p?.id);
        if (!pl) return;
        pl.files = pl.files.filter((f) => f !== p.file);
        persistPlaylists();
    });
    socket.on('pl-play', (id) => {
        const files = contextFiles(id);
        if (!findPl(id) || !files.length) return;
        const start = state.shuffle
            ? files[Math.floor(Math.random() * files.length)]
            : files[0];
        startPlayback(start, id);
    });
});

server.listen(PORT, '0.0.0.0', () => {
    const overlayUrl = `http://localhost:${PORT}/overlay`;
    const remoteUrl = `http://${WIFI_IP}:${PORT}/remote`;
    const line = '─'.repeat(60);

    console.log(`\n${line}\n  === HobiGaming Music Player ===\n${line}`);
    console.log(`  Overlay cover kiri  (850x150) : ${overlayUrl}`);
    console.log(`  Overlay cover kanan (850x150) : ${overlayUrl}?pos=right`);
    console.log(`  Remote  (HP)                  : ${remoteUrl}`);
    console.log(`  Folder lagu                   : ${MUSIC_DIR}`);
    console.log(`  Playlist                      : ${PLAYLISTS_FILE}`);
    console.log(`  Status pemutar                : ${STATE_FILE}`);
    console.log(`\n  --- QR CODE untuk mengakses Remote Control ---\n`);
    qrcode.generate(remoteUrl, { small: true });
    console.log(line);
});

process.on('SIGINT', () => process.exit(0));
process.on('SIGTERM', () => process.exit(0));
process.on('SIGHUP', () => process.exit(0));
process.on('exit', saveNow);