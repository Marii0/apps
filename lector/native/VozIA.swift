// Voces de IA (Supertonic 3) dentro del iPhone, sin internet, con sherpa-onnx.
// Los archivos de la voz (~145 MB) se bajan una sola vez de GitHub a "Application Support".
import Foundation
import AVFoundation
import SherpaOnnxC

/// Un pedazo de oración para la voz de IA: su texto, su idioma, si va susurrado y si va pegado al que sigue.
typealias PedazoVoz = (texto: String, idioma: String, susurro: Bool, pegado: Bool)

final class VozIA: NSObject, URLSessionDownloadDelegate {
    static let shared = VozIA()

    static let base = "https://github.com/Marii0/mi-gym/releases/download/voces-supertonic3/"
    static let archivos: [(nombre: String, tam: Int64)] = [
        ("duration_predictor.int8.onnx", 3_700_147),
        ("text_encoder.int8.onnx", 36_416_150),
        ("vector_estimator.int8.onnx", 78_400_833),
        ("vocoder.int8.onnx", 25_991_073),
        ("tts.json", 8_253),
        ("unicode_indexer.bin", 262_144),
        ("voice.bin", 517_168),
    ]
    static var totalBytes: Int64 { archivos.reduce(0) { $0 + $1.tam } }

    static var carpeta: URL {
        let soporte = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        return soporte.appendingPathComponent("voces/supertonic3", isDirectory: true)
    }

    static func instalado() -> Bool {
        archivos.allSatisfy { a in
            let ruta = carpeta.appendingPathComponent(a.nombre).path
            guard let attr = try? FileManager.default.attributesOfItem(atPath: ruta),
                  let tam = attr[.size] as? NSNumber else { return false }
            return tam.int64Value == a.tam
        }
    }

    // MARK: - Motor

    let cola = DispatchQueue(label: "milector.voz-ia", qos: .userInitiated)
    private var tts: OpaquePointer?
    private(set) var frecuencia: Double = 44100

    /// Carga el modelo (tarda unos segundos la primera vez). Llamar dentro de `cola`.
    @discardableResult
    func cargarSiHaceFalta() -> Bool {
        if tts != nil { return true }
        guard VozIA.instalado() else { return false }
        let c = VozIA.carpeta
        func ruta(_ n: String) -> UnsafePointer<CChar> { UnsafePointer(strdup(c.appendingPathComponent(n).path)!) }
        var cfg = SherpaOnnxOfflineTtsConfig()
        cfg.model.supertonic.duration_predictor = ruta("duration_predictor.int8.onnx")
        cfg.model.supertonic.text_encoder = ruta("text_encoder.int8.onnx")
        cfg.model.supertonic.vector_estimator = ruta("vector_estimator.int8.onnx")
        cfg.model.supertonic.vocoder = ruta("vocoder.int8.onnx")
        cfg.model.supertonic.tts_json = ruta("tts.json")
        cfg.model.supertonic.unicode_indexer = ruta("unicode_indexer.bin")
        cfg.model.supertonic.voice_style = ruta("voice.bin")
        cfg.model.num_threads = 2
        cfg.model.debug = 0
        cfg.model.provider = UnsafePointer(strdup("cpu")!)
        cfg.max_num_sentences = 1
        tts = SherpaOnnxCreateOfflineTts(&cfg)
        if let t = tts { frecuencia = Double(SherpaOnnxOfflineTtsSampleRate(t)) }
        return tts != nil
    }

    /// Genera la voz de un texto. Llamar dentro de `cola`.
    func generar(_ texto: String, idioma: String, voz: Int, vel: Float) -> [Float] {
        guard cargarSiHaceFalta(), let t = tts else { return [] }
        var limpio = texto.trimmingCharacters(in: .whitespacesAndNewlines)
        if limpio.isEmpty { return [] }
        // Supertonic apenas sube el tono con un "?"; con "??" sí se oye como pregunta.
        limpio = limpio.replacingOccurrences(of: "(?<!\\?)\\?(?!\\?)", with: "??", options: .regularExpression)
        var g = SherpaOnnxGenerationConfig()
        g.sid = Int32(max(0, min(voz, 9)))
        g.speed = max(0.5, min(vel, 2.5))
        g.num_steps = 8
        g.silence_scale = 0.2
        let extra = "{\"lang\":\"\(VozIA.idiomaSoportado(idioma))\"}"
        let audio: UnsafePointer<SherpaOnnxGeneratedAudio>? = extra.withCString { ex in
            g.extra = ex
            return limpio.withCString { tx in SherpaOnnxOfflineTtsGenerateWithConfig(t, tx, &g, nil, nil) }
        }
        guard let a = audio else { return [] }
        defer { SherpaOnnxDestroyOfflineTtsGeneratedAudio(a) }
        let n = Int(a.pointee.n)
        guard n > 0, let muestras = a.pointee.samples else { return [] }
        return Array(UnsafeBufferPointer(start: muestras, count: n))
    }

