// Run with: node scripts/test-size-order.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const cache = new Map();
function load(file) {
  const full = path.resolve(__dirname, '..', file);
  if (cache.has(full)) return cache.get(full).exports;
  const module = { exports: {} };
  cache.set(full, module);
  const js = ts.transpileModule(fs.readFileSync(full, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  new Function('require', 'module', 'exports', js)((id) => id.startsWith('@/') ? load(`src/${id.slice(2)}.ts`) : require(id), module, module.exports);
  return module.exports;
}
const { sortSizes, uniqueValues } = load('src/lib/variants.ts');
assert.deepEqual(sortSizes(['32', '34', '36', '38', '40', '42', '44', '46', '48', '50', '52', '30', '28']), ['28', '30', '32', '34', '36', '38', '40', '42', '44', '46', '48', '50', '52']);
assert.deepEqual(sortSizes(['34B', '32A', '34A', '32B', '32']), ['32', '32A', '32B', '34A', '34B']);
assert.deepEqual(sortSizes(['XL', 'S', '3XL', 'M', 'XXL', 'XS', 'L']), ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL']);
assert.deepEqual(sortSizes(['Large', 'Small', 'Medium']), ['Small', 'Medium', 'Large']);
assert.deepEqual(sortSizes(['Free Size', '30', 'M']), ['30', 'M', 'Free Size']);
assert.deepEqual(sortSizes(['L / 26', 'M / 30', 'L / 24', 'M / 24']), ['M / 24', 'M / 30', 'L / 24', 'L / 26']);
assert.deepEqual(uniqueValues([{ size: '52', color: 'Skin', stock: 1 }, { size: '28', color: 'Black', stock: 1 }, { size: '52', color: 'Black', stock: 1 }], 'color'), ['Skin', 'Black']);
assert.deepEqual(uniqueValues([{ size: '52', color: 'Skin', stock: 1 }, { size: '28', color: 'Black', stock: 1 }], 'size'), ['28', '52']);
console.log('Size order checks passed.');
