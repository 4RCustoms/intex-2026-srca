// Cuts the people out of one photo and saves them on a transparent background.
// Used for the home page panel where the field officers rise out of the
// ocean-colored band (see .rise in site.css).
//
// Run from the repository root (macOS 14 or later, no install needed):
//   swift tools/photos/cutout.swift public/img/photos/field-officers-800.webp out.png
// Then turn out.png into WebP with cwebp, as build.py does for every photo:
//   cwebp -q 70 -alpha_q 80 -metadata none out.png -o public/img/photos/field-officers-cutout.webp
//
// Why Apple's Vision framework: it is built into macOS, so nobody has to
// install a background-removal tool or send a photo of a person to a web service.
import Foundation
import Vision
import CoreImage
import ImageIO
import UniformTypeIdentifiers

let args = CommandLine.arguments
guard args.count == 3 else { print("usage: cutout.swift <photo> <out.png>"); exit(1) }

let input = CIImage(contentsOf: URL(fileURLWithPath: args[1]))!
let handler = VNImageRequestHandler(ciImage: input)
let request = VNGenerateForegroundInstanceMaskRequest()
try handler.perform([request])
guard let result = request.results?.first else { print("no people found"); exit(1) }

// Every subject Vision found, cut out together at the photo's full size.
let buffer = try result.generateMaskedImage(ofInstances: result.allInstances, from: handler, croppedToInstancesExtent: false)
let cut = CIImage(cvPixelBuffer: buffer)
let context = CIContext()
let cg = context.createCGImage(cut, from: cut.extent)!
let dest = CGImageDestinationCreateWithURL(URL(fileURLWithPath: args[2]) as CFURL, UTType.png.identifier as CFString, 1, nil)!
CGImageDestinationAddImage(dest, cg, nil)
CGImageDestinationFinalize(dest)
print("saved \(args[2]) with \(result.allInstances.count) subject(s)")
