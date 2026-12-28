package pk.rubylicious.pos;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInfo;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

/** Shows the phone app that is inside this APK. All selling happens in the page and its worker, as in Chrome. */
public final class MainActivity extends Activity {
    /** Older versions of the browser part of Android do not have everything that the page uses. */
    private static final int OLDEST_WEBVIEW = 125;

    private static final int CHOOSE_PHOTO = 2;

    private FrameLayout frame;
    private WebView page;
    private PrinterBridge printer;
    private ValueCallback<Uri[]> photo;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        frame = new FrameLayout(this);
        // The brand stays on the screen until the page has drawn itself over it.
        frame.setBackgroundResource(R.drawable.opening);
        frame.setOnApplyWindowInsetsListener(MainActivity::keepClearOfBars);
        setContentView(frame);
        if (webViewVersion() < OLDEST_WEBVIEW) askForUpdate();
        else openPage();
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void openPage() {
        WebFiles files = new WebFiles(getAssets());
        page = new WebView(this);
        page.setBackgroundColor(Color.TRANSPARENT);
        page.setOverScrollMode(View.OVER_SCROLL_NEVER);
        page.setLongClickable(false);
        WebSettings settings = page.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setTextZoom(100);
        boolean isDebug = (getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
        WebView.setWebContentsDebuggingEnabled(isDebug);
        page.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return files.answer(request.getUrl());
            }

            /** Nothing but the app itself may open in this window. */
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !WebFiles.HOST.equals(request.getUrl().getHost());
            }

            /** Android stops the page of an app when memory is low. What was saved is on the phone, so it opens again. */
            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                closePage();
                openPage();
                return true;
            }
        });
        page.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> chosen, FileChooserParams asked) {
                return choosePhoto(chosen, asked);
            }
        });
        printer = new PrinterBridge(this);
        page.addJavascriptInterface(printer, "rubyAndroid");
        frame.addView(page, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        page.loadUrl(WebFiles.START);
    }

    /** The list of photos is a part of Android. It gives this app only the photo that the person picks. */
    private boolean choosePhoto(ValueCallback<Uri[]> chosen, WebChromeClient.FileChooserParams asked) {
        givePhoto(null);
        photo = chosen;
        try {
            startActivityForResult(asked.createIntent(), CHOOSE_PHOTO);
        } catch (ActivityNotFoundException noPhotoApp) {
            givePhoto(null);
        }
        return true;
    }

    private void givePhoto(Uri[] files) {
        if (photo != null) photo.onReceiveValue(files);
        photo = null;
    }

    @Override
    protected void onActivityResult(int code, int result, Intent answer) {
        if (code == CHOOSE_PHOTO) givePhoto(WebChromeClient.FileChooserParams.parseResult(result, answer));
    }

    private void closePage() {
        if (page == null) return;
        givePhoto(null);
        printer.stop();
        frame.removeView(page);
        page.destroy();
        page = null;
    }

    /** Tells the page how one step of the printer ended. `outcome` is one of three fixed words. */
    void answer(int callId, String outcome) {
        runOnUiThread(() -> {
            if (page != null) page.evaluateJavascript("rubyAndroidAnswer(" + callId + ", '" + outcome + "')", null);
        });
    }

    private static WindowInsets keepClearOfBars(View view, WindowInsets insets) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
            return WindowInsets.CONSUMED;
        }
        return view.onApplyWindowInsets(insets);
    }

    private static int webViewVersion() {
        PackageInfo present = WebView.getCurrentWebViewPackage();
        if (present == null || present.versionName == null) return 0;
        try {
            return Integer.parseInt(present.versionName.split("\\.", 2)[0]);
        } catch (NumberFormatException unknown) {
            return 0;
        }
    }

    private void askForUpdate() {
        new AlertDialog.Builder(this)
                .setTitle(R.string.old_webview_title)
                .setMessage(R.string.old_webview_text)
                .setPositiveButton(R.string.close, (box, button) -> finish())
                .setOnCancelListener(closed -> finish())
                .show();
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        if (printer != null) printer.onPermissionAnswer();
    }

    /** The place in the app is in the address, so going back is the same as in Chrome. The first screen stays open. */
    @SuppressWarnings("deprecation")
    @SuppressLint("GestureBackNavigation")
    @Override
    public void onBackPressed() {
        if (page != null && page.canGoBack()) page.goBack();
        else moveTaskToBack(true);
    }

    @Override
    protected void onDestroy() {
        closePage();
        super.onDestroy();
    }
}
