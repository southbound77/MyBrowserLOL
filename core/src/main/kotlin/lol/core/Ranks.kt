package lol.core

import java.nio.ByteBuffer

/** Popularity rank of the 300k most visited domains, as sorted hashes. Not on the list = genuinely obscure. */
class Ranks(data: ByteArray) {
    private val n = data.size / 5
    private val hash = IntArray(n); private val band = ByteArray(n)
    init { val b = ByteBuffer.wrap(data); for (i in 0 until n) hash[i] = b.getInt(); b.get(band) }

    private fun fnv(s: String): Int { var h = 0x811c9dc5.toInt(); for (c in s) { h = h xor (c.code and 255); h *= 16777619 }; return h }
    private fun one(h: String): Int { val i = java.util.Arrays.binarySearch(hash, fnv(h)); return if (i < 0) 0 else 1 shl (band[i].toInt()) }

    /** Approximate rank (a power of two), or 0 when the site isn't in the top 300k. */
    fun rank(host: String): Int {
        var h = host.lowercase().removePrefix("www.")
        // A personal page on a big free host is its own small site, not the host.
        for (s in HOSTS) if (h.endsWith(".$s") && h != s) return one(h)
        while (h.contains('.')) { val r = one(h); if (r > 0) return r; h = h.substringAfter('.') }
        return 0
    }
    companion object {
        val HOSTS = listOf("neocities.org", "tumblr.com", "wordpress.com", "blogspot.com", "github.io", "substack.com", "tripod.com", "angelfire.com",
            "weebly.com", "wixsite.com", "livejournal.com", "bearblog.dev", "itch.io", "nekoweb.org", "netlify.app", "vercel.app", "pages.dev", "home.blog", "typepad.com", "fandom.com", "dreamwidth.org", "carrd.co", "org.uk", "co.uk", "ac.uk", "com.au")
    }
}
