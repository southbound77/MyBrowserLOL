package lol.core

import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.FloatBuffer
import kotlin.math.exp
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sqrt

/** Decoded picture, 0xAARRGGBB. */
class Pixels(val w: Int, val h: Int, val argb: IntArray)

/** Everything the filters know about a picture. All of it is worked out on the phone. */
class Vision(private val model: (String) -> ByteArray) {
    private val env = OrtEnvironment.getEnvironment()
    private fun open(name: String): OrtSession = OrtSession.SessionOptions().use { o ->
        o.setIntraOpNumThreads(2); env.createSession(model(name), o)
    }
    private val scene by lazy { open("scene.onnx") }     // TinyCLIP picture encoder (MIT)
    private val body by lazy { open("body.onnx") }       // NudeNet 320n (MIT)
    private val forge by lazy { open("forge.onnx") }     // Community Forensics detector (MIT)
    /** heads.bin: 3 rows (any man, any woman, any person) of 512 weights + bias, trained on captioned photos and cartoons. */
    private val heads by lazy {
        val f = ByteBuffer.wrap(model("heads.bin")).order(ByteOrder.LITTLE_ENDIAN).asFloatBuffer()
        Array(3) { FloatArray(513).also { a -> f.get(a) } }
    }

    private val mean = floatArrayOf(0.48145466f, 0.4578275f, 0.40821073f)
    private val std = floatArrayOf(0.26862954f, 0.26130258f, 0.27577711f)

    /** Area-average when shrinking, bilinear when growing; samples region (x0,y0,rw,rh) into n×n planes. */
    private fun planes(p: Pixels, x0: Float, y0: Float, rw: Float, rh: Float, n: Int, m: FloatArray, s: FloatArray): FloatBuffer {
        val out = FloatArray(3 * n * n); val sx = rw / n; val sy = rh / n; val nn = n * n
        for (y in 0 until n) for (x in 0 until n) {
            var r = 0f; var g = 0f; var b = 0f; var c = 0f
            if (sx > 1f || sy > 1f) {
                val ya = max(0, (y0 + y * sy).toInt()); val yb = max(ya + 1, (y0 + (y + 1) * sy).toInt())
                val xa = max(0, (x0 + x * sx).toInt()); val xb = max(xa + 1, (x0 + (x + 1) * sx).toInt())
                for (yy in ya until yb) for (xx in xa until xb) { c++
                    if (yy < p.h && xx < p.w) { val v = p.argb[yy * p.w + xx]; r += v shr 16 and 255; g += v shr 8 and 255; b += v and 255 } }
            } else {
                val fy = (y0 + (y + .5f) * sy - .5f).coerceIn(0f, p.h - 1f); val fx = (x0 + (x + .5f) * sx - .5f).coerceIn(0f, p.w - 1f)
                val iy = fy.toInt(); val ix = fx.toInt(); val dy = fy - iy; val dx = fx - ix; c = 1f
                if (y0 + y * sy < p.h && x0 + x * sx < p.w) for (k in 0..3) {
                    val v = p.argb[min(iy + (k shr 1), p.h - 1) * p.w + min(ix + (k and 1), p.w - 1)]
                    val q = (if (k > 1) dy else 1 - dy) * (if (k and 1 == 1) dx else 1 - dx)
                    r += q * (v shr 16 and 255); g += q * (v shr 8 and 255); b += q * (v and 255)
                }
            }
            val i = y * n + x
            out[i] = (r / c / 255f - m[0]) / s[0]; out[nn + i] = (g / c / 255f - m[1]) / s[1]; out[2 * nn + i] = (b / c / 255f - m[2]) / s[2]
        }
        return FloatBuffer.wrap(out)
    }

    private fun run(s: OrtSession, buf: FloatBuffer, n: Int): FloatArray =
        OnnxTensor.createTensor(env, buf, longArrayOf(1, 3, n.toLong(), n.toLong())).use { t ->
            s.run(mapOf(s.inputNames.first() to t)).use { r ->
                val fb = (r[0] as OnnxTensor).floatBuffer; FloatArray(fb.remaining()).also { fb.get(it) } } }

    /** Unit-length description of the picture; also what the personal algorithm compares. */
    fun embed(p: Pixels): FloatArray {
        val v = run(scene, planes(p, 0f, 0f, p.w.toFloat(), p.h.toFloat(), 224, mean, std), 224)
        val l = sqrt(v.sumOf { (it * it).toDouble() }).toFloat(); return FloatArray(v.size) { v[it] / l }
    }
    private fun sig(x: Float) = 1f / (1f + exp(-x))
    fun people(e: FloatArray) = heads.map { h -> var s = h[512]; for (i in 0 until 512) s += h[i] * e[i]; sig(s) }

    /** 0..1, higher = more likely generated. Looks at a centered square at 440px like the original. */
    fun aiScore(p: Pixels): Float {
        val side = min(p.w, p.h) * 384f / 440f
        return sig(run(forge, planes(p, (p.w - side) / 2, (p.h - side) / 2, side, side, 384, mean, std), 384)[0])
    }

    /** Strongest exposed-body detection, 0..1. */
    fun explicit(p: Pixels): Float {
        val m = max(p.w, p.h).toFloat()
        val o = run(body, planes(p, 0f, 0f, m, m, 320, floatArrayOf(0f, 0f, 0f), floatArrayOf(1f, 1f, 1f)), 320)
        val n = o.size / 22; var best = 0f
        for (c in intArrayOf(2, 3, 4, 6, 14)) for (i in 0 until n) best = max(best, o[(4 + c) * n + i])
        return best
    }

    companion object {
        private val MARKS = listOf("trainedAlgorithmicMedia", "compositeWithTrainedAlgorithmicMedia", "Midjourney", "Stable Diffusion", "DALL-E", "DALL·E", "Adobe Firefly",
            "Steps: ", "\"class_type\"", "ComfyUI", "NovelAI", "Made with Google AI", "OpenAI", "invokeai", "Flux.1", "gpt-image")
        /** Generators often sign their files. Finding a signature beats any guess. */
        fun signature(b: ByteArray): String? {
            val head = String(b, 0, min(b.size, 400_000), Charsets.ISO_8859_1)
            return MARKS.firstOrNull { head.contains(it) }?.trim(':', ' ', '"')
        }
        fun pack(e: FloatArray): String { val b = ByteArray(e.size) { (e[it] * 400).roundToInt().coerceIn(-127, 127).toByte() }
            val a = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"; val s = StringBuilder()
            for (i in b.indices step 3) { val v = (b[i].toInt() and 255 shl 16) or ((if (i + 1 < b.size) b[i + 1].toInt() and 255 else 0) shl 8) or (if (i + 2 < b.size) b[i + 2].toInt() and 255 else 0)
                s.append(a[v shr 18]).append(a[v shr 12 and 63]).append(if (i + 1 < b.size) a[v shr 6 and 63] else '=').append(if (i + 2 < b.size) a[v and 63] else '=') }
            return s.toString() }
    }
}
