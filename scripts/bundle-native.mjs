import { build } from 'esbuild';

// Bundles the Capacitor plugin proxies into one classic script.
// Loaded only inside the Android WebView (see app-extras.js). The web page
// does not need it, and GitHub Pages keeps working without a build step.
await build({
  entryPoints: ['src/native-bridge.js'],
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: ['chrome110'],
  outfile: 'native-bridge.js',
  legalComments: 'none',
  minify: true,
  define: {
    'process.env.NODE_ENV': '"production"',
  },
});
