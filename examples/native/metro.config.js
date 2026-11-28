// In the monorepo, @fluxus-ui/native has its own copies of React, Reanimated and the rest for its tests.
// An app must run one of each: these always resolve from here.
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
const ONE_OF_EACH = ['react', 'react-native', 'react-native-reanimated', 'react-native-worklets', 'react-native-svg', 'react-native-safe-area-context', 'expo-blur', 'expo-audio', 'expo-haptics'];
const here = path.join(__dirname, 'index.ts');

config.resolver.resolveRequest = (context, name, platform) => {
  const single = ONE_OF_EACH.some((pkg) => name === pkg || name.startsWith(`${pkg}/`));
  return context.resolveRequest(single ? { ...context, originModulePath: here } : context, name, platform);
};

module.exports = config;
