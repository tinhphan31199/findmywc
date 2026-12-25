const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
function readModule(file) {
  const module = { exports: {} };
  const source = ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  const localRequire = (name) => path.resolve(path.dirname(path.join(root, file)), name);
  vm.runInThisContext('(function(require,module,exports){' + source + '\n})')(localRequire, module, module.exports);
  return module.exports;
}
const { ICON_ART } = readModule('src/assets/iconArtSource.ts');
const { colors } = readModule('src/theme.ts');
const output = path.join(root, 'src/assets/map');
fs.mkdirSync(output, { recursive: true });
function render(name, args, input) {
  const result = spawnSync('magick', [...args, path.join(output, name + '@2x.png')], { input });
  if (result.status !== 0) throw new Error(result.stderr.toString());
}
const tileColors = {
  toilet: colors.accentSoft, store: colors.peach, cart: colors.skySoft,
  mall: colors.lilac, dept: colors.blush, gas: colors.sunny, private: colors.mintBg,
};
for (const [name, color] of Object.entries(tileColors)) {
  const icon = ICON_ART[name === 'private' ? 'toilet' : name];
  const input = fs.readFileSync(icon.source);
  render(name, ['-size', '128x128', 'xc:none', '-fill', color, '-stroke', colors.surface,
    '-strokewidth', '6', '-draw', 'roundrectangle 18,18 110,110 34,34',
    '(', '-', '-resize', '48x48', ')', '-gravity', 'center', '-compose', 'Over', '-composite'], input);
}
const roofColors = [colors.open, colors.closed, colors.reported, colors.unknown, colors.seaBlue];
roofColors.forEach((color, index) => render('roof-' + index, [
  '-size', '64x28', 'xc:none', '-fill', color, '-stroke', colors.surface,
  '-strokewidth', '4', '-draw', 'roundrectangle 2,2 62,26 12,12',
]));
[colors.chip, colors.amberBg, colors.primaryDark].forEach((color, index) => render('badge-' + index, [
  '-size', '96x48', 'xc:none', '-fill', color, '-stroke', index === 2 ? colors.primaryDark : colors.surface,
  '-strokewidth', '4', '-draw', 'roundrectangle 2,2 94,46 22,22',
]));
console.log('Generated 15 native map sprites.');
