// Metro по умолчанию от Expo + .html как ассет: бандл нот для WebView (assets/notation/index.html).
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
config.resolver.assetExts.push('html');

module.exports = config;
