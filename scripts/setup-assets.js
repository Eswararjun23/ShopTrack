'use strict';

const fs = require('fs');
const path = require('path');

// Copy bundled jsPDF into public/vendor for offline use & zero CDN dependency
const src = path.join(__dirname, '..', 'node_modules', 'jspdf', 'dist', 'jspdf.umd.min.js');
const destDir = path.join(__dirname, '..', 'public', 'vendor');
const dest = path.join(destDir, 'jspdf.umd.min.js');

if (fs.existsSync(src)) {
  fs.mkdirSync(destDir, { recursive: true });
  fs.copyFileSync(src, dest);
  console.log('Copied jsPDF to', dest);
} else if (!fs.existsSync(dest)) {
  console.error('Missing jsPDF source:', src);
  process.exit(1);
}
