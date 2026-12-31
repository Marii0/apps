// Motor de lectura en voz alta. Vive del lado del iPhone para que el libro se siga leyendo
// con la pantalla bloqueada: guarda todas las oraciones del libro y las va diciendo una por una
// con las voces del iPhone (funcionan sin internet).
import Foundation
import AVFoundation
import MediaPlayer
import UIKit

final class VozMotor: NSObject, AVSpeechSynthesizerDelegate {
    static let shared = VozMotor()
    static let letrasPorSegundo: Double = 14.5   // para estimar tiempos a velocidad 1×

    var aviso: ((String, [String: Any]) -> Void)?

    private let sint = AVSpeechSynthesizer()
    private let muestra = AVSpeechSynthesizer()
    private(set) var libro = ""
    private var oraciones: [String] = []
    private var acumulado: [Int] = []
    private var total = 0
    private var capitulos: [(titulo: String, inicio: Int)] = []
    private var titulo = ""
    private var autor = ""
    private var portada: MPMediaItemArtwork?
    private(set) var i = 0
    private(set) var sonando = false
    private var actual: AVSpeechUtterance?
    private var voz: AVSpeechSynthesisVoice?
    // Pedazos de oraciones en otro idioma: índice de la oración → (inicio, largo, idioma)
    private var partes: [Int: [(o: Int, n: Int, l: String, s: Bool)]] = [:]
    private var otras: [String: AVSpeechSynthesisVoice] = [:]
    // Cómo se dice la oración cuando trae palabras en otro idioma reescritas para la voz del libro
    private var dichos: [Int: String] = [:]
    private var segmentos: [(texto: String, o: Int, voz: AVSpeechSynthesisVoice?, susurro: Bool)] = []
    private var seg = 0
    private var desfase = 0
    private var vel: Float = 1
    private var tono: Float = 1
    // Voz de IA (Supertonic): genera el audio de cada oración y lo toca con AVAudioEngine
    private(set) var motor = "iphone"
    private var vozIA = 0
    private var idiomaBase = "es"
    private var piezasIA: [Int: [PedazoVoz]] = [:]
    /// Oraciones con las que termina un párrafo (después va una pausa más larga)
    private var finParrafo: Set<Int> = []
    private let motorAudio = AVAudioEngine()
    private let nodo = AVAudioPlayerNode()
    private let nodoMuestra = AVAudioPlayerNode()
    private var audioListo = false
    private var enIA = false
    /// Audio ya hecho de una oración (o de su primera parte), esperando su turno o sonando.
    private struct AudioListo {
        let id: Int
        let k: Int            // oración
        let primero: Bool     // empieza la oración
        let ultimo: Bool      // termina la oración
        let buffer: AVAudioPCMBuffer
    }
    /// Audio hecho, en orden; el primero es el que está sonando (o el que sonará al darle play).
    private var colaIA: [AudioListo] = []
    private var idAudio = 0
    private var generandoIA = false
    /// Cambia cuando lo que se estaba generando ya no sirve (otra voz, otra velocidad, otro lugar del libro).
    private var tokenIA = 0
    /// Cambia cada vez que se detiene el reproductor, para ignorar los avisos de lo que tenía programado.
    private var tokenNodo = 0
    private var nodoActivo = false
    /// Cuadros de los audios que ya terminaron desde que arrancó el reproductor, y cuadros que se saltaron del primero.
    private var cuadrosHechos: Int64 = 0
    private var desfaseIA = 0
    private var siguienteIA = 0
    /// Oración con la que se empezó a leer: se parte en dos para que el primer pedazo suene más rápido.
    private var inicioIA = -1
    private var pausadoIA = false
    /// En pausa: cuadro del primer audio de la cola donde se quedó.
    private var posPausaIA = 0
    private var idMuestra = 0
    private var reloj: Timer?
    private(set) var finTemporizador: Date?
    private(set) var pararEn: Int?
    private var comandosListos = false
    private var ultimoGuardado = Date.distantPast

