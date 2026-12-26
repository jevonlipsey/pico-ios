import Foundation

/// What the app tells the widget, in the folder of their App Group. Part of
/// both targets. Without UIKit, so that it can be tried by a script on a Mac.
struct SharedGame: Codable, Equatable {
    let title: String
    /// Continues the game, see linkToContinue in deepLinks.js
    let url: String
    /// Path below Carts/ of a cart that is a picture
    let cart: String?
    /// When that file changed, so that a new version brings its new cover
    let changed: Double
}

enum SharedGames {
    static let count = 3

    /// nil without the App Group, which sideloading can lose.
    static var folder: URL? {
        // in Library, which Xcode's tools can read
        FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: "group.com.jevon.pocket8")?
            .appendingPathComponent("Library/Widget")
    }

    static func cover(_ index: Int, in folder: URL) -> URL {
        folder.appendingPathComponent("cover-\(index).png")
    }

    static func read(from folder: URL) -> [SharedGame] {
        guard let data = try? Data(contentsOf: folder.appendingPathComponent("games.json")) else { return [] }
        return (try? JSONDecoder().decode([SharedGame].self, from: data)) ?? []
    }

    /// Says whether anything was different from before. The covers are copies of
    /// the whole cart files: the originals are never written to.
    static func write(_ games: [SharedGame], carts: URL, to folder: URL) -> Bool {
        if games == read(from: folder) { return false }
        let files = FileManager.default
        try? files.createDirectory(at: folder, withIntermediateDirectories: true)
        for index in 0..<count {
            try? files.removeItem(at: cover(index, in: folder))
            if index < games.count, let cart = games[index].cart {
                try? files.copyItem(at: carts.appendingPathComponent(cart), to: cover(index, in: folder))
            }
        }
        guard let data = try? JSONEncoder().encode(games) else { return false }
        return (try? data.write(to: folder.appendingPathComponent("games.json"), options: .atomic)) != nil
    }
}
