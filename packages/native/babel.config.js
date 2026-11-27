// For Jest. An app that uses the package compiles it with its own Babel config, which needs the worklets plugin too.
module.exports = {
  presets: ['@react-native/babel-preset'],
  plugins: ['react-native-worklets/plugin'],
};
