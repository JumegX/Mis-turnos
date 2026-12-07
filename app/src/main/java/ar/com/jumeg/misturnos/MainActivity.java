package ar.com.jumeg.misturnos;

import android.app.Activity;
import android.os.Bundle;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.DocumentsContract;
import android.view.View;
import android.webkit.DownloadListener;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.URLUtil;
import android.widget.Toast;
import android.util.Base64;
import android.content.ActivityNotFoundException;
import org.json.JSONObject;
import java.io.OutputStream;

public class MainActivity extends Activity {
    private static final int CHOOSE_FILE = 1201;
    private static final int SAVE_FILE = 1202;
    private WebView web;
    private ValueCallback<Uri[]> upload;
    private byte[] pendingData;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        setContentView(web);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(true);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        web.addJavascriptInterface(new NativeBridge(), "MisTurnosAndroid");
        web.setWebViewClient(new WebViewClient() {
            private boolean openExternal(String uri) {
                if (uri.startsWith("file:///android_asset/") || uri.startsWith("about:")) return false;
                if (uri.startsWith("https://") || uri.startsWith("http://") || uri.startsWith("mailto:")) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(uri))); }
                    catch (Exception ex) { Toast.makeText(MainActivity.this, "No se pudo abrir el enlace", Toast.LENGTH_SHORT).show(); }
                    return true;
                }
                return false;
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return openExternal(request.getUrl().toString());
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return openExternal(url);
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView w, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (upload != null) upload.onReceiveValue(null);
                upload = callback;
                try {
                    startActivityForResult(params.createIntent(), CHOOSE_FILE);
                } catch (ActivityNotFoundException e) {
                    upload = null;
                    Toast.makeText(MainActivity.this, "No hay un selector de archivos disponible", Toast.LENGTH_LONG).show();
                    return false;
                }
                return true;
            }
        });
        web.setDownloadListener((url, userAgent, disposition, mime, length) -> {
            String name = URLUtil.guessFileName(url, disposition, mime);
            if (url.startsWith("blob:")) {
                String js = "(async()=>{try{const r=await fetch(" + JSONObject.quote(url) +
                    ");const b=await r.blob();const rd=new FileReader();" +
                    "rd.onload=()=>MisTurnosAndroid.saveData(String(rd.result).split(',')[1]," +
                    JSONObject.quote(name) + "," + JSONObject.quote(mime == null ? "application/octet-stream" : mime) +
                    ");rd.readAsDataURL(b);}catch(e){console.warn(e);}})();";
                web.evaluateJavascript(js, null);
            } else {
                try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))); }
                catch (Exception ignored) {}
            }
        });
        web.loadUrl("file:///android_asset/index.html");
    }

    private class NativeBridge {
        @JavascriptInterface public void saveData(String base64, String suggestedName, String mimeType) {
            try {
                final byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
                runOnUiThread(() -> {
                    pendingData = bytes;
                    Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                    i.addCategory(Intent.CATEGORY_OPENABLE);
                    i.setType(mimeType == null || mimeType.isEmpty() ? "application/octet-stream" : mimeType);
                    i.putExtra(Intent.EXTRA_TITLE, suggestedName == null ? "MisTurnos.json" : suggestedName);
                    try { startActivityForResult(i, SAVE_FILE); }
                    catch (Exception e) { pendingData = null; Toast.makeText(MainActivity.this, "No se pudo guardar", Toast.LENGTH_SHORT).show(); }
                });
            } catch (Exception ignored) {}
        }
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request == CHOOSE_FILE) {
            if (upload != null) {
                upload.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
                upload = null;
            }
        } else if (request == SAVE_FILE) {
            if (result == RESULT_OK && data != null && data.getData() != null && pendingData != null) {
                try (OutputStream out = getContentResolver().openOutputStream(data.getData())) {
                    if (out != null) {
                        out.write(pendingData);
                        Toast.makeText(this, "Archivo guardado", Toast.LENGTH_SHORT).show();
                    }
                } catch (Exception e) {
                    Toast.makeText(this, "Error al guardar el archivo", Toast.LENGTH_LONG).show();
                }
            }
            pendingData = null;
        }
    }

    @Override public void onBackPressed() {
        if (web != null && web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    @Override protected void onDestroy() {
        if (web != null) web.destroy();
        super.onDestroy();
    }
}