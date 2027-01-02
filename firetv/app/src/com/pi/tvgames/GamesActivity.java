package com.pi.tvgames;

import android.app.Activity;
import android.graphics.Color;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

public class GamesActivity extends Activity {
    private static final String HUB_URL = "http://192.168.0.99:8099/tv/";
    private WebView webView;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private boolean loadFailed = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        getWindow().getDecorView().setBackgroundColor(Color.parseColor("#050609"));

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#050609"));
        webView.setFocusable(true);
        webView.setFocusableInTouchMode(true);

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);

        webView.addJavascriptInterface(new TvBridge(), "TvBridge");
        webView.setWebChromeClient(new WebChromeClient());
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(WebView view, String url) {
                loadFailed = false;
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request != null && request.isForMainFrame()) {
                    scheduleRetry();
                }
            }
        });

        setContentView(webView);
        hideSystemUi();
        webView.loadUrl(HUB_URL);
    }

    private void scheduleRetry() {
        if (loadFailed) return;
        loadFailed = true;
        String offlineHtml = "<html><body style='margin:0;background:#050609;color:#e5e7eb;font-family:sans-serif;display:flex;height:100vh;align-items:center;justify-content:center;flex-direction:column'>"
            + "<h1 style='font-weight:400;margin:0 0 12px'>Connecting to TV Games…</h1>"
            + "<p style='color:#9ca3af;margin:0'>Waiting for Raspberry Pi server (192.168.0.99:8099)</p>"
            + "</body></html>";
        webView.loadDataWithBaseURL(null, offlineHtml, "text/html", "utf-8", null);
        handler.postDelayed(() -> {
            if (!isFinishing()) {
                loadFailed = false;
                webView.loadUrl(HUB_URL);
            }
        }, 2500);
    }

    private void hideSystemUi() {
        getWindow().getDecorView().setSystemUiVisibility(
            View.SYSTEM_UI_FLAG_LAYOUT_STABLE
            | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
            | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
            | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
            | View.SYSTEM_UI_FLAG_FULLSCREEN
            | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
        );
    }

    @Override
    protected void onResume() {
        super.onResume();
        hideSystemUi();
        if (webView != null) webView.onResume();
    }

    @Override
    protected void onPause() {
        if (webView != null) webView.onPause();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        int code = event.getKeyCode();
        String mapped = mapKey(code);
        if (mapped != null) {
            if (event.getAction() == KeyEvent.ACTION_DOWN) {
                // Allow repeat for directional keys, ignore repeat for OK/BACK
                boolean isDir = "UP".equals(mapped) || "DOWN".equals(mapped) || "LEFT".equals(mapped) || "RIGHT".equals(mapped);
                if (event.getRepeatCount() == 0 || isDir) {
                    if (webView != null) {
                        webView.evaluateJavascript("window.onTvKey && window.onTvKey('" + mapped + "')", null);
                    }
                }
            }
            return true;
        }
        return super.dispatchKeyEvent(event);
    }

    private String mapKey(int keyCode) {
        switch (keyCode) {
            case KeyEvent.KEYCODE_DPAD_UP: return "UP";
            case KeyEvent.KEYCODE_DPAD_DOWN: return "DOWN";
            case KeyEvent.KEYCODE_DPAD_LEFT: return "LEFT";
            case KeyEvent.KEYCODE_DPAD_RIGHT: return "RIGHT";
            case KeyEvent.KEYCODE_DPAD_CENTER:
            case KeyEvent.KEYCODE_ENTER:
            case KeyEvent.KEYCODE_NUMPAD_ENTER: return "OK";
            case KeyEvent.KEYCODE_BACK:
            case KeyEvent.KEYCODE_ESCAPE: return "BACK";
            case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE: return "MEDIA_PLAY_PAUSE";
            default: return null;
        }
    }

    public class TvBridge {
        @JavascriptInterface
        public void exitApp() {
            handler.post(() -> finish());
        }
    }
}
