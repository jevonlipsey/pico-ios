import SwiftUI
import WidgetKit

struct GamesEntry: TimelineEntry {
    let date: Date
    /// nil without the App Group
    let games: [GameCover]?

    static func current() -> GamesEntry {
        guard let folder = SharedGames.folder else { return GamesEntry(date: Date(), games: nil) }
        let games = SharedGames.read(from: folder).enumerated().compactMap { index, game in
            URL(string: game.url).map {
                GameCover(title: game.title, url: $0, image: GameCover.label(at: SharedGames.cover(index, in: folder)))
            }
        }
        return GamesEntry(date: Date(), games: games)
    }
}

struct GamesProvider: TimelineProvider {
    func placeholder(in context: Context) -> GamesEntry {
        GamesEntry(date: Date(), games: [])
    }

    func getSnapshot(in context: Context, completion: @escaping (GamesEntry) -> Void) {
        completion(.current())
    }

    /// The app asks for a new one when the games change.
    func getTimeline(in context: Context, completion: @escaping (Timeline<GamesEntry>) -> Void) {
        completion(Timeline(entries: [.current()], policy: .never))
    }
}

struct GamesView: View {
    @Environment(\.widgetFamily) private var family
    let entry: GamesEntry

    var body: some View {
        content
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .widgetScreen()
    }

    @ViewBuilder private var content: some View {
        if let games = entry.games {
            if let last = games.first {
                if family == .systemSmall {
                    // small widgets have one link for all of it
                    GameTile(game: last).widgetURL(last.url)
                } else {
                    HStack(spacing: 12) {
                        ForEach(0..<SharedGames.count, id: \.self) { index in
                            if index < games.count {
                                Link(destination: games[index].url) { GameTile(game: games[index]) }
                            } else {
                                Color.clear
                            }
                        }
                    }
                }
            } else {
                Message(text: "Play a game first")
            }
        } else {
            Message(text: "Widgets need the App Store version")
        }
    }
}

private extension View {
    /// iOS 17 adds the margins itself and wants to know what the background is.
    @ViewBuilder func widgetScreen() -> some View {
        if #available(iOS 17.0, *) {
            containerBackground(for: .widget) { screenBackground }
        } else {
            padding(14).background(screenBackground)
        }
    }
}

@main
struct Pocket8Widget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "Pocket8Widget", provider: GamesProvider()) { entry in
            GamesView(entry: entry)
        }
        .configurationDisplayName("Continue playing")
        .description("The games you played last, one tap to go on.")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}
