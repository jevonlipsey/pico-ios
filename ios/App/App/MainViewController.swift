import Capacitor

/// The web view, with the plugins of this app. Used in Main.storyboard.
class MainViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(ReviewPlugin())
        bridge?.registerPluginInstance(Pocket8Plugin())
        bridge?.registerPluginInstance(NearbyPlugin())
    }
}
