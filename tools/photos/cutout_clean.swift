// Cleans the top of the home page cut-out (girl and baby, IMG_3522.JPG) and
// frames it like the file the page expects (560x1024, subject 516 px wide).
//
// Apple's person mask also picks up the washing hanging behind her head. The
// first fix drew the head as an oval, which cut off the top of her hair; the
// next cut everything above a fixed line, which flattened it. This one keeps
// her whole head: above the hairline it only removes pixels that are both
// cool and light (the grey-blue washing; hair and skin are warm or dark) and
// the red peg, then rounds off the cleaned outline so it is not spiky.
//
//   swift tools/photos/cutout.swift "<Images>/IMG_3522.JPG" /tmp/cut.png
//   swift tools/photos/cutout_clean.swift "<Images>/IMG_3522.JPG" /tmp/cut.png /tmp/clean.png
//   cwebp -q 72 -alpha_q 90 -m 6 -metadata none /tmp/clean.png -o public/img/photos/girl-baby-cutout-560.webp
//
// The numbers fit that one photo at 1500x2000.
import Foundation
import CoreImage
import ImageIO
import UniformTypeIdentifiers

let args = CommandLine.arguments
guard args.count == 4 else { print("usage: cutout_clean.swift <photo> <cut.png> <out.png>"); exit(1) }
let hairline = 310   // photo rows above this are hair or background, never face
let smooth = 14      // how far (px) the outline is rounded off

let photo = CIImage(contentsOf: URL(fileURLWithPath: args[1]), options: [.applyOrientationProperty: true])!
let cut = CIImage(contentsOf: URL(fileURLWithPath: args[2]))!
let w = Int(photo.extent.width), h = Int(photo.extent.height)
let srgb = CGColorSpace(name: CGColorSpace.sRGB)!
let context = CIContext()
func pixels(_ image: CIImage) -> [UInt8] {
  var buf = [UInt8](repeating: 0, count: w * h * 4)
  context.render(image, toBitmap: &buf, rowBytes: w * 4, bounds: photo.extent, format: .RGBA8, colorSpace: srgb)
  return buf
}
let px = pixels(photo)
let cutPx = pixels(cut)
var alpha = (0..<(w * h)).map { Int(cutPx[$0 * 4 + 3]) }

// 1. Above the hairline, keep a pixel by how warm or how dark it is.
for y in 0..<hairline {
  for x in 0..<w {
    let i = y * w + x
    guard alpha[i] > 0 else { continue }
    let r = Double(px[i * 4]), g = Double(px[i * 4 + 1]), b = Double(px[i * 4 + 2])
    let light = 0.299 * r + 0.587 * g + 0.114 * b
    let peg = r > 150 && g < 100
    let byWarm = (r - b - 4) / 14, byDark = (125 - light) / 30
    let keep = max(0, min(1, max(byWarm, byDark)))
    alpha[i] = peg ? 0 : Int(Double(alpha[i]) * keep)
  }
}

// 2. Keep only the biggest connected shape (her and the baby).
var label = [Int](repeating: -1, count: w * h)
var sizes: [Int] = []
for start in 0..<(w * h) where alpha[start] >= 32 && label[start] < 0 {
  let id = sizes.count
  var stack = [start]; label[start] = id; var count = 0
  while let i = stack.popLast() {
    count += 1
    let x = i % w, y = i / w
    for (nx, ny) in [(x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)] where nx >= 0 && nx < w && ny >= 0 && ny < h {
      let j = ny * w + nx
      if alpha[j] >= 32 && label[j] < 0 { label[j] = id; stack.append(j) }
    }
  }
  sizes.append(count)
}
let biggest = sizes.indices.max { sizes[$0] < sizes[$1] }!
for i in 0..<(w * h) where label[i] != biggest { alpha[i] = 0 }

// 3. Round off the cleaned outline: average the solid shape over a square and
// cut it again at the middle. Spikes and notches go; her head shape stays.
// It hands back to the plain mask over 30 rows below the hairline.
let band = min(h, hairline + 30)
var sum = [Int](repeating: 0, count: (w + 1) * (band + 1))
for y in 0..<band {
  for x in 0..<w {
    let v = alpha[y * w + x] > 110 ? 1 : 0
    sum[(y + 1) * (w + 1) + x + 1] = v + sum[y * (w + 1) + x + 1] + sum[(y + 1) * (w + 1) + x] - sum[y * (w + 1) + x]
  }
}
var rounded = alpha
for y in 0..<band {
  for x in 0..<w {
    let y0 = max(0, y - smooth), y1 = min(band - 1, y + smooth), x0 = max(0, x - smooth), x1 = min(w - 1, x + smooth)
    let area = Double((y1 - y0 + 1) * (x1 - x0 + 1))
    let inside = Double(sum[(y1 + 1) * (w + 1) + x1 + 1] - sum[y0 * (w + 1) + x1 + 1] - sum[(y1 + 1) * (w + 1) + x0] + sum[y0 * (w + 1) + x0]) / area
    let v = max(0, min(255, ((inside - 0.5) * 3 + 0.5) * 255))
    let t = y < hairline ? 1.0 : Double(band - y) / 30
    rounded[y * w + x] = Int(v * t + Double(alpha[y * w + x]) * (1 - t))
  }
}
alpha = rounded

// 4. Premultiplied pixels, with green spill taken off soft edges.
var out = [UInt8](repeating: 0, count: w * h * 4)
var minX = w, maxX = 0, minY = h
for i in 0..<(w * h) {
  let k = i * 4, a = alpha[i]
  let r = Int(px[k]), b = Int(px[k + 2])
  let g = a < 255 ? min(Int(px[k + 1]), max(r, b)) : Int(px[k + 1])
  out[k] = UInt8(r * a / 255); out[k + 1] = UInt8(g * a / 255); out[k + 2] = UInt8(b * a / 255); out[k + 3] = UInt8(a)
  if a > 8 { minX = min(minX, i % w); maxX = max(maxX, i % w); minY = min(minY, i / w) }
}
let full = CGImage(width: w, height: h, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: w * 4, space: srgb,
                   bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.premultipliedLast.rawValue),
                   provider: CGDataProvider(data: Data(out) as CFData)!, decode: nil, shouldInterpolate: true, intent: .defaultIntent)!

// 5. Frame: subject 516 px wide, 11 px from the top, cut off at the bottom of
// a 560x1024 canvas, as the page's layout expects.
let scale = 516 / Double(maxX - minX + 1)
let rows = min(h - minY, Int((1013 / scale).rounded()))
let part = full.cropping(to: CGRect(x: minX, y: minY, width: maxX - minX + 1, height: rows))!
let canvas = CGContext(data: nil, width: 560, height: 1024, bitsPerComponent: 8, bytesPerRow: 0, space: srgb,
                       bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
canvas.interpolationQuality = .high
let drawn = Double(rows) * scale
canvas.draw(part, in: CGRect(x: 26, y: 1024 - 11 - drawn, width: 516, height: drawn))
let dest = CGImageDestinationCreateWithURL(URL(fileURLWithPath: args[3]) as CFURL, UTType.png.identifier as CFString, 1, nil)!
CGImageDestinationAddImage(dest, canvas.makeImage()!, nil)
CGImageDestinationFinalize(dest)
print("saved \(args[3])")
