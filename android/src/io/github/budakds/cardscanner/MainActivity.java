package io.github.budakds.cardscanner;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import java.io.OutputStream;

/** Shows the Card Scanner site full screen, with the camera, file picking and saving of backups. */
public class MainActivity extends Activity {
  static final String HOST = "budakds.github.io", PATH = "/pokemon-card-scanner/", HOME = "https://" + HOST + PATH;
  static final int CAMERA = 1, PICK = 2, SAVE = 3;
  private WebView web;
  private PermissionRequest waiting;
  private ValueCallback<Uri[]> picking;
  private String saving;

  static boolean ours(Uri u) {
    return u != null && "https".equals(u.getScheme()) && HOST.equals(u.getHost());
  }

  static boolean page(Uri u) {
    return ours(u) && u.getPath() != null && u.getPath().startsWith(PATH);
  }

  @Override protected void onCreate(Bundle state) {
    super.onCreate(state);
    getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    web = new WebView(this);
    web.setBackgroundColor(0xFF050606);
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    s.setMediaPlaybackRequiresUserGesture(false);
    s.setAllowFileAccess(false);
    s.setAllowContentAccess(false);
    s.setTextZoom(100);
    web.addJavascriptInterface(new Bridge(), "AndroidApp");
    web.setWebViewClient(new Client());
    web.setWebChromeClient(new Chrome());
    setContentView(web);
    if (state == null || web.restoreState(state) == null) web.loadUrl(HOME);
  }

  class Client extends WebViewClient {
    private boolean open(Uri u) {
      if (page(u)) return false;
      if ("https".equals(u.getScheme()) || "http".equals(u.getScheme())) {
        try { startActivity(new Intent(Intent.ACTION_VIEW, u).addCategory(Intent.CATEGORY_BROWSABLE)); }
        catch (ActivityNotFoundException e) { toast("No browser was found."); }
      }
      return true;
    }
    @SuppressWarnings("deprecation")
    @Override public boolean shouldOverrideUrlLoading(WebView v, String url) { return open(Uri.parse(url)); }
    @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
      if (!r.isForMainFrame()) return;
      String html = "<meta name=viewport content='width=device-width'><body style='background:#050606;color:#f4f7f6;font:17px sans-serif;display:grid;place-content:center;min-height:90vh;text-align:center;padding:24px'>"
          + "<h2>No connection</h2><p>The app needs the internet the first time it opens.</p>"
          + "<a href='" + HOME + "' style='background:#3ecf9f;color:#04140e;padding:14px 22px;border-radius:12px;text-decoration:none;font-weight:600'>Try again</a>";
      v.loadDataWithBaseURL(null, html, "text/html", "utf-8", null);
    }
  }

  class Chrome extends WebChromeClient {
    @Override public void onPermissionRequest(final PermissionRequest q) {
      runOnUiThread(new Runnable() { public void run() {
        boolean video = false;
        for (String r : q.getResources()) video |= PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r);
        if (!video || !ours(q.getOrigin())) { q.deny(); return; }
        if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) { allow(q); return; }
        if (waiting != null) waiting.deny();
        waiting = q;
        requestPermissions(new String[] {Manifest.permission.CAMERA}, CAMERA);
      }});
    }
    @Override public void onPermissionRequestCanceled(PermissionRequest q) { if (waiting == q) waiting = null; }
    @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
      if (picking != null) picking.onReceiveValue(null);
      picking = cb;
      boolean image = false;
      for (String t : p.getAcceptTypes()) image |= t != null && t.startsWith("image/");
      Intent i = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType(image ? "image/*" : "*/*")
          .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
      try { startActivityForResult(i, PICK); }
      catch (ActivityNotFoundException e) { picking = null; toast("No file app was found."); return false; }
      return true;
    }
  }

  static void allow(PermissionRequest q) { q.grant(new String[] {PermissionRequest.RESOURCE_VIDEO_CAPTURE}); }

  @Override public void onRequestPermissionsResult(int code, String[] names, int[] results) {
    if (code != CAMERA || waiting == null) return;
    PermissionRequest q = waiting;
    waiting = null;
    if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) { allow(q); return; }
    q.deny();
    toast("Camera is off. Turn it on in Settings > Apps > Card Scanner > Permissions.");
  }

  /** Called by the page to save a backup file. */
  class Bridge {
    @JavascriptInterface public void saveFile(final String name, final String text) {
      runOnUiThread(new Runnable() { public void run() {
        if (!page(Uri.parse(String.valueOf(web.getUrl())))) return;
        saving = text;
        Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/json").putExtra(Intent.EXTRA_TITLE, name);
        try { startActivityForResult(i, SAVE); }
        catch (ActivityNotFoundException e) { saving = null; toast("No file app was found."); }
      }});
    }
  }

  @Override protected void onActivityResult(int code, int result, Intent data) {
    if (code == PICK) {
      ValueCallback<Uri[]> cb = picking;
      picking = null;
      if (cb == null) return;
      Uri[] out = null;
      if (result == RESULT_OK && data != null) {
        if (data.getClipData() != null) {
          out = new Uri[data.getClipData().getItemCount()];
          for (int i = 0; i < out.length; i++) out[i] = data.getClipData().getItemAt(i).getUri();
        } else if (data.getData() != null) out = new Uri[] {data.getData()};
      }
      cb.onReceiveValue(out);
    } else if (code == SAVE) {
      String text = saving;
      saving = null;
      if (result != RESULT_OK || data == null || data.getData() == null) return;
      if (text == null) { toast("The backup was not saved. Please try again."); return; }
      try (OutputStream o = getContentResolver().openOutputStream(data.getData())) {
        o.write(text.getBytes("UTF-8"));
        toast("Backup saved.");
      } catch (Exception e) { toast("The backup could not be saved."); }
    }
  }

  void toast(String t) { Toast.makeText(this, t, Toast.LENGTH_LONG).show(); }

  /** Back closes an open card first, then goes back in the app, then leaves it. */
  @Override public void onBackPressed() {
    web.evaluateJavascript("(function(){var d=document.querySelector('dialog[open]');if(d){d.close();return true}return false})()", new ValueCallback<String>() {
      public void onReceiveValue(String closed) {
        if ("true".equals(closed)) return;
        if (web.canGoBack()) web.goBack(); else moveTaskToBack(true);
      }
    });
  }

  @Override protected void onSaveInstanceState(Bundle b) { super.onSaveInstanceState(b); web.saveState(b); }
  @Override protected void onPause() { web.onPause(); super.onPause(); }
  @Override protected void onResume() { super.onResume(); web.onResume(); }
  @Override protected void onDestroy() { web.destroy(); super.onDestroy(); }
}