    override init() {
        super.init()
        sint.delegate = self
        let nc = NotificationCenter.default
        nc.addObserver(self, selector: #selector(interrupcion(_:)), name: AVAudioSession.interruptionNotification, object: nil)
        nc.addObserver(self, selector: #selector(cambioRuta(_:)), name: AVAudioSession.routeChangeNotification, object: nil)
        nc.addObserver(self, selector: #selector(cambioMotorAudio(_:)), name: .AVAudioEngineConfigurationChange, object: motorAudio)
    }

    // MARK: - Voces

    static func voces() -> [[String: Any]] {
        var lista: [[String: Any]] = []
        for v in AVSpeechSynthesisVoice.speechVoices() {
            if #available(iOS 17.0, *) {
                if v.voiceTraits.contains(.isNoveltyVoice) || v.voiceTraits.contains(.isPersonalVoice) { continue }
            }
            var genero = "?"
            switch v.gender {
            case .female: genero = "f"
            case .male: genero = "m"
            default: genero = "?"
            }
            var calidad = 1
            if v.quality == .enhanced { calidad = 2 }
            if #available(iOS 16.0, *) { if v.quality == .premium { calidad = 3 } }
            let clasica = v.identifier.lowercased().contains("eloquence")
            lista.append(["id": v.identifier, "nombre": v.name, "idioma": v.language, "genero": genero,
                          "calidad": clasica ? 0 : calidad])
        }
        return lista
    }

    // MARK: - Libro

    func cargar(libro: String, oraciones: [String], titulo: String, autor: String, portada: String, capitulos: [(String, Int)],
                partes: [Int: [(o: Int, n: Int, l: String, s: Bool)]], dichos: [Int: String],
                piezasIA: [Int: [PedazoVoz]], idioma: String, finParrafo: Set<Int>) {
        detenerHabla()
        detenerIA()
        pausarMotorAudio()
        self.piezasIA = piezasIA
        self.finParrafo = finParrafo
        self.idiomaBase = idioma
        sonando = false
        actual = nil
        self.libro = libro
        self.oraciones = oraciones
        self.partes = partes
        self.dichos = dichos
        self.titulo = titulo
        self.autor = autor
        self.capitulos = capitulos.map { (titulo: $0.0, inicio: $0.1) }
        var a = 0
        acumulado = oraciones.map { o in let x = a; a += o.count; return x }
        total = max(a, 1)
        self.portada = nil
        if let img = VozMotor.imagen(portada) {
            self.portada = MPMediaItemArtwork(boundsSize: img.size) { _ in img }
        }
        let guardada = VozMotor.posicionGuardada(libro)
        i = min(max(guardada?.i ?? 0, 0), max(oraciones.count - 1, 0))
        pararEn = nil
        if avance?.libro != libro { avance = nil }
        actualizarPantallaBloqueo()
    }

    // MARK: - Avance para el Kindle (servidor de sincronización de KOReader)
    // Se manda desde aquí porque con la pantalla bloqueada el JavaScript de la app está dormido.

    struct Avance {
        let libro: String
        let url: URL
        let usuario: String
        let clave: String
        let dispositivo: String
        let documento: String
        /// Primera oración de cada párrafo y cómo se llama ese lugar en KOReader (página o xpointer), en orden.
        let puntos: [(i: Int, p: String)]
    }
    private var avance: Avance?
    private var ultimoEnvio = Date.distantPast
    private var enviando = false
    private var otroEnvio = false

    func configurarAvance(_ a: Avance?) { avance = a }

    /// Última oración que sí llegó al servidor.
    static func enviada(_ libro: String) -> Int? {
        UserDefaults.standard.object(forKey: "ko." + libro) as? Int
    }

    /// Mientras lee, cada minuto; al pausar o terminar, en ese momento.
    private func mandarAvance(ya: Bool) {
        guard let a = avance, a.libro == libro, !oraciones.isEmpty else { return }
        if !ya && Date().timeIntervalSince(ultimoEnvio) < 60 { return }
        if enviando { if ya { otroEnvio = true }; return }
        let k = limitar(i)
        guard VozMotor.enviada(libro) != k, let punto = a.puntos.last(where: { $0.i <= k }) else { return }
        let pct = k >= oraciones.count - 1 ? 1 : Double(acumulado[k]) / Double(total)
        let cuerpo: [String: Any] = ["document": a.documento, "progress": punto.p, "percentage": (pct * 10000).rounded() / 10000,
                                     "device": "Mi Lector", "device_id": a.dispositivo]
        guard let json = try? JSONSerialization.data(withJSONObject: cuerpo) else { return }
        var r = URLRequest(url: a.url, timeoutInterval: 15)
        r.httpMethod = "PUT"
        r.httpBody = json
        r.setValue("application/json", forHTTPHeaderField: "Content-Type")
        r.setValue("application/vnd.koreader.v1+json", forHTTPHeaderField: "Accept")
        r.setValue(a.usuario, forHTTPHeaderField: "x-auth-user")
        r.setValue(a.clave, forHTTPHeaderField: "x-auth-key")
        r.allowsCellularAccess = false   // solo por Wi-Fi: no gasta datos móviles
        ultimoEnvio = Date()
        enviando = true
        // Al pausar con la pantalla bloqueada, iOS duerme la app: se le pide tiempo para terminar el envío.
        var tarea = UIBackgroundTaskIdentifier.invalid
        let soltar = {
            if tarea != .invalid { UIApplication.shared.endBackgroundTask(tarea); tarea = .invalid }
        }
        tarea = UIApplication.shared.beginBackgroundTask(withName: "avance") { soltar() }
        URLSession.shared.dataTask(with: r) { [weak self] _, resp, _ in
            let codigo = (resp as? HTTPURLResponse)?.statusCode ?? 0
            DispatchQueue.main.async {
                if (200..<300).contains(codigo) {
                    UserDefaults.standard.set(k, forKey: "ko." + a.libro)
                    self?.aviso?("avance", ["libro": a.libro, "i": k])
                    AvancePendiente.shared.cancelar()
                } else if self?.sonando != true && !(400..<500).contains(codigo) {
                    // Pausaste sin Wi-Fi: iOS lo manda en cuanto haya, aunque la app esté cerrada.
                    AvancePendiente.shared.dejar(r, json: json, libro: a.libro, i: k)
                }
                self?.enviando = false
                if self?.otroEnvio == true { self?.otroEnvio = false; self?.mandarAvance(ya: true) }
                soltar()
            }
        }.resume()
    }

    func config(voz id: String?, vel: Float?, tono: Float?, otras ids: [String: String]?, motor m: String?, vozIA v: Int?, idioma: String?) {
        let antes = firmaIA()
        if let m = m { motor = m }
        if let v = v { vozIA = v }
        if let l = idioma { idiomaBase = l }
        if let id = id { voz = id.isEmpty ? nil : AVSpeechSynthesisVoice(identifier: id) }
        if let ids = ids {
            var r: [String: AVSpeechSynthesisVoice] = [:]
            for (l, vid) in ids { if let v = AVSpeechSynthesisVoice(identifier: vid) { r[l] = v } }
            otras = r
        }
        if let v = vel { self.vel = max(0.4, min(v, 3.5)) }
        if let t = tono { self.tono = max(0.5, min(t, 2.0)) }
        if firmaIA() != antes { detenerIA() }   // el audio hecho con la voz o velocidad de antes ya no sirve
        if sonando { arrancar() } else { actual = nil; detenerHabla(); prepararIA() }
        actualizarPantallaBloqueo()
    }

    private func firmaIA() -> String { "\(motor)|\(vozIA)|\(idiomaBase)|\(vel)" }
    private var usaIA: Bool { motor == "ia" && VozIA.instalado() }

    /// Empieza a leer en la oración i con el motor que toca (IA si está escogida y bajada).
    private func arrancar() {
        enIA = usaIA
        if enIA { detenerHabla(); actual = nil; iniciarIA() } else { detenerIA(); hablarActual() }
    }

    // MARK: - Reproducción

    func reproducir(desde: Int?) {
        guard !oraciones.isEmpty else { return }
        if let d = desde { i = limitar(d) }
        activarAudio()
        configurarComandos()
        sonando = true
        arrancar()
        avisarEstado()
    }

    func pausar() {
        guard sonando else { return }
        sonando = false
        if enIA {
            // Se anota dónde se quedó y se apaga el motor de audio (si sigue prendido, el iPhone muestra que "está sonando").
            // El audio hecho se queda guardado: al volver suena al instante desde ahí.
            posPausaIA = posicionIA()
            pausadoIA = true
            pararNodo()
            pausarMotorAudio()
        } else if sint.isSpeaking { sint.pauseSpeaking(at: .word) }
        guardar(forzar: true)
        avisarEstado()
        actualizarPantallaBloqueo()
    }

    func continuar() {
        guard !oraciones.isEmpty else { return }
        if !enIA, sint.isPaused, actual != nil {
            activarAudio()
            configurarComandos()
            sonando = true
            sint.continueSpeaking()
            avisarEstado()
            actualizarPantallaBloqueo()
        } else {
            reproducir(desde: nil)   // con la voz de IA sigue donde se quedó, con el audio que ya estaba hecho
        }
    }

    func detener() {
        sonando = false
        detenerHabla()
        detenerIA()
        pausarMotorAudio()
        actual = nil
        guardar(forzar: true)
        avisarEstado()
        actualizarPantallaBloqueo()
    }

    func saltar(a destino: Int) {
        guard !oraciones.isEmpty else { return }
        i = limitar(destino)
        guardar(forzar: true)
        if sonando { arrancar() } else {
            actual = nil
            detenerHabla()
            pausadoIA = false   // se fue a otra oración (o al principio de esta): ya no se sigue a media frase
            posPausaIA = 0
            prepararIA()
            aviso?("oracion", ["i": i])
            actualizarPantallaBloqueo()
        }
    }

    func temporizador(minutos: Double, finIndice: Int?) {
        reloj?.invalidate()
        reloj = nil
        finTemporizador = nil
        pararEn = finIndice
        if minutos > 0 {
            finTemporizador = Date().addingTimeInterval(minutos * 60)
            reloj = Timer.scheduledTimer(withTimeInterval: minutos * 60, repeats: false) { [weak self] _ in
                guard let s = self else { return }
                s.finTemporizador = nil
                s.pausar()
                s.aviso?("temporizador", ["fin": 0])
            }
        }
    }

    func probar(voz id: String, texto: String, vel v: Float) {
        activarAudio()
        if muestra.isSpeaking { muestra.stopSpeaking(at: .immediate) }
        let u = AVSpeechUtterance(string: texto)
        u.voice = AVSpeechSynthesisVoice(identifier: id)
        u.rate = VozMotor.tasa(v)
        muestra.speak(u)
    }

    func probarIA(voz: Int, texto: String, idioma: String, vel v: Float) {
        activarAudio()
        VozIA.shared.cola.async { [weak self] in
            guard let b = VozIA.shared.buffer(pedazos: [(texto: texto, idioma: idioma, susurro: false, pegado: false)], voz: voz, vel: v) else { return }
            DispatchQueue.main.async {
                guard let s = self else { return }
                s.prepararAudio()
                s.idMuestra += 1
                let id = s.idMuestra
                s.nodoMuestra.stop()
                s.nodoMuestra.scheduleBuffer(b, completionCallbackType: .dataPlayedBack) { _ in
                    // Al terminar la muestra, si el libro no está sonando se apaga el motor de audio.
                    DispatchQueue.main.async {
                        guard let s = self, id == s.idMuestra, !s.sonando else { return }
                        s.pausarMotorAudio()
                    }
                }
                s.nodoMuestra.play()
            }
        }
    }

    // MARK: - Voz de IA

    private func prepararAudio() {
        if !audioListo {
            motorAudio.attach(nodo)
            motorAudio.attach(nodoMuestra)
            let fmt = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: VozIA.shared.frecuencia, channels: 1, interleaved: false)
            motorAudio.connect(nodo, to: motorAudio.mainMixerNode, format: fmt)
            motorAudio.connect(nodoMuestra, to: motorAudio.mainMixerNode, format: fmt)
            audioListo = true
        }
        if !motorAudio.isRunning {
            motorAudio.prepare()
            try? motorAudio.start()
        }
    }

    private func pausarMotorAudio() {
        if audioListo && motorAudio.isRunning { motorAudio.pause() }
    }

    /// Detiene el reproductor (sin tirar el audio hecho).
    private func pararNodo() {
        tokenNodo += 1
        nodoActivo = false
        cuadrosHechos = 0
        desfaseIA = 0
        if audioListo { nodo.stop() }
    }

    /// Tira todo el audio hecho: cambió la voz, la velocidad o el lugar del libro.
    private func detenerIA() {
        tokenIA += 1
        colaIA.removeAll()
        generandoIA = false
        pausadoIA = false
        posPausaIA = 0
        pararNodo()
    }

    /// Deja la cola de audio empezando en la oración i, aprovechando lo que ya esté hecho.
    /// Regresa desde qué cuadro del primer audio hay que tocar (más de 0 solo al volver de una pausa).
    private func acomodarCola() -> Int {
        if pausadoIA, let a = colaIA.first, a.k == i { return posPausaIA }
        pausadoIA = false
        posPausaIA = 0
        if let n = colaIA.firstIndex(where: { $0.k == i && $0.primero }) {
            if n > 0 { colaIA.removeFirst(n) }
            return 0
        }
        // Ya se está haciendo justo el audio de aquí (p. ej. se empezó a preparar al abrir el libro): se espera ese.
        if colaIA.isEmpty && generandoIA && siguienteIA == i + 1 { return 0 }
        detenerIA()
        siguienteIA = i
        inicioIA = i
        return 0
    }

    private func iniciarIA() {
        let desde = acomodarCola()
        pausadoIA = false
        posPausaIA = 0
        prepararAudio()
        aviso?("oracion", ["i": i])
        actualizarPantallaBloqueo()
        programarCola(desde: desde)
        alimentar()
    }

    /// En pausa: deja hecho el audio de donde se va a empezar, para que al darle play suene de inmediato.
    private func prepararIA() {
        enIA = usaIA
        guard enIA, !oraciones.isEmpty else { detenerIA(); return }
        pararNodo()
        _ = acomodarCola()
        alimentar()
    }

    /// Programa en el reproductor todo el audio hecho. `desde`: cuadros del primero que ya se oyeron.
    private func programarCola(desde: Int) {
        pararNodo()
        guard sonando, !colaIA.isEmpty else { return }
        prepararAudio()
        let t = tokenNodo
        for (n, a) in colaIA.enumerated() {
            if n == 0, desde > 0, let r = VozMotor.resto(a.buffer, desde: desde) {
                desfaseIA = desde
                programar(r, id: a.id, t)
            } else {
                programar(a.buffer, id: a.id, t)
            }
        }
        nodoActivo = true
        nodo.play()
    }

    private func programar(_ b: AVAudioPCMBuffer, id: Int, _ t: Int) {
        let cuadros = Int64(b.frameLength)
        nodo.scheduleBuffer(b, completionCallbackType: .dataPlayedBack) { [weak self] _ in
            DispatchQueue.main.async { self?.terminoAudio(id, cuadros, t) }
        }
    }

    /// Copia del audio a partir del cuadro `desde`, con una entrada suave.
    static func resto(_ b: AVAudioPCMBuffer, desde: Int) -> AVAudioPCMBuffer? {
        let n = Int(b.frameLength) - desde
        guard desde > 0, n > 256, let r = AVAudioPCMBuffer(pcmFormat: b.format, frameCapacity: AVAudioFrameCount(n)),
              let src = b.floatChannelData?[0], let dst = r.floatChannelData?[0] else { return nil }
        dst.update(from: src + desde, count: n)
        r.frameLength = AVAudioFrameCount(n)
        let f = min(n, Int(b.format.sampleRate * 0.01))
        if f > 0 { for k in 0..<f { dst[k] *= Float(k) / Float(f) } }
        return r
    }

    /// Cuadro del primer audio de la cola que va sonando en este momento.
    private func posicionIA() -> Int {
        guard let a = colaIA.first else { return 0 }
        let f = VozIA.shared.frecuencia
        var pos = desfaseIA
        if nodoActivo, let nt = nodo.lastRenderTime, nt.isSampleTimeValid, let pt = nodo.playerTime(forNodeTime: nt), pt.sampleRate > 0 {
            let tocados = Int64(Double(pt.sampleTime) * f / pt.sampleRate) - cuadrosHechos
            if tocados > 0 { pos += Int(tocados) }
            pos -= Int(f * 0.25)   // un poquito atrás, para no comerse el principio de la palabra (y por el retraso de los audífonos)
        }
        let tope = Int(a.buffer.frameLength) - Int(f * 0.05)
        return max(0, min(pos, tope))
    }

    /// Pedazos de la oración k: cada uno con su idioma (la misma voz lo dice con ese acento).
    /// Los arma la app (JS), que ya pega los signos sueltos y pone comas entre pedazos.
    private func pedazosIA(_ k: Int) -> [PedazoVoz] {
        if let ps = piezasIA[k], !ps.isEmpty { return ps }
        return [(texto: oraciones[k], idioma: idiomaBase, susurro: false, pegado: false)]
    }

    /// Pausa después de la oración k: corta dentro del párrafo, más larga al cambiar de párrafo o después de un título.
    private func pausaTras(_ k: Int) -> Double {
        let ritmo = Double(max(vel, 0.5))
        if finParrafo.contains(k) || k >= oraciones.count - 1 { return 0.75 / ritmo }
        return VozIA.pausaPorSigno(oraciones[k]) / ritmo
    }

    private func segundosListos() -> Double {
        var c: Int64 = 0
        for a in colaIA { c += Int64(a.buffer.frameLength) }
        return Double(c) / VozIA.shared.frecuencia
    }

    /// Va haciendo el audio de las oraciones que siguen hasta tener medio minuto por delante (o solo el arranque, si está
    /// en pausa). Así una oración corta seguida de una larga ya no deja un silencio mientras se genera la larga.
    private func alimentar() {
        guard enIA, !generandoIA, siguienteIA < oraciones.count else { return }
        let listos = segundosListos()
        if sonando { guard listos < 30, colaIA.count < 30 else { return } }
        else { guard listos < 5, colaIA.count < 3 else { return } }
        let k = siguienteIA
        siguienteIA += 1
        generandoIA = true
        let t = tokenIA
        let pedazos = pedazosIA(k), voz = vozIA, v = vel
        let pausa = pausaTras(k)
        // La primera oración se genera en dos partes: la primera (corta) empieza a sonar mientras se hace el resto.
        let partes = (k == inicioIA && colaIA.isEmpty) ? VozMotor.partirInicio(pedazos) : nil
        VozIA.shared.cola.async { [weak self] in
            func entregar(_ b: AVAudioPCMBuffer?, primero: Bool, ultimo: Bool) {
                DispatchQueue.main.async {
                    guard let s = self, t == s.tokenIA else { return }
                    s.recibir(b, k: k, primero: primero, ultimo: ultimo)
                }
            }
            if let pp = partes {
                let enMedio = pp.0.last.map { $0.pegado ? 0.03 : VozIA.pausaPorSigno($0.texto) / Double(max(v, 0.5)) } ?? 0.1
                entregar(VozIA.shared.buffer(pedazos: pp.0, voz: voz, vel: v, pausaFinal: enMedio), primero: true, ultimo: false)
                entregar(VozIA.shared.buffer(pedazos: pp.1, voz: voz, vel: v, pausaFinal: pausa), primero: false, ultimo: true)
            } else {
                entregar(VozIA.shared.buffer(pedazos: pedazos, voz: voz, vel: v, pausaFinal: pausa), primero: true, ultimo: true)
            }
        }
    }

    private func recibir(_ b: AVAudioPCMBuffer?, k: Int, primero: Bool, ultimo: Bool) {
        if ultimo { generandoIA = false }
        // Si de una oración no salió audio (puros signos), se pone un silencio mínimo para que la lectura siga su curso.
        if let buffer = b ?? (ultimo ? VozIA.shared.silencio(0.05) : nil) {
            idAudio += 1
            let a = AudioListo(id: idAudio, k: k, primero: primero, ultimo: ultimo, buffer: buffer)
            colaIA.append(a)
            if sonando {
                if nodoActivo { programar(buffer, id: a.id, tokenNodo) } else { programarCola(desde: 0) }
            }
        } else if ultimo && sonando && colaIA.isEmpty {
            terminoOracion(k)
        }
        alimentar()
    }

    /// Corta lo primero de la oración en una coma (o en el primer pedazo de otro idioma) si es larga.
    static func partirInicio(_ ps: [PedazoVoz]) -> ([PedazoVoz], [PedazoVoz])? {
        if ps.count > 1 { return ([ps[0]], Array(ps[1...])) }
        guard let p = ps.first else { return nil }
        let t = p.texto as NSString
        if t.length < 90 { return nil }
        guard let re = try? NSRegularExpression(pattern: "[,;:—–](?=\\s)") else { return nil }
        let fin = min(t.length, 160)
        guard fin > 20 else { return nil }
        for m in re.matches(in: p.texto, range: NSRange(location: 20, length: fin - 20)) {
            let corte = m.range.location + 1
            let a = t.substring(to: corte).trimmingCharacters(in: .whitespaces)
            let b = t.substring(from: corte).trimmingCharacters(in: .whitespaces)
            if a.isEmpty || b.isEmpty { return nil }
            return ([(texto: a, idioma: p.idioma, susurro: p.susurro, pegado: false)], [(texto: b, idioma: p.idioma, susurro: p.susurro, pegado: false)])
        }
        return nil
    }

    /// Un audio terminó de sonar.
    private func terminoAudio(_ id: Int, _ cuadros: Int64, _ t: Int) {
        guard t == tokenNodo, let a = colaIA.first, a.id == id else { return }
        colaIA.removeFirst()
        cuadrosHechos += cuadros
        desfaseIA = 0
        if colaIA.isEmpty { pararNodo() }   // se acabó lo hecho: el reproductor vuelve a arrancar con el audio que siga
        if a.ultimo { terminoOracion(a.k) }
        alimentar()
    }

    private func terminoOracion(_ k: Int) {
        if let p = pararEn, k >= p {
            // "Parar al terminar el capítulo": queda en pausa, con lo que sigue ya hecho.
            pararEn = nil
            i = limitar(k + 1)
            sonando = false
            pausadoIA = true
            posPausaIA = 0
            pararNodo()
            pausarMotorAudio()
            guardar(forzar: true)
            avisarEstado()
            aviso?("oracion", ["i": i])
            aviso?("temporizador", ["fin": 0])
            actualizarPantallaBloqueo()
            return
        }
        i = k + 1
        guardar(forzar: false)
        if i >= oraciones.count { detenerIA(); pausarMotorAudio(); terminar(); return }
        aviso?("oracion", ["i": i])
        actualizarPantallaBloqueo()
    }

    @objc private func cambioMotorAudio(_ n: Notification) {
        // El iPhone cambió la salida de audio y detuvo el motor: se vuelve a programar lo que estaba sonando.
        DispatchQueue.main.async {
            guard self.enIA, self.sonando else { return }
            let desde = self.posicionIA()
            self.programarCola(desde: desde)
        }
    }

    // MARK: - Interno

    private func limitar(_ x: Int) -> Int { min(max(x, 0), max(oraciones.count - 1, 0)) }

    static func tasa(_ vel: Float) -> Float {
        let base = AVSpeechUtteranceDefaultSpeechRate   // 0.5
        let r = vel <= 1 ? base * vel : base + (vel - 1) * 0.3
        return min(max(r, AVSpeechUtteranceMinimumSpeechRate), AVSpeechUtteranceMaximumSpeechRate)
    }

    private func detenerHabla() {
        if sint.isSpeaking || sint.isPaused { sint.stopSpeaking(at: .immediate) }
    }

    // Parte la oración: lo que está en otro idioma lo dice la voz de ese idioma.
    private func armarSegmentos() {
        let texto = dichos[i] ?? oraciones[i]
        let t = texto as NSString
        var r: [(texto: String, o: Int, voz: AVSpeechSynthesisVoice?, susurro: Bool)] = []
        func agregar(_ a: Int, _ b: Int, _ v: AVSpeechSynthesisVoice?, _ s: Bool) {
            guard b > a else { return }
            let pedazo = t.substring(with: NSRange(location: a, length: b - a))
            if pedazo.rangeOfCharacter(from: .alphanumerics) == nil {
                // Signos sueltos ("?", "!"): se pegan al pedazo anterior para no perder la entonación.
                if var u = r.popLast() { u.texto += pedazo; r.append(u) }
                return
            }
            r.append((texto: pedazo, o: a, voz: v, susurro: s))
        }
        if let ps = partes[i], !ps.isEmpty {
            var pos = 0
            for p in ps.sorted(by: { $0.o < $1.o }) {
                let a = max(p.o, pos), b = min(p.o + p.n, t.length)
                if a >= b { continue }
                agregar(pos, a, voz, false)
                agregar(a, b, p.l.isEmpty ? voz : (otras[p.l] ?? voz), p.s)
                pos = b
            }
            agregar(pos, t.length, voz, false)
        }
        segmentos = r.isEmpty ? [(texto: texto, o: 0, voz: voz, susurro: false)] : r
        seg = 0
    }

    private func hablarActual() {
        guard i < oraciones.count else { terminar(); return }
        armarSegmentos()
        decirSegmento(detener: true)
        aviso?("oracion", ["i": i])
        actualizarPantallaBloqueo()
    }

    private func decirSegmento(detener: Bool) {
        let s = segmentos[seg]
        let u = AVSpeechUtterance(string: s.texto)
        if let v = s.voz { u.voice = v }
        // Las voces del iPhone no saben susurrar: se acerca bajando volumen y un poco la velocidad.
        u.rate = VozMotor.tasa(s.susurro ? vel * 0.92 : vel)
        u.pitchMultiplier = tono
        if s.susurro { u.volume = 0.45 }
        u.postUtteranceDelay = seg == segmentos.count - 1 ? 0.02 : 0
        actual = u
        desfase = s.o
        if detener { detenerHabla() }
        DispatchQueue.main.async { [weak self] in
            guard let yo = self, yo.actual === u, yo.sonando else { return }
            yo.sint.speak(u)
        }
    }

    private func termino(_ u: AVSpeechUtterance) {
        guard u === actual, sonando else { return }
        if seg + 1 < segmentos.count {
            seg += 1
            decirSegmento(detener: false)
            return
        }
        if let p = pararEn, i >= p {
            pararEn = nil
            i = limitar(i + 1)
            actual = nil
            pausar()
            aviso?("oracion", ["i": i])
            aviso?("temporizador", ["fin": 0])
            return
        }
        i += 1
        guardar(forzar: false)
        if i >= oraciones.count { terminar(); return }
        hablarActual()
    }

    private func terminar() {
        i = max(oraciones.count - 1, 0)
        sonando = false
        actual = nil
        guardar(forzar: true)
        aviso?("estado", ["sonando": false, "i": i, "terminado": true])
        mandarAvance(ya: true)
        actualizarPantallaBloqueo()
    }

    private func avisarEstado() {
        if !sonando { mandarAvance(ya: true) }
        aviso?("estado", ["sonando": sonando, "i": i])
    }

    private func activarAudio() {
        let s = AVAudioSession.sharedInstance()
        try? s.setCategory(.playback, mode: .spokenAudio, options: [])
        try? s.setActive(true)
    }

    // Posición guardada en el iPhone (por si la app se cierra mientras lee con la pantalla bloqueada)
    private func guardar(forzar: Bool) {
        guard !libro.isEmpty else { return }
        if sonando { mandarAvance(ya: false) }
        if !forzar && Date().timeIntervalSince(ultimoGuardado) < 3 { return }
        ultimoGuardado = Date()
        UserDefaults.standard.set(["i": i, "t": Date().timeIntervalSince1970 * 1000], forKey: "pos." + libro)
    }

    static func posicionGuardada(_ libro: String) -> (i: Int, t: Double)? {
        guard let d = UserDefaults.standard.dictionary(forKey: "pos." + libro),
              let i = d["i"] as? Int, let t = d["t"] as? Double else { return nil }
        return (i, t)
    }

    static func imagen(_ dataURL: String) -> UIImage? {
        guard !dataURL.isEmpty, let coma = dataURL.firstIndex(of: ",") else { return nil }
        let b64 = String(dataURL[dataURL.index(after: coma)...])
        guard let datos = Data(base64Encoded: b64) else { return nil }
        return UIImage(data: datos)
    }

    // MARK: - Pantalla de bloqueo y audífonos

    private func segundos(_ k: Int) -> Double {
        guard !acumulado.isEmpty else { return 0 }
        return Double(acumulado[min(max(k, 0), acumulado.count - 1)]) / (VozMotor.letrasPorSegundo * Double(vel))
    }

    private func indice(enSegundos s: Double) -> Int {
        let letras = Int(max(s, 0) * VozMotor.letrasPorSegundo * Double(vel))
        var lo = 0, hi = max(acumulado.count - 1, 0)
        while lo < hi {
            let mid = (lo + hi + 1) / 2
            if acumulado[mid] <= letras { lo = mid } else { hi = mid - 1 }
        }
        return lo
    }

    private func capituloActual() -> Int? {
        var r: Int? = nil
        for (k, c) in capitulos.enumerated() where c.inicio <= i { r = k }
        return r
    }

    private func actualizarPantallaBloqueo() {
        guard !oraciones.isEmpty else { return }
        var info: [String: Any] = [:]
        if let k = capituloActual() {
            info[MPMediaItemPropertyTitle] = capitulos[k].titulo
            info[MPMediaItemPropertyArtist] = titulo
        } else {
            info[MPMediaItemPropertyTitle] = titulo
            info[MPMediaItemPropertyArtist] = autor.isEmpty ? "Mi Lector" : autor
        }
        info[MPMediaItemPropertyAlbumTitle] = titulo
        info[MPMediaItemPropertyPlaybackDuration] = Double(total) / (VozMotor.letrasPorSegundo * Double(vel))
        info[MPNowPlayingInfoPropertyElapsedPlaybackTime] = segundos(i)
        info[MPNowPlayingInfoPropertyPlaybackRate] = sonando ? 1.0 : 0.0
        info[MPNowPlayingInfoPropertyDefaultPlaybackRate] = 1.0
        info[MPNowPlayingInfoPropertyMediaType] = MPNowPlayingInfoMediaType.audio.rawValue
        if let p = portada { info[MPMediaItemPropertyArtwork] = p }
        MPNowPlayingInfoCenter.default().nowPlayingInfo = info
        MPNowPlayingInfoCenter.default().playbackState = sonando ? .playing : .paused
    }

    private func configurarComandos() {
        guard !comandosListos else { return }
        comandosListos = true
        let c = MPRemoteCommandCenter.shared()
        c.playCommand.addTarget { [weak self] _ in self?.continuar(); return .success }
        c.pauseCommand.addTarget { [weak self] _ in self?.pausar(); return .success }
        c.togglePlayPauseCommand.addTarget { [weak self] _ in
            guard let s = self else { return .commandFailed }
            if s.sonando { s.pausar() } else { s.continuar() }
            return .success
        }
        c.skipForwardCommand.preferredIntervals = [15]
        c.skipForwardCommand.addTarget { [weak self] e in
            guard let s = self else { return .commandFailed }
            let seg = (e as? MPSkipIntervalCommandEvent)?.interval ?? 15
            s.saltar(a: max(s.indice(enSegundos: s.segundos(s.i) + seg), s.i + 1))
            return .success
        }
        c.skipBackwardCommand.preferredIntervals = [15]
        c.skipBackwardCommand.addTarget { [weak self] e in
            guard let s = self else { return .commandFailed }
            let seg = (e as? MPSkipIntervalCommandEvent)?.interval ?? 15
            s.saltar(a: min(s.indice(enSegundos: s.segundos(s.i) - seg), max(s.i - 1, 0)))
            return .success
        }
        c.changePlaybackPositionCommand.addTarget { [weak self] e in
            guard let s = self, let ev = e as? MPChangePlaybackPositionCommandEvent else { return .commandFailed }
            s.saltar(a: s.indice(enSegundos: ev.positionTime))
            return .success
        }
        c.nextTrackCommand.addTarget { [weak self] _ in
            guard let s = self else { return .commandFailed }
            if let sig = s.capitulos.first(where: { $0.inicio > s.i }) { s.saltar(a: sig.inicio) }
            return .success
        }
        c.previousTrackCommand.addTarget { [weak self] _ in
            guard let s = self else { return .commandFailed }
            let k = s.capituloActual()
            if let k = k {
                // Si ya va avanzado en el capítulo, regresa a su inicio; si no, al anterior.
                let inicio = s.capitulos[k].inicio
                if s.i - inicio > 3 || k == 0 { s.saltar(a: inicio) } else { s.saltar(a: s.capitulos[k - 1].inicio) }
            } else { s.saltar(a: 0) }
            return .success
        }
    }

    @objc private func interrupcion(_ n: Notification) {
        guard let info = n.userInfo, let valor = info[AVAudioSessionInterruptionTypeKey] as? UInt,
              let tipo = AVAudioSession.InterruptionType(rawValue: valor) else { return }
        DispatchQueue.main.async {
            if tipo == .began {
                if self.sonando { self.pausar(); self.seguirTrasInterrupcion = true }
            } else {
                let op = (info[AVAudioSessionInterruptionOptionKey] as? UInt).map { AVAudioSession.InterruptionOptions(rawValue: $0) } ?? []
                if self.seguirTrasInterrupcion && op.contains(.shouldResume) { self.continuar() }
                self.seguirTrasInterrupcion = false
            }
        }
    }
    private var seguirTrasInterrupcion = false

    @objc private func cambioRuta(_ n: Notification) {
        guard let info = n.userInfo, let valor = info[AVAudioSessionRouteChangeReasonKey] as? UInt,
              let razon = AVAudioSession.RouteChangeReason(rawValue: valor) else { return }
        // Al quitarse los audífonos se pausa, como cualquier app de audio.
        if razon == .oldDeviceUnavailable { DispatchQueue.main.async { self.pausar() } }
    }

    // MARK: - AVSpeechSynthesizerDelegate

    func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
        guard synthesizer === sint else { return }
        DispatchQueue.main.async { [weak self] in self?.termino(utterance) }
    }

