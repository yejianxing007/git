const path = require('path');

const monorepoRoot = path.resolve(__dirname, '../..');

module.exports = {
  reactNativePath: path.join(monorepoRoot, 'node_modules/react-native'),
  project: {
    ios: {
      sourceDir: path.join(__dirname, 'ios'),
    },
    android: {
      sourceDir: './android',
      manifestPath: './android/app/src/main/AndroidManifest.xml',
      packageName: 'com.tongzhidun.parent',
      appName: 'TongZhiDunParent',
    },
  },
};
