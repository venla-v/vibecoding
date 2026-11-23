// Metro config. Expo's default config auto-detects the npm workspaces monorepo
// (watchFolders = workspace root, nodeModulesPaths incl. root node_modules), so the
// `@gym/core` workspace package (TS source) resolves without extra settings.
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// expo-sqlite on web runs SQLite as WebAssembly: Metro must bundle .wasm files.
if (!config.resolver.assetExts.includes('wasm')) {
  config.resolver.assetExts.push('wasm');
}

// expo-sqlite web needs SharedArrayBuffer -> cross-origin isolation headers in dev.
// (Production web hosting must send the same two headers.)
const enhanceMiddleware = config.server.enhanceMiddleware;
config.server.enhanceMiddleware = (middleware, metroServer) => {
  const enhanced = enhanceMiddleware ? enhanceMiddleware(middleware, metroServer) : middleware;
  return (req, res, next) => {
    res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    return enhanced(req, res, next);
  };
};

module.exports = config;
