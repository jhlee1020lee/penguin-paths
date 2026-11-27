const fs = require('fs');
const path = require('path');
const childProcess = require('child_process');
const store = process.argv.includes('--store');
const materials = process.argv.includes('--materials');
const target = process.argv.slice(2).find(arg => !arg.startsWith('--'));
if (!target) throw new Error('Provide an output HTML filename.');
require('./check-campaign.cjs').checkFile();
let template = fs.readFileSync(path.join(__dirname, 'game.template.html'), 'utf8');
if (materials) {
  const study = fs.readFileSync(path.join(__dirname, 'materials.html'), 'utf8');
  const body = study.indexOf('<body');
  template = template.slice(0, template.indexOf('</head>')).replace('<title>Penguin Paths</title>', '<title>Directional surfaces | Penguin Paths</title>') +
    study.slice(0, body) + '</head>' + study.slice(body);
}
const studyStyles = store ? '' : '<style>' + fs.readFileSync(path.join(__dirname, 'materials.css'), 'utf8') + '</style>';
const shell = template.replace('<!-- material-styles -->', () => studyStyles)
  .replace(/__FIELD_ART_([a-z-]+)__/g, (_, name) => {
    const bytes = fs.readFileSync(path.join(__dirname, 'art', name + '.webp'));
    return 'data:image/webp;base64,' + bytes.toString('base64');
  });
let html = shell.replace(/<!-- script:([a-z-]+) -->/g, (mark, name) => {
  let script = fs.readFileSync(path.join(__dirname, 'js', name + '.js'), 'utf8');
  if (store && (name === 'test-ads' || name === 'material-study')) return '';
  if (store && name === 'native-store') {
    const marker = 'globalThis.PenguinStore =';
    if (!script.includes(marker)) throw new Error('Native store entry is missing.');
    script = script.replace(marker, 'globalThis.PENGUIN_DISTRIBUTION = "store";\n  ' + marker);
  }
  return '<script>' + script + '</script>';
});
const result = childProcess.execFileSync(process.execPath, [path.join(__dirname, 'compile.cjs')], {
  input: html, maxBuffer: 16 * 1024 * 1024
});
fs.writeFileSync(target, result);
