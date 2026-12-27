import com.sun.net.httpserver.HttpServer
import lol.core.*
import java.awt.image.BufferedImage
import java.io.ByteArrayInputStream
import java.io.File
import java.net.InetSocketAddress
import java.net.URLDecoder
import java.util.concurrent.Executors
import javax.imageio.ImageIO
import kotlin.math.max

/** Runs the same UI and engine on a desktop, for testing. Usage: devserver <assets dir> [port] */
fun main(a: Array<String>) {
    val root = File(a[0])
    val router = Router(File("/tmp/lolcache"), { File(root, it).readBytes() }) { b ->
        ImageIO.read(ByteArrayInputStream(b))?.let { s ->
            val k = max(1.0, max(s.width, s.height) / 1024.0); val w = max(1, (s.width / k).toInt()); val h = max(1, (s.height / k).toInt())
            val r = BufferedImage(w, h, BufferedImage.TYPE_INT_RGB); val g = r.createGraphics()
            g.setRenderingHint(java.awt.RenderingHints.KEY_INTERPOLATION, java.awt.RenderingHints.VALUE_INTERPOLATION_BILINEAR); g.drawImage(s, 0, 0, w, h, null); g.dispose()
            Pixels(w, h, r.getRGB(0, 0, w, h, null, 0, w)) } }
    val s = HttpServer.create(InetSocketAddress("127.0.0.1", a.getOrNull(1)?.toInt() ?: 8099), 0)
    s.executor = Executors.newFixedThreadPool(16)
    s.createContext("/") { x ->
        val p = x.requestURI.path
        val r = if (p.startsWith("/ui/")) File(root, p.drop(1)).let { f -> Reply(when (f.extension) { "html" -> "text/html"; "js" -> "text/javascript"; "css" -> "text/css"; "svg" -> "image/svg+xml"; "woff2" -> "font/woff2"; else -> "text/plain" }, if (f.exists()) f.readBytes() else ByteArray(0)) }
        else router.handle(p, (x.requestURI.rawQuery ?: "").split('&').filter { '=' in it }.associate { URLDecoder.decode(it.substringBefore('='), "UTF-8") to URLDecoder.decode(it.substringAfter('='), "UTF-8") })
        x.responseHeaders.add("Content-Type", r.mime); x.sendResponseHeaders(200, r.body.size.toLong().let { if (it == 0L) -1 else it }); x.responseBody.use { it.write(r.body) }
    }
    s.start(); println("http://127.0.0.1:${s.address.port}/ui/index.html")
}
