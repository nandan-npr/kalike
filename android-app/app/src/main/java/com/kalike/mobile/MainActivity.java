package com.kalike.mobile;

import android.app.Activity;
import android.app.DownloadManager;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Environment;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.widget.FrameLayout;
import android.webkit.CookieManager;
import android.webkit.DownloadListener;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebMessageCompat;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import org.json.JSONObject;

import java.util.Collections;
import java.util.Locale;
import java.util.regex.Pattern;

public final class MainActivity extends Activity {
    private static final int FILE_CHOOSER_REQUEST = 4107;
    private static final String GMAIL_PACKAGE = "com.google.android.gm";
    private static final Pattern EMAIL_PATTERN =
        Pattern.compile("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$");

    private WebView webView;
    private FrameLayout appRoot;
    private ValueCallback<Uri[]> pendingFileChooser;
    private Uri appStartUri;

    @Override
    protected void onCreate(@Nullable Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        Window window = getWindow();
        window.setStatusBarColor(Color.TRANSPARENT);
        window.setNavigationBarColor(Color.TRANSPARENT);
        if (android.os.Build.VERSION.SDK_INT >= 29) {
            window.setStatusBarContrastEnforced(false);
            window.setNavigationBarContrastEnforced(false);
        }
        WindowCompat.setDecorFitsSystemWindows(window, false);

        appStartUri = Uri.parse(BuildConfig.KALIKE_START_URL);

        // The root owns system insets and positions the WebView in the safe
        // content rectangle. Applying padding to WebView itself does not
        // consistently update its CSS viewport on all Android/OEM versions.
        appRoot = new FrameLayout(this);
        appRoot.setBackgroundColor(Color.WHITE);
        appRoot.setClipChildren(false);
        appRoot.setClipToPadding(false);

        webView = new WebView(this);
        webView.setBackgroundColor(Color.WHITE);
        webView.setFitsSystemWindows(false);
        appRoot.addView(webView, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        ));

