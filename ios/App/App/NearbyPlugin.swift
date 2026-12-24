import Capacitor
import Foundation

/// Playing together with devices nearby. The JavaScript side is in
/// src/nearby/transport.js.
@objc(NearbyPlugin)
public class NearbyPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "NearbyPlugin"
    public let jsName = "Nearby"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "host", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "browse", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stopBrowsing", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "join", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "send", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise),
    ]

    private lazy var nearby = NearbySession { [weak self] event in
        switch event {
        case .found(let hosts):
            self?.notifyListeners("found", data: ["hosts": hosts.map { ["id": $0.id, "name": $0.name] }])
        case .joined(let id):
            self?.notifyListeners("joined", data: ["id": id])
        case .left(let id):
            self?.notifyListeners("left", data: ["id": id])
        case .message(let id, let data):
            self?.notifyListeners("message", data: ["id": id, "data": data.base64EncodedString()])
        }
    }

    @objc func host(_ call: CAPPluginCall) {
        nearby.host(name: call.getString("name") ?? "PICO-8")
        call.resolve()
    }

    @objc func browse(_ call: CAPPluginCall) {
        nearby.browse()
        call.resolve()
    }

    @objc func stopBrowsing(_ call: CAPPluginCall) {
        nearby.stopBrowsing()
        call.resolve()
    }

    @objc func join(_ call: CAPPluginCall) {
        nearby.join(id: call.getString("id") ?? "") { error in
            if let error = error { call.reject(error.localizedDescription) } else { call.resolve() }
        }
    }

    @objc func send(_ call: CAPPluginCall) {
        guard let id = call.getString("id"), let text = call.getString("data"), let data = Data(base64Encoded: text) else {
            call.reject("Wrong data")
            return
        }
        nearby.send(data, to: id)
        call.resolve()
    }

    @objc func stop(_ call: CAPPluginCall) {
        nearby.stop()
        call.resolve()
    }
}
