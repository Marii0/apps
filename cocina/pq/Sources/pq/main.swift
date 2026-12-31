import Foundation
import CoreGraphics
import CoreImage
import CoreVideo
import ImageIO
func cuadro(_ cg: CGImage) -> CVPixelBuffer {
  var b: CVPixelBuffer?
  CVPixelBufferCreate(nil, cg.width, cg.height, kCVPixelFormatType_420YpCbCr8BiPlanarFullRange, [kCVPixelBufferIOSurfacePropertiesKey: [:]] as CFDictionary, &b)
  CIContext().render(CIImage(cgImage: cg), to: b!); return b!
}
let r = LectorRapido(), v = LectorVision()
let t0 = CFAbsoluteTimeGetCurrent(); v.calentar(); print("calentar Vision ms", Int((CFAbsoluteTimeGetCurrent()-t0)*1000))
var tr = [Double](), tv = [Double](), okr = 0, okv = 0
let fs = try FileManager.default.contentsOfDirectory(atPath: "cuadros").sorted()
for f in fs {
  let s = CGImageSourceCreateWithURL(URL(fileURLWithPath: "cuadros/"+f) as CFURL, nil)!; let b = cuadro(CGImageSourceCreateImageAtIndex(s, 0, nil)!)
  var a = CFAbsoluteTimeGetCurrent(); let x = r.leer(b); tr.append((CFAbsoluteTimeGetCurrent()-a)*1000)
  a = CFAbsoluteTimeGetCurrent(); let y = v.leer(b); tv.append((CFAbsoluteTimeGetCurrent()-a)*1000)
  okr += x.isEmpty ? 0 : 1; okv += y.isEmpty ? 0 : 1
  print(f, x.isEmpty ? "rapido --" : "rapido OK", y.isEmpty ? "vision --" : "vision OK")
}
print("rapido \(okr)/\(fs.count) mediana", tr.sorted()[tr.count/2], "| vision \(okv)/\(fs.count) mediana", tv.sorted()[tv.count/2])
