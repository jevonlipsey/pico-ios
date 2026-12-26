import Foundation

/// The links behind the actions in Shortcuts.swift. Without UIKit, so that they
/// can be tried by a script on a Mac.
enum ShortcutLinks {
    /// What opens an address in Pocket8: pocket8:// links as they are, https
    /// addresses as pocket8://play?url=, which the web side checks again.
    /// Nothing else, not even files.
    static func link(toOpen address: URL) -> URL? {
        switch address.scheme?.lowercased() {
        case "pocket8":
            return address
        case "https" where !(address.host ?? "").isEmpty:
            // everything that could end or change the value, like & # ? and +
            let plain = CharacterSet(charactersIn:
                "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-._~")
            guard let value = address.absoluteString.addingPercentEncoding(withAllowedCharacters: plain)
            else { return nil }
            return URL(string: "pocket8://play?url=" + value)
        default:
            return nil
        }
    }

    /// The file name of the cart in a link from the menu of the app's icon, for
    /// a shortcut that was set up with a game that is not a recent one any more.
    static func name(ofGame link: String) -> String? {
        guard let parts = URLComponents(string: link), parts.scheme == "pocket8",
              let cart = parts.queryItems?.first(where: { $0.name == "cart" })?.value,
              let file = cart.split(separator: "/").last
        else { return nil }
        var name = String(file)
        for ending in [".png", ".p8"] where name.lowercased().hasSuffix(ending) {
            name = String(name.dropLast(ending.count))
        }
        return name
    }
}
