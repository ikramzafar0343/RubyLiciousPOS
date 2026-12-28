package pk.rubylicious.pos;

import android.content.res.AssetManager;
import android.net.Uri;
import android.webkit.WebResourceResponse;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Map;

/** Gives the page the files that are inside the app. Nothing else on the phone or on the internet can be reached. */
final class WebFiles {
    /**
     * Google keeps this name for the files of an app, so no website has it. Never change it: the orders on the phone
     * belong to this address.
     */
    static final String HOST = "appassets.androidplatform.net";
    static final String START = "https://" + HOST + "/";

    private static final Map<String, String> TYPES = Map.of(
            "html", "text/html",
            "js", "text/javascript",
            "css", "text/css",
            "woff2", "font/woff2",
            "webp", "image/webp",
            "png", "image/png");
    /** The same rules as on the server (cloud/backend/src/app/phoneApp.ts). */
    private static final Map<String, String> HEADERS = Map.of(
            "Content-Security-Policy",
            "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob:; font-src 'self'; "
                    + "connect-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
            "Referrer-Policy", "no-referrer",
            "X-Content-Type-Options", "nosniff",
            // The files change only with the app, and a kept old one would not fit the new ones.
            "Cache-Control", "no-store");

    private final AssetManager assets;

    WebFiles(AssetManager assets) {
        this.assets = assets;
    }

    WebResourceResponse answer(Uri address) {
        String path = address.getPath();
        if (!"https".equals(address.getScheme()) || !HOST.equals(address.getHost()) || path == null) return missing();
        String file = path.equals("/") ? "/index.html" : path;
        String type = TYPES.get(file.substring(file.lastIndexOf('.') + 1));
        if (type == null || file.contains("..")) return missing();
        try {
            InputStream content = assets.open("web" + file);
            boolean isText = type.startsWith("text/");
            return new WebResourceResponse(type, isText ? "utf-8" : null, 200, "OK", new HashMap<>(HEADERS), content);
        } catch (IOException notThere) {
            return missing();
        }
    }

    private static WebResourceResponse missing() {
        InputStream nothing = new ByteArrayInputStream(new byte[0]);
        return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", new HashMap<>(), nothing);
    }
}
