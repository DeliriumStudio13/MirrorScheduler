'use client';

// The universal initialization logic is now in a separate file,
// which can be used on both client and server.
export { initializeFirebase, getSdks } from './init';

// The rest of the exports are client-side hooks and providers.
export * from './provider';
export * from './client-provider';
export * from './firestore/use-collection';
export * from './firestore/use-doc';
export * from './non-blocking-updates';
export * from './non-blocking-login';
export * from './errors';
export * from './error-emitter';
