package app.orion.ble

import android.annotation.SuppressLint
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothGatt
import android.bluetooth.BluetoothGattCallback
import android.bluetooth.BluetoothGattCharacteristic
import android.bluetooth.BluetoothGattDescriptor
import android.bluetooth.BluetoothProfile
import android.bluetooth.BluetoothSocket
import android.bluetooth.le.ScanCallback
import android.bluetooth.le.ScanResult
import android.bluetooth.le.ScanSettings
import android.content.Context
import android.os.ParcelUuid
import app.tauri.plugin.JSArray
import app.tauri.plugin.JSObject
import java.io.ByteArrayOutputStream
import java.util.LinkedList
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread

// the same services as core/src/boards.rs
private val UART: UUID = UUID.fromString("6e400001-b5a3-f393-e0a9-e50e24dcca9e")
private val HM10: UUID = UUID.fromString("0000ffe0-0000-1000-8000-00805f9b34fb")
private val SERIAL: UUID = UUID.fromString("00001101-0000-1000-8000-00805f9b34fb")
private val NOTIFY: UUID = UUID.fromString("00002902-0000-1000-8000-00805f9b34fb")

/** Cut a byte stream into lines, whatever size the packets are. */
private class Lines(private val line: (String) -> Unit) {
    private val buffer = ByteArrayOutputStream()

    @Synchronized
    fun push(data: ByteArray, count: Int) {
        for (i in 0 until count) {
            if (data[i] == 10.toByte()) {
                val text = buffer.toString("UTF-8").trim()
                buffer.reset()
                if (text.isNotEmpty()) line(text)
            } else if (buffer.size() < 4096) {
                buffer.write(data[i].toInt())
            }
        }
    }
}

/** Any number of boards at once; everything they say goes into one queue. */
@SuppressLint("MissingPermission")
@Suppress("DEPRECATION")
class Boards(private val context: Context) {
    private val events = LinkedBlockingQueue<JSObject>(2000)
    private val gatts = ConcurrentHashMap<String, BluetoothGatt>()
    private val sockets = ConcurrentHashMap<String, BluetoothSocket>()
    private val found = ConcurrentHashMap<String, BluetoothDevice>()

    private fun say(id: String, line: String) {
        events.offer(JSObject().apply { put("id", id); put("line", line) })
    }

    private fun state(id: String, on: Boolean, why: String = "") {
        events.offer(JSObject().apply { put("id", id); put("on", on); put("why", why) })
    }

    fun next(): JSObject = events.poll(1, TimeUnit.SECONDS) ?: JSObject()

    fun scan(adapter: BluetoothAdapter): JSObject {
        val scanner = adapter.bluetoothLeScanner ?: throw IllegalStateException("Turn Bluetooth on, then try again")
        val seen = ConcurrentHashMap<String, String>()
        val callback = object : ScanCallback() {
            override fun onScanResult(callbackType: Int, result: ScanResult) {
                val services = result.scanRecord?.serviceUuids ?: return
                if (ParcelUuid(UART) !in services && ParcelUuid(HM10) !in services) return
                found[result.device.address] = result.device
                seen[result.device.address] = result.scanRecord?.deviceName ?: result.device.name ?: "BLE board"
            }
        }
        val settings = ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build()
        scanner.startScan(null, settings, callback)
        Thread.sleep(4000)
        scanner.stopScan(callback)

        val devices = JSArray()
        fun add(id: String, name: String, link: String) {
            devices.put(JSObject().apply { put("id", id); put("name", name); put("link", link) })
        }
        seen.forEach { add(it.key, it.value, "ble") }
        // classic modules such as HC-05 are paired in the phone's settings first
        for (d in adapter.bondedDevices.orEmpty()) {
            if (d.uuids?.any { it.uuid == SERIAL } == true) {
                found[d.address] = d
                add("classic:" + d.address, d.name ?: d.address, "classic")
            }
        }
        return JSObject().apply { put("devices", devices) }
    }

