#!/usr/bin/env python3
"""
Serveur GPIO permanent — tourne en continu sur le port 5000.
Node.js l'interroge via HTTP pour lire les capteurs et contrôler les sorties.
Logique identique au programme Python original.
"""
from http.server import HTTPServer, BaseHTTPRequestHandler
from gpiozero import LED, MotionSensor, OutputDevice, DigitalInputDevice, Buzzer
from gpiozero.pins.lgpio import LGPIOFactory
from gpiozero import Device
import board
import adafruit_dht
import smbus
import json
import time
import threading

Device.pin_factory = LGPIOFactory()

# ── Initialisation matériel (une seule fois) ──────────────────────────────────
motion_led  = LED(17)
light_led   = LED(5)
pir         = MotionSensor(22)
buzzer      = Buzzer(23)
relay       = OutputDevice(24, active_high=True, initial_value=False)
mq          = DigitalInputDevice(27)
dht         = adafruit_dht.DHT11(board.D4)
bus         = smbus.SMBus(1)
BH1750_ADDR = 0x23

# ── État partagé ──────────────────────────────────────────────────────────────
state = {
    "temperature": None,
    "humidity":    None,
    "motion":      False,
    "gas_detected": False,
    "lux":         None,
    "relay":       False,
    "buzzer":      False,
    "motion_led":  False,
    "light_led":   False,
    "error":       None
}
state_lock = threading.Lock()

# ── Contrôle manuel LED (depuis Node.js) ──────────────────────────────────────
manual_led_override = None  # None = auto, True/False = forcé

def read_light():
    try:
        data = bus.read_i2c_block_data(BH1750_ADDR, 0x20)
        return round(((data[0] << 8) + data[1]) / 1.2, 2)
    except:
        return None

# ── Boucle de lecture capteurs (dans un thread séparé) ────────────────────────
def sensor_loop():
    global manual_led_override
    while True:
        new_state = {}

        # DHT11
        try:
            temp = dht.temperature
            hum  = dht.humidity
            new_state["temperature"] = temp
            new_state["humidity"]    = hum
            if temp is not None:
                if temp >= 28:
                    relay.on()
                    new_state["relay"] = True
                else:
                    relay.off()
                    new_state["relay"] = False
        except Exception as e:
            new_state["temperature"] = state["temperature"]
            new_state["humidity"]    = state["humidity"]
            new_state["relay"]       = state["relay"]
            new_state["error"]       = f"DHT11: {str(e)}"

        # MQ Gaz
        if mq.value == 0:
            buzzer.on()
            new_state["gas_detected"] = True
            new_state["buzzer"]       = True
        else:
            buzzer.off()
            new_state["gas_detected"] = False
            new_state["buzzer"]       = False

        # PIR Mouvement
        motion = pir.motion_detected
        new_state["motion"] = motion
        if motion:
            motion_led.on()
            new_state["motion_led"] = True
        elif manual_led_override is not None:
            # Contrôle manuel
            if manual_led_override:
                motion_led.on()
            else:
                motion_led.off()
            new_state["motion_led"] = manual_led_override
        else:
            motion_led.off()
            new_state["motion_led"] = False

        # BH1750
        lux = read_light()
        new_state["lux"] = lux
        if lux is not None:
            if lux < 30:
                light_led.on()
                new_state["light_led"] = True
            else:
                light_led.off()
                new_state["light_led"] = False

        # Log terminal (comme ton programme original)
        print(f"\n========================")
        print(f"Temperature : {new_state.get('temperature')} °C")
        print(f"Humidite    : {new_state.get('humidity')} %")
        print(f"Ventilateur : {'ON' if new_state.get('relay') else 'OFF'}")
        print(f"Gaz         : {'GAZ DETECTE !!!' if new_state.get('gas_detected') else 'Air normal'}")
        print(f"Mouvement   : {'Detecte' if new_state.get('motion') else 'Aucun'}")
        print(f"Luminosite  : {new_state.get('lux')} lux")
        print(f"LED lumiere : {'ON' if new_state.get('light_led') else 'OFF'}")

        with state_lock:
            state.update(new_state)
            if "error" not in new_state:
                state["error"] = None

        time.sleep(5)

# ── Serveur HTTP ──────────────────────────────────────────────────────────────
class Handler(BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        pass  # Silence les logs HTTP

    def do_GET(self):
        if self.path == '/sensors':
            with state_lock:
                data = dict(state)
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps(data).encode())
        else:
            self.send_response(404)
            self.end_headers()

    def do_POST(self):
        global manual_led_override
        length = int(self.headers.get('Content-Length', 0))
        body   = json.loads(self.rfile.read(length)) if length else {}

        if self.path == '/led':
            manual_led_override = body.get('state', False)
            if manual_led_override:
                motion_led.on()
            else:
                motion_led.off()
            with state_lock:
                state["motion_led"] = manual_led_override
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps({"success": True, "state": manual_led_override}).encode())

        elif self.path == '/relay':
            s = body.get('state', False)
            if s:
                relay.on()
            else:
                relay.off()
            with state_lock:
                state["relay"] = s
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps({"success": True, "state": s}).encode())
        else:
            self.send_response(404)
            self.end_headers()

# ── Démarrage ─────────────────────────────────────────────────────────────────
print("Démarrage du serveur GPIO sur port 5000...")
t = threading.Thread(target=sensor_loop, daemon=True)
t.start()

server = HTTPServer(('127.0.0.1', 5000), Handler)
print("Serveur GPIO prêt.")
server.serve_forever()
