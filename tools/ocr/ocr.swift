// Reads the text in page pictures with the Mac's own text recognition (Apple Vision), on this
// Mac, with nothing sent anywhere. Used by the bulletin reader for scanned bulletins.
//
//   anthony-ocr page1.png page2.png …   → JSON on stdout: one entry per picture
//
// Each entry lists the lines Vision found, with where each sits on the picture as fractions of
// its width and height, measured from the top left, and how sure Vision was (0–1).
// Built by workers/ingest/src/reader/ocr.ts the first time it's needed (swiftc, comes with Xcode).
import Foundation
import Vision
import AppKit

struct Found: Codable {
  let text: String
  let left: Double
  let top: Double
  let right: Double
  let bottom: Double
  let confidence: Double
}

struct Page: Codable {
  let file: String
  let width: Int
  let height: Int
  let lines: [Found]
  let error: String?
}

// The languages of the region's parishes, where this Mac's Vision knows them.
let wanted = ["en-US", "fr-FR", "it-IT", "es-ES", "pt-BR", "pl-PL", "de-DE", "uk-UA", "zh-Hant", "zh-Hans", "ko-KR", "vi-VT"]

func read(_ path: String) -> Page {
  guard let image = NSImage(contentsOfFile: path),
        let cg = image.cgImage(forProposedRect: nil, context: nil, hints: nil) else {
    return Page(file: path, width: 0, height: 0, lines: [], error: "could not open the picture")
  }
  let request = VNRecognizeTextRequest()
  request.recognitionLevel = .accurate
  request.usesLanguageCorrection = true
  if let known = try? request.supportedRecognitionLanguages() {
    let langs = wanted.filter { known.contains($0) }
    if !langs.isEmpty { request.recognitionLanguages = langs }
  }
  let handler = VNImageRequestHandler(cgImage: cg, options: [:])
  do {
    try handler.perform([request])
  } catch {
    return Page(file: path, width: cg.width, height: cg.height, lines: [], error: error.localizedDescription)
  }
  let lines: [Found] = (request.results ?? []).compactMap { obs in
    guard let best = obs.topCandidates(1).first else { return nil }
    let b = obs.boundingBox  // fractions, origin bottom left
    return Found(text: best.string, left: Double(b.minX), top: Double(1 - b.maxY), right: Double(b.maxX),
                 bottom: Double(1 - b.minY), confidence: Double(best.confidence))
  }
  return Page(file: path, width: cg.width, height: cg.height, lines: lines, error: nil)
}

let pages = CommandLine.arguments.dropFirst().map(read)
let out = try JSONEncoder().encode(Array(pages))
FileHandle.standardOutput.write(out)
