package pk.rubylicious.pos;

import android.annotation.SuppressLint;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothSocket;
import android.content.Context;
import android.content.SharedPreferences;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * The connection to one paired Bluetooth Classic printer (SPP). MainActivity asks for the permission before anything
 * here is used, and calls open, write and close one after another on one thread.
 */
@SuppressLint("MissingPermission")
final class BluetoothPrinter {
    private static final UUID SERIAL_SERVICE = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB");
    private static final String ADDRESS = "address";
    /** Android throws away what is still on its way when a connection closes, and it cannot say when all is sent. */
    private static final long WAIT_BEFORE_CLOSE_MS = 1_500;

    private final SharedPreferences saved;
    private final BluetoothAdapter adapter;
    private BluetoothSocket socket;
    private boolean hasWritten;

    BluetoothPrinter(Context context) {
        saved = context.getSharedPreferences("printer", Context.MODE_PRIVATE);
        BluetoothManager manager = context.getSystemService(BluetoothManager.class);
        adapter = manager == null ? null : manager.getAdapter();
    }

    boolean isChosen() {
        return saved.contains(ADDRESS);
    }

    boolean isBluetoothOn() {
        return adapter != null && adapter.isEnabled();
    }

    List<BluetoothDevice> pairedDevices() {
        return new ArrayList<>(adapter.getBondedDevices());
    }

    void choose(BluetoothDevice device) {
        saved.edit().putString(ADDRESS, device.getAddress()).apply();
    }

    void open() throws IOException {
        close();
        String address = saved.getString(ADDRESS, null);
        if (address == null || !isBluetoothOn()) throw new IOException("No printer or Bluetooth is off");
        BluetoothSocket next = adapter.getRemoteDevice(address).createRfcommSocketToServiceRecord(SERIAL_SERVICE);
        try {
            next.connect();
        } catch (IOException notReached) {
            next.close();
            throw notReached;
        }
        socket = next;
        hasWritten = false;
    }

    void write(byte[] bytes) throws IOException {
        if (socket == null) throw new IOException("The printer is not connected");
        hasWritten = true;
        socket.getOutputStream().write(bytes);
    }

    void close() throws IOException {
        if (socket == null) return;
        BluetoothSocket old = socket;
        socket = null;
        try {
            if (hasWritten) Thread.sleep(WAIT_BEFORE_CLOSE_MS);
        } catch (InterruptedException closing) {
            Thread.currentThread().interrupt();
        } finally {
            old.close();
        }
    }
}
