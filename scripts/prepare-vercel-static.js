const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'dist_public');

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

const rootFiles = ['index.html', 'style.css', 'app.js', 'logo.png', 'owner.jpg'];
for (const file of rootFiles) {
  const src = path.join(ROOT, file);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, path.join(OUT, file));
  }
}

const copyDir = (srcDir, destDir, skipNames = new Set()) => {
  if (!fs.existsSync(srcDir)) return;
  fs.mkdirSync(destDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    if (skipNames.has(entry.name)) continue;
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (entry.isDirectory()) copyDir(srcPath, destPath, skipNames);
    else fs.copyFileSync(srcPath, destPath);
  }
};

// Copy public CSS/JS assets (not HTML portals, which api/index.js serves with security headers) and Galary/*
copyDir(path.join(ROOT, 'public'), OUT, new Set(['desk.html', 'approve.html']));
copyDir(path.join(ROOT, 'Galary'), path.join(OUT, 'Galary'));

console.log('Prepared dist_public for Vercel CDN.');
