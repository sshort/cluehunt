const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const config = getDefaultConfig(__dirname);
const shared = path.resolve(__dirname, '../src/shared');

// The hunt's rules are the website's own (../src/shared): one copy for the site, the server and this app.
config.watchFolders = [...(config.watchFolders ?? []), shared, path.resolve(__dirname, '../src/assets/models')];
// Anything they import comes from this app's packages, never the website's.
config.resolver.nodeModulesPaths = [path.resolve(__dirname, 'node_modules')];

// The recognition model is the website's own file too, and goes inside the app.
config.resolver.assetExts = [...config.resolver.assetExts, 'tflite'];

module.exports = config;