    static let soportados: Set<String> = ["en", "ko", "ja", "es", "fr", "de", "it", "pt", "nl", "pl", "ru", "tr", "uk", "cs", "sk", "sl", "ro", "hu", "sv", "da", "fi", "el", "bg", "hr", "et", "lv", "lt", "vi", "id", "zh", "ar"]
    static func idiomaSoportado(_ l: String) -> String {
        let c = String(l.prefix(2)).lowercased()
        return soportados.contains(c) ? c : "es"
    }

    /// Junta pedazos (cada uno en su idioma) en un solo audio. La voz deja de 0.3 a 0.7 s de silencio al principio y al
    /// final de cada pedazo: se recorta, y las pausas se ponen aquí a la medida (cortita dentro de la frase, `pausaFinal` al terminar).
    func buffer(pedazos: [PedazoVoz], voz: Int, vel: Float, pausaFinal: Double = 0) -> AVAudioPCMBuffer? {
        var todo: [Float] = []
        let ritmo = Double(max(vel, 0.5))
        var pausaPendiente = 0.0
        for p in pedazos {
            var m = generar(p.texto, idioma: p.idioma, voz: voz, vel: p.susurro ? vel * 0.94 : vel)
            if m.isEmpty { continue }
            m = VozIA.recortar(m, frecuencia: frecuencia)
            m = VozIA.emparejar(m, frecuencia: frecuencia)
            if p.susurro { m = Susurro.aplicar(m) }
            if !todo.isEmpty { todo.append(contentsOf: [Float](repeating: 0, count: Int(frecuencia * pausaPendiente))) }
            todo.append(contentsOf: m)
            // "pegado": la frase sigue de corrido en otro idioma (la coma la puso la app), casi sin pausa.
            pausaPendiente = p.pegado ? 0.03 : VozIA.pausaPorSigno(p.texto) / ritmo
        }
        if todo.isEmpty { return nil }
        if pausaFinal > 0 { todo.append(contentsOf: [Float](repeating: 0, count: Int(frecuencia * pausaFinal))) }
        return VozIA.aBuffer(todo, frecuencia: frecuencia)
    }

