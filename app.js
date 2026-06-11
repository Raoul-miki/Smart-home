let deferredPrompt = null;
let apiHost = localStorage.getItem('piHost') || 'localhost';
let apiPort = localStorage.getItem('piPort') || '3000';
let currentTheme = localStorage.getItem('theme') || 'dark';

const loadingOverlay = document.getElementById('loadingOverlay');
const installBanner  = document.getElementById('installBanner');
const bannerInstallBtn = document.getElementById('bannerInstallBtn');
const bannerCloseBtn   = document.getElementById('bannerCloseBtn');
const configPanel    = document.getElementById('configPanel');
const themeBtn       = document.getElementById('themeBtn');
const configBtn      = document.getElementById('configBtn');
const closeConfig    = document.getElementById('closeConfig');
const saveConfig     = document.getElementById('saveConfig');

// ─── Utilitaires UI ───────────────────────────────────────────────────────────

function showLoading(show) {
    loadingOverlay.classList.toggle('hidden', !show);
}

function showError(message) {
    let banner = document.getElementById('errorBanner');
    if (!banner) {
        banner = document.createElement('div');
        banner.id = 'errorBanner';
        banner.style.cssText = 'position:fixed;top:0;left:0;right:0;background:#c0392b;color:#fff;text-align:center;padding:10px 16px;font-size:14px;z-index:9999;';
        document.body.prepend(banner);
    }
    banner.textContent = '⚠️ ' + message;
    banner.style.display = 'block';
}

function clearError() {
    const banner = document.getElementById('errorBanner');
    if (banner) banner.style.display = 'none';
}

function applyTheme() {
    document.body.classList.toggle('light-theme', currentTheme === 'light');
    themeBtn.textContent = currentTheme === 'light' ? '🌙 Mode sombre' : '🌗 Mode clair';
    localStorage.setItem('theme', currentTheme);
}

function getApiUrl() {
    return `http://${apiHost}:${apiPort}`;
}

function addActivity(sensorId, time, action) {
    const tbody = document.getElementById(sensorId + 'Activities')?.querySelector('tbody');
    if (!tbody) return;
    const row = tbody.insertRow(0);
    row.insertCell(0).textContent = time;
    row.insertCell(1).textContent = action;
    while (tbody.rows.length > 5) tbody.deleteRow(5);
}

// ─── Mise à jour de l'interface ───────────────────────────────────────────────

let previousData = null;

function updateInterface(data) {
    const timeNow = new Date().toLocaleTimeString();

    // ── LED mouvement (GPIO 17) ───────────────────────────────────────────────
    const ledEl = document.getElementById('ledStatus');
    const ledVal = document.getElementById('ledValue');
    if (ledEl) ledEl.innerText = data.motion_led ? 'ON' : 'OFF';
    if (ledVal) ledVal.innerText = data.motion_led ? 'Allumée' : 'Éteinte';
    if (previousData && data.motion_led !== previousData.motion_led) {
        addActivity('led', timeNow, data.motion_led ? 'Allumée' : 'Éteinte');
    }

    // ── LED lumière (GPIO 5) ──────────────────────────────────────────────────
    const lightLedEl = document.getElementById('lightLedStatus');
    const lightLedVal = document.getElementById('lightLedValue');
    if (lightLedEl) lightLedEl.innerText = data.light_led ? 'ON' : 'OFF';
    if (lightLedVal) lightLedVal.innerText = data.light_led ? 'Allumée' : 'Éteinte';

    // ── PIR mouvement (GPIO 22) ───────────────────────────────────────────────
    const motionEl  = document.getElementById('motionStatus');
    const motionVal = document.getElementById('motionValue');
    if (motionEl)  motionEl.innerText  = data.motion ? 'Détecté' : 'Aucun';
    if (motionVal) motionVal.innerText = data.motion ? 'Présence' : 'Aucune';
    if (previousData && data.motion !== previousData.motion) {
        addActivity('motion', timeNow, data.motion ? 'Mouvement détecté' : 'Plus de mouvement');
    }

    // ── MQ Gaz (GPIO 27) ──────────────────────────────────────────────────────
    const gasEl  = document.getElementById('gasStatus');
    const gasVal = document.getElementById('gasValue');
    const gasStatus = data.gas_detected ? 'Dangereux !' : 'Normal';
    if (gasEl)  gasEl.innerText  = gasStatus;
    if (gasVal) gasVal.innerText = data.gas_detected ? 'Gaz détecté' : 'Air normal';
    if (gasEl)  gasEl.style.color = data.gas_detected ? '#e74c3c' : '';
    if (previousData && data.gas_detected !== previousData.gas_detected) {
        addActivity('gas', timeNow, gasStatus);
    }

    // ── Buzzer (GPIO 23) ──────────────────────────────────────────────────────
    const buzzerEl = document.getElementById('buzzerStatus');
    if (buzzerEl) buzzerEl.innerText = data.buzzer ? '🔔 Actif' : '🔕 Inactif';

    // ── DHT11 Température & Humidité (GPIO 4) ─────────────────────────────────
    const tempEl = document.getElementById('temperatureValue');
    const humEl  = document.getElementById('humidityValue');
    if (tempEl) tempEl.innerText = data.temperature !== null ? `${data.temperature} °C` : '--';
    if (humEl)  humEl.innerText  = data.humidity    !== null ? `${data.humidity} %`     : '--';

    // ── Relais ventilateur (GPIO 24) ──────────────────────────────────────────
    const relayEl  = document.getElementById('relayStatus');
    const relayVal = document.getElementById('relayValue');
    if (relayEl)  relayEl.innerText  = data.relay ? 'ON' : 'OFF';
    if (relayVal) relayVal.innerText = data.relay ? 'Ventilateur allumé' : 'Ventilateur éteint';
    if (previousData && data.relay !== previousData.relay) {
        addActivity('relay', timeNow, data.relay ? 'Ventilateur ON (T°≥28°C)' : 'Ventilateur OFF');
    }

    // ── BH1750 Luminosité (I2C) ───────────────────────────────────────────────
    const luxEl     = document.getElementById('lightValue');
    const luxStatus = document.getElementById('lightStatus');
    if (luxEl) luxEl.innerText = data.lux !== null ? `${data.lux} lux` : '--';
    if (luxStatus) {
        luxStatus.innerText = data.lux === null ? '--'
            : data.lux < 30 ? 'Sombre' : data.lux < 500 ? 'Moyen' : 'Lumineux';
    }

    previousData = data;
}
// ─── Lecture capteurs ─────────────────────────────────────────────────────────

