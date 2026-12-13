import { cp, mkdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';

// Capacitor serves www/. GitHub Pages keeps serving the repo root, so the
// web files stay at the root and this script copies them into the bundle.
await rm('www', { recursive: true, force: true });
await mkdir('www', { recursive: true });
await cp('index.html', 'www/index.html');
await cp('privacy-policy.html', 'www/privacy-policy.html');
await cp('app-extras.js', 'www/app-extras.js');
await cp('geometry-thick.js', 'www/geometry-thick.js');
await cp('ui.css', 'www/ui.css');
await cp('ui.js', 'www/ui.js');
await cp('materials.js', 'www/materials.js');
await cp('materials-ui.js', 'www/materials-ui.js');
await cp('craft.js', 'www/craft.js');
await cp('craft-ui.js', 'www/craft-ui.js');
await cp('joinery.js', 'www/joinery.js');
await cp('joinery-ui.js', 'www/joinery-ui.js');
await cp('shop-export.js', 'www/shop-export.js');
await cp('shop-ui.js', 'www/shop-ui.js');
if (!existsSync('native-bridge.js')) {
  throw new Error('native-bridge.js is missing. Run npm run bundle:native first.');
}
await cp('native-bridge.js', 'www/native-bridge.js');
