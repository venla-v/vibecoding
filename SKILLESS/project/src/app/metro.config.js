// Metro config: resolve the shared domain package `@workout/core` (../core) from its TypeScript source.
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const projectRoot = __dirname;
const coreRoot = path.resolve(projectRoot, '../core');
const coreEntry = path.join(coreRoot, 'src/index.ts');

const config = getDefaultConfig(projectRoot);

// Let Metro see (and watch) the core sources outside the app folder.
config.watchFolders = [...(config.watchFolders ?? []), coreRoot];
// Packages always come from the app's node_modules ...
config.resolver.nodeModulesPaths = [path.join(projectRoot, 'node_modules')];
// ... and never from core's own node_modules (dev tooling only), so no second copy can be bundled.
const escape = (p) => p.replace(/[/\\]/g, '[/\\\\]');
const block = new RegExp(`^${escape(path.join(coreRoot, 'node_modules'))}[/\\\\].*$|^${escape(path.join(coreRoot, 'dist'))}[/\\\\].*$`);
const existing = config.resolver.blockList;
config.resolver.blockList = existing
  ? [...(Array.isArray(existing) ? existing : [existing]), block]
  : [block];

// Always compile `@workout/core` from source on every platform (incl. web, where the
// `react-native` export condition is not active), never from a possibly stale dist/.
const upstreamResolve = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName === '@workout/core') {
    return { type: 'sourceFile', filePath: coreEntry };
  }
  return upstreamResolve
    ? upstreamResolve(context, moduleName, platform)
    : context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