    fun open(adapter: BluetoothAdapter, id: String) {
        close(id)
        val address = id.removePrefix("classic:")
        val device = found[address] ?: adapter.getRemoteDevice(address)
        if (id.startsWith("classic:")) openClassic(id, device) else openLe(id, device)
    }

    private fun openClassic(id: String, device: BluetoothDevice) {
        val socket = device.createRfcommSocketToServiceRecord(SERIAL)
        sockets[id] = socket
        thread {
            var why = ""
            try {
                socket.connect()
                state(id, true)
                val lines = Lines { say(id, it) }
                val buffer = ByteArray(512)
                while (true) {
                    val n = socket.inputStream.read(buffer)
                    if (n < 0) break
                    lines.push(buffer, n)
                }
            } catch (e: Exception) {
                why = e.message ?: "The link dropped"
            }
            runCatching { socket.close() }
            if (sockets.remove(id, socket)) state(id, false, why)
        }
    }

    private fun openLe(id: String, device: BluetoothDevice) {
        val lines = Lines { say(id, it) }
        val callback = object : BluetoothGattCallback() {
            // descriptors have to be written one at a time
            private val waiting = LinkedList<BluetoothGattDescriptor>()

            private fun drop(gatt: BluetoothGatt, why: String) {
                gatt.close()
                if (gatts.remove(id, gatt)) state(id, false, why)
            }

            private fun subscribeNext(gatt: BluetoothGatt) {
                val d = waiting.poll() ?: return state(id, true)
                if (!gatt.writeDescriptor(d)) drop(gatt, "Could not listen to the board")
            }

            override fun onConnectionStateChange(gatt: BluetoothGatt, status: Int, newState: Int) {
                if (newState == BluetoothProfile.STATE_CONNECTED && status == BluetoothGatt.GATT_SUCCESS) {
                    if (!gatt.requestMtu(247)) gatt.discoverServices()
                } else if (newState == BluetoothProfile.STATE_DISCONNECTED) {
                    drop(gatt, "The board went away")
                }
            }

            override fun onMtuChanged(gatt: BluetoothGatt, size: Int, status: Int) {
                gatt.discoverServices()
            }

            override fun onServicesDiscovered(gatt: BluetoothGatt, status: Int) {
                for (service in gatt.services) {
                    if (service.uuid != UART && service.uuid != HM10) continue
                    for (c in service.characteristics) {
                        val indicate = c.properties and BluetoothGattCharacteristic.PROPERTY_INDICATE != 0
                        val notify = c.properties and BluetoothGattCharacteristic.PROPERTY_NOTIFY != 0
                        if (!indicate && !notify) continue
                        gatt.setCharacteristicNotification(c, true)
                        val d = c.getDescriptor(NOTIFY) ?: continue
                        d.value = if (notify) BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE
                        else BluetoothGattDescriptor.ENABLE_INDICATION_VALUE
                        waiting.add(d)
                    }
                }
                if (waiting.isEmpty()) drop(gatt, "This device does not send Orion data") else subscribeNext(gatt)
            }

            override fun onDescriptorWrite(gatt: BluetoothGatt, descriptor: BluetoothGattDescriptor, status: Int) {
                subscribeNext(gatt)
            }

            override fun onCharacteristicChanged(gatt: BluetoothGatt, characteristic: BluetoothGattCharacteristic) {
                val value = characteristic.value ?: return
                lines.push(value, value.size)
            }
        }
        gatts[id] = device.connectGatt(context, false, callback, BluetoothDevice.TRANSPORT_LE)
            ?: throw IllegalStateException("Could not connect over Bluetooth")
    }

    /** Close one board, or every board when the id is empty. */
    fun close(id: String) {
        val ids = if (id.isEmpty()) gatts.keys + sockets.keys else setOf(id)
        for (key in ids) {
            gatts.remove(key)?.let { it.disconnect(); it.close(); state(key, false) }
            sockets.remove(key)?.let { runCatching { it.close() }; state(key, false) }
        }
    }
}
