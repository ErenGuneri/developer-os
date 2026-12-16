import { posix as path } from 'node:path';

export const mobileBundleEntry = 'js/mobile/main.js';

export async function bundleMobile(files, expectedVersion) {
    const { build, version } = await import('esbuild');
    if (version !== expectedVersion) throw Error(`Expected esbuild ${expectedVersion}; run npm ci.`);

    const result = await build({
        entryPoints: [mobileBundleEntry],
        bundle: true,
        format: 'esm',
        minify: true,
        write: false,
        plugins: [{
            name: 'reviewed-release-files',
            setup(builder) {
                builder.onResolve({ filter: /.*/ }, args => {
                    const entry = args.kind === 'entry-point';
                    const file = entry ? mobileBundleEntry : path.join(path.dirname(args.importer), args.path);
                    if ((!entry && !args.path.startsWith('.')) || !files.has(file)) {
                        throw Error(`Invalid mobile bundle dependency: ${args.path} from ${args.importer}`);
                    }

                    // Preserve lazy imports and the URL base of modules outside js/mobile.
                    const source = files.get(file).toString('utf8');
                    const base = path.dirname(mobileBundleEntry);
                    if (args.kind === 'dynamic-import' ||
                        (path.dirname(file) !== base && source.includes('import.meta.url'))) {
                        const relative = path.relative(base, file);
                        return { path: relative.startsWith('.') ? relative : './' + relative, external: true };
                    }
                    return { path: file, namespace: 'release' };
                });
                builder.onLoad({ filter: /.*/, namespace: 'release' }, args => ({
                    contents: files.get(args.path),
                    loader: 'js'
                }));
            }
        }]
    });
    return Buffer.from(result.outputFiles[0].contents);
}
