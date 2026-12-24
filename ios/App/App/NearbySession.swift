import Foundation
import MultipeerConnectivity

/// Connects devices that are close to each other, over Wi-Fi or Bluetooth and
/// without a server. One of them is the host. Knows nothing about games, that
/// is in src/nearby.
final class NearbySession: NSObject {
    enum Event {
        case found(hosts: [(id: String, name: String)])
        case joined(id: String)
        case left(id: String)
        case message(id: String, data: Data)
    }

    struct Failure: LocalizedError {
        let errorDescription: String?
    }

    // also in Info.plist, NSBonjourServices
    private static let service = "pocket8-play"
    private static let joinTimeout: TimeInterval = 15

    private let onEvent: (Event) -> Void
    // everything below is only used on this queue
    private let queue = DispatchQueue(label: "com.jevon.pocket8.nearby")
    private var myself = MCPeerID(displayName: "Pocket8")
    private var session: MCSession?
    private var advertiser: MCNearbyServiceAdvertiser?
    private var browser: MCNearbyServiceBrowser?
    private var ids: [MCPeerID: String] = [:]
    private var hosts: [(peer: MCPeerID, name: String)] = []
    private var joining: (peer: MCPeerID, done: (Error?) -> Void)?

    init(onEvent: @escaping (Event) -> Void) {
        self.onEvent = onEvent
    }

    func host(name: String) {
        queue.async {
            self.end()
            self.session = self.newSession()
            let info = ["name": String(name.prefix(60))]
            let advertiser = MCNearbyServiceAdvertiser(
                peer: self.myself, discoveryInfo: info, serviceType: Self.service)
            advertiser.delegate = self
            advertiser.startAdvertisingPeer()
            self.advertiser = advertiser
        }
    }

    func browse() {
        queue.async {
            self.browser?.stopBrowsingForPeers()
            self.hosts = []
            let browser = MCNearbyServiceBrowser(peer: self.myself, serviceType: Self.service)
            browser.delegate = self
            browser.startBrowsingForPeers()
            self.browser = browser
        }
    }

    func stopBrowsing() {
        queue.async {
            self.browser?.stopBrowsingForPeers()
            self.browser = nil
            self.hosts = []
        }
    }

    func join(id: String, done: @escaping (Error?) -> Void) {
        queue.async {
            guard let browser = self.browser, let host = self.hosts.first(where: { self.id(of: $0.peer) == id }) else {
                done(Failure(errorDescription: "This game is not there any more."))
                return
            }
            self.end()
            let session = self.newSession()
            self.session = session
            self.joining = (host.peer, done)
            browser.invitePeer(host.peer, to: session, withContext: nil, timeout: Self.joinTimeout)
            // the system does not always say that nobody answered
            self.queue.asyncAfter(deadline: .now() + Self.joinTimeout + 2) {
                if self.session === session { self.finishJoining(Failure(errorDescription: "The other device does not answer.")) }
            }
        }
    }

    func send(_ data: Data, to id: String) {
        queue.async {
            guard let session = self.session,
                  let peer = session.connectedPeers.first(where: { self.id(of: $0) == id })
            else { return }
            try? session.send(data, toPeers: [peer], with: .reliable)
        }
    }

    /// Ends the game together. Searching goes on.
    func stop() {
        queue.async { self.end() }
    }

    private func end() {
        finishJoining(Failure(errorDescription: "Cancelled"))
        advertiser?.stopAdvertisingPeer()
        advertiser = nil
        session?.delegate = nil
        session?.disconnect()
        session = nil
    }

    private func newSession() -> MCSession {
        let session = MCSession(peer: myself, securityIdentity: nil, encryptionPreference: .required)
        session.delegate = self
        return session
    }

    private func finishJoining(_ error: Error?) {
        let done = joining?.done
        joining = nil
        done?(error)
    }

    private func id(of peer: MCPeerID) -> String {
        if let id = ids[peer] { return id }
        let id = UUID().uuidString
        ids[peer] = id
        return id
    }

    private func reportHosts() {
        onEvent(.found(hosts: hosts.map { (id(of: $0.peer), $0.name) }))
    }
}

extension NearbySession: MCNearbyServiceAdvertiserDelegate {
    func advertiser(
        _ advertiser: MCNearbyServiceAdvertiser, didReceiveInvitationFromPeer peer: MCPeerID,
        withContext context: Data?, invitationHandler: @escaping (Bool, MCSession?) -> Void
    ) {
        queue.async {
            // eight players, one of them is the host
            guard advertiser === self.advertiser, let session = self.session, session.connectedPeers.count < 7 else {
                invitationHandler(false, nil)
                return
            }
            invitationHandler(true, session)
        }
    }
}

extension NearbySession: MCNearbyServiceBrowserDelegate {
    func browser(_ browser: MCNearbyServiceBrowser, foundPeer peer: MCPeerID, withDiscoveryInfo info: [String: String]?) {
        queue.async {
            guard browser === self.browser else { return }
            self.hosts.removeAll { $0.peer == peer }
            self.hosts.append((peer, info?["name"] ?? "PICO-8"))
            self.reportHosts()
        }
    }

    func browser(_ browser: MCNearbyServiceBrowser, lostPeer peer: MCPeerID) {
        queue.async {
            guard browser === self.browser else { return }
            self.hosts.removeAll { $0.peer == peer }
            self.reportHosts()
        }
    }
}

extension NearbySession: MCSessionDelegate {
    func session(_ session: MCSession, peer: MCPeerID, didChange state: MCSessionState) {
        queue.async {
            guard session === self.session else { return }
            if state == .connecting { return }
            let isConnected = state == .connected
            if let joining = self.joining, joining.peer == peer {
                self.finishJoining(isConnected ? nil : Failure(errorDescription: "The other device refused."))
                return
            }
            // guests are connected with each other too, but only care about the host
            self.onEvent(isConnected ? .joined(id: self.id(of: peer)) : .left(id: self.id(of: peer)))
        }
    }

    func session(_ session: MCSession, didReceive data: Data, fromPeer peer: MCPeerID) {
        queue.async {
            guard session === self.session else { return }
            self.onEvent(.message(id: self.id(of: peer), data: data))
        }
    }

    func session(_ session: MCSession, didReceive stream: InputStream, withName name: String, fromPeer peer: MCPeerID) {}
    func session(
        _ session: MCSession, didStartReceivingResourceWithName name: String, fromPeer peer: MCPeerID, with progress: Progress
    ) {}
    func session(
        _ session: MCSession, didFinishReceivingResourceWithName name: String, fromPeer peer: MCPeerID,
        at url: URL?, withError error: Error?
    ) {}
}
