import express from "express";
import { fileURLToPath } from "url";
import path from "path";
import fs from "fs";
import os from "os";
import qrcode from "qrcode-terminal";

const TITLE = process.env.TITLE || "Counter Overlay";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = 3000;
const DATA_FILE = path.join(__dirname, "data.json");
const CSS_FILE = path.join(__dirname, "../custom.css");
const CSS_DEFAULT_FILE = path.join(__dirname, "../custom.css.default");
const DIST = path.join(__dirname, "../client/dist");

try { fs.copyFileSync(CSS_DEFAULT_FILE, CSS_FILE, fs.constants.COPYFILE_EXCL); } catch {}

let count = 0;
try { count = JSON.parse(fs.readFileSync(DATA_FILE, "utf8")).count || 0; } catch {}

let timer;
const update = () => {
    clearTimeout(timer);
    timer = setTimeout(() => fs.writeFile(DATA_FILE, JSON.stringify({ count }), () => {}), 300);
};
const flushAndExit = () => {
    try {
        fs.writeFileSync(DATA_FILE, JSON.stringify({ count }));
    } catch {}

    process.exit();
};
process.on("SIGINT", flushAndExit);
process.on("SIGTERM", flushAndExit);

let cssVersion = Date.now();

const clients = new Set();
const snapshot = () => `data: ${JSON.stringify({ count, title: TITLE, cssVersion })}\n\n`;

const broadcast = () => {
    const msg = snapshot();

    for (const res of clients) { res.write(msg); }
    update();
};
setInterval(() => { for (const res of clients) { res.write(": ping\n\n"); } }, 25000);

let cssTimer;
try {
    fs.watch(path.dirname(CSS_FILE), (_event, name) => {
        if (name != path.basename(CSS_FILE)) { return; }
        clearTimeout(cssTimer);
        cssTimer = setTimeout(() => {
            cssVersion = Date.now();
            broadcast();
        }, 150);
    }).on("error", () => {});
} catch {}

const app = express();
app.use(express.json());

app.use("/assets", express.static(path.join(DIST, "assets"), { maxAge: "1y", immutable: true }));
app.use(express.static(DIST, { index: false }));
app.get(["/overlay", "/remote"], (_req, res) => {
    res.set("Cache-Control", "no-cache");
    res.sendFile(path.join(DIST, "index.html"));
});

app.get("/custom.css", (_req, res) => {
    fs.readFile(CSS_FILE, "utf8", (err, css) => {
        res.set({ "Content-Type": "text/css; charset=utf-8", "Cache-Control": "no-cache" });
        res.send(err ? "" : css);
    });
});

app.get("/events", (req, res) => {
    res.set({ "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" });
    res.flushHeaders();
    res.write(snapshot());
    clients.add(res);
    req.on("close", () => clients.delete(res));
});

const actions = {
    increment: () => { count += 1; },
    decrement: () => { count = Math.max(0, count - 1); },
    reset:     () => { count = 0; },
    set: (body) => {
    const n = Number(body?.value);
        if (Number.isInteger(n) && n >= 0 && n <= 999999) count = n;
    },
};
app.post("/api/:action", (req, res) => {
    const fn = actions[req.params.action];
    if (!fn) { return res.sendStatus(404); }
    fn(req.body);
    broadcast();
    res.sendStatus(204);
});

const ADAPTER_NAME = process.env.ADAPTER;

const getAdapterIP = (name) => {
    const nets = os.networkInterfaces();
    const key = Object.keys(nets).find((k) => k.toLowerCase() === name.toLowerCase());
    const net = key && nets[key].find((n) => n.family === "IPv4" && !n.internal);
    return net ? net.address : null;
};

const listAdapters = () => {
    const lines = [];
    for (const [name, list] of Object.entries(os.networkInterfaces())) {
        for (const n of list ?? []) {
            if (n.family === "IPv4" && !n.internal) lines.push(`  - "${name}" -> ${n.address}`);
        }
    }

    return lines.join("\n");
};

app.listen(PORT, "0.0.0.0", () => {
    console.log(`\n=== HobiGaming Overlay (${TITLE}) sedang berjalan ===`);
    console.log(`CSS Kustom     : ${path.resolve(CSS_FILE)}`);
    console.log(`Link Overlay   : http://localhost:${PORT}/overlay`);

    if (!ADAPTER_NAME) {
        console.log("\nVariabel ADAPTER belum diisi di file .env. Adapter yang tersedia:");
        console.log(listAdapters() || "  (tidak ada)");
        console.log('\nTambahkan baris, misalnya:  ADAPTER=Wi-Fi 2\n');

        return;
    }

    const ip = getAdapterIP(ADAPTER_NAME);

    if (!ip) {
        console.log(`\nAdapter "${ADAPTER_NAME}" tidak ditemukan atau tidak punya IPv4.`);
        console.log("Adapter yang tersedia:");
        console.log(listAdapters() || "  (tidak ada)");
        console.log("\nPerbaiki nilai ADAPTER di file .env, lalu jalankan ulang.\n");

        return;
    }

    const remoteURL = `http://${ip}:${PORT}/remote`;
    console.log(`Link Remote    : ${remoteURL}\n`);
    console.log("--- QR CODE untuk mengakses Remote Control ---\n");
    qrcode.generate(remoteURL, { small: true });
    console.log();
});