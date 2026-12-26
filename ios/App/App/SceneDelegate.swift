import UIKit
import Capacitor

class SceneDelegate: UIResponder, UIWindowSceneDelegate {

    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        // the app was started by a link or file. the web view is not there yet,
        // and asks for it with App.getLaunchUrl()
        open(connectionOptions.urlContexts)
        connectionOptions.userActivities.forEach(open)
        if let item = connectionOptions.shortcutItem { open(item) }
    }

    func windowScene(
        _ windowScene: UIWindowScene,
        performActionFor shortcutItem: UIApplicationShortcutItem,
        completionHandler: @escaping (Bool) -> Void
    ) {
        open(shortcutItem)
        completionHandler(true)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        open(URLContexts)
    }

    /// Web addresses arrive this way when another app sends them to a running
    /// Pocket8. LiveContainer does, for pages shared from Safari.
    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        open(userActivity)
    }

    /// The web view starts the automatic save when the app is left, and needs a
    /// moment to finish it before iOS suspends everything.
    func sceneDidEnterBackground(_ scene: UIScene) {
        let application = UIApplication.shared
        var task = UIBackgroundTaskIdentifier.invalid
        let end = {
            guard task != .invalid else { return }
            application.endBackgroundTask(task)
            task = .invalid
        }
        task = application.beginBackgroundTask(withName: "Autosave", expirationHandler: end)
        DispatchQueue.main.asyncAfter(deadline: .now() + 5, execute: end)
    }

    /// A game from the menu of the app's icon, see Pocket8Plugin.setShortcuts.
    private func open(_ item: UIApplicationShortcutItem) {
        guard let url = URL(string: item.type) else { return }
        _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, open: url)
    }

    private func open(_ activity: NSUserActivity) {
        guard activity.activityType == NSUserActivityTypeBrowsingWeb, let url = activity.webpageURL else { return }
        _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, open: url)
    }

    /// pocket8:// links, and carts opened from Files or shared by another app.
    /// Not with Capacitor's SceneDelegateProxy: that would pass on the original
    /// file, which cannot be read later.
    private func open(_ contexts: Set<UIOpenURLContext>) {
        for context in contexts {
            let url = context.url.isFileURL ? copyOfReceivedFile(context.url) : context.url
            _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, open: url)
        }
    }

    /// The app may only read another app's file during this call, and the web
    /// view asks for it later. So it gets a copy.
    private func copyOfReceivedFile(_ url: URL) -> URL {
        let hasAccess = url.startAccessingSecurityScopedResource()
        defer { if hasAccess { url.stopAccessingSecurityScopedResource() } }

        let files = FileManager.default
        let folder = files.temporaryDirectory.appendingPathComponent("Received", isDirectory: true)
        let copy = folder.appendingPathComponent(url.lastPathComponent)
        // only the last one is needed
        try? files.removeItem(at: folder)
        do {
            try files.createDirectory(at: folder, withIntermediateDirectories: true)
            var problem: NSError?
            var failure: Error?
            NSFileCoordinator().coordinate(readingItemAt: url, options: .withoutChanges, error: &problem) { source in
                do { try files.copyItem(at: source, to: copy) } catch { failure = error }
            }
            if let error = problem ?? failure { throw error }
        } catch {
            NSLog("[Pocket8] could not copy the received file: \(error)")
            return url
        }
        // other apps leave a copy here that nobody else removes
        if url.path.contains("/Documents/Inbox/") { try? files.removeItem(at: url) }
        return copy
    }
}
