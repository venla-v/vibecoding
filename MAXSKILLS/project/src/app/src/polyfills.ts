import { randomUUID } from 'expo-crypto';

// @workout/core uses crypto.randomUUID(); Hermes may not provide it.
const g = globalThis as { crypto?: { randomUUID?: () => string } };
g.crypto ??= {};
g.crypto.randomUUID ??= randomUUID;
