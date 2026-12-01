// Cuts the people out of one photo and saves them on a transparent background.
// Used for the home page mission panel, where they stand in front of the
// panel's lower edge (see .rise in site.css).
//
// Run from the repository root (macOS 14 or later, no install needed):
//   swift tools/photos/cutout.swift <photo> <out.png> [head-x head-y head-width head-height]
// Then turn out.png into WebP, as build.py does for every photo:
//   cwebp -q 72 -alpha_q 90 -metadata none out.png -o public/img/photos/<name>-cutout.webp
//
// Why Apple's Vision framework: it is built into macOS, so nobody has to
// install a background-removal tool or send a photo of a person to a web service.
// The saved file is drawn fresh from pixels, so it carries no GPS or other metadata.
import Foundation
import Vision
import CoreImage
import CoreImage.CIFilterBuiltins
import ImageIO
import UniformTypeIdentifiers

let args = CommandLine.arguments
guard args.count == 3 || args.count == 7 else { print("usage: cutout.swift <photo> <out.png> [head-x head-y head-width head-height]"); exit(1) }
// Optional: an oval for the top of one person's head, in photo pixels
// (centre x, centre y, half width, half height). Hair against a busy or light
// background never cuts out cleanly, so above the oval's middle the edge is
// drawn along the oval instead, giving a smooth, round head.
let head: (x: Double, y: Double, rx: Double, ry: Double)? = args.count == 7
  ? (Double(args[3])!, Double(args[4])!, Double(args[5])!, Double(args[6])!) : nil

let input = CIImage(contentsOf: URL(fileURLWithPath: args[1]), options: [.applyOrientationProperty: true])!
let handler = VNImageRequestHandler(ciImage: input)
let request = VNGenerateForegroundInstanceMaskRequest()
try handler.perform([request])
guard let result = request.results?.first else { print("no people found"); exit(1) }

// Clean edge: shrink the mask by 2 px so the background's color does not
// show as a rim, then soften it by about 1 px so the edge is not jagged.
let subjectMask = CIImage(cvPixelBuffer: try result.generateScaledMaskForImage(forInstances: result.allInstances, from: handler))
// The subject mask can include things touching the people, like washing on a
// line behind someone's head. Vision's person mask only covers people, so
// keep what both masks agree on.
let personRequest = VNGeneratePersonSegmentationRequest()
personRequest.qualityLevel = .accurate
try handler.perform([personRequest])
var personMask = CIImage(cvPixelBuffer: personRequest.results!.first!.pixelBuffer)
personMask = personMask.transformed(by: CGAffineTransform(scaleX: input.extent.width / personMask.extent.width, y: input.extent.height / personMask.extent.height))
let both = CIFilter.minimumCompositing(); both.inputImage = subjectMask; both.backgroundImage = personMask
let rawMask = both.outputImage!.cropped(to: input.extent)
let erode = CIFilter.morphologyMinimum(); erode.inputImage = rawMask; erode.radius = 3
let blur = CIFilter.gaussianBlur(); blur.inputImage = erode.outputImage!.clampedToExtent(); blur.radius = 1.2
let mask = blur.outputImage!.cropped(to: input.extent)

let context = CIContext()
let w = Int(input.extent.width), h = Int(input.extent.height)
func pixels(_ image: CIImage) -> [UInt8] {
  var buf = [UInt8](repeating: 0, count: w * h * 4)
  context.render(image, toBitmap: &buf, rowBytes: w * 4, bounds: input.extent, format: .RGBA8, colorSpace: CGColorSpace(name: CGColorSpace.sRGB)!)
  return buf
}
var px = pixels(input)
let m = pixels(mask)

// Alpha straight from the mask.
var alpha = [Int](repeating: 0, count: w * h)
for i in 0..<(w * h) { alpha[i] = Int(m[i * 4]) }

// The top of the head follows the oval: clear outside it, fill inside it,
// with a soft one-and-a-half-pixel rim.
if let head {
  for y in 0..<min(Int(head.y), h) {
    for x in 0..<w {
      let dx = (Double(x) - head.x) / head.rx, dy = (Double(y) - head.y) / head.ry
      let d = (dx * dx + dy * dy).squareRoot()
      let inside = (1 - d) * min(head.rx, head.ry)  // distance inside the edge, in pixels
      let oval = Int(min(255, max(0, (inside + 0.75) / 1.5 * 255)))
      // Over the last 60 rows hand back to the photo's own outline, never
      // adding background, so the sides of the face meet without a step.
      let fade = Double(y) - (head.y - 60)
      alpha[y * w + x] = fade <= 0 ? oval : Int(Double(min(oval, alpha[y * w + x])) * (fade / 60) + Double(oval) * (1 - fade / 60))
    }
  }
}

// Keep only the biggest connected shape (the people), which drops specks
// and bits of background left behind.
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
if let biggest = sizes.indices.max(by: { sizes[$0] < sizes[$1] }) {
  for i in 0..<(w * h) where label[i] != biggest { alpha[i] = 0 }
}
// Inside the oval's rim the photo still shows background through the hair,
// as a pale or green fringe on a dark panel. In a thin band along the rim,
// bring those pixels down to the hair's own dark tone.
if let head {
  let band = 6.0
  for y in 0..<min(Int(head.y), h) {
    for x in 0..<w {
      let dx = (Double(x) - head.x) / head.rx, dy = (Double(y) - head.y) / head.ry
      let inside = (1 - (dx * dx + dy * dy).squareRoot()) * min(head.rx, head.ry)
      if inside < -1 || inside > band { continue }
      let k = (y * w + x) * 4
      var r = Double(px[k]), g = Double(px[k + 1]), b = Double(px[k + 2])
      g = min(g, max(r, b))
      let lum = 0.3 * r + 0.59 * g + 0.11 * b
      if lum > 62 { let f = 62 / lum; r *= f; g *= f; b *= f }
      px[k] = UInt8(r); px[k + 1] = UInt8(g); px[k + 2] = UInt8(b)
    }
  }
}

for i in 0..<(w * h) {
  let k = i * 4
  var r = Int(px[k]), g = Int(px[k + 1]), b = Int(px[k + 2])
  let a = alpha[i]
  // Remove green light spilled from grass and leaves onto the edges:
  // green is never brighter than both red and blue on skin or clothes here.
  if a < 255 { g = min(g, max(r, b)) }
  // Premultiplied pixels, which is what CGImage expects below.
  r = r * a / 255; g = g * a / 255; b = b * a / 255
  px[k] = UInt8(r); px[k + 1] = UInt8(g); px[k + 2] = UInt8(b); px[k + 3] = UInt8(a)
}

let provider = CGDataProvider(data: Data(px) as CFData)!
let cg = CGImage(width: w, height: h, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: w * 4,
                 space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.premultipliedLast.rawValue),
                 provider: provider, decode: nil, shouldInterpolate: true, intent: .defaultIntent)!
let dest = CGImageDestinationCreateWithURL(URL(fileURLWithPath: args[2]) as CFURL, UTType.png.identifier as CFString, 1, nil)!
CGImageDestinationAddImage(dest, cg, nil)
CGImageDestinationFinalize(dest)
print("saved \(args[2]) with \(result.allInstances.count) subject(s)")
