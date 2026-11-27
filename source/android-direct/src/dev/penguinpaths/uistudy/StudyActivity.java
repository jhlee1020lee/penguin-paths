package dev.penguinpaths.uistudy;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Insets;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

public final class StudyActivity extends Activity {
    private static final String ENTRY = "https://penguin-study.invalid/index.html";
    private static final int SAVE_GAME = 72;
    private WebView browser;
    private FrameLayout viewport;
    private boolean backPending;
    private boolean recovery;

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        viewport = new FrameLayout(this);
        viewport.setBackgroundColor(getColor(R.color.ocean));
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            viewport.setOnApplyWindowInsetsListener((view, windowInsets) -> {
                Insets bars = windowInsets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        setContentView(viewport);
        String failed = getPreferences(MODE_PRIVATE).getString("failed_engine", null);
        if (failed != null && failed.equals(engineKey())) showRecovery(); else openInApp();
    }

    private String engineKey() {
        try {
            PackageInfo info = WebView.getCurrentWebViewPackage();
            return info == null ? "unavailable" : info.packageName + "/" + info.versionName + "/" + BuildInfo.DIGEST;
        } catch (RuntimeException absent) { return "unavailable"; }
    }

    private void openInApp() {
        recovery = false;
        backPending = false;
        viewport.removeAllViews();
        getPreferences(MODE_PRIVATE).edit().remove("failed_engine").apply();
        try {
            browser = new WebView(this);
            WebSettings options = browser.getSettings();
            options.setJavaScriptEnabled(true);
            options.setDomStorageEnabled(true);
            options.setUseWideViewPort(true);
            options.setAllowFileAccess(false);
            options.setAllowContentAccess(false);
            options.setBlockNetworkLoads(true);
            browser.setBackgroundColor(getColor(R.color.ocean));
            browser.setWebViewClient(new WebViewClient() {
                @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                    if (ENTRY.equals(request.getUrl().toString()) && "GET".equals(request.getMethod())) {
                        try {
                            return new WebResourceResponse("text/html", "UTF-8", getAssets().open("index.html"));
                        } catch (IOException problem) {
                            return new WebResourceResponse("text/plain", "UTF-8", 404, "Missing", null,
                                    new ByteArrayInputStream(new byte[0]));
                        }
                    }
                    String scheme = request.getUrl().getScheme();
                    if ("about".equals(scheme) || "data".equals(scheme) || "blob".equals(scheme)) return null;
                    return new WebResourceResponse("text/plain", "UTF-8", 403, "Offline", null,
                            new ByteArrayInputStream(new byte[0]));
                }

                @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                    if (request.isForMainFrame()) return !ENTRY.equals(request.getUrl().toString());
                    String scheme = request.getUrl().getScheme();
                    return !("about".equals(scheme) || "data".equals(scheme) || "blob".equals(scheme));
                }

                @Override public void onPageFinished(WebView view, String url) {
                    if (ENTRY.equals(url)) checkGameLoaded(view, false);
                }

                @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                    if (view == browser) showRecovery();
                    return true;
                }
            });
            viewport.addView(browser, new FrameLayout.LayoutParams(-1, -1));
            browser.loadUrl(ENTRY);
        } catch (android.util.AndroidRuntimeException unavailable) {
            showRecovery();
        }
    }

    private void checkGameLoaded(WebView view, boolean retry) {
        view.postDelayed(() -> {
            if (browser != view || isFinishing() || isDestroyed()) return;
            view.evaluateJavascript("typeof window.studyBack === 'function' && typeof HuddleEngine !== 'undefined'", result -> {
                if (browser != view || "true".equals(result)) return;
                if (retry) showRecovery(); else checkGameLoaded(view, true);
            });
        }, retry ? 10000 : 3000);
    }

    private void releaseBrowser() {
        if (browser == null) return;
        WebView old = browser;
        browser = null;
        viewport.removeView(old);
        old.destroy();
    }

    private int dp(int units) {
        return (int) (units * getResources().getDisplayMetrics().density + 0.5f);
    }

    private void showRecovery() {
        if (isFinishing() || isDestroyed() || recovery) return;
        recovery = true;
        backPending = false;
        releaseBrowser();
        viewport.removeAllViews();
        getPreferences(MODE_PRIVATE).edit().putString("failed_engine", engineKey()).apply();
        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(true);
        LinearLayout stack = new LinearLayout(this);
        stack.setOrientation(LinearLayout.VERTICAL);
        stack.setGravity(Gravity.CENTER_VERTICAL);
        stack.setPadding(dp(26), dp(28), dp(26), dp(28));
        scroll.addView(stack);
        viewport.addView(scroll, new FrameLayout.LayoutParams(-1, -1));
        TextView title = new TextView(this);
        title.setText("Open Penguin Paths");
        title.setTextSize(29);
        title.setTextColor(0xfff6f6eb);
        title.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        stack.addView(title);
        TextView body = new TextView(this);
        body.setText("Android’s game view closed. You can play the full game offline in a browser on this device. Browser progress is saved separately. Your in-app progress is kept.");
        body.setTextSize(16);
        body.setTextColor(0xffd7eceb);
        body.setPadding(0, dp(12), 0, dp(21));
        stack.addView(body);
        addButton(stack, "Play in browser", this::chooseBrowser, true);
        addButton(stack, "Save offline game", this::chooseFile, false);
        addButton(stack, "WebView settings", this::providerSettings, false);
        addButton(stack, "Try in app", this::openInApp, false);
    }

    private void addButton(LinearLayout parent, String text, Runnable action, boolean primary) {
        Button button = new Button(this);
        button.setText(text);
        button.setTextSize(16);
        button.setAllCaps(false);
        button.setContentDescription(text);
        button.setTextColor(primary ? 0xff0d4149 : 0xffe9f8f5);
        button.setBackgroundTintList(android.content.res.ColorStateList.valueOf(primary ? 0xffffd59e : 0xff27626c));
        button.setMinHeight(dp(48));
        button.setOnClickListener(v -> action.run());
        parent.addView(button, new LinearLayout.LayoutParams(-1, -2));
    }

    private void chooseBrowser() {
        Intent query = new Intent(Intent.ACTION_VIEW, Uri.parse("http://127.0.0.1/"));
        query.addCategory(Intent.CATEGORY_BROWSABLE);
        PackageManager manager = getPackageManager();
        List<ResolveInfo> eligible = new ArrayList<>();
        for (ResolveInfo app : manager.queryIntentActivities(query, PackageManager.MATCH_DEFAULT_ONLY)) {
            String packageName = app.activityInfo.packageName;
            if (packageName.equals(getPackageName()) || packageName.contains("webview.shell") ||
                    packageName.contains("webview_shell")) continue;
            boolean duplicate = false;
            for (ResolveInfo other : eligible) if (packageName.equals(other.activityInfo.packageName)) duplicate = true;
            if (!duplicate) eligible.add(app);
        }
        if (eligible.isEmpty()) {
            new AlertDialog.Builder(this).setTitle("Choose a browser")
                    .setMessage("No browser that opens local web addresses is available. Save a copy to open later in a browser.")
                    .setPositiveButton("Save offline game", (d, n) -> chooseFile())
                    .setNegativeButton("Back", null).show();
            return;
        }
        if (eligible.size() == 1) { openBrowser(eligible.get(0)); return; }
        Collections.sort(eligible, new ResolveInfo.DisplayNameComparator(manager));
        String[] labels = new String[eligible.size()];
        for (int i = 0; i < eligible.size(); i++) labels[i] = eligible.get(i).loadLabel(manager).toString();
        new AlertDialog.Builder(this).setTitle("Choose a browser").setItems(labels, (dialog, selected) ->
                openBrowser(eligible.get(selected))).setNegativeButton("Back", null).show();
    }

    private void openBrowser(ResolveInfo app) {
        try {
            Uri local = OfflineGame.open(this);
            Intent open = new Intent(Intent.ACTION_VIEW, local).addCategory(Intent.CATEGORY_BROWSABLE);
            open.setClassName(app.activityInfo.packageName, app.activityInfo.name);
            startActivity(open);
        } catch (IOException | ActivityNotFoundException | SecurityException problem) {
            new AlertDialog.Builder(this).setTitle("Browser unavailable")
                    .setMessage("The local game address could not open. You can save the game to this device.")
                    .setPositiveButton("Save offline game", (d, n) -> chooseFile())
                    .setNegativeButton("Back", null).show();
        }
    }

    private void chooseFile() {
        Intent create = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE);
        create.setType("text/html");
        create.putExtra(Intent.EXTRA_TITLE, "Penguin-Paths.html");
        try { startActivityForResult(create, SAVE_GAME); }
        catch (ActivityNotFoundException unavailable) { message("No file picker is available."); }
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request != SAVE_GAME || result != RESULT_OK || data == null || data.getData() == null) return;
        Uri destination = data.getData();
        new Thread(() -> {
            try (InputStream source = getAssets().open("index.html");
                 OutputStream target = getContentResolver().openOutputStream(destination, "wt")) {
                if (target == null) throw new IOException();
                OfflineGame.copy(source, target);
            } catch (IOException | SecurityException problem) {
                runOnUiThread(() -> message("The file could not be saved."));
                return;
            }
            runOnUiThread(() -> message("Game saved. Open the HTML file in a browser to play."));
        }, "game-file-export").start();
    }

    private void providerSettings() {
        try {
            PackageInfo info = WebView.getCurrentWebViewPackage();
            if (info != null) {
                startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + info.packageName)));
                return;
            }
            startActivity(new Intent(Settings.ACTION_WEBVIEW_SETTINGS));
        } catch (RuntimeException unavailable) { message("WebView settings are unavailable on this device."); }
    }

    private void message(String text) { Toast.makeText(this, text, Toast.LENGTH_LONG).show(); }

    @Override public void onBackPressed() {
        if (browser == null) { super.onBackPressed(); return; }
        if (backPending) return;
        backPending = true;
        final WebView origin = browser;
        origin.evaluateJavascript("typeof window.studyBack === 'function' && window.studyBack() === true", result -> {
            backPending = false;
            if (browser == origin && !"true".equals(result) && !isFinishing() && !isDestroyed()) finish();
        });
    }

    @Override protected void onPause() { if (browser != null) browser.onPause(); super.onPause(); }
    @Override protected void onResume() { super.onResume(); if (browser != null) browser.onResume(); }
    @Override protected void onDestroy() { releaseBrowser(); super.onDestroy(); }
}