    static func aBuffer(_ todo: [Float], frecuencia: Double) -> AVAudioPCMBuffer? {
        guard !todo.isEmpty, let fmt = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: frecuencia, channels: 1, interleaved: false),
              let b = AVAudioPCMBuffer(pcmFormat: fmt, frameCapacity: AVAudioFrameCount(todo.count)) else { return nil }
        b.frameLength = AVAudioFrameCount(todo.count)
        todo.withUnsafeBufferPointer { src in
            if let dst = b.floatChannelData?[0], let o = src.baseAddress { dst.update(from: o, count: todo.count) }
        }
        return b
    }

    func silencio(_ segundos: Double) -> AVAudioPCMBuffer? {
        VozIA.aBuffer([Float](repeating: 0, count: max(64, Int(frecuencia * segundos))), frecuencia: frecuencia)
    }

    /// Pausa natural (a velocidad 1×) según el signo con que termina el texto.
    static func pausaPorSigno(_ texto: String) -> Double {
        let cierres = CharacterSet(charactersIn: "\"'”»’)]›").union(.whitespacesAndNewlines)
        guard let u = texto.trimmingCharacters(in: cierres).last else { return 0.2 }
        switch u {
        case ".", "!", "?", "…": return 0.38
        case ":", ";": return 0.26
        case ",": return 0.16
        case "—", "–": return 0.2
        default: return 0.3
        }
    }

    /// Empareja el volumen. La voz genera unas frases más fuertes que otras (las cortas salen hasta el doble de fuertes):
    /// se mide qué tan fuerte suena la parte hablada de cada una y todas se llevan al mismo nivel.
    static func emparejar(_ m: [Float], frecuencia: Double, nivel objetivo: Float = 0.1) -> [Float] {
        let v = max(1, Int(frecuencia * 0.01))
        let n = m.count / v
        if n < 4 { return m }
        var energia = [Float](repeating: 0, count: n)   // potencia media de cada ventana de 10 ms
        var pico: Float = 0, maximo: Float = 0
        m.withUnsafeBufferPointer { x in
            for k in 0..<n {
                var suma: Float = 0
                let base = k * v
                for j in 0..<v {
                    let a = x[base + j]
                    suma += a * a
                    if abs(a) > maximo { maximo = abs(a) }
                }
                energia[k] = suma / Float(v)
                if energia[k] > pico { pico = energia[k] }
            }
        }
        // Solo cuentan las ventanas donde hay voz (más del 10 % del nivel más alto)
        var suma: Float = 0
        var cuenta = 0
        for k in 0..<n where energia[k] > pico * 0.01 { suma += energia[k]; cuenta += 1 }
        guard cuenta > 0, maximo > 0 else { return m }
        let nivel = (suma / Float(cuenta)).squareRoot()
        guard nivel > 0.0005 else { return m }
        var g = min(max(objetivo / nivel, 0.4), 3.0)
        g = min(g, 0.97 / maximo)   // sin saturar
        return m.map { $0 * g }
    }

    /// Quita el silencio del principio y del final del audio, dejando un margen cortito y un fundido para que no truene.
    static func recortar(_ m: [Float], frecuencia: Double) -> [Float] {
        let v = max(1, Int(frecuencia * 0.01))   // ventanas de 10 ms
        let n = m.count / v
        if n < 8 { return m }
        var energia = [Float](repeating: 0, count: n)
        var pico: Float = 0
        m.withUnsafeBufferPointer { x in
            for k in 0..<n {
                var suma: Float = 0
                let base = k * v
                for j in 0..<v { let a = x[base + j]; suma += a * a }
                let r = (suma / Float(v)).squareRoot()
                energia[k] = r
                if r > pico { pico = r }
            }
        }
        let umbral = max(0.0015, pico * 0.01)
        guard let a = energia.firstIndex(where: { $0 > umbral }), let b = energia.lastIndex(where: { $0 > umbral }) else { return m }
        let ini = max(0, (a - 2) * v), fin = min(m.count, (b + 1 + 4) * v)
        if fin - ini < v { return m }
        var r = Array(m[ini..<fin])
        let f = min(r.count / 2, Int(frecuencia * 0.005))
        if f > 0 {
            for k in 0..<f {
                let g = Float(k) / Float(f)
                r[k] *= g
                r[r.count - 1 - k] *= g
            }
        }
        return r
    }

    // MARK: - Descarga

    var avisoDescarga: (([String: Any]) -> Void)?
    private(set) var descargando = false
    private var indice = 0
    private var bytesPrevios: Int64 = 0
    private var sesion: URLSession?

    func descargar() {
        guard !descargando else { return }
        if VozIA.instalado() { avisoDescarga?(["listo": true, "hecho": VozIA.totalBytes, "total": VozIA.totalBytes]); return }
        descargando = true
        try? FileManager.default.createDirectory(at: VozIA.carpeta, withIntermediateDirectories: true)
        var u = VozIA.carpeta.deletingLastPathComponent()
        var valores = URLResourceValues(); valores.isExcludedFromBackup = true
        try? u.setResourceValues(valores)
        indice = 0; bytesPrevios = 0
        sesion = URLSession(configuration: .default, delegate: self, delegateQueue: OperationQueue.main)
        siguiente()
    }

    private func siguiente() {
        while indice < VozIA.archivos.count {
            let a = VozIA.archivos[indice]
            let destino = VozIA.carpeta.appendingPathComponent(a.nombre)
            if let attr = try? FileManager.default.attributesOfItem(atPath: destino.path), (attr[.size] as? NSNumber)?.int64Value == a.tam {
                bytesPrevios += a.tam; indice += 1; continue
            }
            sesion?.downloadTask(with: URL(string: VozIA.base + a.nombre)!).resume()
            return
        }
        descargando = false
        sesion?.finishTasksAndInvalidate(); sesion = nil
        avisoDescarga?(["listo": true, "hecho": VozIA.totalBytes, "total": VozIA.totalBytes])
    }

    func urlSession(_ session: URLSession, downloadTask: URLSessionDownloadTask, didWriteData bytesWritten: Int64, totalBytesWritten: Int64, totalBytesExpectedToWrite: Int64) {
        avisoDescarga?(["hecho": bytesPrevios + totalBytesWritten, "total": VozIA.totalBytes])
    }

    func urlSession(_ session: URLSession, downloadTask: URLSessionDownloadTask, didFinishDownloadingTo location: URL) {
        let a = VozIA.archivos[indice]
        let destino = VozIA.carpeta.appendingPathComponent(a.nombre)
        let codigo = (downloadTask.response as? HTTPURLResponse)?.statusCode ?? 0
        if codigo == 200 {
            try? FileManager.default.removeItem(at: destino)
            try? FileManager.default.moveItem(at: location, to: destino)
        }
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        let a = VozIA.archivos[indice]
        let destino = VozIA.carpeta.appendingPathComponent(a.nombre)
        let tam = ((try? FileManager.default.attributesOfItem(atPath: destino.path))?[.size] as? NSNumber)?.int64Value ?? 0
        if error != nil || tam != a.tam {
            descargando = false
            sesion?.invalidateAndCancel(); sesion = nil
            avisoDescarga?(["error": error?.localizedDescription ?? "No se pudo bajar \(a.nombre)"])
            return
        }
        bytesPrevios += a.tam
        indice += 1
        siguiente()
    }
}