    func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, willSpeakRangeOfSpeechString characterRange: NSRange, utterance: AVSpeechUtterance) {
        guard synthesizer === sint else { return }
        DispatchQueue.main.async { [weak self] in
            guard let s = self, utterance === s.actual else { return }
            s.aviso?("palabra", ["i": s.i, "ini": s.desfase + characterRange.location, "len": characterRange.length])
        }
    }
}

/// Deja el último avance en manos de iOS para que lo mande cuando vuelva el Wi-Fi.
final class AvancePendiente: NSObject, URLSessionTaskDelegate {
    static let shared = AvancePendiente()
    private lazy var sesion: URLSession = {
        let c = URLSessionConfiguration.background(withIdentifier: "io.github.marii0.milector.avance")
        c.allowsCellularAccess = false
        c.isDiscretionary = false
        c.timeoutIntervalForResource = 24 * 3600
        return URLSession(configuration: c, delegate: self, delegateQueue: .main)
    }()

    /// Se llama al abrir la app, para enterarse de lo que se mandó mientras estaba cerrada.
    func activar() { _ = sesion }

    func cancelar() { sesion.getAllTasks { $0.forEach { $0.cancel() } } }

    func dejar(_ peticion: URLRequest, json: Data, libro: String, i: Int) {
        let archivo = FileManager.default.temporaryDirectory.appendingPathComponent("avance-\(UUID().uuidString).json")
        guard (try? json.write(to: archivo)) != nil else { return }
        var r = peticion
        r.httpBody = nil
        sesion.getAllTasks { viejas in
            viejas.forEach { $0.cancel() }
            let t = self.sesion.uploadTask(with: r, fromFile: archivo)
            t.taskDescription = "\(i)|\(libro)"
            t.resume()
        }
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        guard error == nil, let codigo = (task.response as? HTTPURLResponse)?.statusCode, (200..<300).contains(codigo),
              let d = task.taskDescription?.split(separator: "|", maxSplits: 1), d.count == 2, let i = Int(d[0]) else { return }
        UserDefaults.standard.set(i, forKey: "ko." + String(d[1]))
    }
}
