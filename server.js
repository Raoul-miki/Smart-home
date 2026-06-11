const express   = require('express');
const cors      = require('cors');
const path      = require('path');
const fs        = require('fs');
const http      = require('http');
const initSqlJs = require('sql.js');

const app  = express();
const port = process.env.PORT || 3000;
const GPIO_SERVER = 'http://127.0.0.1:5000';

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname)));

// ─── Base de données SQLite ─────────────────────────────────────────────────

const DB_PATH = path.join(__dirname, 'historique.json');
let db = null;

async function initDb() {
    const SQL = await initSqlJs();
    if (fs.existsSync(DB_PATH)) {
        const data = JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
        db = new SQL.Database(Buffer.from(data));
    } else {
        db = new SQL.Database();
    }
    db.run(`
        CREATE TABLE IF NOT EXISTS gas_alerts (
            id        INTEGER PRIMARY KEY AUTOINCREMENT,
            timestamp TEXT    NOT NULL,
            detecte   INTEGER NOT NULL,
            buzzer    INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS motion_events (
            id        INTEGER PRIMARY KEY AUTOINCREMENT,
            timestamp TEXT    NOT NULL,
            etat      TEXT    NOT NULL
        );
        CREATE TABLE IF NOT EXISTS temperature_log (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            timestamp   TEXT    NOT NULL,
            temperature REAL    NOT NULL,
            humidity    REAL,
            relay       INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS light_log (
            id        INTEGER PRIMARY KEY AUTOINCREMENT,
            timestamp TEXT    NOT NULL,
            lux       REAL    NOT NULL,
            light_led INTEGER NOT NULL
        );
    `);
    saveDb();
    console.log('Base de données initialisée.');
}

function saveDb() {
    fs.writeFileSync(DB_PATH, JSON.stringify(Array.from(db.export())));
}

function dbRun(sql, params = []) {
    db.run(sql, params);
    saveDb();
}

function dbAll(sql) {
    const stmt = db.prepare(sql);
    const rows = [];
    while (stmt.step()) rows.push(stmt.getAsObject());
    stmt.free();
    return rows;
}

function now() { return new Date().toISOString(); }

// ─── Délai minimum entre deux enregistrements (10 min) ───────────────────────

const INTERVAL_MS = 10 * 60 * 1000;
const lastSaved = { motion: 0, gas: 0, temperature: 0, light: 0 };

function canSave(key) {
    const t = Date.now();
    if (t - lastSaved[key] >= INTERVAL_MS) {
        lastSaved[key] = t;
        return true;
    }
    return false;
}

let prev = { motion: null, gas_detected: null };

// ─── Communication avec gpio_server.py ───────────────────────────────────────

function gpioGet(path) {
    return new Promise((resolve) => {
        http.get(`${GPIO_SERVER}${path}`, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                try { resolve(JSON.parse(data)); }
                catch { resolve(null); }
            });
        }).on('error', () => resolve(null));
    });
}

function gpioPost(path, body) {
    return new Promise((resolve) => {
        const payload = JSON.stringify(body);
        const req = http.request({
            hostname: '127.0.0.1',
            port: 5000,
            path,
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(payload)
            }
        }, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                try { resolve(JSON.parse(data)); }
                catch { resolve(null); }
            });
        });
        req.on('error', () => resolve(null));
        req.write(payload);
        req.end();
    });
}

async function readSensors() {
    const data = await gpioGet('/sensors');
    if (!data) return null;

    // Mouvement : toutes les 10 min
    if (data.motion !== prev.motion || canSave('motion')) {
        dbRun('INSERT INTO motion_events (timestamp, etat) VALUES (?, ?)',
            [now(), data.motion ? 'Détecté' : 'Aucun']);
        prev.motion = data.motion;
        lastSaved.motion = Date.now();
    }

    // Gaz : uniquement si dangereux, toutes les 10 min
    if (data.gas_detected && canSave('gas')) {
        dbRun('INSERT INTO gas_alerts (timestamp, detecte, buzzer) VALUES (?, ?, ?)',
            [now(), 1, data.buzzer ? 1 : 0]);
    }

    // Température : toutes les 10 min
    if (data.temperature !== null && canSave('temperature')) {
        dbRun('INSERT INTO temperature_log (timestamp, temperature, humidity, relay) VALUES (?, ?, ?, ?)',
            [now(), data.temperature, data.humidity, data.relay ? 1 : 0]);
    }

    // Luminosité : toutes les 10 min
    if (data.lux !== null && canSave('light')) {
        dbRun('INSERT INTO light_log (timestamp, lux, light_led) VALUES (?, ?, ?)',
            [now(), data.lux, data.light_led ? 1 : 0]);
    }

    return data;
}

// ─── Routes API ───────────────────────────────────────────────────────────────

app.get('/api/sensors', async (req, res) => {
    const data = await readSensors();
    if (!data) return res.status(503).json({ error: 'Serveur GPIO non disponible. Lancez gpio_server.py d\'abord.' });
    res.json(data);
});

app.post('/api/led', async (req, res) => {
    const result = await gpioPost('/led', { state: req.body.state });
    if (!result || !result.success)
        return res.status(500).json({ error: 'Erreur contrôle LED' });
    res.json({ led: result.state });
});

app.post('/api/relay', async (req, res) => {
    const result = await gpioPost('/relay', { state: req.body.state });
    if (!result || !result.success)
        return res.status(500).json({ error: 'Erreur contrôle relais' });
    res.json({ relay: result.state });
});

app.get('/api/history/gas',         (req, res) => res.json(dbAll('SELECT * FROM gas_alerts      ORDER BY timestamp DESC LIMIT 200')));
app.get('/api/history/motion',      (req, res) => res.json(dbAll('SELECT * FROM motion_events   ORDER BY timestamp DESC LIMIT 200')));
app.get('/api/history/temperature', (req, res) => res.json(dbAll('SELECT * FROM temperature_log ORDER BY timestamp DESC LIMIT 200')));
app.get('/api/history/light',       (req, res) => res.json(dbAll('SELECT * FROM light_log       ORDER BY timestamp DESC LIMIT 200')));

// ─── Démarrage ────────────────────────────────────────────────────────────────

initDb().then(() => {
    app.listen(port, '0.0.0.0', () => {
        console.log(`Serveur démarré sur http://0.0.0.0:${port}`);
        console.log('Assurez-vous que gpio_server.py tourne : python3 gpio_server.py');
    });
});
