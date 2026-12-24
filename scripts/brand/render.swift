// Apple Core Graphics CGContext and ImageIO CGImageDestination, 2026-12-24.
// Read one vector scene per line. Coordinates use a top-left origin.
import Foundation
import CoreGraphics
import ImageIO
struct Shape: Decodable {
    let d: String
    let fill, stroke: String
    let weight, alpha, x, y: CGFloat
}
struct Scene: Decodable {
    let file: String
    let w,h: Int
    let z,dx,dy: CGFloat
    let shapes: [Shape]
}
func color(_ hex: String) -> CGColor {
    let rgb = Int(hex,radix:16)!
    return CGColor(red:CGFloat(rgb>>16)/255,green:CGFloat(rgb>>8 & 255)/255,
                   blue:CGFloat(rgb & 255)/255,alpha:1)
}
func render(_ s: Scene) {
    let url = URL(fileURLWithPath:s.file) as CFURL
    var box = CGRect(x:0,y:0,width:s.w,height:s.h)
    let pdf = s.file.hasSuffix(".pdf")
    let g: CGContext
    if pdf {
        g = CGContext(url,mediaBox:&box,nil)!
        g.beginPDFPage(nil)
    } else {
        g = CGContext(data:nil,width:s.w,height:s.h,bitsPerComponent:8,bytesPerRow:0,
                      space:CGColorSpaceCreateDeviceRGB(),bitmapInfo:CGImageAlphaInfo.premultipliedLast.rawValue)!
    }
    g.translateBy(x:s.dx,y:CGFloat(s.h)-s.dy)
    g.scaleBy(x:s.z,y:-s.z)
    g.setLineCap(.round)
    g.setLineJoin(.round)
    for a in s.shapes {
        g.saveGState()
        g.translateBy(x:a.x,y:a.y)
        g.setAlpha(a.alpha)
        let args = a.d.split(separator:" ")
        var i = 0
        func point() -> CGPoint {
            defer { i += 2 }
            return CGPoint(x:Double(args[i])!,y:Double(args[i+1])!)
        }
        while i < args.count {
            let cmd = args[i]
            i += 1
            switch cmd {
            case "M": g.move(to:point())
            case "L": g.addLine(to:point())
            case "C":
                let a = point(), b = point()
                g.addCurve(to:point(),control1:a,control2:b)
            case "Z": g.closePath()
            default: fatalError("Unknown path command")
            }
        }
        if a.fill != "none" { g.setFillColor(color(a.fill)) }
        if a.weight > 0 {
            g.setStrokeColor(color(a.stroke))
            g.setLineWidth(a.weight)
        }
        g.drawPath(using:a.weight == 0 ? .fill : (a.fill == "none" ? .stroke : .fillStroke))
        g.restoreGState()
    }
    if pdf { g.endPDFPage(); g.closePDF() }
    else {
        let out = CGImageDestinationCreateWithURL(url,"public.png" as CFString,1,nil)!
        CGImageDestinationAddImage(out,g.makeImage()!,nil)
        precondition(CGImageDestinationFinalize(out))
    }
}
while let line = readLine() {
    try autoreleasepool { render(try JSONDecoder().decode(Scene.self,from:Data(line.utf8))) }
}
