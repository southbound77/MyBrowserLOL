package lol.core

/** Just enough JSON writing for the replies this app sends to its own UI. */
fun js(v: Any?): String = when (v) {
    null -> "null"
    is String -> buildString {
        append('"')
        for (c in v) when {
            c == '"' -> append("\\\""); c == '\\' -> append("\\\\"); c == '\n' -> append("\\n")
            c < ' ' || c == '\u2028' || c == '\u2029' -> append("\\u%04x".format(c.code))
            else -> append(c)
        }
        append('"')
    }
    is Float -> if (v.isFinite()) "%.4f".format(java.util.Locale.US, v) else "null"
    is Double -> if (v.isFinite()) "%.4f".format(java.util.Locale.US, v) else "null"
    is Number, is Boolean -> v.toString()
    is Map<*, *> -> v.entries.joinToString(",", "{", "}") { js(it.key.toString()) + ":" + js(it.value) }
    is Iterable<*> -> v.joinToString(",", "[", "]") { js(it) }
    else -> js(v.toString())
}