        View statusBarScrim = new View(this);
        statusBarScrim.setBackgroundColor(Color.rgb(173, 29, 23));
        appRoot.addView(statusBarScrim, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, 0, Gravity.TOP
        ));

        View navigationBarScrim = new View(this);
        navigationBarScrim.setBackgroundColor(Color.rgb(20, 20, 20));
        appRoot.addView(navigationBarScrim, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, 0, Gravity.BOTTOM
        ));

        setContentView(appRoot);
        WindowInsetsControllerCompat insetsController =
            WindowCompat.getInsetsController(window, appRoot);
        insetsController.setAppearanceLightStatusBars(false);
        insetsController.setAppearanceLightNavigationBars(false);

        ViewCompat.setOnApplyWindowInsetsListener(appRoot, (view, windowInsets) -> {
            Insets bars = windowInsets.getInsets(WindowInsetsCompat.Type.systemBars());
            Insets cutout = windowInsets.getInsets(WindowInsetsCompat.Type.displayCutout());
            Insets ime = windowInsets.getInsets(WindowInsetsCompat.Type.ime());
            boolean imeVisible = windowInsets.isVisible(WindowInsetsCompat.Type.ime());

            int[] safe = SafeAreaInsets.calculate(
                bars.left, bars.top, bars.right, bars.bottom,
                cutout.left, cutout.top, cutout.right, cutout.bottom,
                ime.bottom, imeVisible
            );
            int left = safe[0];
            int top = safe[1];
            int right = safe[2];
            int contentBottom = safe[3];
            int navigationBottom = Math.max(bars.bottom, cutout.bottom);

            FrameLayout.LayoutParams webParams =
                (FrameLayout.LayoutParams) webView.getLayoutParams();
            webParams.setMargins(left, top, right, contentBottom);
            webView.setLayoutParams(webParams);

            FrameLayout.LayoutParams statusParams =
                (FrameLayout.LayoutParams) statusBarScrim.getLayoutParams();
            statusParams.height = top;
            statusParams.gravity = Gravity.TOP;
            statusBarScrim.setLayoutParams(statusParams);

            FrameLayout.LayoutParams navigationParams =
                (FrameLayout.LayoutParams) navigationBarScrim.getLayoutParams();
            navigationParams.height = navigationBottom;
            navigationParams.gravity = Gravity.BOTTOM;
            navigationBarScrim.setLayoutParams(navigationParams);

            // Insets are handled once at the native root. WebView does not
            // receive duplicate offsets; IME height is included above.
            return WindowInsetsCompat.CONSUMED;
        });
        ViewCompat.requestApplyInsets(appRoot);

        configureWebView();

        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            showWebViewUpdateRequired();
            return;
        }

        WebViewCompat.addWebMessageListener(
            webView,
            "KALIKENative",
            Collections.singleton(getAppOrigin()),
            (view, message, sourceOrigin, isMainFrame, replyProxy) ->
                handleNativeMessage(message, sourceOrigin, isMainFrame, replyProxy)
        );

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState);
        }
        if (webView.getUrl() == null) {
            webView.loadUrl(BuildConfig.KALIKE_START_URL);
        }
    }

    private String getAppOrigin() {
        return appStartUri.getScheme() + "://" + appStartUri.getAuthority();
    }

    private boolean isAppOrigin(Uri uri) {
        if (uri == null || uri.getScheme() == null || uri.getAuthority() == null) {
            return false;
        }
        return appStartUri.getScheme().equalsIgnoreCase(uri.getScheme())
            && appStartUri.getAuthority().equalsIgnoreCase(uri.getAuthority());
    }

    private void configureWebView() {
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setJavaScriptCanOpenWindowsAutomatically(true);
        settings.setSupportMultipleWindows(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setMediaPlaybackRequiresUserGesture(true);

        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        cookieManager.setAcceptThirdPartyCookies(webView, false);

        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (!request.isForMainFrame()) {
                    return false;
                }
                return handleNavigation(request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return handleNavigation(Uri.parse(url));
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(
                WebView view,
                ValueCallback<Uri[]> filePathCallback,
                FileChooserParams fileChooserParams
            ) {
                if (pendingFileChooser != null) {
                    pendingFileChooser.onReceiveValue(null);
                }
                pendingFileChooser = filePathCallback;

                try {
                    startActivityForResult(fileChooserParams.createIntent(), FILE_CHOOSER_REQUEST);
                    return true;
                } catch (ActivityNotFoundException exception) {
                    pendingFileChooser = null;
                    return false;
                }
            }

            @Override
            public boolean onCreateWindow(
                WebView view,
                boolean isDialog,
                boolean isUserGesture,
                android.os.Message resultMsg
            ) {
                WebView popup = new WebView(MainActivity.this);
                popup.setWebViewClient(new WebViewClient() {
                    @Override
                    public boolean shouldOverrideUrlLoading(WebView popupView, WebResourceRequest request) {
                        openExternal(request.getUrl());
                        popupView.destroy();
                        return true;
                    }

                    @Override
                    public boolean shouldOverrideUrlLoading(WebView popupView, String url) {
                        openExternal(Uri.parse(url));
                        popupView.destroy();
                        return true;
                    }
                });

                WebView.WebViewTransport transport = (WebView.WebViewTransport) resultMsg.obj;
                transport.setWebView(popup);
                resultMsg.sendToTarget();
                return true;
            }
        });

        webView.setDownloadListener((url, userAgent, contentDisposition, mimeType, contentLength) ->
            downloadFile(url, userAgent, contentDisposition, mimeType)
        );
    }

    private boolean handleNavigation(Uri uri) {
        String scheme = uri.getScheme() == null
            ? ""
            : uri.getScheme().toLowerCase(Locale.ROOT);

        if (isAppOrigin(uri)) {
            return false;
        }

        if ("mailto".equals(scheme)) {
            openEmailFromMailto(uri);
            return true;
        }

        if ("http".equals(scheme) || "https".equals(scheme)
            || "tel".equals(scheme) || "sms".equals(scheme)) {
            openExternal(uri);
            return true;
        }

        if (!scheme.isEmpty()) {
            openExternal(uri);
            return true;
        }

        return true;
    }

    private void handleNativeMessage(
        WebMessageCompat message,
        Uri sourceOrigin,
        boolean isMainFrame,
        JavaScriptReplyProxy replyProxy
    ) {
        if (!isMainFrame || sourceOrigin == null
            || !getAppOrigin().equalsIgnoreCase(sourceOrigin.toString())) {
            replyProxy.postMessage("blocked");
            return;
        }

        try {
            JSONObject payload = new JSONObject(message.getData());
            if (!"open-email-draft".equals(payload.optString("type"))) {
                replyProxy.postMessage("unsupported");
                return;
            }

            String recipient = payload.optString("recipient", "").trim();
            String subject = payload.optString("subject", "");
            String body = payload.optString("body", "");

            if (!EMAIL_PATTERN.matcher(recipient).matches()
                || subject.length() > 300
                || body.length() > 12000) {
                replyProxy.postMessage("invalid-draft");
                return;
            }

            openEmailDraft(recipient, subject, body, replyProxy);
        } catch (Exception exception) {
            replyProxy.postMessage("invalid-message");
        }
    }

    private void openEmailFromMailto(Uri uri) {
        String encodedPart = uri.getEncodedSchemeSpecificPart();
        String recipientPart = encodedPart == null
            ? ""
            : encodedPart.split("\\?", 2)[0];
        String recipient = Uri.decode(recipientPart);
        String subject = uri.getQueryParameter("subject");
        String body = uri.getQueryParameter("body");

        if (!EMAIL_PATTERN.matcher(recipient).matches()) {
            Toast.makeText(this, "This email address is not valid.", Toast.LENGTH_SHORT).show();
            return;
        }

        openEmailDraft(
            recipient,
            subject == null ? "" : subject,
            body == null ? "" : body,
            null
        );
    }

    private void openEmailDraft(
        String recipient,
        String subject,
        String body,
        @Nullable JavaScriptReplyProxy replyProxy
    ) {
        Uri mailUri = Uri.fromParts("mailto", recipient, null);

        Intent gmailIntent = buildEmailIntent(mailUri, recipient, subject, body);
        gmailIntent.setPackage(GMAIL_PACKAGE);

        try {
            startActivity(gmailIntent);
            reply(replyProxy, "gmail-compose-opened");
            return;
        } catch (ActivityNotFoundException ignored) {
            // Gmail is not installed or does not expose an email-composer activity.
        }

        Intent chooserIntent = Intent.createChooser(
            buildEmailIntent(mailUri, recipient, subject, body),
            "Choose an email app"
        );

        try {
            startActivity(chooserIntent);
            reply(replyProxy, "email-app-chooser-opened");
        } catch (ActivityNotFoundException exception) {
            Toast.makeText(
                this,
                "No email app is installed on this device.",
                Toast.LENGTH_LONG
            ).show();
            reply(replyProxy, "no-email-app");
        }
    }

    private Intent buildEmailIntent(
        Uri mailUri,
        String recipient,
        String subject,
        String body
    ) {
        Intent intent = new Intent(Intent.ACTION_SENDTO, mailUri);
        intent.putExtra(Intent.EXTRA_EMAIL, new String[]{recipient});
        intent.putExtra(Intent.EXTRA_SUBJECT, subject);
        intent.putExtra(Intent.EXTRA_TEXT, body);
        return intent;
    }

    private void reply(@Nullable JavaScriptReplyProxy replyProxy, String message) {
        if (replyProxy != null) {
            replyProxy.postMessage(message);
        }
    }

    private void openExternal(Uri uri) {
        // The production website still builds Gmail web compose URLs for desktop.
        // Inside this native Android shell, translate those legacy links into a
        // native email Intent so an APK can work before the web release is merged.
        if ("mail.google.com".equalsIgnoreCase(uri.getHost())) {
            GmailComposeLink.Draft draft = GmailComposeLink.parse(uri.toString());
            if (draft == null) {
                Toast.makeText(
                    this,
                    "KALIKE could not read the prepared email draft. Return to the referral and try again.",
                    Toast.LENGTH_LONG
                ).show();
                return;
            }
            openEmailDraft(draft.recipient, draft.subject, draft.body, null);
            return;
        }

        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (ActivityNotFoundException exception) {
            Toast.makeText(
                this,
                "No app is available to open this link.",
                Toast.LENGTH_SHORT
            ).show();
        }
    }

    private void downloadFile(
        String url,
        String userAgent,
        String contentDisposition,
        String mimeType
    ) {
        try {
            Uri downloadUri = Uri.parse(url);
            DownloadManager.Request request = new DownloadManager.Request(downloadUri);
            request.setTitle(android.webkit.URLUtil.guessFileName(url, contentDisposition, mimeType));
            request.setMimeType(mimeType);
            request.setNotificationVisibility(
                DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED
            );
            request.setDestinationInExternalPublicDir(
                Environment.DIRECTORY_DOWNLOADS,
                android.webkit.URLUtil.guessFileName(url, contentDisposition, mimeType)
            );

            String cookie = CookieManager.getInstance().getCookie(url);
            if (cookie != null) {
                request.addRequestHeader("Cookie", cookie);
            }
            if (userAgent != null) {
                request.addRequestHeader("User-Agent", userAgent);
            }

            DownloadManager manager = (DownloadManager) getSystemService(DOWNLOAD_SERVICE);
            manager.enqueue(request);
            Toast.makeText(this, "Download started.", Toast.LENGTH_SHORT).show();
        } catch (Exception exception) {
            Toast.makeText(this, "Could not start the download.", Toast.LENGTH_LONG).show();
        }
    }

    private void showWebViewUpdateRequired() {
        new android.app.AlertDialog.Builder(this)
            .setTitle("Update Android System WebView")
            .setMessage(
                "KALIKE needs an updated Android System WebView to securely connect its native features. "
                    + "Update Android System WebView in Google Play, then reopen KALIKE."
            )
            .setCancelable(false)
            .setPositiveButton("Close", (dialog, which) -> finish())
            .show();
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, @Nullable Intent data) {
        super.onActivityResult(requestCode, resultCode, data);

        if (requestCode == FILE_CHOOSER_REQUEST && pendingFileChooser != null) {
            Uri[] results = WebChromeClient.FileChooserParams.parseResult(resultCode, data);
            pendingFileChooser.onReceiveValue(results);
            pendingFileChooser = null;
        }
    }

    @Override
    protected void onSaveInstanceState(@NonNull Bundle outState) {
        if (webView != null) {
            webView.saveState(outState);
        }
        super.onSaveInstanceState(outState);
    }

    @Override
    @SuppressWarnings("deprecation")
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
            webView.stopLoading();
            webView.setWebChromeClient(null);
            webView.setWebViewClient(null);
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
