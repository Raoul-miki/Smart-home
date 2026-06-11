#!/usr/bin/env python3
"""
Lecture capteurs — logique identique au programme Python original.
Retourne un JSON pour Node.js.
"""
import json
import time

result = {
    "temperature": None,
    "humidity": None,
    "motion": False,
    "gas_detected": False,
    "lux": None,
    "relay": False,
    "buzzer": False,
    "motion_led": False,
    "light_led": False,
    "manual_led": False,
    "error": None
}

try:
    from gpiozero import LED, MotionSensor, OutputDevice, DigitalInputDevice, Buzzer
    from gpiozero.pins.lgpio import LGPIOFactory
    from gpiozero import Device
    Device.pin_factory = LGPIOFactory()

    import board
    import adafruit_dht
    import smbus

    motion_led  = LED(17)
    light_led   = LED(5)
    pir         = MotionSensor(22)
    buzzer      = Buzzer(23)
    relay       = OutputDevice(24, active_high=True, initial_value=None)
    mq          = DigitalInputDevice(27)
    dht         = adafruit_dht.DHT11(board.D4)
    bus         = smbus.SMBus(1)
    BH1750_ADDR = 0x23

    def read_light():
        try:
            time.sleep(0.2)
            data = bus.read_i2c_block_data(BH1750_ADDR, 0x20)
            lux = ((data[0] << 8) + data[1]) / 1.2
            return round(lux, 2)
        except:
            return None

    # ── DHT11 ─────────────────────────────────────────────────────────────────
    try:
        temp = dht.temperature
        hum  = dht.humidity
        result["temperature"] = temp
        result["humidity"]    = hum
        if temp is not None:
            if temp >= 28:
                relay.on()
                result["relay"] = True
            else:
                relay.off()
                result["relay"] = False
    except Exception as e:
        result["error"] = f"DHT11: {str(e)}"

    # ── MQ Gaz ────────────────────────────────────────────────────────────────
    if mq.value == 0:
        buzzer.on()
        result["gas_detected"] = True
        result["buzzer"]       = True
    else:
        buzzer.off()
        result["gas_detected"] = False
        result["buzzer"]       = False

    # ── PIR Mouvement ─────────────────────────────────────────────────────────
    # La LED mouvement suit le PIR ET peut être contrôlée manuellement.
    # Si mouvement → ON. Si pas de mouvement → on garde l'état manuel.
    if pir.motion_detected:
        motion_led.on()
        result["motion"]     = True
        result["motion_led"] = True
    else:
        result["motion"]     = False
        result["motion_led"] = motion_led.value == 1  # garde l'état manuel

    # ── BH1750 Lumière ────────────────────────────────────────────────────────
    lux = read_light()
    result["lux"] = lux
    if lux is not None:
        if lux < 30:
            light_led.on()
            result["light_led"] = True
        else:
            light_led.off()
            result["light_led"] = False

except Exception as e:
    result["error"] = str(e)

print(json.dumps(result))
