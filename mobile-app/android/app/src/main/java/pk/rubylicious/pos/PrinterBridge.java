package pk.rubylicious.pos;

import android.Manifest;
import android.app.AlertDialog;
import android.bluetooth.BluetoothDevice;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.provider.Settings;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import java.io.IOException;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * What the page can ask of Android: only the printer. The page side is
 * mobile-app/frontend/src/shared/printing/androidSerial.ts.
 */
final class PrinterBridge {
    private static final int NOBODY = -1;

    private final MainActivity activity;
    private final BluetoothPrinter printer;
    /** One step at a time, and never on the thread that draws. */
    private final ExecutorService steps = Executors.newSingleThreadExecutor();
    /** The page's question that waits for the Bluetooth permission. Used only on the main thread. */
    private int waitingForPermission = NOBODY;

    PrinterBridge(MainActivity activity) {
        this.activity = activity;
        printer = new BluetoothPrinter(activity);
    }

    @JavascriptInterface
    public boolean hasPrinter() {
        return printer.isChosen() && isAllowed();
    }

    @JavascriptInterface
    public void ask(int callId, String step, String base64) {
        if ("choose".equals(step)) {
            activity.runOnUiThread(() -> choose(callId));
            return;
        }
        steps.execute(() -> activity.answer(callId, run(step, base64) ? "done" : "failed"));
    }

    private boolean run(String step, String base64) {
        try {
            switch (step) {
                case "open" -> printer.open();
                case "write" -> printer.write(Base64.decode(base64, Base64.DEFAULT));
                case "close" -> printer.close();
                default -> throw new IllegalArgumentException(step);
            }
            return true;
        } catch (IOException | IllegalArgumentException | SecurityException problem) {
            return false;
        }
    }

    private boolean isAllowed() {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.S
                || activity.checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT)
                        == PackageManager.PERMISSION_GRANTED;
    }

    private void choose(int callId) {
        if (!isAllowed()) {
            if (waitingForPermission != NOBODY) activity.answer(waitingForPermission, "cancelled");
            waitingForPermission = callId;
            activity.requestPermissions(new String[] {Manifest.permission.BLUETOOTH_CONNECT}, 1);
            return;
        }
        if (!printer.isBluetoothOn()) {
            activity.answer(callId, "failed");
            return;
        }
        List<BluetoothDevice> devices = printer.pairedDevices();
        AlertDialog.Builder dialog = new AlertDialog.Builder(activity)
                .setTitle(R.string.choose_printer)
                .setOnCancelListener(closed -> activity.answer(callId, "cancelled"))
                .setNegativeButton(R.string.cancel, (box, button) -> box.cancel());
        if (devices.isEmpty()) {
            dialog.setMessage(R.string.no_paired_printer).setPositiveButton(R.string.open_bluetooth, (box, button) -> {
                box.cancel();
                openBluetoothSettings();
            });
        } else {
            String[] names = devices.stream().map(PrinterBridge::nameOf).toArray(String[]::new);
            dialog.setItems(names, (box, index) -> {
                printer.choose(devices.get(index));
                activity.answer(callId, "done");
            });
        }
        dialog.show();
    }

    private static String nameOf(BluetoothDevice device) {
        try {
            String name = device.getName();
            return name == null ? device.getAddress() : name;
        } catch (SecurityException refused) {
            return device.getAddress();
        }
    }

    private void openBluetoothSettings() {
        try {
            activity.startActivity(new Intent(Settings.ACTION_BLUETOOTH_SETTINGS));
        } catch (ActivityNotFoundException none) {
            activity.startActivity(new Intent(Settings.ACTION_SETTINGS));
        }
    }

    void onPermissionAnswer() {
        int callId = waitingForPermission;
        waitingForPermission = NOBODY;
        if (callId == NOBODY) return;
        if (isAllowed()) choose(callId);
        else activity.answer(callId, "failed");
    }

    void stop() {
        steps.execute(() -> run("close", ""));
        steps.shutdown();
    }
}
