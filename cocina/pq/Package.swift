// swift-tools-version:5.7
import PackageDescription
let package = Package(name: "pq", platforms: [.macOS(.v13)], dependencies: [.package(url: "https://github.com/zxing-cpp/zxing-cpp", exact: "3.2.2")],
  targets: [.executableTarget(name: "pq", dependencies: [.product(name: "ZXingCpp", package: "zxing-cpp")])], cxxLanguageStandard: .cxx20)
