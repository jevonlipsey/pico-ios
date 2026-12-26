import AppIntents
import Capacitor
import UIKit

// Actions for Shortcuts, Siri, Spotlight and the Action button. They open links
// the way SceneDelegate does. When an action starts the app, the web view asks
// for the link with App.getLaunchUrl().

@available(iOS 16.0, *)
private struct ShortcutError: Error, CustomLocalizedStringResourceConvertible {
    let localizedStringResource: LocalizedStringResource
}

@MainActor
private func open(_ url: URL) {
    _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, open: url)
}

@available(iOS 16.0, *)
struct OpenGameLinkIntent: AppIntent {
    static var title: LocalizedStringResource = "Open Game Link"
    static var description = IntentDescription("Plays the PICO-8 game at a web address or pocket8:// link.")
    static var openAppWhenRun = true

    // takes the result of the action before, like the input of the share sheet
    @Parameter(title: "Link", inputConnectionBehavior: .connectToPreviousIntentResult)
    var link: URL

    static var parameterSummary: some ParameterSummary {
        Summary("Open \(\.$link) in Pocket8")
    }

    @MainActor
    func perform() async throws -> some IntentResult {
        guard let url = ShortcutLinks.link(toOpen: link) else {
            throw ShortcutError(localizedStringResource:
                "Pocket8 can only open https addresses and pocket8:// links.")
        }
        open(url)
        return .result()
    }
}

/// A game in the menu of the app's icon, see Pocket8Plugin.setShortcuts. Its id
/// is the link that continues it.
@available(iOS 16.0, *)
struct RecentGame: AppEntity {
    static var typeDisplayRepresentation: TypeDisplayRepresentation = "Game"
    static var defaultQuery = RecentGameQuery()

    let id: String
    let name: String

    var displayRepresentation: DisplayRepresentation {
        DisplayRepresentation(title: "\(name)")
    }

    /// The last one played comes first.
    @MainActor
    static var all: [RecentGame] {
        (UIApplication.shared.shortcutItems ?? []).map {
            RecentGame(id: $0.type, name: $0.localizedTitle)
        }
    }
}

@available(iOS 16.0, *)
struct RecentGameQuery: EntityQuery {
    @MainActor
    func entities(for identifiers: [String]) async throws -> [RecentGame] {
        let recent = RecentGame.all
        // a saved shortcut keeps working when its game is not recent any more
        return identifiers.compactMap { id in
            recent.first { $0.id == id }
                ?? ShortcutLinks.name(ofGame: id).map { RecentGame(id: id, name: $0) }
        }
    }

    @MainActor
    func suggestedEntities() async throws -> [RecentGame] {
        RecentGame.all
    }
}

@available(iOS 16.0, *)
private let noGameYet = ShortcutError(localizedStringResource:
    "There is no game to continue yet. Play one in Pocket8 first.")

@available(iOS 16.0, *)
struct ContinueLastGameIntent: AppIntent {
    static var title: LocalizedStringResource = "Continue Last Game"
    static var description = IntentDescription("Continues the game you played last.")
    static var openAppWhenRun = true

    @MainActor
    func perform() async throws -> some IntentResult {
        guard let game = RecentGame.all.first, let url = URL(string: game.id) else { throw noGameYet }
        open(url)
        return .result()
    }
}

@available(iOS 16.0, *)
struct ContinueGameIntent: AppIntent {
    static var title: LocalizedStringResource = "Continue Game"
    static var description = IntentDescription("Continues one of the games you played last.")
    static var openAppWhenRun = true

    @Parameter(title: "Game")
    var game: RecentGame

    static var parameterSummary: some ParameterSummary {
        Summary("Continue \(\.$game)")
    }

    @MainActor
    func perform() async throws -> some IntentResult {
        guard let url = URL(string: game.id) else { throw noGameYet }
        open(url)
        return .result()
    }
}

@available(iOS 16.0, *)
struct Pocket8Shortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(
            intent: ContinueLastGameIntent(),
            phrases: [
                "Continue my game in \(.applicationName)",
                "Continue my last game in \(.applicationName)",
                "Resume \(.applicationName)",
            ],
            shortTitle: "Continue Last Game",
            systemImageName: "play.fill"
        )
        AppShortcut(
            intent: ContinueGameIntent(),
            phrases: [
                "Continue \(\.$game) in \(.applicationName)",
                "Play \(\.$game) in \(.applicationName)",
                "Continue a game in \(.applicationName)",
            ],
            shortTitle: "Continue Game",
            systemImageName: "gamecontroller.fill"
        )
        AppShortcut(
            intent: OpenGameLinkIntent(),
            phrases: [
                "Open a game link in \(.applicationName)",
                "Play a link in \(.applicationName)",
            ],
            shortTitle: "Open Game Link",
            systemImageName: "link"
        )
    }
}
