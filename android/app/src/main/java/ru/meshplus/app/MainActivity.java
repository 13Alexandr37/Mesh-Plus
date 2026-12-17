package ru.meshplus.app;

import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.res.AssetManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.util.Log;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.TextView;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.provider.MediaStore;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.URL;

public class MainActivity extends Activity {

    private static final String TAG = "MESH+";
    private static final int PORT = 8787;
    private static final String BASE = "http://127.0.0.1:" + PORT;
    private static final String PREFS = "meshplus_prefs";
    private static final int FILE_CHOOSER_CODE = 1001;
    private static final String NOTIFY_CHANNEL = "meshplus_reminders";

    private static boolean nodeStarted = false;

    static {
        System.loadLibrary("native-lib");
        System.loadLibrary("node");
    }

    private WebView webView;
    private WebView printWebView;
    private TextView splash;
    private ValueCallback<Uri[]> filePathCallback;

    public native Integer startNodeWithArguments(String[] arguments);

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        WebView.setWebContentsDebuggingEnabled(true);

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(0xFF0E1013);

        splash = new TextView(this);
        splash.setText("MESH+");
        splash.setTextColor(0xFFFFFFFF);
        splash.setTextSize(36);
        splash.setGravity(android.view.Gravity.CENTER);
        root.addView(splash, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        createNotificationChannel();
        webView = new WebView(this);
        webView.setVisibility(View.INVISIBLE);
        webView.addJavascriptInterface(new MeshBridge(), "MeshNative");
        root.addView(webView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        settings.setSupportMultipleWindows(true);
        settings.setJavaScriptCanOpenWindowsAutomatically(true);
        settings.setMediaPlaybackRequiresUserGesture(false);

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return handleUrl(request.getUrl().toString());
            }

            @SuppressWarnings("deprecation")
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return handleUrl(url);
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                view.setVisibility(View.VISIBLE);
                view.evaluateJavascript(
                        "window.open=function(u){location.href=u;return null;};"
                        + "window.__meshCopy=function(t){try{return MeshNative.copy(String(t==null?'':t));}catch(e){return false;}};"
                        + "window.__meshNotify=function(t,b){try{MeshNative.notify(String(t||''),String(b||''));}catch(e){}};"
                        + "window.__meshSaveFile=function(n,c,m){try{return MeshNative.saveFile(String(n||'file.txt'),String(c==null?'':c),String(m||'text/plain'));}catch(e){return false;}};"
                        + "window.__meshPrint=function(t,h){try{MeshNative.printHtml(String(t||'MESH+'),String(h||''));}catch(e){}};", null);
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture,
                                          android.os.Message resultMsg) {
                WebView popup = new WebView(MainActivity.this);
                popup.setWebViewClient(new WebViewClient() {
                    @Override
                    public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest request) {
                        handleUrl(request.getUrl().toString());
                        return true;
                    }

                    @SuppressWarnings("deprecation")
                    @Override
                    public boolean shouldOverrideUrlLoading(WebView v, String url) {
                        handleUrl(url);
                        return true;
                    }

                    @Override
                    public void onPageStarted(WebView v, String url, android.graphics.Bitmap favicon) {
                        if (!url.startsWith(BASE)) {
                            handleUrl(url);
                            v.stopLoading();
                            v.destroy();
                        }
                    }
                });
                WebView.WebViewTransport transport = (WebView.WebViewTransport) resultMsg.obj;
                transport.setWebView(popup);
                resultMsg.sendToTarget();
                return true;
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                             FileChooserParams params) {
                filePathCallback = callback;
                try {
                    Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
                    intent.addCategory(Intent.CATEGORY_OPENABLE);
                    intent.setType("*/*");
                    startActivityForResult(Intent.createChooser(intent, "Выбери файл"),
                            FILE_CHOOSER_CODE);
                    return true;
                } catch (Exception e) {
                    filePathCallback = null;
                    return false;
                }
            }
        });

        if (!nodeStarted) {
            nodeStarted = true;
            startNodeAsync();
        }
        maybeWarnAboutWebView();
        waitForServerThenLoad();
    }

    private void maybeWarnAboutWebView() {
        String userAgent = webView.getSettings().getUserAgentString();
        int chrome = 0;
        java.util.regex.Matcher matcher =
                java.util.regex.Pattern.compile("Chrome/([0-9]+)").matcher(userAgent);
        if (matcher.find()) {
            try {
                chrome = Integer.parseInt(matcher.group(1));
            } catch (Exception ignored) {
            }
        }
        if (chrome >= 80) return;

        new android.app.AlertDialog.Builder(this)
                .setTitle("Обнови Android System WebView")
                .setMessage("Для работы MESH+ нужен системный WebView на базе Chrome 80 или новее. "
                        + "Сейчас: " + (chrome == 0 ? "неизвестно" : chrome)
                        + ". Обнови компонент через Google Play — иначе часть интерфейса может не работать.")
                .setPositiveButton("Обновить", (dialog, which) -> openWebViewStore())
                .setNegativeButton("Продолжить", null)
                .show();
    }

    private void openWebViewStore() {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW,
                    Uri.parse("market://details?id=com.google.android.webview")));
        } catch (Exception e) {
            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(
                    "https://play.google.com/store/apps/details?id=com.google.android.webview")));
        }
    }

    private boolean handleUrl(String url) {
        if (url.startsWith(BASE) || url.startsWith("about:") || url.startsWith("file:")) {
            return false;
        }
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
        } catch (Exception ignored) {
        }
        return true;
    }

    private void startNodeAsync() {
        new Thread(() -> {
            File dir = new File(getFilesDir(), "nodejs-project");
            try {
                if (wasApkUpdated()) {
                    deleteFolderRecursively(dir);
                    copyAssetFolder(getAssets(), "nodejs-project", dir.getAbsolutePath());
                    saveLastUpdateTime();
                }
            } catch (Exception e) {
                Log.e(TAG, "copy assets failed", e);
            }
            startNodeWithArguments(new String[]{"node",
                    new File(dir, "main.js").getAbsolutePath()});
        }, "nodejs-start").start();
    }

    private void waitForServerThenLoad() {
        new Thread(() -> {
            for (int i = 0; i < 240; i++) {
                try (Socket socket = new Socket()) {
                    socket.connect(new InetSocketAddress("127.0.0.1", PORT), 400);
                    runOnUiThread(this::loadApp);
                    return;
                } catch (Exception ignored) {
                }
                SystemClock.sleep(500);
            }
            runOnUiThread(() -> splash.setText("Не удалось запустить сервер. Перезапусти приложение."));
        }, "wait-server").start();
    }

    private void loadApp() {
        splash.setVisibility(View.GONE);
        webView.setVisibility(View.VISIBLE);
        webView.loadUrl(BASE + "/");
        handleDeepLink(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleDeepLink(intent);
    }

    private void handleDeepLink(Intent intent) {
        if (intent == null) return;
        Uri data = intent.getData();
        if (data == null) return;
        if ("dnevnik-mes".equals(data.getScheme())) {
            completeAuth(data.toString());
        }
    }

    private void completeAuth(String callbackUrl) {
        new Thread(() -> {
            HttpURLConnection connection = null;
            try {
                connection = (HttpURLConnection) new URL(BASE + "/api/auth/complete").openConnection();
                connection.setRequestMethod("POST");
                connection.setConnectTimeout(15000);
                connection.setReadTimeout(90000);
                connection.setDoOutput(true);
                connection.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                String body = "{\"url\":" + jsonString(callbackUrl) + "}";
                OutputStream out = connection.getOutputStream();
                out.write(body.getBytes("UTF-8"));
                out.close();
                int code = connection.getResponseCode();
                Log.i(TAG, "auth complete HTTP " + code);
            } catch (Exception e) {
                Log.e(TAG, "auth complete failed", e);
            } finally {
                if (connection != null) connection.disconnect();
            }
            runOnUiThread(() -> webView.reload());
        }, "auth-complete").start();
    }

    private static String jsonString(String value) {
        StringBuilder out = new StringBuilder("\"");
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            switch (c) {
                case '"':
                    out.append("\\\"");
                    break;
                case '\\':
                    out.append("\\\\");
                    break;
                case '\n':
                    out.append("\\n");
                    break;
                case '\r':
                    out.append("\\r");
                    break;
                case '\t':
                    out.append("\\t");
                    break;
                default:
                    if (c < 0x20) {
                        out.append(String.format("\\u%04x", (int) c));
                    } else {
                        out.append(c);
                    }
            }
        }
        return out.append('"').toString();
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == FILE_CHOOSER_CODE) {
            if (filePathCallback != null) {
                Uri[] result = null;
                if (resultCode == RESULT_OK && data != null && data.getData() != null) {
                    result = new Uri[]{data.getData()};
                }
                filePathCallback.onReceiveValue(result);
                filePathCallback = null;
            }
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.destroy();
        }
        super.onDestroy();
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager == null) return;
            NotificationChannel channel = new NotificationChannel(
                    NOTIFY_CHANNEL, "Напоминания о контрольных", NotificationManager.IMPORTANCE_DEFAULT);
            channel.setDescription("Контрольные работы, проверочные и дедлайны цифровых заданий");
            manager.createNotificationChannel(channel);
        }
    }

    @SuppressWarnings("deprecation")
    private void postNotification(String title, String body) {
        try {
            NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager == null) return;
            Notification.Builder builder;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                builder = new Notification.Builder(this, NOTIFY_CHANNEL);
            } else {
                builder = new Notification.Builder(this);
            }
            builder.setSmallIcon(getApplicationInfo().icon)
                    .setContentTitle(title == null || title.isEmpty() ? "MESH+" : title)
                    .setContentText(body == null ? "" : body)
                    .setStyle(new Notification.BigTextStyle().bigText(body == null ? "" : body))
                    .setAutoCancel(true);
            manager.notify((int) (System.currentTimeMillis() & 0x7fffffff), builder.build());
        } catch (Exception e) {
            Log.e(TAG, "notify failed", e);
        }
    }

    private void printHtml(final String title, final String html) {
        runOnUiThread(() -> {
            try {
                final WebView printer = new WebView(this);
                printer.setVisibility(View.INVISIBLE);
                printWebView = printer;
                printer.setWebViewClient(new WebViewClient() {
                    @Override
                    public void onPageFinished(WebView view, String url) {
                        try {
                            PrintManager printManager = (PrintManager) getSystemService(Context.PRINT_SERVICE);
                            if (printManager == null) return;
                            String jobName = (title == null || title.isEmpty() ? "MESH+" : title) + " — MESH+";
                            PrintDocumentAdapter adapter = view.createPrintDocumentAdapter(jobName);
                            printManager.print(jobName, adapter, new PrintAttributes.Builder()
                                    .setMediaSize(PrintAttributes.MediaSize.ISO_A4)
                                    .build());
                        } catch (Exception e) {
                            Log.e(TAG, "print failed", e);
                        }
                    }
                });
                printer.loadDataWithBaseURL(null, html, "text/html", "utf-8", null);
            } catch (Exception e) {
                Log.e(TAG, "printHtml failed", e);
            }
        });
    }

    private final class MeshBridge {
        @JavascriptInterface
        public boolean copy(String text) {
            try {
                ClipboardManager manager = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                if (manager == null) return false;
                manager.setPrimaryClip(ClipData.newPlainText("MESH+", text == null ? "" : text));
                return true;
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public void notify(String title, String body) {
            postNotification(title, body);
        }

        @JavascriptInterface
        public boolean saveFile(String filename, String content, String mime) {
            try {
                String name = filename == null ? "mesh-plus.txt" : filename.replaceAll("[\\\\/:*?\"<>|]", "_");
                byte[] data = (content == null ? "" : content).getBytes("UTF-8");
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.Downloads.DISPLAY_NAME, name);
                    values.put(MediaStore.Downloads.MIME_TYPE, mime == null ? "text/plain" : mime);
                    values.put(MediaStore.Downloads.IS_PENDING, 1);
                    Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                    if (uri == null) return false;
                    try (OutputStream out = getContentResolver().openOutputStream(uri)) {
                        if (out == null) return false;
                        out.write(data);
                    }
                    values.clear();
                    values.put(MediaStore.Downloads.IS_PENDING, 0);
                    getContentResolver().update(uri, values, null, null);
                    return true;
                }
                File dir = getExternalFilesDir(android.os.Environment.DIRECTORY_DOWNLOADS);
                if (dir == null) dir = getFilesDir();
                if (!dir.exists()) dir.mkdirs();
                File outFile = new File(dir, name);
                try (FileOutputStream out = new FileOutputStream(outFile)) {
                    out.write(data);
                }
                return true;
            } catch (Exception e) {
                Log.e(TAG, "saveFile failed", e);
                return false;
            }
        }

        @JavascriptInterface
        public void printHtml(String title, String html) {
            MainActivity.this.printHtml(title, html);
        }
    }

    private boolean wasApkUpdated() {
        SharedPreferences prefs = getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        long previous = prefs.getLong("lastUpdateTime", 0);
        long current = 1;
        try {
            PackageInfo info = getPackageManager().getPackageInfo(getPackageName(), 0);
            current = info.lastUpdateTime;
        } catch (PackageManager.NameNotFoundException e) {
            e.printStackTrace();
        }
        return current != previous;
    }

    private void saveLastUpdateTime() {
        long current = 1;
        try {
            PackageInfo info = getPackageManager().getPackageInfo(getPackageName(), 0);
            current = info.lastUpdateTime;
        } catch (PackageManager.NameNotFoundException e) {
            e.printStackTrace();
        }
        getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .edit().putLong("lastUpdateTime", current).apply();
    }

    private static boolean deleteFolderRecursively(File file) {
        try {
            if (!file.exists()) return true;
            File[] children = file.listFiles();
            boolean ok = true;
            if (children != null) {
                for (File child : children) {
                    ok &= child.isDirectory() ? deleteFolderRecursively(child) : child.delete();
                }
            }
            return ok & file.delete();
        } catch (Exception e) {
            e.printStackTrace();
            return false;
        }
    }

    private static boolean copyAssetFolder(AssetManager assets, String from, String to) {
        try {
            String[] files = assets.list(from);
            boolean ok = true;
            if (files == null || files.length == 0) {
                return copyAsset(assets, from, to);
            }
            new File(to).mkdirs();
            for (String file : files) {
                ok &= copyAssetFolder(assets, from + "/" + file, to + "/" + file);
            }
            return ok;
        } catch (Exception e) {
            e.printStackTrace();
            return false;
        }
    }

    private static boolean copyAsset(AssetManager assets, String from, String to) {
        InputStream in = null;
        OutputStream out = null;
        try {
            in = assets.open(from);
            new File(to).getParentFile().mkdirs();
            out = new FileOutputStream(to);
            byte[] buffer = new byte[8192];
            int read;
            while ((read = in.read(buffer)) != -1) {
                out.write(buffer, 0, read);
            }
            return true;
        } catch (Exception e) {
            e.printStackTrace();
            return false;
        } finally {
            try {
                if (in != null) in.close();
            } catch (IOException ignored) {
            }
            try {
                if (out != null) out.close();
            } catch (IOException ignored) {
            }
        }
    }
}
