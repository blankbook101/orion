package app.orion.ble

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.pm.ActivityInfo
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothGatt
import android.bluetooth.BluetoothGattCallback
import android.bluetooth.BluetoothGattCharacteristic
import android.bluetooth.BluetoothGattDescriptor
import android.bluetooth.BluetoothGattServer
import android.bluetooth.BluetoothGattServerCallback
import android.bluetooth.BluetoothGattService
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothProfile
import android.bluetooth.le.AdvertiseCallback
import android.bluetooth.le.AdvertiseData
import android.bluetooth.le.AdvertiseSettings
import android.bluetooth.le.ScanCallback
import android.bluetooth.le.ScanFilter
import android.bluetooth.le.ScanResult
import android.bluetooth.le.ScanSettings
import android.content.Context
import android.os.Build
import android.os.ParcelUuid
import app.tauri.PermissionState
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.Permission
import app.tauri.annotation.PermissionCallback
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSArray
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import java.io.ByteArrayOutputStream
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CountDownLatch
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.Semaphore
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread

// the same identifiers as core/src/ble.rs
private val SERVICE: UUID = UUID.fromString("6f72696f-6e00-4000-8000-000000000001")
private val RX: UUID = UUID.fromString("6f72696f-6e00-4000-8000-000000000002")
private val TX: UUID = UUID.fromString("6f72696f-6e00-4000-8000-000000000003")
private val CCCD: UUID = UUID.fromString("00002902-0000-1000-8000-00805f9b34fb")
private const val CHUNK = 180
private const val MAX_LINE = 16000
private const val NEWLINE: Byte = 10 // '\n'

@InvokeArg
class ReplyArgs {
    lateinit var client: String
    lateinit var line: String
}

@InvokeArg
class ExchangeArgs {
    lateinit var device: String
    lateinit var line: String
}

@InvokeArg
class OrientArgs {
    var mode: String = "any"
}

@InvokeArg
class BoardArgs {
    var device: String = ""
}

private class Incoming(val client: String, val line: String)

@SuppressLint("MissingPermission")
@Suppress("DEPRECATION") // the older GATT calls are the ones that work on every Android version
@TauriPlugin(
    permissions = [
        Permission(
            strings = [
                Manifest.permission.BLUETOOTH_SCAN,
                Manifest.permission.BLUETOOTH_ADVERTISE,
                Manifest.permission.BLUETOOTH_CONNECT
            ],
            alias = "nearby"
        ),
        Permission(strings = [Manifest.permission.ACCESS_FINE_LOCATION], alias = "location")
    ]
)
class BlePlugin(private val activity: Activity) : Plugin(activity) {
    private var server: BluetoothGattServer? = null
    private var advertising: AdvertiseCallback? = null
    private val incoming = LinkedBlockingQueue<Incoming>()
    private val buffers = ConcurrentHashMap<String, ByteArrayOutputStream>()
    private val clients = ConcurrentHashMap<String, BluetoothDevice>()
    private val mtus = ConcurrentHashMap<String, Int>()
    private val found = ConcurrentHashMap<String, BluetoothDevice>()
    private val sent = Semaphore(0)
    private val sending = Any()
    private val linking = Any()
    private val boards = Boards(activity)

    private fun manager() = activity.getSystemService(Context.BLUETOOTH_SERVICE) as BluetoothManager

    private fun adapter(): BluetoothAdapter {
        val a = manager().adapter ?: throw IllegalStateException("This device has no Bluetooth")
        if (!a.isEnabled) throw IllegalStateException("Turn Bluetooth on, then try again")
        return a
    }

