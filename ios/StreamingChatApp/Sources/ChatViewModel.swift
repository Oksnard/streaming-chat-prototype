import Foundation
import SocketIO

@MainActor
final class ChatViewModel: ObservableObject {
    @Published var messages: [ChatMessage] = []
    @Published var draft = ""
    @Published var connectionState: ConnectionState = .connecting
    @Published var isStreaming = false

    private let clientIdStorageKey = "streaming-chat-client-id"
    private let manager: SocketManager
    private let socket: SocketIOClient
    private let userDefaults: UserDefaults

    private var currentStreamId: String?
    private var currentAssistantMessageId: UUID?
    private var lastReceivedSeq = 0
    private var reconnectAttempts = 0

    init(
        serverURL: URL = URL(string: "http://localhost:4010")!,
        userDefaults: UserDefaults = .standard
    ) {
        self.userDefaults = userDefaults
        let clientId = Self.loadOrCreateClientId(
            defaults: userDefaults,
            key: clientIdStorageKey
        )

        self.manager = SocketManager(
            socketURL: serverURL,
            config: [
                .log(false),
                .compress,
                .reconnects(true),
                .reconnectAttempts(-1),
                .reconnectWait(1),
                .reconnectWaitMax(5),
                .forceWebsockets(true),
                .connectParams(["clientId": clientId]),
                .extraHeaders(["x-client-id": clientId])
            ]
        )
        self.socket = manager.defaultSocket

        configureHandlers()
        connect()
    }

    func connect() {
        connectionState = .connecting
        socket.connect()
    }

    func sendMessage() {
        let trimmed = draft.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }

        messages.append(ChatMessage(id: UUID(), role: .user, text: trimmed))
        draft = ""
        startAssistantMessage()
        socket.emit("chat:start", ["prompt": trimmed])
    }

    func cancelStreaming() {
        guard let streamId = currentStreamId else { return }
        socket.emit("chat:cancel", ["streamId": streamId])
    }

    private func configureHandlers() {
        socket.on(clientEvent: .connect) { [weak self] _, _ in
            guard let self else { return }
            Task { @MainActor in
                self.connectionState = .connected
                self.reconnectAttempts = 0
            }
        }

        socket.on(clientEvent: .disconnect) { [weak self] _, _ in
            guard let self else { return }
            Task { @MainActor in
                self.connectionState = .offline
            }
        }

        socket.on(clientEvent: .reconnectAttempt) { [weak self] _, _ in
            guard let self else { return }
            Task { @MainActor in
                self.reconnectAttempts += 1
                self.connectionState = .reconnecting
            }
        }

        socket.on(clientEvent: .error) { [weak self] _, _ in
            guard let self else { return }
            Task { @MainActor in
                self.connectionState = .failed
            }
        }

        socket.on("session_state") { [weak self] data, _ in
            guard let self else { return }
            Task { @MainActor in
                guard
                    let payload = data.first as? [String: Any],
                    let active = payload["activeStream"] as? [String: Any],
                    let streamId = active["streamId"] as? String
                else { return }

                if self.currentStreamId != streamId {
                    self.currentStreamId = streamId
                    self.lastReceivedSeq = 0
                }
                self.isStreaming = true
                self.ensureAssistantMessageExists()
                self.socket.emit("chat:resume", [
                    "streamId": streamId,
                    "lastReceivedSeq": self.lastReceivedSeq
                ])
            }
        }

        socket.on("chat:started") { [weak self] data, _ in
            guard let self else { return }
            Task { @MainActor in
                guard
                    let payload = data.first as? [String: Any],
                    let streamId = payload["streamId"] as? String
                else { return }

                self.currentStreamId = streamId
                self.lastReceivedSeq = 0
                self.isStreaming = true
            }
        }

        socket.on("chat:chunk") { [weak self] data, _ in
            guard let self else { return }
            Task { @MainActor in
                guard
                    let payload = data.first as? [String: Any],
                    let seq = payload["seq"] as? Int,
                    let text = payload["text"] as? String
                else { return }

                self.lastReceivedSeq = max(self.lastReceivedSeq, seq)
                self.appendToAssistantMessage(text)
            }
        }

        socket.on("chat:complete") { [weak self] _, _ in
            guard let self else { return }
            Task { @MainActor in
                self.isStreaming = false
                self.currentStreamId = nil
                self.lastReceivedSeq = 0
                self.currentAssistantMessageId = nil
            }
        }

        socket.on("chat:cancelled") { [weak self] _, _ in
            guard let self else { return }
            Task { @MainActor in
                self.isStreaming = false
                self.currentStreamId = nil
                self.currentAssistantMessageId = nil
            }
        }
    }

    private func startAssistantMessage() {
        let message = ChatMessage(id: UUID(), role: .assistant, text: "")
        messages.append(message)
        currentAssistantMessageId = message.id
    }

    private func ensureAssistantMessageExists() {
        if currentAssistantMessageId == nil {
            startAssistantMessage()
        }
    }

    private func appendToAssistantMessage(_ chunk: String) {
        ensureAssistantMessageExists()
        guard
            let messageId = currentAssistantMessageId,
            let index = messages.firstIndex(where: { $0.id == messageId })
        else { return }

        messages[index].text += chunk
    }

    private static func loadOrCreateClientId(defaults: UserDefaults, key: String) -> String {
        if let existing = defaults.string(forKey: key), !existing.isEmpty {
            return existing
        }

        let generated = UUID().uuidString
        defaults.set(generated, forKey: key)
        return generated
    }
}
