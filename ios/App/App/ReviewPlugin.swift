import Foundation
import Capacitor
import StoreKit

@objc(ReviewPlugin)
public class ReviewPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ReviewPlugin"
    public let jsName = "Review"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "requestReview", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "storefront", returnType: CAPPluginReturnPromise)
    ]

    /// The country of the App Store account, like "USA". Empty without one.
    @objc func storefront(_ call: CAPPluginCall) {
        Task {
            call.resolve(["country": await Storefront.current?.countryCode ?? ""])
        }
    }

    @objc func requestReview(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let windowScene = UIApplication.shared
                .connectedScenes
                .first(where: { $0.activationState == .foregroundActive }) as? UIWindowScene
            else {
                call.reject("No active window scene found")
                return
            }

            SKStoreReviewController.requestReview(in: windowScene)
            call.resolve()
        }
    }
}
