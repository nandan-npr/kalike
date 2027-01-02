package com.kalike.app;

import android.Manifest;
import android.app.Activity;
import android.app.DownloadManager;
import android.content.ActivityNotFoundException;
import android.content.pm.PackageManager;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.view.Gravity;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.SslErrorHandler;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.URLUtil;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

import java.util.Locale;
import java.util.regex.Pattern;

public final class MainActivity extends Activity {
    private static final String GMAIL_PACKAGE = "com.google.android.gm";
    private static final int FILE_CHOOSER_REQUEST = 4107;
    private static final int DOWNLOAD_PERMISSION_REQUEST = 4108;
    private static final Pattern EMAIL_PATTERN =
            Pattern.compile("^[A-Z0-9._%+-]+@[A-Z0-9.-]+\\.[A-Z]{2,}$", Pattern.CASE_INSENSITIVE);

    private WebView webView;
    private ProgressBar progressBar;
    private View offlinePanel;
    private boolean mainFrameLoadFailed;
    private OnBackInvokedCallback backInvokedCallback;
    private ValueCallback<Uri[]> fileChooserCallback;
    private String configuredHost;
    private String pendingDownloadUrl;
    private String pendingDownloadUserAgent;
    private String pendingDownloadDisposition;
    private String pendingDownloadMimeType;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        Uri configuredUri = Uri.parse(BuildConfig.WEB_APP_URL);
        configuredHost = configuredUri.getHost();
        if (!"https".equalsIgnoreCase(configuredUri.getScheme()) || configuredHost == null) {
            Toast.makeText(this, "KALIKE app URL is not configured securely.", Toast.LENGTH_LONG).show();
            finish();
            return;
        }

