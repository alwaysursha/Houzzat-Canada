const fs = require('fs');
const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config');
const path = require('path');

const projectRoot = __dirname;
const monorepoRoot = path.resolve(__dirname, '../..');
const appNodeModules = path.resolve(projectRoot, 'node_modules');
const rootNodeModules = path.resolve(monorepoRoot, 'node_modules');

const watchFolders = [monorepoRoot, projectRoot];
for (const folder of [appNodeModules, rootNodeModules]) {
  try {
    const real = fs.realpathSync(folder);
    const realRoot = fs.realpathSync(monorepoRoot);
    if (real !== realRoot && !real.startsWith(realRoot + path.sep)) {
      watchFolders.push(real);
    }
  } catch {
    // node_modules is absent until install.
  }
}

const defaultConfig = getDefaultConfig(__dirname);

const config = {
  projectRoot,
  watchFolders,
  resolver: {
    useWatchman: false,
    sourceExts: [...defaultConfig.resolver.sourceExts, 'cjs', 'mjs'],
    nodeModulesPaths: [appNodeModules, rootNodeModules],
  },
  server: {
    enhanceMiddleware: (middleware) => middleware,
  },
};

module.exports = mergeConfig(defaultConfig, config);









