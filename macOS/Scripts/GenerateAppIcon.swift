import AppKit
import Foundation

guard CommandLine.arguments.count == 2 else {
    fputs("Usage: GenerateAppIcon.swift <iconset-directory>\n", stderr)
    exit(2)
}

let output = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
try FileManager.default.createDirectory(at: output, withIntermediateDirectories: true)

let images: [(String, Int)] = [
    ("icon_16x16.png", 16),
    ("icon_16x16@2x.png", 32),
    ("icon_32x32.png", 32),
    ("icon_32x32@2x.png", 64),
    ("icon_128x128.png", 128),
    ("icon_128x128@2x.png", 256),
    ("icon_256x256.png", 256),
    ("icon_256x256@2x.png", 512),
    ("icon_512x512.png", 512),
    ("icon_512x512@2x.png", 1024),
]

for (name, pixels) in images {
    let size = CGFloat(pixels)
    let image = NSImage(size: NSSize(width: size, height: size))
    image.lockFocus()

    NSColor.clear.setFill()
    NSRect(x: 0, y: 0, width: size, height: size).fill()

    let inset = size * 0.035
    let tile = NSBezierPath(
        roundedRect: NSRect(x: inset, y: inset, width: size - inset * 2, height: size - inset * 2),
        xRadius: size * 0.24,
        yRadius: size * 0.24
    )
    NSColor(red: 182.0 / 255.0, green: 243.0 / 255.0, blue: 107.0 / 255.0, alpha: 1).setFill()
    tile.fill()

    let attributes: [NSAttributedString.Key: Any] = [
        .font: NSFont.systemFont(ofSize: size * 0.39, weight: .black),
        .foregroundColor: NSColor(red: 20.0 / 255.0, green: 32.0 / 255.0, blue: 12.0 / 255.0, alpha: 1),
    ]
    let mark = NSAttributedString(string: "M+", attributes: attributes)
    let markSize = mark.size()
    let markRect = NSRect(
        x: (size - markSize.width) / 2,
        y: (size - markSize.height) / 2 + size * 0.015,
        width: markSize.width,
        height: markSize.height
    )
    mark.draw(in: markRect)
    image.unlockFocus()

    guard
        let tiff = image.tiffRepresentation,
        let bitmap = NSBitmapImageRep(data: tiff),
        let png = bitmap.representation(using: .png, properties: [:])
    else {
        throw NSError(
            domain: "MESHPlusIcon",
            code: 1,
            userInfo: [NSLocalizedDescriptionKey: "Could not render \(name)"]
        )
    }
    try png.write(to: output.appendingPathComponent(name))
}
