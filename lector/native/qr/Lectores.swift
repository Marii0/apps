import SwiftUI
import ReplayKit
import Vision

/// El botón del sistema que inicia la transmisión de pantalla. Va escondido;
/// el botón grande de la app lo "presiona" por dentro.
final class QRLanzador: ObservableObject {
    weak var selector: RPSystemBroadcastPickerView?

    func iniciar() {
        guard let s = selector else { return }
        for case let boton as UIButton in s.subviews {
            boton.sendActions(for: .allTouchEvents)
            return
        }
    }

    /// El identificador real de la extensión (SideStore le cambia el nombre al firmarla).
    static var extension_: String? {
        guard let carpeta = Bundle.main.builtInPlugInsURL,
              let archivos = try? FileManager.default.contentsOfDirectory(at: carpeta, includingPropertiesForKeys: nil)
        else { return nil }
        return archivos.first { $0.pathExtension == "appex" }.flatMap { Bundle(url: $0)?.bundleIdentifier }
    }
}

struct QRSelectorOculto: UIViewRepresentable {
    let lanzador: QRLanzador

    func makeUIView(context: Context) -> RPSystemBroadcastPickerView {
        let v = RPSystemBroadcastPickerView(frame: CGRect(x: 0, y: 0, width: 44, height: 44))
        v.preferredExtension = QRLanzador.extension_
        v.showsMicrophoneButton = false
        lanzador.selector = v
        return v
    }

    func updateUIView(_ uiView: RPSystemBroadcastPickerView, context: Context) {
        lanzador.selector = uiView
    }
}

/// Busca QRs en una imagen (por ejemplo, una captura de pantalla).
enum QRLectorImagen {
    static func leer(_ datos: Data) async -> [String] {
        await withCheckedContinuation { cont in
            DispatchQueue.global(qos: .userInitiated).async {
                guard let imagen = UIImage(data: datos), let cg = imagen.cgImage else {
                    cont.resume(returning: []); return
                }
                let peticion = VNDetectBarcodesRequest()
                peticion.symbologies = [.qr, .microQR]
                let lector = VNImageRequestHandler(cgImage: cg, orientation: orientacion(imagen.imageOrientation), options: [:])
                try? lector.perform([peticion])
                var unicos: [String] = []
                for r in peticion.results ?? [] {
                    if let t = r.payloadStringValue, !t.isEmpty, !unicos.contains(t) { unicos.append(t) }
                }
                cont.resume(returning: unicos)
            }
        }
    }

    private static func orientacion(_ o: UIImage.Orientation) -> CGImagePropertyOrientation {
        switch o {
        case .up: return .up
        case .down: return .down
        case .left: return .left
        case .right: return .right
        case .upMirrored: return .upMirrored
        case .downMirrored: return .downMirrored
        case .leftMirrored: return .leftMirrored
        case .rightMirrored: return .rightMirrored
        @unknown default: return .up
        }
    }
}
