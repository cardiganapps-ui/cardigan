// Prints the text visible in a screenshot. Used by ios-launch-check.sh to
// tell a working screen from a blank one.
import AppKit
import Vision

let path = CommandLine.arguments[1]
guard let image = NSImage(contentsOfFile: path),
      let cg = image.cgImage(forProposedRect: nil, context: nil, hints: nil) else {
    print("could not read \(path)")
    exit(1)
}
let request = VNRecognizeTextRequest()
request.recognitionLevel = .accurate
request.recognitionLanguages = ["es-ES", "en-US"]
try VNImageRequestHandler(cgImage: cg).perform([request])
for line in request.results ?? [] {
    if let text = line.topCandidates(1).first?.string { print(text) }
}
