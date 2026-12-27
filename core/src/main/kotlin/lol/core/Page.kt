package lol.core

import java.net.URL

/** Reads old, messy HTML well enough to check phrases and dig out pictures. */
object Page {
    private val DROP = Regex("""(?is)<(script|style|noscript|template|svg)\b.*?</\1\s*>|<!--.*?-->""")
    private val BLOCK = Regex("""(?i)</?(p|div|br|li|ul|ol|tr|td|th|table|h[1-6]|hr|section|article|header|footer|blockquote|dd|dt|title|option|body)\b[^>]*>""")
    private val TAG = Regex("""<[^>]*>""")
    private val ENT = Regex("""&(#x?[0-9a-fA-F]+|\w+);""")
    private val NAMED = mapOf("amp" to "&", "lt" to "<", "gt" to ">", "quot" to "\"", "apos" to "'", "nbsp" to " ", "rsquo" to "'", "lsquo" to "'",
        "ldquo" to "\"", "rdquo" to "\"", "mdash" to "—", "ndash" to "–", "hellip" to "…", "copy" to "©", "eacute" to "é", "egrave" to "è", "uuml" to "ü", "ouml" to "ö", "auml" to "ä", "ntilde" to "ñ")

    fun entities(s: String) = ENT.replace(s) { m ->
        val e = m.groupValues[1]
        if (e[0] == '#') (if (e.length > 1 && (e[1] == 'x' || e[1] == 'X')) e.drop(2).toIntOrNull(16) else e.drop(1).toIntOrNull())
            ?.takeIf { Character.isValidCodePoint(it) }?.let { String(Character.toChars(it)) } ?: m.value
        else NAMED[e] ?: m.value
    }
    fun plain(html: String) = entities(TAG.replace(BLOCK.replace(DROP.replace(html, " "), " \n "), "")).replace(Regex("""\s+"""), " ").trim()
    fun norm(s: String) = s.lowercase().replace('’', '\'').replace('‘', '\'').replace('“', '"').replace('”', '"').replace(Regex("""\s+"""), " ").trim()

    fun has(textNorm: String, phrase: String): Int {
        val p = norm(phrase); if (p.isEmpty()) return 0
        var i = textNorm.indexOf(p)
        while (i >= 0) { // whole words only: "cat" must not match "category"
            val a = i == 0 || !p.first().isLetterOrDigit() || !textNorm[i - 1].isLetterOrDigit()
            val e = i + p.length
            val b = e >= textNorm.length || !p.last().isLetterOrDigit() || !textNorm[e].isLetterOrDigit()
            if (a && b) return i
            i = textNorm.indexOf(p, i + 1)
        }
        return -1
    }

    fun title(html: String) = Regex("""(?is)<title[^>]*>(.*?)</title>""").find(html)?.let { plain(it.groupValues[1]).take(160) } ?: ""

    private val IMG = Regex("""(?is)<img\b([^>]*)>""")
    private fun attr(a: String, n: String) = Regex("""(?is)\b$n\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))""").find(a)
        ?.let { g -> entities(g.groupValues.drop(2).firstOrNull { it.isNotEmpty() } ?: "").trim() }
    private val JUNK = Regex("""(?i)(spacer|pixel|blank|button|btn|favicon|logo|arrow|bullet|badge|sprite|avatar|emoji|smil(ey|ies)|banner|divider|gravatar|valid-|captcha|(?<![a-z])(icon|feed|rss|counter|loading|share)s?(?![a-z]))""")

    fun images(html: String, base: String): List<Map<String, Any?>> {
        val b = URL(base); val seen = HashSet<String>()
        return IMG.findAll(DROP.replace(html, " ")).mapNotNull { m ->
            val a = m.groupValues[1]
            val src = listOf("data-src", "data-original", "src").firstNotNullOfOrNull { attr(a, it)?.takeIf { s -> s.isNotEmpty() && !s.startsWith("data:") } } ?: return@mapNotNull null
            val w = attr(a, "width")?.toIntOrNull(); val h = attr(a, "height")?.toIntOrNull()
            if ((w != null && w < 110) || (h != null && h < 90) || JUNK.containsMatchIn(src.substringAfterLast('/'))) return@mapNotNull null
            val u = runCatching { URL(b, src).toString() }.getOrNull() ?: return@mapNotNull null
            if (!seen.add(u)) null else mapOf("u" to u, "alt" to (attr(a, "alt")?.ifEmpty { null } ?: attr(a, "title") ?: "").take(200))
        }.take(24).toList()
    }
}
