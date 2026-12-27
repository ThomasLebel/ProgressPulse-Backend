import fs from 'fs';
import path from 'path';

const ADMIN_DIR = path.join(__dirname, '../public/admin');
const scripts = fs.readdirSync(ADMIN_DIR).filter((name) => name.endsWith('.js'));

// @vercel/node convertit ces fichiers en CommonJS : « require is not defined » dans le navigateur.
it.each(scripts)('%s ne contient ni import ni export', (name) => {
  const code = fs.readFileSync(path.join(ADMIN_DIR, name), 'utf8');
  expect(code).not.toMatch(/^\s*(import|export)\b|\bimport\s*\(/m);
});

it('la page charge tous les scripts', () => {
  const html = fs.readFileSync(path.join(ADMIN_DIR, 'index.html'), 'utf8');
  expect(html).not.toContain('type="module"');
  scripts.forEach((name) => expect(html).toContain(`src="/admin/${name}"`));
});
