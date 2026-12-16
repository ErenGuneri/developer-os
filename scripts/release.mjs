import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bundleMobile, mobileBundleEntry } from './bundle-mobile.mjs';

const scriptRoot = fileURLToPath(new URL('../', import.meta.url));
const git = (root, args, extra = {}) => execFileSync('git', args, { cwd: root, maxBuffer: 32 * 1024 * 1024, ...extra });
const textGit = (root, args) => git(root, args).toString('utf8').trim();
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const required = ['index.html', 'CNAME', '.nojekyll', 'THIRD_PARTY_ASSETS.md', 'vendor/three/r187/LICENSE', 'assets/models/space-odyssey/README.md'];
const hashes = {
    'assets/models/space-odyssey/Lumiraptor.glb': '170449f02348d93f73862b6845269e74a763e1dcdbe379566c1698537cae9cf3',
    'assets/models/space-odyssey/Skywhale.glb': '6309175f6ed82240dc07df22b2412b87775d4dcf8a9a72ab1e9a838d9e7b9793'
};
export function productionMain(source) {
    const preview = /const localPreview =[\s\S]*?cloudPreview\?\.prepare\(\);/g;
    if ([...source.matchAll(preview)].length !== 1) throw Error('Preview transform changed; review it before release.');
    return source.replace(preview, '// Production release: development preview entry points are excluded.\nconst uiPreview = null, particlePreview = null, cloudPreview = null;');
}
export function validateFiles(files) {
    for (const file of required) if (!files.has(file)) throw Error(`Missing required release file: ${file}`);
    if (files.get('CNAME').toString().trim() !== 'erenguneri.com') throw Error('Unexpected custom domain.');
    for (const [file, hash] of Object.entries(hashes)) if (!files.has(file) || sha256(files.get(file)) !== hash) throw Error(`Model hash changed: ${file}`);
    for (const [file, bytes] of files) {
        const preview = file === 'mobile-playground.html' || file === 'css/mobile-playground.css';
        if (file.startsWith('/') || file.includes('..') || file.includes('\\') || /(^|\/)(tests|scripts|\.git|\.github)(\/|$)|PROJECT_CONTEXT|AGENTS|\.browser/i.test(file) ||
            (!preview && /playground/i.test(file))) throw Error(`Development/unsafe release path: ${file}`);
        if (file === 'mobile-playground.html' && !bytes.toString().includes('<meta name="robots" content="noindex">')) throw Error('Mobile preview requires noindex.');
        if (!/\.(js|css|html)$/.test(file)) continue;
        const source = bytes.toString('utf8');
        if (/file:\/\/(?:[A-Za-z]:|\/[A-Za-z])|[A-Za-z]:[\\/](?:Users|developer-os)[\\/]/.test(source)) throw Error(`Local filesystem dependency: ${file}`);
        const imports = file.endsWith('.js')
            ? [...source.matchAll(/^\s*(?:import|export)\s+(?:[\w$*,{}\s]+?\s+from\s*)?["']([^"']+)["']/gm)].map(m => m[1])
            : [];
        if (!file.endsWith('.css')) imports.push(...[...source.matchAll(/\bimport\s*\(\s*["']([^"']+)["']/g)].map(m => m[1]));
        for (const ref of imports) if (!ref.startsWith('.')) throw Error(`Nonlocal module import in ${file}`);
        const refs = [...imports, ...[...source.matchAll(/new URL\(\s*["']([^"']+)["']\s*,\s*import\.meta\.url/g)].map(m => m[1])];
        if (file.endsWith('.html')) refs.push(...[...source.matchAll(/(?:src|href)=["']([^"']+)["']/g)].map(m => m[1]));
        if (file.endsWith('.css')) refs.push(...[...source.matchAll(/url\(["']?([^)'" ]+)/g)].map(m => m[1]));
        for (const ref of refs.filter(r => r.startsWith('.'))) {
            const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(file), ref));
            if (!files.has(resolved)) throw Error(`Missing or case-mismatched reference: ${file} -> ${ref}`);
        }
    }
    if (/windowPreview|pointCloudWindow|options\.get\("(?:ui|particles|cloud)"\)/.test(files.get('js/main.js').toString())) throw Error('Preview routes remain in production.');
}
export async function releaseFiles(root, source) {
    if (!/^[a-f0-9]{40}$/.test(source)) throw Error('Supply a reviewed full 40-character source commit SHA.');
    if (textGit(root, ['rev-parse', `${source}^{commit}`]) !== source) throw Error('Invalid source commit.');
    const read = file => git(root, ['show', `${source}:${file}`]);
    const allowlist = JSON.parse(read('scripts/production-files.json'));
    if (!Array.isArray(allowlist) || new Set(allowlist).size !== allowlist.length) throw Error('Invalid allowlist.');
    const tree = textGit(root, ['ls-tree', '-r', '--name-only', source]).split('\n');
    const files = new Map();
    for (const file of allowlist) {
        if (!tree.includes(file)) throw Error(`Not tracked with exact case at source: ${file}`);
        if (textGit(root, ['ls-tree', source, '--', file]).startsWith('120000')) throw Error('Symlinks are not allowed in the release.');
        const bytes = read(file);
        files.set(file, file === 'js/main.js' ? Buffer.from(productionMain(bytes.toString('utf8'))) : bytes);
    }
    validateFiles(files);
    let transform = 'disable-loopback-preview-entry-points-v1';
    if (tree.includes('scripts/bundle-mobile.mjs')) {
        const { devDependencies } = JSON.parse(read('package.json'));
        files.set(mobileBundleEntry, await bundleMobile(files, devDependencies.esbuild));
        validateFiles(files);
        transform += '+bundle-mobile-engine-v1';
    }
    const manifest = { schema: 1, sourceCommit: source, sourceTree: textGit(root, ['rev-parse', `${source}^{tree}`]),
        transform,
        files: [...files].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([file, data]) => ({ path: file, bytes: data.length, sha256: sha256(data) })) };
    files.set('RELEASE.json', Buffer.from(JSON.stringify(manifest, null, 2) + '\n'));
    return files;
}
export async function buildRelease(root, source, output) {
    const target = path.resolve(output), repo = path.resolve(root);
    if (target === repo || target.startsWith(repo + path.sep)) throw Error('Use a new output directory outside the repository.');
    const files = await releaseFiles(root, source);
    await fs.mkdir(target); // Refuse an existing directory; never delete or overwrite it.
    for (const [file, data] of files) { const out = path.join(target, file); await fs.mkdir(path.dirname(out), { recursive: true }); await fs.writeFile(out, data, { flag: 'wx' }); }
    return { source, files: files.size, output: target };
}
async function walk(root, prefix = '') {
    const files = [];
    for (const entry of await fs.readdir(path.join(root, prefix), { withFileTypes: true })) {
        const file = prefix ? `${prefix}/${entry.name}` : entry.name;
        if (entry.isSymbolicLink()) throw Error('Release contains a symlink.');
        if (entry.isDirectory()) files.push(...await walk(root, file)); else files.push(file);
    }
    return files.sort();
}
export async function prepareBranch(root, directory) {
    if (textGit(root, ['symbolic-ref', 'HEAD']) !== 'refs/heads/main') throw Error('Keep main checked out when preparing gh-pages.');
    const manifest = JSON.parse(await fs.readFile(path.join(directory, 'RELEASE.json'), 'utf8'));
    const files = await releaseFiles(root, manifest.sourceCommit), actual = await walk(directory);
    if (JSON.stringify(actual) !== JSON.stringify([...files.keys()].sort())) throw Error('Release directory has missing/extra files.');
    for (const [file, data] of files) if (!(await fs.readFile(path.join(directory, file))).equals(data)) throw Error(`Release bytes changed: ${file}`);
    let parent = null;
    try { parent = textGit(root, ['rev-parse', '--verify', '--quiet', 'refs/heads/gh-pages']); } catch { /* first release */ }
    const oldLocal = parent;
    let remote = null;
    try { remote = textGit(root, ['rev-parse', '--verify', '--quiet', 'refs/remotes/origin/gh-pages']); } catch { /* first remote release */ }
    if (remote && !parent) parent = remote;
    if (remote && parent) git(root, ['merge-base', '--is-ancestor', remote, parent]); // Reject a stale/diverged publishing branch.
    const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'developer-os-release-index-'));
    if (!temp.startsWith(path.resolve(os.tmpdir()) + path.sep) || !path.basename(temp).startsWith('developer-os-release-index-')) throw Error('Unexpected temporary index path.');
    const indexFile = path.join(temp, 'index');
    try {
        const env = { ...process.env, GIT_INDEX_FILE: indexFile };
        git(root, ['read-tree', '--empty'], { env });
        for (const [file, bytes] of files) {
            const oid = git(root, ['hash-object', '-w', '--stdin'], { input: bytes }).toString().trim();
            git(root, ['update-index', '--add', '--cacheinfo', '100644', oid, file], { env });
        }
        const tree = git(root, ['write-tree'], { env }).toString().trim();
        const message = `release: publish reviewed production source ${manifest.sourceCommit}\n\nSource-Commit: ${manifest.sourceCommit}\n`;
        const commit = git(root, ['commit-tree', tree, ...(parent ? ['-p', parent] : [])], { input: message }).toString().trim();
        git(root, ['update-ref', 'refs/heads/gh-pages', commit, oldLocal ?? '0'.repeat(40)]);
        return { commit, source: manifest.sourceCommit, files: files.size, parent };
    } finally { await fs.rm(temp, { recursive: true, force: true }); }
}
if (typeof process !== 'undefined' && process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const [command, ...args] = process.argv.slice(2);
    try {
        if (command === 'build' && args.length === 2) console.log(JSON.stringify(await buildRelease(scriptRoot, args[0], args[1]), null, 2));
        else if (command === 'prepare' && args.length === 1) console.log(JSON.stringify(await prepareBranch(scriptRoot, args[0]), null, 2));
        else throw Error('Usage: node scripts/release.mjs build <reviewed-full-source-SHA> <new-external-directory> | prepare <reviewed-release-directory>');
    } catch (error) { console.error(error.message); process.exitCode = 1; }
}
