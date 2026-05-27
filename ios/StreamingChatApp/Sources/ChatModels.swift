import Foundation

enum MessageRole {
    case user
    case assistant
    case system
}

struct ChatMessage: Identifiable {
    let id: UUID
    let role: MessageRole
    var text: String
}

enum ConnectionState: String {
    case connecting = "Connecting"
    case connected = "Online"
    case reconnecting = "Reconnecting"
    case offline = "Offline"
    case failed = "Failed"
}
