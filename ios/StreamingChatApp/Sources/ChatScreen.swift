import SwiftUI

struct ChatScreen: View {
    @ObservedObject var viewModel: ChatViewModel

    var body: some View {
        VStack(spacing: 0) {
            statusBar
            messageList
            inputBar
        }
        .navigationTitle("Streaming Chat")
    }

    private var statusBar: some View {
        HStack {
            Circle()
                .fill(statusColor)
                .frame(width: 10, height: 10)
            Text(viewModel.connectionState.rawValue)
                .font(.subheadline)
                .foregroundStyle(.secondary)
            Spacer()
            if viewModel.isStreaming {
                Button("Stop") {
                    viewModel.cancelStreaming()
                }
                .buttonStyle(.borderedProminent)
                .tint(.red)
            }
        }
        .padding(.horizontal)
        .padding(.vertical, 8)
        .background(.ultraThinMaterial)
    }

    private var messageList: some View {
        ScrollViewReader { proxy in
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 12) {
                    ForEach(viewModel.messages) { message in
                        MessageBubble(message: message)
                            .id(message.id)
                    }
                }
                .padding()
            }
            .onChange(of: viewModel.messages.count) { _ in
                if let last = viewModel.messages.last?.id {
                    withAnimation {
                        proxy.scrollTo(last, anchor: .bottom)
                    }
                }
            }
            .onChange(of: viewModel.messages.last?.text) { _ in
                if let last = viewModel.messages.last?.id {
                    proxy.scrollTo(last, anchor: .bottom)
                }
            }
        }
    }

    private var inputBar: some View {
        HStack(spacing: 8) {
            TextField("Type a message", text: $viewModel.draft)
                .textFieldStyle(.roundedBorder)
                .disabled(viewModel.isStreaming)

            Button("Send") {
                viewModel.sendMessage()
            }
            .buttonStyle(.borderedProminent)
            .disabled(
                viewModel.draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
                    || viewModel.isStreaming
            )
        }
        .padding()
        .background(.ultraThinMaterial)
    }

    private var statusColor: Color {
        switch viewModel.connectionState {
        case .connected:
            return .green
        case .connecting, .reconnecting:
            return .orange
        case .offline:
            return .gray
        case .failed:
            return .red
        }
    }
}

private struct MessageBubble: View {
    let message: ChatMessage

    var body: some View {
        HStack {
            if message.role == .user {
                Spacer(minLength: 40)
            }

            Text(message.text.isEmpty ? "..." : message.text)
                .padding(12)
                .background(bubbleColor)
                .foregroundStyle(message.role == .user ? .white : .primary)
                .clipShape(RoundedRectangle(cornerRadius: 14))

            if message.role != .user {
                Spacer(minLength: 40)
            }
        }
    }

    private var bubbleColor: Color {
        switch message.role {
        case .user:
            return .blue
        case .assistant:
            return Color(.systemGray5)
        case .system:
            return .yellow.opacity(0.3)
        }
    }
}
