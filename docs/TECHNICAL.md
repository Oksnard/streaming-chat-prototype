# Technical Notes

## Streaming

- Сервер хранит заранее подготовленный текст (~500 слов).
- При `chat:start` создаётся `streamId`, timer с интервалом 200ms (5 слов/с).
- Каждый chunk имеет `seq` и текст одного слова.
- iOS накапливает assistant message по мере прихода chunk-событий.

## Cancel

- Клиент отправляет `chat:cancel`.
- Сервер останавливает timer и помечает stream как `cancelled`.
- UI снимает `isStreaming`, разрешая новый prompt.

## Reconnect + Resume

- iOS использует стабильный `clientId` (UUID в UserDefaults).
- Backend хранит session state in-memory по `clientId`.
- После reconnect сервер отправляет `session_state`.
- Клиент вызывает `chat:resume` с `lastReceivedSeq`.
- Сервер реплеит пропущенные chunks и продолжает live streaming.

## Компромиссы

- In-memory backend state (не переживает restart).
- Нет durable storage и auth.
- Нет dedup по seq на клиенте (в текущем сценарии replay идёт только после gap).

## Что улучшить

1. Redis-backed session store.
2. Idempotent chunk delivery.
3. Integration tests reconnect/resume/cancel.
4. CI (backend tests + iOS build).
5. Settings screen для server URL.
