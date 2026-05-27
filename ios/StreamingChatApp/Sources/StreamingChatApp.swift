import SwiftUI

@main
struct StreamingChatApp: App {
    @StateObject private var viewModel = ChatViewModel()

    var body: some Scene {
        WindowGroup {
            ChatScreen(viewModel: viewModel)
        }
    }
}
