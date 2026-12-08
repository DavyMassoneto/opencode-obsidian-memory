import os
import signal
import subprocess
from Xlib import display
from Xlib.ext import damage

os.environ["DISPLAY"] = ":0"


def command(args):
    return subprocess.run(args, check=True, capture_output=True, text=True, timeout=30).stdout


window_id = int(command(["xdotool", "search", "--sync", "--onlyvisible", "--name", "OpenCode"]).splitlines()[0])
connection = display.Display()
connection.damage_query_version()
window = connection.create_resource_object("window", window_id)
subscription = window.damage_create(damage.DamageReportNonEmpty)
connection.sync()
captures = 0
last_text = ""


def expire(signum, frame):
    raise TimeoutError("Desktop did not show the expected text: " + last_text)


signal.signal(signal.SIGALRM, expire)


def capture():
    global captures, last_text
    connection.damage_subtract(subscription)
    connection.flush()
    captures += 1
    path = "/profile/ui-" + str(captures) + ".png"
    command(["import", "-window", "root", path])
    readable = "/profile/ocr-" + str(captures) + ".png"
    command(["convert", path, "-crop", "1280x800+60+100", "+repage", "-colorspace", "Gray", "-threshold", "80%", "-resize", "200%", readable])
    last_text = command(["tesseract", readable, "stdout", "--psm", "11"])
    return last_text


def wait_text(text):
    signal.alarm(30)
    try:
        if text in capture():
            return
        while True:
            event = connection.next_event()
            if event.type == connection.extension_event.DamageNotify and text in capture():
                return
    finally:
        signal.alarm(0)


def click(x, y):
    command(["xdotool", "mousemove", str(x), str(y), "click", "1"])


def replace(text):
    command(["xdotool", "key", "ctrl+a"])
    command(["xdotool", "type", "--clearmodifiers", text])


try:
    wait_text("Ask anything")
    click(478, 494)
    command(["xdotool", "type", "--clearmodifiers", "/memory-export"])
    wait_text("Export the global")
    command(["xdotool", "key", "Return"])
    wait_text("memory-export")
    click(1118, 535)
    wait_text("Export folder")
    replace("/profile/exports")
    click(986, 491)
    wait_text("Export filename")
    replace("desktop.zip")
    click(986, 491)
    wait_text("Memory export")
    click(986, 315)
    wait_text("Ask anything")
    print(command(["node", "scripts/desktop-assert.mjs"]).strip())
    wait_text("Imported 0 memory notes.")
    print("PASS: actual Desktop rendered the typed memory status event as its own toast.")
finally:
    connection.damage_destroy(subscription)
    connection.close()