/// Convierte voz normal en susurro, sin internet. En un susurro las cuerdas vocales no vibran: solo pasa aire.
/// Por cada pedacito de 23 ms se mide la forma de la boca (envolvente LPC) y se vuelve a crear el sonido con
/// ruido (aire) en lugar de la vibración. Quedan las mismas palabras y la misma voz, sin tono, y más bajito.
enum Susurro {
    static func aplicar(_ x: [Float], volumen: Double = 0.55) -> [Float] {
        let n = x.count
        let N = 1024, hop = 256, p = 40
        if n < N / 4 { return x }
        var pre = [Double](repeating: 0, count: n)
        pre[0] = Double(x[0])
        for k in 1..<n { pre[k] = Double(x[k]) - 0.97 * Double(x[k - 1]) }
        let w = (0..<N).map { 0.5 - 0.5 * cos(2 * Double.pi * Double($0) / Double(N - 1)) }
        var salida = [Double](repeating: 0, count: n + N)
        var norma = [Double](repeating: 0, count: n + N)
        var f = [Double](repeating: 0, count: N), y = [Double](repeating: 0, count: N)
        var r = [Double](repeating: 0, count: p + 1), a = [Double](repeating: 0, count: p + 1), tmp = a
        var semilla: UInt64 = 0x9E3779B97F4A7C15
        func ruido() -> Double {   // xorshift, uniforme con varianza 1
            semilla ^= semilla << 13; semilla ^= semilla >> 7; semilla ^= semilla << 17
            return (Double(semilla >> 11) / Double(1 << 53) - 0.5) * 3.4641
        }
        var s = 0
        while s < n {
            var eo = 0.0
            for k in 0..<N { let i = s + k; let v = (i < n ? pre[i] : 0) * w[k]; f[k] = v; eo += v * v }
            if eo > 1e-10 {
                for lag in 0...p { var acc = 0.0; var k = lag; while k < N { acc += f[k] * f[k - lag]; k += 1 }; r[lag] = acc }
                r[0] *= 1.0001
                // Levinson-Durbin
                for i in 0...p { a[i] = 0 }
                a[0] = 1
                var e = r[0]
                for i in 1...p {
                    var acc = r[i]
                    for j in 1..<i { acc += a[j] * r[i - j] }
                    let kq = -acc / e
                    for j in 0...i { tmp[j] = a[j] }
                    for j in 1..<i { a[j] = tmp[j] + kq * tmp[i - j] }
                    a[i] = kq
                    e *= (1 - kq * kq)
                    if e <= 0 { break }
                }
                var ey = 0.0
                for k in 0..<N {
                    var v = ruido()
                    let m = min(p, k)
                    if m > 0 { for j in 1...m { v -= a[j] * y[k - j] } }
                    if !v.isFinite { v = 0 }
                    y[k] = v
                    let vw = v * w[k]; ey += vw * vw
                }
                let g = ey > 1e-20 ? (eo / ey).squareRoot() : 0
                for k in 0..<N { salida[s + k] += y[k] * g * w[k]; norma[s + k] += w[k] * w[k] }
            }
            s += hop
        }
        var out = [Float](repeating: 0, count: n)
        var prev = 0.0, maxO = 0.0, maxX: Float = 0
        // De-énfasis parcial (queda más aireado) y un corte de graves: el susurro casi no tiene graves.
        let rc = 1 / (2 * Double.pi * 250), dt = 1 / 44100.0, alfa = rc / (rc + dt)
        var hpX = 0.0, hpY = 0.0
        for k in 0..<n {
            let v = salida[k] / max(norma[k], 1e-3) + 0.6 * prev
            prev = v
            hpY = alfa * (hpY + v - hpX); hpX = v
            out[k] = Float(hpY)
            maxO = max(maxO, abs(hpY)); maxX = max(maxX, abs(x[k]))
        }
        if maxO > 0 { let gg = Float(volumen * Double(maxX) / maxO); for k in 0..<n { out[k] *= gg } }
        return out
    }
}