        Window window = getWindow();
        window.setStatusBarColor(Color.rgb(173, 29, 23));
        window.setNavigationBarColor(Color.rgb(173, 29, 23));
        window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.rgb(173, 29, 23));

        webView = new WebView(this);
        webView.setBackgroundColor(Color.WHITE);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(false);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            settings.setSafeBrowsingEnabled(true);
        }

        String userAgent = settings.getUserAgentString();
        if (!userAgent.contains("KALIKEAndroidApp/")) {
            settings.setUserAgentString(userAgent + " KALIKEAndroidApp/" + BuildConfig.VERSION_NAME);
        }

        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        cookieManager.setAcceptThirdPartyCookies(webView, true);

        progressBar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progressBar.setIndeterminate(false);
        progressBar.setMax(100);
        progressBar.setProgressTintList(android.content.res.ColorStateList.valueOf(Color.rgb(173, 29, 23)));
        progressBar.setProgressBackgroundTintList(android.content.res.ColorStateList.valueOf(Color.TRANSPARENT));

        root.addView(webView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
        ));
        root.addView(progressBar, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                dp(3)
        ));
        offlinePanel = createOfflinePanel();
        root.addView(offlinePanel, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
        ));
        setContentView(root);

        if (Build.VERSION.SDK_INT >= 35) {
            root.setOnApplyWindowInsetsListener((view, insets) -> {
                android.graphics.Insets bars = insets.getInsets(WindowInsets.Type.systemBars());
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return insets;
            });
        }

        webView.setWebViewClient(new KalikeWebViewClient());
        webView.setWebChromeClient(new KalikeChromeClient());
        webView.setDownloadListener((url, downloadUserAgent, contentDisposition, mimeType, contentLength) ->
                handleFileDownload(url, downloadUserAgent, contentDisposition, mimeType));
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
        if (Build.VERSION.SDK_INT >= 33) {
            backInvokedCallback = this::handleBackNavigation;
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    OnBackInvokedDispatcher.PRIORITY_DEFAULT, backInvokedCallback);
        }

        if (savedInstanceState != null && webView.restoreState(savedInstanceState) != null) {
            return;
        }
        webView.loadUrl(BuildConfig.WEB_APP_URL);
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private View createOfflinePanel() {
        LinearLayout panel = new LinearLayout(this);
        panel.setOrientation(LinearLayout.VERTICAL);
        panel.setGravity(Gravity.CENTER);
        panel.setPadding(dp(28), dp(28), dp(28), dp(28));
        panel.setBackgroundColor(Color.WHITE);
        panel.setVisibility(View.GONE);

        TextView title = new TextView(this);
        title.setText("You’re offline");
        title.setTextColor(Color.rgb(48, 42, 37));
        title.setTextSize(22);
        title.setGravity(Gravity.CENTER);
        title.setTypeface(null, android.graphics.Typeface.BOLD);

        TextView message = new TextView(this);
        message.setText("KALIKE couldn’t load this page. Check your internet connection, then try again.");
        message.setTextColor(Color.rgb(105, 98, 90));
        message.setTextSize(14);
        message.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams messageParams = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        messageParams.topMargin = dp(12);

        Button retry = new Button(this);
        retry.setText("Try again");
        retry.setTextColor(Color.WHITE);
        retry.setBackgroundTintList(android.content.res.ColorStateList.valueOf(Color.rgb(173, 29, 23)));
        retry.setOnClickListener(view -> {
            mainFrameLoadFailed = false;
            panel.setVisibility(View.GONE);
            webView.reload();
        });
        LinearLayout.LayoutParams retryParams = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        retryParams.topMargin = dp(20);

        panel.addView(title);
        panel.addView(message, messageParams);
        panel.addView(retry, retryParams);
        return panel;
    }

    private void handleBackNavigation() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            finish();
        }
    }

    private boolean isTrustedHost(String host) {
        if (host == null) return false;
        String normalized = host.toLowerCase(Locale.ROOT);
        return normalized.equals(configuredHost.toLowerCase(Locale.ROOT))
                || normalized.equals("kalike-karnataka.vercel.app")
                || normalized.equals("kalike-rouge.vercel.app")
                || normalized.equals("kalike-nandan-s-projects4.vercel.app")
                || normalized.equals("kalike-git-main-nandan-s-projects4.vercel.app");
    }

    private boolean isTrustedPage(WebView view) {
        if (view == null || view.getUrl() == null) return false;
        Uri current = Uri.parse(view.getUrl());
        return "https".equalsIgnoreCase(current.getScheme()) && isTrustedHost(current.getHost());
    }

    private void installNativeDraftInterceptor(WebView view) {
        String script =
                "(function() {" +
                "  if (window.__kalikeNativeDraftInterceptor) return;" +
                "  window.__kalikeNativeDraftInterceptor = true;" +
                "  var originalOpen = window.open.bind(window);" +
                "  window.open = function(url, target, features) {" +
                "    try {" +
                "      var parsed = new URL(String(url), window.location.href);" +
                "      if (parsed.protocol === 'https:' &&" +
                "          parsed.hostname.toLowerCase() === 'mail.google.com' &&" +
                "          parsed.searchParams.get('view') === 'cm') {" +
                "        var draft = new URLSearchParams();" +
                "        draft.set('to', parsed.searchParams.get('to') || '');" +
                "        draft.set('subject', parsed.searchParams.get('su') || '');" +
                "        draft.set('body', parsed.searchParams.get('body') || '');" +
                "        window.location.href = 'kalike-email://draft?' + draft.toString();" +
                "        return null;" +
                "      }" +
                "    } catch (ignored) {}" +
                "    return originalOpen(url, target, features);" +
                "  };" +
                "})();";
        view.evaluateJavascript(script, null);
    }

    private boolean handleNativeDraft(Uri uri, boolean mainFrame, WebView view) {
        if (!mainFrame || !isTrustedPage(view) || !"draft".equalsIgnoreCase(uri.getHost())) {
            return true;
        }

        openEmailDraft(uri.getQueryParameter("to"), uri.getQueryParameter("subject"),
                uri.getQueryParameter("body"));
        return true;
    }

    private void openEmailDraft(String recipient, String subject, String body) {
        if (recipient == null || !EMAIL_PATTERN.matcher(recipient.trim()).matches()) {
            Toast.makeText(this, "This profile does not have a valid email address.", Toast.LENGTH_LONG).show();
            return;
        }

        String to = recipient.trim();
        String safeSubject = subject == null ? "" : subject.trim();
        String safeBody = body == null ? "" : body;
        if (safeSubject.length() > 500 || safeBody.length() > 12000) {
            Toast.makeText(this, "This email draft is too long to open safely.", Toast.LENGTH_LONG).show();
            return;
        }

        Uri mailtoUri = Uri.fromParts("mailto", to, null);
        Intent gmailIntent = createMailIntent(mailtoUri, to, safeSubject, safeBody);
        gmailIntent.setPackage(GMAIL_PACKAGE);

        try {
            startActivity(gmailIntent);
            return;
        } catch (ActivityNotFoundException ignored) {
            // Offer another installed email app if Gmail is unavailable.
        }

        try {
            startActivity(Intent.createChooser(createMailIntent(mailtoUri, to, safeSubject, safeBody),
                    "Choose an email app"));
        } catch (ActivityNotFoundException exception) {
            Toast.makeText(this, "Install Gmail or another email app to create this draft.",
                    Toast.LENGTH_LONG).show();
        }
    }

    private Intent createMailIntent(Uri mailtoUri, String to, String subject, String body) {
        Intent intent = new Intent(Intent.ACTION_SENDTO);
        intent.setData(mailtoUri);
        intent.putExtra(Intent.EXTRA_EMAIL, new String[]{to});
        intent.putExtra(Intent.EXTRA_SUBJECT, subject);
        intent.putExtra(Intent.EXTRA_TEXT, body);
        return intent;
    }

    private void handleFileDownload(String url, String userAgent,
                                     String contentDisposition, String mimeType) {
        if (!isTrustedPage(webView)) {
            Toast.makeText(this, "This download is not from a trusted KALIKE page.",
                    Toast.LENGTH_LONG).show();
            return;
        }

        Uri downloadUri = Uri.parse(url);
        Uri pageUri = Uri.parse(webView.getUrl());
        if (!"https".equalsIgnoreCase(downloadUri.getScheme())
                || downloadUri.getHost() == null
                || !downloadUri.getHost().equalsIgnoreCase(pageUri.getHost())
                || downloadUri.getPath() == null
                || !downloadUri.getPath().endsWith("/resumes/me/download")) {
            Toast.makeText(this, "KALIKE blocked an untrusted download.", Toast.LENGTH_LONG).show();
            return;
        }

        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q
                && checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE)
                != PackageManager.PERMISSION_GRANTED) {
            pendingDownloadUrl = url;
            pendingDownloadUserAgent = userAgent;
            pendingDownloadDisposition = contentDisposition;
            pendingDownloadMimeType = mimeType;
            requestPermissions(new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE},
                    DOWNLOAD_PERMISSION_REQUEST);
            return;
        }
        enqueueResumeDownload(url, userAgent, contentDisposition, mimeType);
    }

    private void enqueueResumeDownload(String url, String userAgent,
                                       String contentDisposition, String mimeType) {
        String fileName = URLUtil.guessFileName(url, contentDisposition, mimeType);
        if (fileName == null || fileName.trim().isEmpty()) fileName = "resume";
        try {
            DownloadManager.Request request = new DownloadManager.Request(Uri.parse(url));
            String cookie = CookieManager.getInstance().getCookie(url);
            if (cookie != null && !cookie.isEmpty()) request.addRequestHeader("Cookie", cookie);
            String resolvedUserAgent = userAgent == null || userAgent.isEmpty()
                    ? webView.getSettings().getUserAgentString() : userAgent;
            request.addRequestHeader("User-Agent", resolvedUserAgent);
            if (mimeType != null && !mimeType.isEmpty()) request.setMimeType(mimeType);
            request.setTitle(fileName);
            request.setDescription("Downloading your KALIKE resume");
            request.setNotificationVisibility(
                    DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, fileName);

            DownloadManager manager = (DownloadManager) getSystemService(DOWNLOAD_SERVICE);
            if (manager == null) throw new IllegalStateException("Download service is unavailable.");
            manager.enqueue(request);
            Toast.makeText(this, "Resume download started. Check your Downloads folder.",
                    Toast.LENGTH_LONG).show();
        } catch (RuntimeException exception) {
            Toast.makeText(this, "Could not start the resume download. Please try again.",
                    Toast.LENGTH_LONG).show();
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode != DOWNLOAD_PERMISSION_REQUEST) return;

        if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
            enqueueResumeDownload(pendingDownloadUrl, pendingDownloadUserAgent,
                    pendingDownloadDisposition, pendingDownloadMimeType);
        } else {
            Toast.makeText(this, "Storage permission is needed to save the resume in Downloads.",
                    Toast.LENGTH_LONG).show();
        }
        pendingDownloadUrl = null;
        pendingDownloadUserAgent = null;
        pendingDownloadDisposition = null;
        pendingDownloadMimeType = null;
    }

    private void openExternal(Uri uri) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (ActivityNotFoundException exception) {
            Toast.makeText(this, "No app is available to open this link.", Toast.LENGTH_SHORT).show();
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == FILE_CHOOSER_REQUEST && fileChooserCallback != null) {
            Uri[] results = WebChromeClient.FileChooserParams.parseResult(resultCode, data);
            fileChooserCallback.onReceiveValue(results);
            fileChooserCallback = null;
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        if (webView != null) webView.saveState(outState);
        super.onSaveInstanceState(outState);
    }

    @Override
    public void onBackPressed() {
        if (Build.VERSION.SDK_INT < 33) handleBackNavigation();
        else super.onBackPressed();
    }

    @Override
    protected void onDestroy() {
        if (Build.VERSION.SDK_INT >= 33 && backInvokedCallback != null) {
            getOnBackInvokedDispatcher().unregisterOnBackInvokedCallback(backInvokedCallback);
            backInvokedCallback = null;
        }
        if (fileChooserCallback != null) {
            fileChooserCallback.onReceiveValue(null);
            fileChooserCallback = null;
        }
        if (webView != null) {
            webView.stopLoading();
            webView.setWebChromeClient(null);
            webView.setWebViewClient(null);
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    private final class KalikeWebViewClient extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);

            if ("kalike-email".equals(scheme)) {
                return handleNativeDraft(uri, request.isForMainFrame(), view);
            }
            if (!request.isForMainFrame()) return false;

            if ("https".equals(scheme) && "mail.google.com".equalsIgnoreCase(uri.getHost())
                    && "cm".equals(uri.getQueryParameter("view"))) {
                if (!isTrustedPage(view)) return true;
                openEmailDraft(uri.getQueryParameter("to"), uri.getQueryParameter("su"),
                        uri.getQueryParameter("body"));
                return true;
            }

            if ("mailto".equals(scheme)) {
                if (!isTrustedPage(view)) return true;
                String recipient = uri.getEncodedSchemeSpecificPart();
                if (recipient != null) {
                    int queryIndex = recipient.indexOf('?');
                    if (queryIndex >= 0) recipient = recipient.substring(0, queryIndex);
                }
                String subject = uri.getQueryParameter("subject");
                if (subject == null) subject = uri.getQueryParameter("su");
                String body = uri.getQueryParameter("body");
                if (recipient != null) {
                    openEmailDraft(Uri.decode(recipient), subject, body);
                }
                return true;
            }
            if ("tel".equals(scheme)) {
                openExternal(uri);
                return true;
            }
            if ("https".equals(scheme) && isTrustedHost(uri.getHost())) return false;
            if ("https".equals(scheme)) {
                openExternal(uri);
                return true;
            }
            return true;
        }

        @Override
        public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
            super.onPageStarted(view, url, favicon);
            mainFrameLoadFailed = false;
            if (offlinePanel != null) offlinePanel.setVisibility(View.GONE);
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            super.onPageFinished(view, url);
            if (!mainFrameLoadFailed && isTrustedPage(view)) installNativeDraftInterceptor(view);
        }

        @Override
        public void onReceivedSslError(WebView view, SslErrorHandler handler,
                                       android.net.http.SslError error) {
            handler.cancel();
            Toast.makeText(MainActivity.this,
                    "Secure connection failed. Please retry on a trusted network.", Toast.LENGTH_LONG).show();
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            super.onReceivedError(view, request, error);
            if (request.isForMainFrame()) {
                mainFrameLoadFailed = true;
                if (offlinePanel != null) offlinePanel.setVisibility(View.VISIBLE);
            }
        }
    }

    private final class KalikeChromeClient extends WebChromeClient {
        @Override
        public void onProgressChanged(WebView view, int newProgress) {
            progressBar.setProgress(newProgress);
            progressBar.setVisibility(newProgress >= 100 ? View.GONE : View.VISIBLE);
        }

        @Override
        public boolean onShowFileChooser(WebView webView, ValueCallback<Uri[]> callback,
                                         FileChooserParams fileChooserParams) {
            if (fileChooserCallback != null) fileChooserCallback.onReceiveValue(null);
            fileChooserCallback = callback;
            try {
                startActivityForResult(fileChooserParams.createIntent(), FILE_CHOOSER_REQUEST);
                return true;
            } catch (ActivityNotFoundException exception) {
                fileChooserCallback = null;
                callback.onReceiveValue(null);
                Toast.makeText(MainActivity.this, "No file picker is available on this device.",
                        Toast.LENGTH_LONG).show();
                return true;
            }
        }
    }
}
