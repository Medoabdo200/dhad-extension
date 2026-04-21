const esbuild = require('esbuild');
const fs = require('fs');
const path = require('path');

const distDir = path.join(__dirname, 'dist');
if (!fs.existsSync(distDir)) {
  fs.mkdirSync(distDir);
}

// Copy manifest and options page
fs.copyFileSync(
  path.join(__dirname, 'src', 'manifest.json'),
  path.join(distDir, 'manifest.json')
);
fs.copyFileSync(
  path.join(__dirname, 'src', 'options.html'),
  path.join(distDir, 'options.html')
);

// If user put icon.png in the project root or src, copy it.
// Let's create dummy icons for now if they don't exist.
const iconSizes = [16, 48, 128];
iconSizes.forEach(size => {
  const iconPath = path.join(distDir, `icon${size}.png`);
  // For now just assume they will be there or Chrome won't load if strict.
  // We'll instruct the user to drop the icon image into dist later, or we can just leave it out of manifest for testing.
});

require('dotenv').config();

esbuild.build({
  entryPoints: ['src/background.ts', 'src/content.ts', 'src/options.ts'],
  outdir: 'dist',
  bundle: true,
  minify: false, // keep false for debugging
  format: 'esm'
}).then(() => {
  console.log('✅ Build completed successfully into /dist folder.');
}).catch((err) => {
  console.error('❌ Build failed:', err);
  process.exit(1);
});
