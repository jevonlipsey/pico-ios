import Capacitor
import Foundation
import UIKit
import UniformTypeIdentifiers
import WidgetKit

/// What the web view cannot do itself: read the exact bytes of a copied
/// picture, notice a copied link, set the menu of the app's icon and the widget, and use a folder outside the app to sync with other devices.
/// The JavaScript side is in src/services/picker.js and src/sync/folder.js.
@objc(Pocket8Plugin)
public class Pocket8Plugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "Pocket8Plugin"
    public let jsName = "Pocket8"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "clipboardImage", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "copiedLink", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "environment", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setShortcuts", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "folder", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pickFolder", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "forgetFolder", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "listFolder", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "readFile", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "writeFile", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "deleteFile", returnType: CAPPluginReturnPromise),
    ]

    private static let bookmarkKey = "Pocket8SyncFolder"
    // reading a file in iCloud Drive waits until it is downloaded
    private let queue = DispatchQueue(label: "com.jevon.pocket8.folder", qos: .utility, attributes: .concurrent)
    private var pickCall: CAPPluginCall?
    private var hasDrawnWidget = false

    // MARK: - Clipboard

    /// Carts are hidden in the exact pixels, so the picture must not be
    /// decoded and encoded again.
    @objc func clipboardImage(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard UIPasteboard.general.contains(pasteboardTypes: [UTType.png.identifier]),
                  let data = UIPasteboard.general.data(forPasteboardType: UTType.png.identifier)
            else {
                call.resolve()
                return
            }
            call.resolve(["data": data.base64EncodedString()])
        }
    }

    /// Whether a web address was copied, without reading it: that would make iOS
    /// ask. `change` is another number whenever something else was copied.
    @objc func copiedLink(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let pasteboard = UIPasteboard.general
            let change = pasteboard.changeCount
            pasteboard.detectPatterns(for: [.probableWebURL]) { result in
                let patterns = (try? result.get()) ?? []
                call.resolve(["probable": patterns.contains(.probableWebURL), "change": change])
            }
        }
    }

    /// Inside LiveContainer iOS does not know our pocket8:// links, so the app
    /// explains other ways there.
    @objc func environment(_ call: CAPPluginCall) {
        call.resolve(["liveContainer": getenv("LC_HOME_PATH") != nil])
    }

    // MARK: - Home screen

    /// The menu of the app's icon and the widget. SceneDelegate opens the links.
    @objc func setShortcuts(_ call: CAPPluginCall) {
        let games = call.getArray("items") ?? []
        let items = games.compactMap { item -> UIApplicationShortcutItem? in
            guard let item = item as? [String: Any],
                  let title = item["title"] as? String, let url = item["url"] as? String
            else { return nil }
            return UIApplicationShortcutItem(
                type: url,
                localizedTitle: title,
                localizedSubtitle: "Continue",
                icon: UIApplicationShortcutIcon(type: .play)
            )
        }
        DispatchQueue.main.async {
            UIApplication.shared.shortcutItems = items
            // Siri knows the games by name, see Shortcuts.swift
            if #available(iOS 16.0, *) { Pocket8Shortcuts.updateAppShortcutParameters() }
            self.updateWidget(games)
            call.resolve()
        }
    }

    private func updateWidget(_ items: JSArray) {
        guard let folder = SharedGames.folder else { return }
        let games = items.compactMap { item -> SharedGame? in
            guard let item = item as? [String: Any],
                  let title = item["title"] as? String, let url = item["url"] as? String
            else { return nil }
            let changed = (item["changed"] as? NSNumber)?.doubleValue ?? 0
            return SharedGame(title: title, url: url, cart: item["cart"] as? String, changed: changed)
        }
        let documents = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        let isNew = SharedGames.write(games, carts: documents.appendingPathComponent("Carts"), to: folder)
        // once per launch in any case: an update may have changed how it looks
        if isNew || !hasDrawnWidget { WidgetCenter.shared.reloadAllTimelines() }
        hasDrawnWidget = true
    }

    // MARK: - Choosing the folder

    @objc func folder(_ call: CAPPluginCall) {
        guard let url = try? sharedFolder() else {
            call.resolve()
            return
        }
        call.resolve(["name": url.lastPathComponent])
    }

    @objc func pickFolder(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let viewController = self.bridge?.viewController else {
                call.reject("There is no window")
                return
            }
            self.pickCall?.resolve()
            self.pickCall = call
            let picker = UIDocumentPickerViewController(forOpeningContentTypes: [.folder])
            picker.delegate = self
            viewController.present(picker, animated: true)
        }
    }

    @objc func forgetFolder(_ call: CAPPluginCall) {
        UserDefaults.standard.removeObject(forKey: Self.bookmarkKey)
        call.resolve()
    }

    private struct FolderError: LocalizedError {
        let errorDescription: String?
    }

    private func sharedFolder() throws -> URL {
        guard let bookmark = UserDefaults.standard.data(forKey: Self.bookmarkKey) else {
            throw FolderError(errorDescription: "No folder was chosen.")
        }
        var isStale = false
        let url = try URL(resolvingBookmarkData: bookmark, bookmarkDataIsStale: &isStale)
        if isStale { try? remember(url) }
        return url
    }

    private func remember(_ url: URL) throws {
        let hasAccess = url.startAccessingSecurityScopedResource()
        defer { if hasAccess { url.stopAccessingSecurityScopedResource() } }
        UserDefaults.standard.set(try url.bookmarkData(), forKey: Self.bookmarkKey)
    }

    // MARK: - Files in the folder

    /// Runs work in the background, with access to the folder and to the
    /// file or folder that the call names.
    private func withItem(_ call: CAPPluginCall, _ work: @escaping (URL) throws -> [String: Any]) {
        guard let path = call.getString("path"), !path.split(separator: "/").contains("..") else {
            call.reject("Wrong path")
            return
        }
        queue.async {
            do {
                let root = try self.sharedFolder()
                guard root.startAccessingSecurityScopedResource() else {
                    throw FolderError(errorDescription: "The folder cannot be opened. Choose it again.")
                }
                defer { root.stopAccessingSecurityScopedResource() }
                call.resolve(try work(root.appendingPathComponent(path)))
            } catch {
                call.reject(error.localizedDescription, nil, error)
            }
        }
    }

    private func coordinate<T>(
        _ start: (NSFileCoordinator, NSErrorPointer, @escaping (Result<T, Error>) -> Void) -> Void
    ) throws -> T {
        var problem: NSError?
        var result: Result<T, Error>?
        start(NSFileCoordinator(), &problem) { result = $0 }
        if let problem = problem { throw problem }
        guard let result = result else { throw FolderError(errorDescription: "The folder does not answer.") }
        return try result.get()
    }

    /// Files that were not downloaded yet are listed too. A missing folder is
    /// empty, but every other problem has to be an error.
    @objc func listFolder(_ call: CAPPluginCall) {
        withItem(call) { folder in
            let root = try self.sharedFolder()
            guard (try? root.checkResourceIsReachable()) == true else {
                throw FolderError(errorDescription: "The folder is not there any more. Choose it again.")
            }
            guard FileManager.default.fileExists(atPath: folder.path) else { return ["files": []] }

            let urls: [URL] = try self.coordinate { coordinator, problem, done in
                coordinator.coordinate(readingItemAt: folder, options: .withoutChanges, error: problem) { url in
                    done(Result { try FileManager.default.contentsOfDirectory(at: url, includingPropertiesForKeys: nil) })
                }
            }
            let keys: Set<URLResourceKey> = [.isDirectoryKey, .fileSizeKey, .contentModificationDateKey]
            let files: [[String: Any]] = try urls.compactMap { listed in
                var url = listed
                var name = url.lastPathComponent
                // before iOS 17 these stand in for files in the cloud
                if name.hasPrefix("."), name.hasSuffix(".icloud") {
                    name = String(name.dropFirst().dropLast(".icloud".count))
                    url = folder.appendingPathComponent(name)
                }
                if name.hasPrefix(".") { return nil }
                let values = try url.resourceValues(forKeys: keys)
                return [
                    "name": name,
                    "isFolder": values.isDirectory ?? false,
                    "size": values.fileSize ?? 0,
                    "mtime": Int((values.contentModificationDate?.timeIntervalSince1970 ?? 0) * 1000),
                ]
            }
            return ["files": files]
        }
    }

    @objc func readFile(_ call: CAPPluginCall) {
        withItem(call) { file in
            let data: Data = try self.coordinate { coordinator, problem, done in
                coordinator.coordinate(readingItemAt: file, options: [], error: problem) { url in
                    done(Result { try Data(contentsOf: url) })
                }
            }
            return ["data": data.base64EncodedString()]
        }
    }

    @objc func writeFile(_ call: CAPPluginCall) {
        guard let text = call.getString("data"), let data = Data(base64Encoded: text) else {
            call.reject("Wrong data")
            return
        }
        withItem(call) { file in
            try FileManager.default.createDirectory(
                at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
            try self.coordinate { coordinator, problem, done in
                coordinator.coordinate(writingItemAt: file, options: .forReplacing, error: problem) { url in
                    done(Result { try data.write(to: url, options: .atomic) })
                }
            }
            return [:]
        }
    }

    @objc func deleteFile(_ call: CAPPluginCall) {
        withItem(call) { file in
            try self.coordinate { coordinator, problem, done in
                coordinator.coordinate(writingItemAt: file, options: .forDeleting, error: problem) { url in
                    done(Result { try FileManager.default.removeItem(at: url) })
                }
            }
            return [:]
        }
    }
}

extension Pocket8Plugin: UIDocumentPickerDelegate {
    public func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        let call = pickCall
        pickCall = nil
        guard let url = urls.first else {
            call?.resolve()
            return
        }
        do {
            try remember(url)
            call?.resolve(["name": url.lastPathComponent])
        } catch {
            call?.reject(error.localizedDescription, nil, error)
        }
    }

    public func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        pickCall?.resolve()
        pickCall = nil
    }
}
