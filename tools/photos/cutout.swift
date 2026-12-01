// Cuts the people out of one photo and saves them on a transparent background.
// Used for the home page mission panel, where they stand in front of the
// panel's lower edge (see .rise in site.css).
//
// Run from the repository root (macOS 14 or later, no install needed):
//   swift tools/photos/cutout.swift <photo> <out.png> [clear-above-row]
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
guard args.count >= 3 else { print("usage: cutout.swift <photo> <out.png> [clear-above-row]"); exit(1) }
// Optional: the row of the photo above which light things touching the
// people are cleared (see below).
let clearAbove = args.count > 3 ? Int(args[3])! : 0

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

// Washing on a line touching someone's head can be taken for hair. Starting
// from the empty background, clear any light pixels connected to it above the
// given row; dark hair stops the fill, so the hair itself stays.
if clearAbove > 0 {
  var queue: [Int] = []
  for y in 0..<clearAbove { for x in 0..<w where alpha[y * w + x] < 32 { queue.append(y * w + x) } }
  var seen = [Bool](repeating: false, count: w * h)
  for i in queue { seen[i] = true }
  while let i = queue.popLast() {
    let x = i % w, y = i / w
    for (nx, ny) in [(x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)] {
      guard nx >= 0, nx < w, ny >= 0, ny < clearAbove else { continue }
      let j = ny * w + nx
      if seen[j] { continue }
      let k = j * 4
      if max(px[k], px[k + 1], px[k + 2]) > 110 { seen[j] = true; alpha[j] = 0; queue.append(j) }
    }
  }
}

// Keep only the biggest connected shape (the people), which drops specks
// and bits of background left behind. Then soften the edge a little where
// the fill above cut through hair, so it does not look chewed.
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
// Where the fill cut through hair the edge is ragged. Blur the mask there and
// cut it again at the halfway line: bumps and specks melt away and the head
// keeps a smooth outline with a soft one-to-two-pixel rim. Below the given row
// this fades back to the untouched mask.
if clearAbove > 0 {
  let band = min(clearAbove + 40, h)
  let r = 8
  var tmp = [Double](repeating: 0, count: w * band)
  for y in 0..<band {          // blur across
    var sum = 0.0
    for x in -r...r { sum += Double(alpha[y * w + min(max(x, 0), w - 1)]) }
    for x in 0..<w {
      tmp[y * w + x] = sum / Double(2 * r + 1)
      sum += Double(alpha[y * w + min(x + r + 1, w - 1)]) - Double(alpha[y * w + max(x - r, 0)])
    }
  }
  for x in 0..<w {             // then down
    var sum = 0.0
    for y in -r...r { sum += tmp[min(max(y, 0), band - 1) * w + x] }
    for y in 0..<band {
      let blurred = sum / Double(2 * r + 1)
      let cut = min(255, max(0, (blurred - 128) * 3 + 128))
      let keep = y < clearAbove ? 0.0 : Double(y - clearAbove) / 40
      let i = y * w + x
      alpha[i] = Int(cut * (1 - keep) + Double(alpha[i]) * keep)
      sum += tmp[min(y + r + 1, band - 1) * w + x] - tmp[max(y - r, 0) * w + x]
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
