// Fix cli-server-api: exports.indexPageMiddleware was evaluated before require (TDZ bug)
const fs = require('fs');
const path = require('path');

const file = path.join(
  __dirname,
  '../node_modules/@react-native-community/cli-server-api/build/index.js',
);

if (!fs.existsSync(file)) {
  process.exit(0);
}

let content = fs.readFileSync(file, 'utf8');
const broken =
  'exports.createDevServerMiddleware = createDevServerMiddleware;\nexports.indexPageMiddleware = _indexPageMiddleware.default;\nfunction _compression';

if (!content.includes(broken)) {
  process.exit(0);
}

content = content.replace(
  broken,
  'exports.createDevServerMiddleware = createDevServerMiddleware;\nfunction _compression',
);

const anchor =
  'function _interopRequireDefault(obj) { return obj && obj.__esModule ? obj : { default: obj }; }\nfunction createDevServerMiddleware';

if (!content.includes('exports.indexPageMiddleware = _indexPageMiddleware.default;')) {
  content = content.replace(
    anchor,
    'function _interopRequireDefault(obj) { return obj && obj.__esModule ? obj : { default: obj }; }\nexports.indexPageMiddleware = _indexPageMiddleware.default;\nfunction createDevServerMiddleware',
  );
}

fs.writeFileSync(file, content);
console.log('[postinstall] Patched @react-native-community/cli-server-api/build/index.js');

// Also create shim: openStackFrameMiddleware.js -> openStackFrameInEditorMiddleware.js
// @react-native-community/cli-server-api@20.x renamed the file but index.js still requires old name.
// Without this, react-native.config.js loading fails, killing autolinking.
const shimPath = path.join(
  __dirname,
  '../node_modules/@react-native-community/cli-server-api/build/openStackFrameMiddleware.js',
);
if (!fs.existsSync(shimPath)) {
  fs.writeFileSync(
    shimPath,
    `"use strict";
var _openStackFrameInEditorMiddleware = require("./openStackFrameInEditorMiddleware");
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = _openStackFrameInEditorMiddleware.default;
`,
  );
  console.log('[postinstall] Created openStackFrameMiddleware.js shim');
}
