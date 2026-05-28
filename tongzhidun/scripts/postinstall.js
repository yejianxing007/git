// Restore patched node_modules files after npm install
const fs = require('fs');
const path = require('path');

const patches = [
  {
    src: 'patches/react-native-maps/android/build.gradle',
    dest: 'node_modules/react-native-maps/android/build.gradle',
  },
  {
    src: 'patches/react-native-maps/android/src/main/java/com/rnmaps/maps/MapsPackage.java',
    dest: 'node_modules/react-native-maps/android/src/main/java/com/rnmaps/maps/MapsPackage.java',
  },
  {
    src: 'patches/react-native-svg/android/src/main/java/com/horcrux/svg/VirtualView.java',
    dest: 'node_modules/react-native-svg/android/src/main/java/com/horcrux/svg/VirtualView.java',
  },
  {
    src: 'patches/react-native-amap3d/lib/android/build.gradle',
    dest: 'node_modules/react-native-amap3d/lib/android/build.gradle',
  },
  {
    src: 'patches/cli-server-api/build/statusPageMiddleware.js',
    dest: 'node_modules/@react-native-community/cli-server-api/build/statusPageMiddleware.js',
  },
];


const root = path.resolve(__dirname, '..');
let restored = 0;

for (const { src, dest } of patches) {
  const srcPath = path.join(root, src);
  const destPath = path.join(root, dest);
  if (fs.existsSync(srcPath) && fs.existsSync(path.dirname(destPath))) {
    fs.copyFileSync(srcPath, destPath);
    restored++;
  }
}

console.log(`[postinstall] Restored ${restored}/${patches.length} patched files`);

require('./fix-cli-server-api.js');
