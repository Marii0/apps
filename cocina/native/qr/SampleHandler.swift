import UIKit
import ImageIO
import ReplayKit
import UserNotifications

/// Recibe la pantalla mientras está activa la "transmisión" (igual que Grabar pantalla) y busca QRs.
/// Al encontrar uno lo copia, avisa y se detiene sola. No guarda ni envía ningún video.
///
/// Usa dos lectores (ver Detector.swift):
///  - el rápido revisa TODOS los cuadros aquí mismo (un par de milisegundos cada uno);
///  - Vision va aparte, de respaldo, unas tres veces por segundo.
class SampleHandler: RPBroadcastSampleHandler {

    private let rapido = LectorRapido()
    private let vision = LectorVision()
    private let colaVision = DispatchQueue(label: "leerqr.vision", qos: .utility)

    private let limite: CFAbsoluteTime = 120        // se apaga sola a los 2 minutos si no encuentra nada
    private let pausaVision: CFAbsoluteTime = 0.3   // el respaldo no necesita ver todos los cuadros
    private var inicio: CFAbsoluteTime = 0
    private var ultimaVision: CFAbsoluteTime = 0
    private var visionOcupada = true                // empieza ocupada: está cargando sus modelos
    private var terminado = false
    private let candado = NSLock()                  // protege las variables de arriba (hay dos hilos)

    override init() {
        super.init()
        // Vision carga sus modelos desde ya, sin estorbar al lector rápido.
        colaVision.async { [weak self] in
            guard let self = self else { return }
            self.vision.calentar()
            self.candado.lock()
            self.visionOcupada = false
            self.candado.unlock()
        }
    }

    override func broadcastStarted(withSetupInfo setupInfo: [String: NSObject]?) {
        candado.lock()
        inicio = CFAbsoluteTimeGetCurrent()
        candado.unlock()
    }

    override func processSampleBuffer(_ sampleBuffer: CMSampleBuffer,
                                      with sampleBufferType: RPSampleBufferType) {
        guard sampleBufferType == .video, let cuadro = CMSampleBufferGetImageBuffer(sampleBuffer) else { return }
        let ahora = CFAbsoluteTimeGetCurrent()

        candado.lock()
        if terminado { candado.unlock(); return }
        if inicio == 0 { inicio = ahora }
        let vencido = ahora - inicio > limite
        let tocaVision = !vencido && !visionOcupada && ahora - ultimaVision >= pausaVision
        if tocaVision {
            visionOcupada = true
            ultimaVision = ahora
        }
        candado.unlock()

        if vencido { terminar(con: []); return }

        // 1. Lector rápido, en todos los cuadros.
        let textos = rapido.leer(cuadro)
        if !textos.isEmpty { terminar(con: textos); return }

        // 2. Respaldo con Vision en su propia cola (se queda con este cuadro mientras lo revisa).
        if tocaVision {
            let giro = orientacion(de: sampleBuffer)
            colaVision.async { [weak self] in
                guard let self = self else { return }
                let encontrados = self.vision.leer(cuadro, orientacion: giro)
                self.candado.lock()
                self.visionOcupada = false
                self.candado.unlock()
                if !encontrados.isEmpty { self.terminar(con: encontrados) }
            }
        }
    }

    private func orientacion(de muestra: CMSampleBuffer) -> CGImagePropertyOrientation {
        if let n = CMGetAttachment(muestra, key: RPVideoSampleOrientationKey as CFString,
                                   attachmentModeOut: nil) as? NSNumber,
           let o = CGImagePropertyOrientation(rawValue: n.uint32Value) {
            return o
        }
        return .up
    }

    /// Copia, avisa y detiene la transmisión. Solo corre una vez, la llame quien la llame.
    private func terminar(con textos: [String]) {
        candado.lock()
        if terminado { candado.unlock(); return }
        terminado = true
        candado.unlock()

        // Se copia solo lo principal del primer QR (el enlace, la contraseña del Wi-Fi, el número...).
        let ids = textos.prefix(3).map { _ in UUID().uuidString }
        if let primero = textos.first {
            UIPasteboard.general.string = MiQR.leer(primero).copia
            MiQR.guardarPendiente(id: ids[0], texto: primero)
        }
        let grupo = DispatchGroup()
        for (i, t) in textos.prefix(3).enumerated() {
            grupo.enter()
            avisar(t, id: ids[i]) { grupo.leave() }
        }
        _ = grupo.wait(timeout: .now() + 1)

        let mensaje: String
        if let primero = textos.first {
            let l = MiQR.leer(primero)
            mensaje = "Toca «Go to Application» para \(MiQR.minuscula(l.accion)). Ya se copió \(l.copiado).\n\n" + l.aviso
        } else {
            mensaje = "No encontré ningún QR en 2 minutos."
        }
        let error = NSError(domain: "MiQR", code: textos.isEmpty ? 2 : 1,
                            userInfo: [NSLocalizedDescriptionKey: mensaje])
        finishBroadcastWithError(error)
    }

    private func avisar(_ texto: String, id: String, listo: @escaping () -> Void) {
        let l = MiQR.leer(texto)
        let c = UNMutableNotificationContent()
        c.title = l.titulo
        c.body = l.cuerpo
        c.subtitle = "Toca: \(l.accion) · Mantén presionado: más opciones"
        c.sound = .default
        c.categoryIdentifier = l.categoria
        c.threadIdentifier = "miqr"
        c.userInfo = [MiQR.claveTexto: texto]
        let aviso = UNNotificationRequest(identifier: id, content: c, trigger: nil)
        UNUserNotificationCenter.current().add(aviso) { _ in listo() }
    }
}
