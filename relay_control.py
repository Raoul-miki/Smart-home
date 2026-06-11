#!/usr/bin/env python3
import sys, json

result = {"success": False, "state": False, "error": None}
try:
    from gpiozero import OutputDevice
    from gpiozero.pins.lgpio import LGPIOFactory
    from gpiozero import Device
    Device.pin_factory = LGPIOFactory()

    relay = OutputDevice(24, active_high=True, initial_value=None)
    action = sys.argv[1] if len(sys.argv) > 1 else "off"
    if action == "on":
        relay.on()
        result["state"] = True
    else:
        relay.off()
        result["state"] = False
    result["success"] = True
except Exception as e:
    result["error"] = str(e)

print(json.dumps(result))
