import ImageIO
import SwiftUI

// How the widget looks. Without WidgetKit and UIKit, so that the views can be
// rendered by a script on a Mac.

struct GameCover {
    let title: String
    let url: URL
    let image: CGImage?

    /// The label of a cart picture, without the cartridge around it.
    static func label(at file: URL) -> CGImage? {
        guard let source = CGImageSourceCreateWithURL(file as CFURL, nil),
              let image = CGImageSourceCreateImageAtIndex(source, 0, nil)
        else { return nil }
        guard image.width == 160, image.height == 205 else { return image }
        return image.cropping(to: CGRect(x: 16, y: 24, width: 128, height: 128))
    }
}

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

struct GameTile: View {
    let game: GameCover

    var body: some View {
        VStack(spacing: 6) {
            cover
                .aspectRatio(1, contentMode: .fit)
                .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            Text(game.title)
                .font(.system(size: 12, weight: .medium))
                .foregroundColor(.white)
                .lineLimit(1)
                .minimumScaleFactor(0.85)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Continue \(game.title)")
    }

    @ViewBuilder private var cover: some View {
        if let image = game.image {
            Image(decorative: image, scale: 1).resizable().interpolation(.none)
        } else {
            ZStack {
                Color.white.opacity(0.08)
                Message(text: String(game.title.prefix(2)))
            }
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
