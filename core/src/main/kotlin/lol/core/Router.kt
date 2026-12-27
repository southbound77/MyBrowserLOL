package lol.core

import java.io.File
import java.security.MessageDigest
import java.util.concurrent.Semaphore

class Reply(val mime: String, val body: ByteArray)

/** Private endpoints the app's own UI calls. Web pages the user visits never reach these. */
class Router(private val cache: File, private val asset: (String) -> ByteArray, private val decode: (ByteArray) -> Pixels?) {
    private val vision by lazy { Vision { asset("ml/$it") } }
    private val ranks by lazy { Ranks(asset("ranks.bin")) }
    private val gate = Semaphore(2)

    init { cache.mkdirs(); trim() }
    private fun trim() { val f = cache.listFiles()?.sortedBy { it.lastModified() } ?: return
        var s = f.sumOf { it.length() }; for (x in f) { if (s < 80_000_000) break; s -= x.length(); x.delete() } }
    fun clear() { cache.listFiles()?.forEach { it.delete() } }

    private fun picture(u: String): ByteArray {
        val f = File(cache, MessageDigest.getInstance("SHA-1").digest(u.toByteArray()).joinToString("") { "%02x".format(it) })
        if (f.exists()) return f.readBytes()
        val r = Net.get(u, mapOf("Accept" to "image/*,*/*;q=0.5"), 9_000_000)
        require(r.status in 200..299 && !r.truncated && r.bytes.size > 60) { "picture ${r.status}" }
        val t = File(cache, f.name + ".t" + Thread.currentThread().id); t.writeBytes(r.bytes); t.renameTo(f)
        return r.bytes
    }

    fun handle(path: String, q: Map<String, String>): Reply = try { route(path, q) }
        catch (e: Throwable) { Reply("application/json", js(mapOf("err" to (e.message ?: e.javaClass.simpleName))).toByteArray()) }

    private fun json(v: Any?) = Reply("application/json", js(v).toByteArray())

    private fun route(path: String, q: Map<String, String>): Reply = when (path) {
        "/net" -> { val h = q["key"]?.let { mapOf("API-Key" to it) } ?: emptyMap()
            val r = Net.get(q.getValue("u"), h); json(mapOf("s" to r.status, "u" to r.url, "b" to Net.text(r))) }
        "/img" -> Reply("image/jpeg", picture(q.getValue("u")))
        "/rank" -> json(q.getValue("h").split(',').associateWith { ranks.rank(it) })
        "/pics" -> { val r = Net.get(q.getValue("u"), max = 1_500_000); val t = Net.text(r); json(mapOf("title" to Page.title(t), "pics" to Page.images(t, r.url))) }
        "/verify" -> verify(q)
        "/scan" -> scan(q)
        else -> json(mapOf("err" to "no route"))
    }

    /** Opens the page itself and checks the exact words are really on it. */
    private fun verify(q: Map<String, String>): Reply {
        val r = Net.get(q.getValue("u"), max = 2_500_000, timeout = 10_000)
        if (r.status !in 200..299) return json(mapOf("ok" to null))
        if (!(r.type.contains("text") || r.type.contains("html") || r.type.contains("xml") || r.type.isEmpty())) return json(mapOf("ok" to null))
        val html = Net.text(r); val text = Page.plain(html); val low = Page.norm(text)
        val want = q["p"].orEmpty().split('\u0001').filter { it.isNotBlank() }; val not = q["n"].orEmpty().split('\u0001').filter { it.isNotBlank() }
        val any = q["a"].orEmpty().split('\u0001').filter { it.isNotBlank() } // at least one of these
        val at = want.map { Page.has(low, it) }; val hit = any.map { Page.has(low, it) }.firstOrNull { it >= 0 }
        val barred = not.any { Page.has(low, it) >= 0 }
        val ok = at.all { it >= 0 } && (any.isEmpty() || hit != null) && !barred
        // norm() keeps length except where whitespace was already collapsed, so the offset lines up
        val snip = (hit ?: at.firstOrNull { it >= 0 })?.let { text.substring(minOf(text.length, max0(it - 90)), minOf(text.length, it + 130)) }
        if (!ok && !barred && r.truncated) return json(mapOf("ok" to null))
        return json(mapOf("ok" to ok, "barred" to barred, "snip" to snip, "title" to Page.title(html)))
    }
    private fun max0(i: Int) = if (i < 0) 0 else i

    private fun scan(q: Map<String, String>): Reply {
        val want = q["do"].orEmpty(); val b = picture(q.getValue("u"))
        gate.acquire()
        try {
            val p = decode(b) ?: return json(mapOf("err" to "can't read picture"))
            val o = LinkedHashMap<String, Any?>(); o["w"] = p.w; o["h"] = p.h
            if ('n' in want) o["x"] = vision.explicit(p)
            if ('p' in want || 'e' in want) { val e = vision.embed(p); val g = vision.people(e); o["man"] = g[0]; o["woman"] = g[1]; o["person"] = g[2]; o["e"] = Vision.pack(e) }
            if ('a' in want) { val s = Vision.signature(b); o["sig"] = s; o["ai"] = if (s != null) 1f else vision.aiScore(p) }
            return json(o)
        } finally { gate.release() }
    }
}
