# Streaming Chat Prototype

Прототип real-time чата для тестового задания:

- **Backend:** NestJS + Socket.IO
- **iOS:** SwiftUI + Socket.IO-Client-Swift

## Структура

```text
streaming-chat-prototype/
├── backend/
├── ios/
├── docs/TECHNICAL.md
└── README.md
```

## Требования

- Node.js 20+
- npm 10+
- Xcode 15+
- XcodeGen (`brew install xcodegen`)

## Запуск backend

```bash
cd backend
npm install
npm run start:dev
```

Сервер: `http://localhost:4010`

Smoke test:

```bash
npm run smoke:ws
```

## Запуск iOS

```bash
cd ios
xcodegen generate
open StreamingChatApp.xcodeproj
```

Запустите target `StreamingChatApp` в симуляторе iPhone.

Для физического устройства замените URL в `ChatViewModel.swift` на IP Mac.

## Сценарий приёмки

1. Отправьте сообщение — ответ приходит чанками (~5 слов/с).
2. Нажмите Stop — стриминг останавливается.
3. Отправьте новое сообщение — работает снова.
4. Во время стриминга включите Airplane Mode на ~5 сек.
5. Выключите Airplane Mode — reconnect + replay + продолжение ответа.
6. История сообщений сохраняется.

## Протокол

Client -> Server:
- `chat:start` `{ prompt }`
- `chat:cancel` `{ streamId? }`
- `chat:resume` `{ streamId, lastReceivedSeq }`

Server -> Client:
- `session_state`
- `chat:started`
- `chat:chunk`
- `chat:complete`
- `chat:cancelled`

## Ограничения

- In-memory session state на backend (теряется при restart).
- Нет auth и persistent history на сервере.
- Для production нужны Redis/DB, TLS, rate limiting.

Подробнее: `docs/TECHNICAL.md`
