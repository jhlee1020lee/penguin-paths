const fs = require('fs');
const esbuild = require('esbuild');
const acorn = require('acorn');
const html = fs.readFileSync(0, 'utf8');
const compiled = html.replace(/(<script\b[^>]*>)([\s\S]*?)(<\/script>)/gi, (match, start, script, end) => {
  if (script.trimStart().startsWith('globalThis.HUDDLE_ART=')) return match; // Data and campaign ID tables remain byte-readable.
  const result = esbuild.transformSync(script, { loader: 'js', target: ['chrome74', 'safari15'], charset: 'utf8', legalComments: 'inline' });
  acorn.parse(result.code, { ecmaVersion: 2020, sourceType: 'script' });
  return start + '\n' + result.code + end;
});
process.stdout.write(compiled);
