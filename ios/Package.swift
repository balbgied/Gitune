// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "Gitune",
    platforms: [.iOS(.v16), .macOS(.v13)],
    products: [.library(name: "GituneCore", targets: ["GituneCore"])],
    targets: [
        .target(name: "GituneCore"),
        .testTarget(name: "GituneCoreTests", dependencies: ["GituneCore"]),
    ]
)
