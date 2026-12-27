package lol.core

import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.InetAddress
import java.net.URL
import java.nio.charset.Charset
import java.util.zip.GZIPInputStream

class Fetched(val status: Int, val url: String, val type: String, val bytes: ByteArray, val truncated: Boolean)

/** Plain HTTP client. Old-web sites are often http-only, so cleartext is allowed. */
object Net {
    const val UA = "Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36 MyBrowserLOL/1.0"

    /** Search results are untrusted, so never let them point the app at the phone or the home network. */
    private fun refusePrivate(u: URL) {
        require(u.protocol == "http" || u.protocol == "https") { "bad scheme" }
        val h = u.host.trim('[', ']')
        require(h.isNotEmpty() && h != "localhost" && !h.endsWith(".local")) { "private host" }
        if (System.getProperty("https.proxyHost") != null) return // names resolve at the proxy in dev
        for (a in InetAddress.getAllByName(h))
            require(!(a.isLoopbackAddress || a.isSiteLocalAddress || a.isLinkLocalAddress || a.isAnyLocalAddress)) { "private host" }
    }

    fun get(url: String, headers: Map<String, String> = emptyMap(), max: Int = 3_000_000, timeout: Int = 14_000): Fetched {
        var u = URL(url)
        repeat(6) {
            refusePrivate(u)
            val c = u.openConnection() as HttpURLConnection
            try {
                c.instanceFollowRedirects = false
                c.connectTimeout = minOf(timeout, 9000); c.readTimeout = timeout
                c.setRequestProperty("User-Agent", UA)
                c.setRequestProperty("Accept-Encoding", "gzip")
                c.setRequestProperty("Accept-Language", "en-US,en;q=0.8")
                headers.forEach { (k, v) -> c.setRequestProperty(k, v) }
                val s = c.responseCode
                val loc = c.getHeaderField("Location")
                if (s in 300..399 && loc != null) { u = URL(u, loc); return@repeat }
                val raw = if (s >= 400) c.errorStream else c.inputStream
                val body = if (raw == null) ByteArray(0) to false
                    else readCapped(if (c.contentEncoding == "gzip") GZIPInputStream(raw) else raw, max, timeout * 2L)
                return Fetched(s, u.toString(), c.contentType ?: "", body.first, body.second)
            } finally { c.disconnect() }
        }
        error("too many redirects")
    }

    private fun readCapped(i: InputStream, max: Int, budgetMs: Long): Pair<ByteArray, Boolean> {
        val out = ByteArrayOutputStream(); val b = ByteArray(16384); val end = System.currentTimeMillis() + budgetMs
        while (out.size() < max) {
            val n = i.read(b); if (n < 0) return out.toByteArray() to false
            out.write(b, 0, n)
            if (System.currentTimeMillis() > end) break
        }
        return out.toByteArray() to true
    }

    private val META = Regex("""<meta[^>]+charset=["']?\s*([\w-]+)""", RegexOption.IGNORE_CASE)
    fun text(f: Fetched): String {
        val named = Regex("""charset=["']?([\w-]+)""", RegexOption.IGNORE_CASE).find(f.type)?.groupValues?.get(1)
            ?: META.find(String(f.bytes, 0, minOf(2048, f.bytes.size), Charsets.ISO_8859_1))?.groupValues?.get(1)
        if (named != null) runCatching { return String(f.bytes, Charset.forName(named)) }
        val utf = String(f.bytes, Charsets.UTF_8)
        return if (utf.count { it == '\uFFFD' } > 3 && !f.truncated) String(f.bytes, Charset.forName("windows-1252")) else utf
    }
}
