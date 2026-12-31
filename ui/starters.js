'use strict';
/* what to load on each board so Orion can read it. A board sends one line per
   reading, for example {"temp":24.5,"light":310}, ending with a new line. */
const UUIDS=`#define SERVICE "6E400001-B5A3-F393-E0A9-E50E24DCCA9E"
#define TX      "6E400003-B5A3-F393-E0A9-E50E24DCCA9E"`;
const BOARDS={
 'ESP32 family (ESP32, S3, C3, C6)':{how:'Arduino IDE with the esp32 boards package. The ESP32-S2 has no Bluetooth: use an HM-10 module with it.',code:
`#include <BLEDevice.h>
#include <BLE2902.h>
${UUIDS}
BLECharacteristic* tx;

class Again : public BLEServerCallbacks {
  void onDisconnect(BLEServer*) { BLEDevice::startAdvertising(); }
};

void setup() {
  BLEDevice::init("Orion-ESP32");
  BLEDevice::setMTU(185);
  BLEServer* server = BLEDevice::createServer();
  server->setCallbacks(new Again());
  BLEService* service = server->createService(SERVICE);
  tx = service->createCharacteristic(TX, BLECharacteristic::PROPERTY_NOTIFY);
  tx->addDescriptor(new BLE2902());
  service->start();
  BLEDevice::getAdvertising()->addServiceUUID(SERVICE);
  BLEDevice::startAdvertising();
}

void send(String line) {            // sent in 20-byte pieces
  line += "\\n";
  for (int i = 0; i < line.length(); i += 20) {
    String part = line.substring(i, i + 20);
    tx->setValue((uint8_t*)part.c_str(), part.length());
    tx->notify();
    delay(10);
  }
}

void loop() {
  // put your sensor readings here
  send("{\\"analog\\":" + String(analogRead(34)) + ",\\"uptime\\":" + String(millis() / 1000) + "}");
  delay(1000);
}`},
 'Arduino UNO R4 WiFi, Nano 33, MKR, Pico W':{how:'Install the ArduinoBLE library. For Pico W, use the arduino-pico core with Bluetooth turned on in the Tools menu (or the Python script for MicroPython users).',code:
`#include <ArduinoBLE.h>

BLEService uart("6E400001-B5A3-F393-E0A9-E50E24DCCA9E");
BLECharacteristic tx("6E400003-B5A3-F393-E0A9-E50E24DCCA9E", BLENotify, 20);

void setup() {
  BLE.begin();
  BLE.setLocalName("Orion-Board");
  BLE.setAdvertisedService(uart);
  uart.addCharacteristic(tx);
  BLE.addService(uart);
  BLE.advertise();
}

void send(String line) {
  line += "\\n";
  for (int i = 0; i < line.length(); i += 20) {
    String part = line.substring(i, i + 20);
    tx.writeValue((const uint8_t*)part.c_str(), part.length());
    delay(10);
  }
}

void loop() {
  BLEDevice central = BLE.central();
  while (central && central.connected()) {
    send("{\\"analog\\":" + String(analogRead(A0)) + "}");
    delay(1000);
  }
}`},
 'nRF52 (Feather, XIAO nRF52840)':{how:'Adafruit nRF52 boards package.',code:
`#include <bluefruit.h>
BLEUart uart;

void setup() {
  Bluefruit.begin();
  Bluefruit.setName("Orion-nRF52");
  uart.begin();
  Bluefruit.Advertising.addService(uart);
  Bluefruit.ScanResponse.addName();
  Bluefruit.Advertising.restartOnDisconnect(true);
  Bluefruit.Advertising.start(0);
}

void loop() {
  if (Bluefruit.connected()) {
    String line = "{\\"analog\\":" + String(analogRead(A0)) + "}\\n";
    uart.print(line);
  }
  delay(1000);
}`},
 'BBC micro:bit':{how:'In MakeCode add the "bluetooth" extension, then in Project Settings allow "No pairing required". Switch to JavaScript and paste this.',code:
`bluetooth.startUartService()
basic.forever(function () {
    bluetooth.uartWriteLine("temp:" + input.temperature() + ",light:" + input.lightLevel())
    basic.pause(1000)
})`},
 'Any Arduino, STM32 etc. with HM-10 (BLE) or HC-05 (classic)':{how:'Wire the module’s RX and TX to the board’s serial pins at 9600 baud. HM-10 appears directly. Pair HC-05 in the system Bluetooth settings first (PIN 1234 or 0000); HC-05 works with Android and Linux, not iPhone, Windows or Mac in this build.',code:
`void setup() {
  Serial.begin(9600);   // the pins wired to the module
}

void loop() {
  Serial.print("{\\"analog\\":");
  Serial.print(analogRead(A0));
  Serial.println("}");
  delay(1000);
}`},
 'Single-board computer (Raspberry Pi, Jetson, Orange Pi…)':{how:'Run this Python script on the board: pip install bless, then python3 orion_board.py',code:
`import asyncio, json, time
from bless import BlessServer, GATTAttributePermissions, GATTCharacteristicProperties

SERVICE = "6e400001-b5a3-f393-e0a9-e50e24dcca9e"
TX = "6e400003-b5a3-f393-e0a9-e50e24dcca9e"

def readings():
    with open("/sys/class/thermal/thermal_zone0/temp") as f:
        cpu = int(f.read()) / 1000
    with open("/proc/loadavg") as f:
        load = float(f.read().split()[0])
    return {"cpu_temp": cpu, "load": load}   # add your sensors here

async def main():
    server = BlessServer(name="Orion-SBC")
    await server.add_new_service(SERVICE)
    await server.add_new_characteristic(SERVICE, TX, GATTCharacteristicProperties.notify,
                                        None, GATTAttributePermissions.readable)
    await server.start()
    while True:
        line = (json.dumps(readings()) + "\\n").encode()
        for i in range(0, len(line), 20):
            server.get_characteristic(TX).value = bytearray(line[i:i + 20])
            server.update_value(SERVICE, TX)
            await asyncio.sleep(0.02)
        await asyncio.sleep(1)

asyncio.run(main())`},
 'Camera board (ESP32-CAM and similar)':{how:'Video is too large for Bluetooth, so it travels over Wi-Fi. Load the Arduino CameraWebServer example, connect it to the same Wi-Fi or hotspot as this device, and have it report its stream address over Bluetooth with the ESP32 sketch: send("{\\"video\\":\\"http://" + WiFi.localIP().toString() + ":81/stream\\"}"). The video then appears in the project.',code:''},
 'Something else':{how:'Any device works if it advertises the Nordic UART service (6E400001-…) or the HM-10 service (FFE0) and notifies text lines: JSON like {"volts":3.3}, or name:value pairs, each ending with a new line.',code:''}};
