#!/usr/bin/env python3
import sys, json

result = {"success": False, "state": False, "error": None}
try:
    from gpiozero import LED
    from gpiozero.pins.lgpio import LGPIOFactory
    from gpiozero import Device
    Device.pin_factory = LGPIOFactory()

    led = LED(17)
    action = sys.argv[1] if len(sys.argv) > 1 else "off"
    if action == "on":
        led.on()
        result["state"] = True
    else:
        led.off()
        result["state"] = False
    result["success"] = True
except Exception as e:
    result["error"] = str(e)

print(json.dumps(result))
