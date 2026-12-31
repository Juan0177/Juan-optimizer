import { webcrypto } from 'node:crypto'

// (Node 18, all that the computers of some chats have, keeps it to modules)
globalThis.crypto ??= webcrypto as Crypto
