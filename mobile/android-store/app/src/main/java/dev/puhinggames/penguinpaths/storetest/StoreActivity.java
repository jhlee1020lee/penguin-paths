package dev.puhinggames.penguinpaths.storetest;

import android.app.Activity;
import android.graphics.Insets;
import android.os.Build;
import android.os.Bundle;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import org.json.JSONObject;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Collections;

public final class StoreActivity extends Activity {
    private static final String ORIGIN = "https://penguin-store.invalid";
    private static final String ENTRY = ORIGIN + "/index.html";
    private WebView browser;
    private StoreAdapter store;

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        browser = new WebView(this);
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            browser.setOnApplyWindowInsetsListener((v, w) -> {
                Insets b = w.getInsets(android.view.WindowInsets.Type.systemBars() | android.view.WindowInsets.Type.displayCutout());
                v.setPadding(b.left,b.top,b.right,b.bottom);
                return android.view.WindowInsets.CONSUMED;
            });
        }
        setContentView(browser);
        browser.getSettings().setJavaScriptEnabled(true);
        browser.getSettings().setDomStorageEnabled(true);
        browser.getSettings().setAllowFileAccess(false);
        browser.getSettings().setAllowContentAccess(false);
        browser.getSettings().setBlockNetworkLoads(true);
        browser.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r) {
                if (ENTRY.equals(r.getUrl().toString()) && "GET".equals(r.getMethod())) {
                    try {return new WebResourceResponse("text/html","UTF-8",getAssets().open("index.html"));}
                    catch (IOException e) {return absent();}
                }
                return absent();
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r) {return !ENTRY.equals(r.getUrl().toString());}
        });
        if (BuildConfig.DEBUG && WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            WebViewCompat.addDocumentStartJavaScript(browser,"window.PENGUIN_STAGE_TEST=true;",Collections.singleton(ORIGIN));
        }
        store = new StoreAdapter(this);
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(browser, "PuhingStore", Collections.singleton(ORIGIN),
                (view,message,origin,main,reply) -> {
                    if (!main || !ORIGIN.equals(origin.toString()) || message.getType()!=0) return;
                    try {
                        JSONObject q=new JSONObject(message.getData());
                        String id=q.optString("id","");
                        if(q.optInt("v")==1 && id.matches("[0-9]{1,14}")) store.request(id,q.optString("action"));
                    } catch (Exception ignored) { }
                });
        }
        browser.loadUrl(ENTRY);
    }
    private static WebResourceResponse absent() {
        return new WebResourceResponse("text/plain","UTF-8",404,"Not Found",null,new ByteArrayInputStream(new byte[0]));
    }
    void deliver(JSONObject payload) {
        if (browser==null || isFinishing() || isDestroyed()) return;
        browser.evaluateJavascript("if(window.PuhingStoreReply)window.PuhingStoreReply("+payload.toString()+")",null);
    }
    @Override public void onResume(){super.onResume();if(browser!=null)browser.onResume();if(store!=null)store.refresh();}
    @Override public void onPause(){if(browser!=null)browser.onPause();super.onPause();}
    @Override public void onBackPressed() {
        browser.evaluateJavascript("typeof window.studyBack==='function'&&window.studyBack()", result->{if(!"true".equals(result))finish();});
    }
    @Override public void onDestroy(){if(store!=null)store.close();if(browser!=null){browser.destroy();browser=null;}super.onDestroy();}
}
