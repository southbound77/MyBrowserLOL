package com.southbound77.mybrowserlol

import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlertDialog
import android.app.DownloadManager
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.Message
import android.text.InputType
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.webkit.*
import android.widget.*
import lol.core.Pixels
import lol.core.Reply
import lol.core.Router
import lol.core.js
import java.io.ByteArrayInputStream
import java.io.File
import java.io.InputStream
import kotlin.math.max

private const val HOME = "https://mybrowserlol.internal"

class MainActivity : Activity() {
    private class Tab(val id: Int, val web: WebView, var from: Tab? = null) // from: the tab that opened this one

    private lateinit var root: FrameLayout
    private lateinit var ui: WebView            // search, results, settings: our own pages only
    private lateinit var browser: LinearLayout  // the page viewer
    private lateinit var pages: FrameLayout
    private lateinit var address: EditText
    private lateinit var progress: ProgressBar
    private lateinit var router: Router
    private val tabs = ArrayList<Tab>()
    private var current: Tab? = null
    private var nextId = 1
    private var filePick: ValueCallback<Array<Uri>>? = null
    private var fullscreen: Pair<View, WebChromeClient.CustomViewCallback>? = null
    private val dp get() = resources.displayMetrics.density

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        router = Router(File(cacheDir, "pics"), { n -> assets.open(n).use { it.readBytes() } }, ::decode)
        root = FrameLayout(this).apply { fitsSystemWindows = true }
        ui = buildUi(); browser = buildBrowser()
        root.addView(ui, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
        root.addView(browser, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
        browser.visibility = View.GONE
        setContentView(root)
        ui.loadUrl("$HOME/ui/index.html")
        // After Android restarts us, the old link is still in the intent; it was already opened once.
        if (state == null && intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY == 0) handleIntent(intent)
    }
    override fun onNewIntent(i: Intent) { super.onNewIntent(i); handleIntent(i) }
    private fun handleIntent(i: Intent?) {
        if (i?.action == Intent.ACTION_VIEW) i.dataString?.let { if (it.startsWith("http")) open(it) }
        if (i?.action == Intent.ACTION_SEND) i.getStringExtra(Intent.EXTRA_TEXT)?.let { t -> Regex("https?://\\S+").find(t)?.let { open(it.value) } }
    }

    private fun decode(b: ByteArray): Pixels? {
        val o = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(b, 0, b.size, o); if (o.outWidth <= 0) return null
        var s = 1; while (max(o.outWidth, o.outHeight) / (s * 2) >= 1000) s *= 2
        val m = BitmapFactory.decodeByteArray(b, 0, b.size, BitmapFactory.Options().apply { inSampleSize = s; inPreferredConfig = Bitmap.Config.ARGB_8888 }) ?: return null
        val px = IntArray(m.width * m.height); m.getPixels(px, 0, m.width, 0, 0, m.width, m.height)
        return Pixels(m.width, m.height, px).also { m.recycle() }
    }

    /* ---------- our own UI ---------- */
    /** Work happens on the first read, so a slow search never holds up the other requests. */
    private class Lazy(make: () -> ByteArray) : InputStream() {
        private val s by lazy { ByteArrayInputStream(make()) }
        override fun read() = s.read()
        override fun read(b: ByteArray, o: Int, l: Int) = s.read(b, o, l)
        override fun available() = 0
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun buildUi() = WebView(this).apply {
        setBackgroundColor(Color.parseColor("#14505F"))
        settings.javaScriptEnabled = true; settings.domStorageEnabled = true
        settings.allowFileAccess = false; settings.allowContentAccess = false; settings.textZoom = 100
        addJavascriptInterface(Bridge(), "App")
        webChromeClient = WebChromeClient()
        webViewClient = object : WebViewClient() {
            // Only our own pages may load here; anything else opens as a normal tab without the bridge.
            override fun shouldOverrideUrlLoading(v: WebView, r: WebResourceRequest): Boolean {
                if (r.url.toString().startsWith("$HOME/")) return false; open(r.url.toString()); return true }
            override fun shouldInterceptRequest(v: WebView, r: WebResourceRequest): WebResourceResponse {
                val u = r.url; if (!u.toString().startsWith("$HOME/")) return empty()
                val p = u.path ?: "/"
                if (p.startsWith("/ui/")) return runCatching { WebResourceResponse(mime(p), "utf-8", assets.open(p.drop(1))) }.getOrElse { empty() }
                val q = u.queryParameterNames.associateWith { u.getQueryParameter(it) ?: "" }
                return WebResourceResponse(if (p == "/img") "image/jpeg" else "application/json", if (p == "/img") null else "utf-8", Lazy { router.handle(p, q).body })
            }
            override fun onRenderProcessGone(v: WebView, d: RenderProcessGoneDetail): Boolean { recreate(); return true }
        }
    }
    private fun empty() = WebResourceResponse("text/plain", "utf-8", 404, "Not Found", emptyMap(), ByteArrayInputStream(ByteArray(0)))
    private fun mime(p: String) = when (p.substringAfterLast('.')) { "html" -> "text/html"; "js" -> "text/javascript"; "css" -> "text/css"; "woff2" -> "font/woff2"; else -> "text/plain" }
    private fun tell(what: String, data: Any? = null) = ui.evaluateJavascript("window.onNative&&onNative(${js(what)},${js(data)})", null)

    inner class Bridge {
        private val f get() = File(filesDir, "store").apply { mkdirs() }
        private fun file(k: String) = File(f, k.filter { it.isLetterOrDigit() })
        @JavascriptInterface fun load(k: String): String? = file(k).takeIf { it.exists() }?.readText()
        @JavascriptInterface @Synchronized fun save(k: String, v: String) { val t = File(f, file(k).name + ".tmp"); t.writeText(v); t.renameTo(file(k)) }
        @JavascriptInterface fun open(u: String) = runOnUiThread { this@MainActivity.open(u) }
        @JavascriptInterface fun select(id: Int) = runOnUiThread { tabs.find { it.id == id }?.let { show(it) } }
        @JavascriptInterface fun close(id: Int) { val l = java.util.concurrent.CountDownLatch(1); runOnUiThread { tabs.find { it.id == id }?.let { drop(it) }; l.countDown() }; l.await(2, java.util.concurrent.TimeUnit.SECONDS) }
        @JavascriptInterface fun tabs(): String = tabList
        @JavascriptInterface fun download(u: String) = runOnUiThread { this@MainActivity.download(u, null, null) }
        @JavascriptInterface fun share(u: String) = runOnUiThread { this@MainActivity.share(u) }
        @JavascriptInterface fun clear() = runOnUiThread { router.clear(); CookieManager.getInstance().removeAllCookies(null); WebStorage.getInstance().deleteAllData(); ui.clearCache(true) }
        @JavascriptInterface fun depth(d: Int) = runOnUiThread { val c = listOf("#CFE6E6" to "#BCDADA", "#14505F" to "#104451", "#0E2A40" to "#0A2134", "#070D18" to "#050A13")[d.coerceIn(0, 3)]
            window.statusBarColor = Color.parseColor(c.first); window.navigationBarColor = Color.parseColor(c.second); root.setBackgroundColor(Color.parseColor(c.first))
            window.decorView.systemUiVisibility = if (d == 0) View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR or (if (Build.VERSION.SDK_INT >= 26) View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR else 0) else 0 }
    }
    @Volatile private var tabList = "[]"
    private fun syncTabs() { tabList = js(tabs.map { mapOf("id" to it.id, "url" to (it.web.url ?: ""), "title" to (it.web.title ?: "")) }); tabsButton.text = tabs.size.toString(); tell("tabs") }

    /* ---------- page viewer ---------- */
    private lateinit var tabsButton: Button
    private fun barButton(label: String, name: String, act: () -> Unit) = Button(this, null, android.R.attr.borderlessButtonStyle).apply {
        text = label; contentDescription = name; textSize = 20f; isAllCaps = false; setTextColor(Color.WHITE); minWidth = 0; minimumWidth = 0; setPadding(0, 0, 0, 0); setOnClickListener { act() } }

    private fun buildBrowser() = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL; setBackgroundColor(Color.parseColor("#0A2134"))
        address = EditText(context).apply { setSingleLine(); textSize = 15f; setTextColor(Color.WHITE); setHintTextColor(Color.parseColor("#A3BFD3")); hint = "Search or address"
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI; imeOptions = EditorInfo.IME_ACTION_GO; setSelectAllOnFocus(true); setBackgroundColor(Color.parseColor("#163A55")); setPadding((14 * dp).toInt(), 0, (14 * dp).toInt(), 0)
            setOnEditorActionListener { _, _, _ -> val t = text.toString().trim(); hideKeys(); if (t.isNotEmpty()) { if (Regex("^(https?://\\S+|[\\w-]+(\\.[\\w-]+)+(:\\d+)?([/?#]\\S*)?)$", RegexOption.IGNORE_CASE).matches(t)) current?.web?.loadUrl(if (Regex("^https?://", RegexOption.IGNORE_CASE).containsMatchIn(t)) t else "https://$t") else { hidePage(); tell("search", t) } }; true } }
        addView(LinearLayout(context).apply { gravity = Gravity.CENTER_VERTICAL
            addView(address, LinearLayout.LayoutParams(0, (42 * dp).toInt(), 1f).apply { setMargins((10 * dp).toInt(), (7 * dp).toInt(), 0, (7 * dp).toInt()) })
            addView(barButton("↻", "Reload") { current?.web?.reload() }, LinearLayout.LayoutParams((48 * dp).toInt(), (48 * dp).toInt())) })
        progress = ProgressBar(context, null, android.R.attr.progressBarStyleHorizontal).apply { max = 100 }
        addView(progress, LinearLayout.LayoutParams(MATCH_PARENT, (3 * dp).toInt()))
        pages = FrameLayout(context); addView(pages, LinearLayout.LayoutParams(MATCH_PARENT, 0, 1f))
        addView(LinearLayout(context).apply {
            val w = LinearLayout.LayoutParams(0, (52 * dp).toInt(), 1f)
            addView(barButton("‹", "Back") { stepBack() }, w); addView(barButton("›", "Forward") { current?.web?.goForward() }, w)
            addView(barButton("⌂", "Back to results") { hidePage() }, w)
            tabsButton = barButton("0", "Tabs") { hidePage(); ui.evaluateJavascript("go('tabs')", null) }; addView(tabsButton, w)
            addView(barButton("⋯", "Menu") { menu() }, w) })
    }
    private fun hideKeys() { (getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager).hideSoftInputFromWindow(address.windowToken, 0); address.clearFocus() }

    private fun menu() { val w = current?.web ?: return; val u = w.url ?: return
        val desk = w.settings.userAgentString.contains("X11")
        val items = listOf<Pair<String, () -> Unit>>("Save this page" to { tell("save", mapOf("url" to u, "title" to w.title)); toast("Saved") }, "Find on page" to { find(w) }, "Share" to { share(u) }, "Copy link" to { copy(u) },
            "Look for old versions" to { open("https://web.archive.org/web/*/$u", current) }, (if (desk) "Mobile site" else "Desktop site") to { w.settings.userAgentString = if (desk) mobileAgent else "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36"; w.settings.useWideViewPort = true; w.settings.loadWithOverviewMode = !desk; w.reload() },
            "Open in another browser" to { runCatching { startActivity(Intent.createChooser(Intent(Intent.ACTION_VIEW, Uri.parse(u)), "Open with")) }; Unit }, "Close tab" to { current?.let { drop(it) }; hidePage() })
        AlertDialog.Builder(this).setItems(items.map { it.first }.toTypedArray()) { _, i -> items[i].second() }.show() }
    private fun find(w: WebView) { val e = EditText(this).apply { setSingleLine() }
        AlertDialog.Builder(this).setTitle("Find on page").setView(e).setPositiveButton("Find") { _, _ -> w.findAllAsync(e.text.toString()); w.findNext(true) }.setNegativeButton("Clear") { _, _ -> w.clearMatches() }.show() }
    private fun toast(t: String) = Toast.makeText(this, t, Toast.LENGTH_SHORT).show()
    private fun copy(u: String) { (getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager).setPrimaryClip(ClipData.newPlainText("link", u)); toast("Copied") }
    private fun share(u: String) = startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, u), "Share"))
    private fun download(u: String, type: String?, disposition: String?) {
        if (Build.VERSION.SDK_INT < 29 && checkSelfPermission(android.Manifest.permission.WRITE_EXTERNAL_STORAGE) != 0) { requestPermissions(arrayOf(android.Manifest.permission.WRITE_EXTERNAL_STORAGE), 2); toast("Allow storage, then tap download again"); return }
        runCatching { val n = URLUtil.guessFileName(u, disposition, type)
            (getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager).enqueue(DownloadManager.Request(Uri.parse(u)).setTitle(n).setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                .setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, n).addRequestHeader("Cookie", CookieManager.getInstance().getCookie(u) ?: "")); toast("Downloading $n") }.onFailure { toast("Couldn't download that") }
    }

    private fun open(u: String, from: Tab? = null) { val s = if (u.startsWith("http://") || u.startsWith("https://")) u else return
        makeRoom(); val t = Tab(nextId++, page(), from); tabs.add(t); show(t); t.web.loadUrl(s) }
    private fun makeRoom() { while (tabs.size >= 12) drop(tabs.first { it != current }) } // keep memory sane on phones

    /** The phone's own browser name, minus the "embedded view" marker that makes some sites refuse to load. */
    private val mobileAgent by lazy { WebSettings.getDefaultUserAgent(this).replace("; wv", "").replace(Regex("Version/\\S+ "), "") }

    @SuppressLint("SetJavaScriptEnabled")
    private fun page(): WebView = WebView(this).apply {
        settings.apply { javaScriptEnabled = true; domStorageEnabled = true; builtInZoomControls = true; displayZoomControls = false; useWideViewPort = true; loadWithOverviewMode = true
            allowFileAccess = false; allowContentAccess = false; mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE; setSupportMultipleWindows(true); mediaPlaybackRequiresUserGesture = true; userAgentString = mobileAgent }
        CookieManager.getInstance().setAcceptThirdPartyCookies(this, false)
        setDownloadListener { u, _, cd, type, _ -> download(u, type, cd) }
        setOnLongClickListener { val h = hitTestResult; val x = h.extra; if (x == null || !x.startsWith("http")) return@setOnLongClickListener false
            val img = h.type == WebView.HitTestResult.IMAGE_TYPE || h.type == WebView.HitTestResult.SRC_IMAGE_ANCHOR_TYPE
            AlertDialog.Builder(context).setTitle(x.take(120)).setItems(arrayOf("Open in new tab", "Copy link", "Share", if (img) "Download image" else "Download")) { _, i -> when (i) { 0 -> open(x, current); 1 -> copy(x); 2 -> share(x); else -> download(x, null, null) } }.show(); true }
        webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(v: WebView, r: WebResourceRequest): Boolean { val s = r.url.scheme
                if (s == "http" || s == "https") return false
                if (r.hasGesture() && s in listOf("mailto", "tel", "geo", "sms", "market")) runCatching { startActivity(Intent(Intent.ACTION_VIEW, r.url)) }
                return true }
            override fun onPageStarted(v: WebView, u: String, i: Bitmap?) { if (v == current?.web) address.setText(u) }
            override fun onPageFinished(v: WebView, u: String) { syncTabs(); if (v == current?.web) address.setText(u); if (v == current?.web && u.startsWith("http")) tell("visit", mapOf("url" to u, "title" to v.title)) }
            override fun onRenderProcessGone(v: WebView, d: RenderProcessGoneDetail): Boolean { val seen = v == current?.web; tabs.find { it.web == v }?.let { drop(it) }; if (seen) hidePage(); return true }
        }
        webChromeClient = object : WebChromeClient() {
            override fun onProgressChanged(v: WebView, p: Int) { if (v == current?.web) { val bar = this@MainActivity.progress; bar.progress = p; bar.visibility = if (p >= 100) View.INVISIBLE else View.VISIBLE } }
            override fun onCreateWindow(v: WebView, dialog: Boolean, gesture: Boolean, m: Message): Boolean { if (!gesture) return false
                makeRoom(); val t = Tab(nextId++, page(), tabs.find { it.web == v }); tabs.add(t); show(t); (m.obj as WebView.WebViewTransport).webView = t.web; m.sendToTarget(); return true }
            override fun onCloseWindow(v: WebView) { val t = tabs.find { it.web == v } ?: return; if (t == current && browser.visibility == View.VISIBLE) leave(t) else drop(t) }
            override fun onShowFileChooser(v: WebView, cb: ValueCallback<Array<Uri>>, p: FileChooserParams): Boolean { filePick?.onReceiveValue(null); filePick = cb
                return runCatching { startActivityForResult(p.createIntent(), 1); true }.getOrElse { filePick = null; false } }
            override fun onShowCustomView(v: View, cb: CustomViewCallback) { fullscreen = v to cb; root.addView(v, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT)); v.setBackgroundColor(Color.BLACK) }
            override fun onHideCustomView() = leaveFullscreen()
        }
    }
    @Deprecated("Deprecated in Java") override fun onActivityResult(q: Int, r: Int, d: Intent?) { super.onActivityResult(q, r, d); if (q == 1) { filePick?.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(r, d)); filePick = null } }

    private fun leaveFullscreen() { val f = fullscreen ?: return; fullscreen = null; root.removeView(f.first); f.second.onCustomViewHidden() }
    private fun show(t: Tab) { current?.web?.onPause(); current = t; pages.removeAllViews(); pages.addView(t.web, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT)); t.web.onResume(); address.setText(t.web.url ?: ""); browser.visibility = View.VISIBLE; ui.visibility = View.INVISIBLE; syncTabs() }
    private fun hidePage() { hideKeys(); if (browser.visibility != View.VISIBLE) return; current?.web?.onPause(); browser.visibility = View.GONE; ui.visibility = View.VISIBLE; ui.requestFocus(); syncTabs(); tell("closed") }
    private fun drop(t: Tab) { tabs.remove(t); tabs.forEach { if (it.from == t) it.from = t.from }; if (current == t) { current = null; pages.removeAllViews() }; t.web.stopLoading(); t.web.destroy(); syncTabs() }
    private fun stepBack() { val w = current?.web; if (w != null && w.canGoBack()) w.goBack() else current?.let { leave(it) } ?: hidePage() }
    /** Closes a tab and goes back to the page that opened it, or to the results. */
    private fun leave(t: Tab) { val back = t.from; drop(t); if (back != null && back in tabs) show(back) else hidePage() }

    @Deprecated("Deprecated in Java") override fun onBackPressed() {
        if (fullscreen != null) return leaveFullscreen()
        if (browser.visibility == View.VISIBLE) return stepBack()
        ui.evaluateJavascript("onNative('back')") { if (it != "true") moveTaskToBack(true) }
    }
    override fun onDestroy() { root.removeAllViews(); pages.removeAllViews(); tabs.forEach { it.web.destroy() }; tabs.clear(); current = null; ui.destroy(); super.onDestroy() }
    override fun onPause() { super.onPause(); current?.web?.onPause(); CookieManager.getInstance().flush() }
    override fun onResume() { super.onResume(); if (browser.visibility == View.VISIBLE) current?.web?.onResume() }
}
