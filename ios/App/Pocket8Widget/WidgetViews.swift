import ImageIO
import SwiftUI
import WidgetKit

// How the widget looks. Without UIKit, so that the views can be rendered by a
// script on a Mac.

struct GameCover {
    let title: String
    let url: URL
    let image: CGImage?

    /// The whole cartridge, dark at the bottom where the title goes. That is part
    /// of the picture because iOS turns shapes white on tinted Home Screens.
    static func cartridge(at file: URL) -> CGImage? {
        guard let source = CGImageSourceCreateWithURL(file as CFURL, nil),
              let image = CGImageSourceCreateImageAtIndex(source, 0, nil)
        else { return nil }
        // three pixels for each of the cart, which keeps them sharp
        let size = CGSize(width: cartSize.width * 3, height: cartSize.height * 3)
        let colors = CGColorSpaceCreateDeviceRGB()
        guard let context = CGContext(
            data: nil, width: Int(size.width), height: Int(size.height), bitsPerComponent: 8, bytesPerRow: 0,
            space: colors, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
        ) else { return image }
        context.interpolationQuality = .none
        context.draw(image, in: CGRect(origin: .zero, size: size))
        let shade = [CGColor(gray: 0, alpha: 0.9), CGColor(gray: 0, alpha: 0.7), CGColor(gray: 0, alpha: 0)]
        if let gradient = CGGradient(colorsSpace: colors, colors: shade as CFArray, locations: [0, 0.5, 1]) {
            context.drawLinearGradient(gradient, start: .zero, end: CGPoint(x: 0, y: size.height * 0.42), options: [])
        }
        return context.makeImage()
    }
}

/// Of the pictures PICO-8 makes.
let cartSize = CGSize(width: 160, height: 205)

/// bg-screen in style.css
let screenBackground = LinearGradient(
    stops: [
        .init(color: Color(red: 26 / 255, green: 10 / 255, blue: 46 / 255), location: 0),
        .init(color: Color(red: 13 / 255, green: 0, blue: 21 / 255), location: 0.4),
        .init(color: .black, location: 1),
    ],
    startPoint: .top,
    endPoint: .bottom
)

/// A cartridge like in the library.
struct GameTile: View {
    let game: GameCover

    private let shape = RoundedRectangle(cornerRadius: 10, style: .continuous)

    var body: some View {
        cover
            .overlay(alignment: .bottomLeading) {
                Text(game.title)
                    .font(.system(size: 11, weight: .medium))
                    .foregroundColor(.white)
                    .lineLimit(2)
                    .padding(7)
            }
            .aspectRatio(cartSize.width / cartSize.height, contentMode: .fit)
            .clipShape(shape)
            .overlay(shape.strokeBorder(.white.opacity(0.12)))
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("Continue \(game.title)")
    }

    @ViewBuilder private var cover: some View {
        if let image = game.image {
            Image(decorative: image, scale: 1).resizable().interpolation(.medium).inFullColor()
        } else {
            ZStack {
                Color.white.opacity(0.08)
                Message(text: String(game.title.prefix(2)))
            }
        }
    }
}

private extension Image {
    /// Tinted and clear Home Screens would make a white square of it.
    @ViewBuilder func inFullColor() -> some View {
        if #available(iOS 18.0, macOS 15.0, *) {
            widgetAccentedRenderingMode(.fullColor)
        } else {
            self
        }
    }
}

/// PICO-8 text is only sharp in some sizes, see CLAUDE.md. Its big letters are
/// the lower case ones.
struct Message: View {
    let text: String

    var body: some View {
        Text(text.lowercased())
            .font(.custom("PICO-8", fixedSize: 12))
            .lineSpacing(4)
            .multilineTextAlignment(.center)
            .foregroundColor(.white.opacity(0.8))
    }
}