async function updateSensors() {
    try {
        const response = await fetch(`${getApiUrl()}/api/sensors`);
        if (!response.ok) {
            const err = await response.json().catch(() => ({}));
            showError(err.error || `Erreur serveur (${response.status})`);
            return;
        }
        const data = await response.json();
        clearError();
        updateInterface(data);
    } catch (error) {
        showError('Raspberry Pi inaccessible. Vérifiez la connexion réseau et l\'adresse IP.');
    } finally {
        showLoading(false);
    }
}

// ─── Contrôle LED manuelle ────────────────────────────────────────────────────

async function toggleLED() {
    const currentState = previousData ? previousData.motion_led : false;
    try {
        const response = await fetch(`${getApiUrl()}/api/led`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ state: !currentState })
        });
        if (!response.ok) {
            showError('Impossible de contrôler la LED.');
            return;
        }
        updateSensors();
    } catch (error) {
        showError('Raspberry Pi inaccessible. Impossible de contrôler la LED.');
    }
}

// ─── Contrôle relais manuel ───────────────────────────────────────────────────

async function toggleRelay() {
    const currentState = previousData ? previousData.relay : false;
    try {
        const response = await fetch(`${getApiUrl()}/api/relay`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ state: !currentState })
        });
        if (!response.ok) {
            showError('Impossible de contrôler le relais.');
            return;
        }
        updateSensors();
    } catch (error) {
        showError('Raspberry Pi inaccessible. Impossible de contrôler le relais.');
    }
}

// ─── Thème & Configuration ────────────────────────────────────────────────────

function toggleTheme() {
    currentTheme = currentTheme === 'dark' ? 'light' : 'dark';
    applyTheme();
}

function openConfig()       { configPanel.classList.remove('hidden'); }
function closeConfigPanel() { configPanel.classList.add('hidden'); }

function saveConfigValues() {
    apiHost = document.getElementById('piHost').value.trim() || 'localhost';
    apiPort = document.getElementById('piPort').value.trim() || '3000';
    localStorage.setItem('piHost', apiHost);
    localStorage.setItem('piPort', apiPort);
    closeConfigPanel();
}

function loadConfigValues() {
    document.getElementById('piHost').value = apiHost;
    document.getElementById('piPort').value = apiPort;
}

// ─── PWA Install ──────────────────────────────────────────────────────────────

function promptInstall() {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    deferredPrompt.userChoice.then((choiceResult) => {
        deferredPrompt = null;
        const installBtn = document.getElementById('installBtn');
        if (installBtn) installBtn.hidden = true;
        if (installBanner) installBanner.classList.add('hidden');
    });
}

function showInstallButton() {
    const installBtn = document.getElementById('installBtn');
    if (!installBtn) return;
    installBtn.hidden = false;
    installBtn.onclick = promptInstall;
    if (installBanner) installBanner.classList.remove('hidden');
}

window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredPrompt = event;
    showInstallButton();
});

window.addEventListener('appinstalled', () => {
    const installBtn = document.getElementById('installBtn');
    if (installBtn) installBtn.hidden = true;
});

// ─── Event listeners ──────────────────────────────────────────────────────────

closeConfig.addEventListener('click', closeConfigPanel);
if (bannerCloseBtn)   bannerCloseBtn.addEventListener('click', () => installBanner.classList.add('hidden'));
if (bannerInstallBtn) bannerInstallBtn.addEventListener('click', promptInstall);
configBtn.addEventListener('click', () => { loadConfigValues(); openConfig(); });
saveConfig.addEventListener('click', saveConfigValues);
themeBtn.addEventListener('click', toggleTheme);

if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('/service-worker.js')
            .then(() => console.log('Service worker enregistré.'))
            .catch((error) => console.error('Erreur service worker :', error));
    });
}

// ─── Démarrage ────────────────────────────────────────────────────────────────

applyTheme();
showLoading(true);
setInterval(updateSensors, 5000);
updateSensors();
