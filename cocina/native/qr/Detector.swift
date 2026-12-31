import Foundation
import CoreGraphics
import CoreVideo
import ImageIO
import Vision
import ZXingCpp

/// Lector rápido: zxing-cpp sobre el brillo del cuadro, sin copiarlo ni convertirlo.
/// Tarda un par de milisegundos y no tiene que cargar modelos, así que revisa todos los cuadros
/// y encuentra el QR en el primero donde se ve. Lee códigos chiquitos, de colores invertidos
/// y con los "ojos" redondeados.
final class LectorRapido {
    private let zxing: ZXIBarcodeReader

    init() {
        let opciones = ZXIReaderOptions()
        opciones.formats = [ZXIFormat.QR_CODE, ZXIFormat.MICRO_QR_CODE, ZXIFormat.RMQR_CODE].map { NSNumber(value: $0.rawValue) }
        opciones.maxNumberOfSymbols = 4
        zxing = ZXIBarcodeReader(options: opciones)
    }

    /// Un cuadro de la pantalla (los de la transmisión llegan en YCbCr: se lee directo el plano de brillo).
    func leer(_ cuadro: CVPixelBuffer) -> [String] {
        guard let resultados = try? zxing.read(cuadro) else { return [] }
        return sinRepetir(resultados.map { $0.text })
    }

    /// Una imagen suelta (una captura de pantalla, por ejemplo).
    func leer(imagen: CGImage) -> [String] {
        guard let resultados = try? zxing.read(imagen) else { return [] }
        return sinRepetir(resultados.map { $0.text })
    }
}

/// Lector de respaldo: Vision, el de Apple. Reconoce algunos códigos que al rápido se le escapan,
/// pero cada lectura tarda más y la primera tiene que cargar sus modelos.
final class LectorVision {
    private let peticion: VNDetectBarcodesRequest = {
        let p = VNDetectBarcodesRequest()
        p.symbologies = [.qr, .microQR]
        return p
    }()

    func leer(_ cuadro: CVPixelBuffer, orientacion: CGImagePropertyOrientation = .up) -> [String] {
        autoreleasepool {
            let manejador = VNImageRequestHandler(cvPixelBuffer: cuadro, orientation: orientacion, options: [:])
            do { try manejador.perform([peticion]) } catch { return [] }
            return sinRepetir((peticion.results ?? []).compactMap { $0.payloadStringValue })
        }
    }

    func leer(imagen: CGImage, orientacion: CGImagePropertyOrientation = .up) -> [String] {
        autoreleasepool {
            let manejador = VNImageRequestHandler(cgImage: imagen, orientation: orientacion, options: [:])
            do { try manejador.perform([peticion]) } catch { return [] }
            return sinRepetir((peticion.results ?? []).compactMap { $0.payloadStringValue })
        }
    }

    /// Carga los modelos de Vision con un cuadro vacío, para que su primera lectura de verdad no espere.
    func calentar() {
        var vacio: CVPixelBuffer?
        _ = CVPixelBufferCreate(nil, 64, 64, kCVPixelFormatType_420YpCbCr8BiPlanarFullRange, nil, &vacio)
        if let vacio { _ = leer(vacio) }
    }
}

private func sinRepetir(_ textos: [String]) -> [String] {
    var unicos: [String] = []
    for t in textos where !t.isEmpty && !unicos.contains(t) { unicos.append(t) }
    return unicos
}