    private fun permissionAlias() = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) "nearby" else "location"

    /** Ask for the Bluetooth permission the first time it is needed. */
    @Command
    fun prepare(invoke: Invoke) {
        if (getPermissionState(permissionAlias()) == PermissionState.GRANTED) invoke.resolve(JSObject())
        else requestPermissionForAlias(permissionAlias(), invoke, "permissionAnswered")
    }

    @PermissionCallback
    fun permissionAnswered(invoke: Invoke) {
        if (getPermissionState(permissionAlias()) == PermissionState.GRANTED) invoke.resolve(JSObject())
        else invoke.reject("Allow Nearby devices for Orion in the phone's app settings")
    }

    // ---------- being visible: GATT server and advertising ----------

    private fun chunkFor(device: String) = minOf(CHUNK, (mtus[device] ?: 23) - 3)

    private fun receive(device: BluetoothDevice, value: ByteArray) {
        val buffer = buffers.getOrPut(device.address) { ByteArrayOutputStream() }
        synchronized(buffer) {
            buffer.write(value, 0, value.size)
            if (buffer.size() > MAX_LINE) buffer.reset()
            if (value.isNotEmpty() && value.last() == NEWLINE && buffer.size() > 0) {
                incoming.offer(Incoming(device.address, buffer.toString("UTF-8").trim()))
                buffer.reset()
            }
        }
    }

    private val serverCallback = object : BluetoothGattServerCallback() {
        var added: CountDownLatch? = null

        override fun onServiceAdded(status: Int, service: BluetoothGattService) {
            added?.countDown()
        }

        override fun onConnectionStateChange(device: BluetoothDevice, status: Int, newState: Int) {
            if (newState == BluetoothProfile.STATE_DISCONNECTED) {
                buffers.remove(device.address)
                clients.remove(device.address)
                mtus.remove(device.address)
            }
        }

        override fun onMtuChanged(device: BluetoothDevice, mtu: Int) {
            mtus[device.address] = mtu
        }

        override fun onCharacteristicWriteRequest(
            device: BluetoothDevice, requestId: Int, characteristic: BluetoothGattCharacteristic,
            preparedWrite: Boolean, responseNeeded: Boolean, offset: Int, value: ByteArray
        ) {
            clients[device.address] = device
            if (responseNeeded) server?.sendResponse(device, requestId, BluetoothGatt.GATT_SUCCESS, offset, value)
            if (characteristic.uuid == RX) receive(device, value)
        }

        override fun onExecuteWrite(device: BluetoothDevice, requestId: Int, execute: Boolean) {
            server?.sendResponse(device, requestId, BluetoothGatt.GATT_SUCCESS, 0, null)
        }

        override fun onDescriptorWriteRequest(
            device: BluetoothDevice, requestId: Int, descriptor: BluetoothGattDescriptor,
            preparedWrite: Boolean, responseNeeded: Boolean, offset: Int, value: ByteArray
        ) {
            if (responseNeeded) server?.sendResponse(device, requestId, BluetoothGatt.GATT_SUCCESS, offset, value)
        }

        override fun onNotificationSent(device: BluetoothDevice, status: Int) {
            sent.release()
        }
    }

    private fun shutDown() {
        advertising?.let { manager().adapter?.bluetoothLeAdvertiser?.stopAdvertising(it) }
        advertising = null
        server?.close()
        server = null
        incoming.clear()
        buffers.clear()
        clients.clear()
    }

    private fun startServer() {
        shutDown()
        val advertiser = adapter().bluetoothLeAdvertiser
            ?: throw IllegalStateException("This phone cannot be made visible over Bluetooth")
        val gatt = manager().openGattServer(activity, serverCallback)
            ?: throw IllegalStateException("Bluetooth could not start")
        server = gatt

        val service = BluetoothGattService(SERVICE, BluetoothGattService.SERVICE_TYPE_PRIMARY)
        service.addCharacteristic(
            BluetoothGattCharacteristic(
                RX, BluetoothGattCharacteristic.PROPERTY_WRITE, BluetoothGattCharacteristic.PERMISSION_WRITE
            )
        )
        val tx = BluetoothGattCharacteristic(
            TX, BluetoothGattCharacteristic.PROPERTY_NOTIFY, BluetoothGattCharacteristic.PERMISSION_READ
        )
        tx.addDescriptor(
            BluetoothGattDescriptor(
                CCCD, BluetoothGattDescriptor.PERMISSION_READ or BluetoothGattDescriptor.PERMISSION_WRITE
            )
        )
        service.addCharacteristic(tx)
        val added = CountDownLatch(1)
        serverCallback.added = added
        gatt.addService(service)
        if (!added.await(3, TimeUnit.SECONDS)) throw IllegalStateException("Bluetooth could not start")

        val started = CountDownLatch(1)
        var error = 0
        val callback = object : AdvertiseCallback() {
            override fun onStartSuccess(settingsInEffect: AdvertiseSettings) {
                started.countDown()
            }

            override fun onStartFailure(errorCode: Int) {
                error = errorCode
                started.countDown()
            }
        }
        val settings = AdvertiseSettings.Builder()
            .setAdvertiseMode(AdvertiseSettings.ADVERTISE_MODE_LOW_LATENCY)
            .setConnectable(true)
            .build()
        // the name travels in the "hello" reply, not in the small advertisement
        val data = AdvertiseData.Builder().setIncludeDeviceName(false).addServiceUuid(ParcelUuid(SERVICE)).build()
        advertiser.startAdvertising(settings, data, callback)
        advertising = callback
        if (!started.await(3, TimeUnit.SECONDS) || error != 0) {
            shutDown()
            throw IllegalStateException("This phone would not become visible (error $error)")
        }
    }

    /** Run slow work off the main thread and report the outcome. */
    private fun background(invoke: Invoke, work: () -> JSObject) {
        thread {
            try {
                invoke.resolve(work())
            } catch (e: Exception) {
                invoke.reject(e.message ?: "Bluetooth failed")
            }
        }
    }

    @Command
    fun start(invoke: Invoke) = background(invoke) {
        startServer()
        JSObject()
    }

    @Command
    fun stop(invoke: Invoke) = background(invoke) {
        shutDown()
        JSObject()
    }

    /** The next line another device wrote to us, or nothing after a short wait. */
    @Command
    fun next(invoke: Invoke) = background(invoke) {
        val result = JSObject()
        incoming.poll(1, TimeUnit.SECONDS)?.let {
            result.put("client", it.client)
            result.put("line", it.line)
        }
        result
    }

    @Command
    fun reply(invoke: Invoke) {
        val args = invoke.parseArgs(ReplyArgs::class.java)
        background(invoke) {
            synchronized(sending) {
                val gatt = server
                val device = clients[args.client]
                val tx = gatt?.getService(SERVICE)?.getCharacteristic(TX)
                if (gatt != null && device != null && tx != null) {
                    val bytes = (args.line + "\n").toByteArray(Charsets.UTF_8)
                    var at = 0
                    while (at < bytes.size) {
                        val end = minOf(at + chunkFor(args.client), bytes.size)
                        sent.drainPermits()
                        tx.value = bytes.copyOfRange(at, end)
                        if (!gatt.notifyCharacteristicChanged(device, tx, false)) break
                        if (!sent.tryAcquire(2, TimeUnit.SECONDS)) break
                        at = end
                    }
                }
            }
            JSObject()
        }
    }

    // ---------- finding and talking to others ----------

    @Command
    fun scan(invoke: Invoke) = background(invoke) {
        val scanner = adapter().bluetoothLeScanner ?: throw IllegalStateException("Turn Bluetooth on, then try again")
        val seen = ConcurrentHashMap<String, BluetoothDevice>()
        var error = 0
        val callback = object : ScanCallback() {
            override fun onScanResult(callbackType: Int, result: ScanResult) {
                seen[result.device.address] = result.device
            }

            override fun onScanFailed(errorCode: Int) {
                error = errorCode
            }
        }
        val filter = ScanFilter.Builder().setServiceUuid(ParcelUuid(SERVICE)).build()
        val settings = ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build()
        scanner.startScan(listOf(filter), settings, callback)
        Thread.sleep(4000)
        scanner.stopScan(callback)
        if (error != 0 && seen.isEmpty()) throw IllegalStateException("Scan failed ($error). Wait a little and retry.")
        found.putAll(seen)
        val devices = JSArray()
        seen.keys.forEach { devices.put(it) }
        JSObject().apply { put("devices", devices) }
    }

    /** Connect, send one line, wait for the reply line that carries the same "rid". */
    private fun talk(device: BluetoothDevice, line: String): String {
        val rid = org.json.JSONObject(line).getString("rid")
        val bytes = (line.trim() + "\n").toByteArray(Charsets.UTF_8)
        val done = CountDownLatch(1)
        val collected = ByteArrayOutputStream()
        var answer: String? = null
        var failure = "The Bluetooth link dropped. Move closer and try again."
        var mtu = 23
        var at = 0

        val callback = object : BluetoothGattCallback() {
            fun fail(why: String) {
                failure = why
                done.countDown()
            }

            fun writeNext(gatt: BluetoothGatt) {
                if (at >= bytes.size) return
                val rx = gatt.getService(SERVICE)?.getCharacteristic(RX) ?: return fail("Not an Orion device")
                val end = minOf(at + minOf(CHUNK, mtu - 3), bytes.size)
                rx.value = bytes.copyOfRange(at, end)
                rx.writeType = BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT
                at = end
                if (!gatt.writeCharacteristic(rx)) fail("Could not send over Bluetooth")
            }

            override fun onConnectionStateChange(gatt: BluetoothGatt, status: Int, newState: Int) {
                if (newState == BluetoothProfile.STATE_CONNECTED && status == BluetoothGatt.GATT_SUCCESS) {
                    if (!gatt.requestMtu(247)) gatt.discoverServices()
                } else if (newState == BluetoothProfile.STATE_DISCONNECTED) {
                    done.countDown()
                }
            }

            override fun onMtuChanged(gatt: BluetoothGatt, size: Int, status: Int) {
                if (status == BluetoothGatt.GATT_SUCCESS) mtu = size
                gatt.discoverServices()
            }

            override fun onServicesDiscovered(gatt: BluetoothGatt, status: Int) {
                val tx = gatt.getService(SERVICE)?.getCharacteristic(TX) ?: return fail("Not an Orion device")
                val cccd = tx.getDescriptor(CCCD) ?: return fail("Not an Orion device")
                gatt.setCharacteristicNotification(tx, true)
                cccd.value = BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE
                if (!gatt.writeDescriptor(cccd)) fail("Could not listen over Bluetooth")
            }

            override fun onDescriptorWrite(gatt: BluetoothGatt, descriptor: BluetoothGattDescriptor, status: Int) {
                writeNext(gatt)
            }

            override fun onCharacteristicWrite(
                gatt: BluetoothGatt, characteristic: BluetoothGattCharacteristic, status: Int
            ) {
                if (status == BluetoothGatt.GATT_SUCCESS) writeNext(gatt) else fail("Could not send over Bluetooth")
            }

            override fun onCharacteristicChanged(gatt: BluetoothGatt, characteristic: BluetoothGattCharacteristic) {
                val value = characteristic.value ?: return
                collected.write(value, 0, value.size)
                if (value.isEmpty() || value.last() != NEWLINE) return
                val text = collected.toString("UTF-8").trim()
                collected.reset()
                // a host notifies everyone connected: skip other people's replies
                if (runCatching { org.json.JSONObject(text).optString("rid") }.getOrNull() == rid) {
                    answer = text
                    done.countDown()
                }
            }
        }

        val gatt = device.connectGatt(activity, false, callback, BluetoothDevice.TRANSPORT_LE)
            ?: throw IllegalStateException("Could not connect over Bluetooth")
        try {
            if (!done.await(180, TimeUnit.SECONDS)) failure = "No answer over Bluetooth"
            return answer ?: throw IllegalStateException(failure)
        } finally {
            gatt.disconnect()
            gatt.close()
        }
    }

    @Command
    fun exchange(invoke: Invoke) {
        val args = invoke.parseArgs(ExchangeArgs::class.java)
        background(invoke) {
            val device = found[args.device] ?: throw IllegalStateException("That device is no longer in range")
            val reply = synchronized(linking) { talk(device, args.line) }
            JSObject().apply { put("line", reply) }
        }
    }

    // ---------- games ----------

    /** Turn the screen to suit the game being played. */
    @Command
    fun orient(invoke: Invoke) {
        val mode = invoke.parseArgs(OrientArgs::class.java).mode
        activity.runOnUiThread {
            activity.requestedOrientation = when (mode) {
                "landscape" -> ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
                "portrait" -> ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT
                else -> ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
            }
            invoke.resolve(JSObject())
        }
    }

    // ---------- project boards ----------

    @Command
    fun boardScan(invoke: Invoke) = background(invoke) { boards.scan(adapter()) }

    @Command
    fun boardOpen(invoke: Invoke) {
        val args = invoke.parseArgs(BoardArgs::class.java)
        background(invoke) {
            boards.open(adapter(), args.device)
            JSObject()
        }
    }

    @Command
    fun boardClose(invoke: Invoke) {
        val args = invoke.parseArgs(BoardArgs::class.java)
        background(invoke) {
            boards.close(args.device)
            JSObject()
        }
    }

    @Command
    fun boardNext(invoke: Invoke) = background(invoke) { boards.next() }

    override fun onDestroy() {
        runCatching { boards.close("") }
        runCatching { shutDown() }
    }
}
