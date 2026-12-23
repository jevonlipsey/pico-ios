import UIKit
import Capacitor

@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate {

    var window: UIWindow?
    private var pluginRegistered = false

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool { 
        DispatchQueue.main.async { [weak self] in
            self?.registerLocalPlugins()
        }
        return true
    }

    private func registerLocalPlugins() {
        guard !pluginRegistered,
              let vc = window?.rootViewController as? CAPBridgeViewController
        else { return }
        vc.bridge?.registerPluginInstance(ReviewPlugin())
        vc.bridge?.registerPluginInstance(Pocket8Plugin())
        vc.bridge?.registerPluginInstance(NearbyPlugin())
        pluginRegistered = true
    }

    /// The web view starts the automatic save when the app is left, and needs a
    /// moment to finish it before iOS suspends everything.
    func applicationDidEnterBackground(_ application: UIApplication) {
        var task = UIBackgroundTaskIdentifier.invalid
        let end = {
            guard task != .invalid else { return }
            application.endBackgroundTask(task)
            task = .invalid
        }
        task = application.beginBackgroundTask(withName: "Autosave", expirationHandler: end)
        DispatchQueue.main.asyncAfter(deadline: .now() + 5, execute: end)
    }

    func application(_ app: UIApplication, open url: URL, options: [UIApplication.OpenURLOptionsKey: Any] = [:]) -> Bool {
        // pocket8:// links, and carts opened from Files or shared by another app
        let received = url.isFileURL ? copyOfReceivedFile(url) : url
        return ApplicationDelegateProxy.shared.application(app, open: received, options: options)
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

    func application(_ application: UIApplication, continue userActivity: NSUserActivity, restorationHandler: @escaping ([UIUserActivityRestoring]?) -> Void) -> Bool {
        // Called when the app was launched with an activity, including Universal Links.
        // Feel free to add additional processing here, but if you want the App API to support
        // tracking app url opens, make sure to keep this call
        return ApplicationDelegateProxy.shared.application(application, continue: userActivity, restorationHandler: restorationHandler)
    }

}
