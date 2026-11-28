const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const ts = require('typescript');
const metadata = require('../src/ai/model.ts');

const storageCode = ts.transpileModule(readFileSync(require.resolve('../src/ai/modelStorage.native.ts'), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText;

function loadStorage({ diskSpace = 2_000_000_000, files = new Map() } = {}) {
    const transfers = [];
    const folder = 'file:///documents/realinova';
    const target = `${folder}/${metadata.localModel.filename}`;

    class Directory {
        constructor(parent, name) { this.uri = `${parent.uri}/${name}`; }
        create() {}
    }

    class File {
        constructor(parent, name) { this.uri = name ? `${parent.uri}/${name}` : parent; }
        get exists() { return files.has(this.uri); }
        get size() { return files.get(this.uri)?.size ?? 0; }
        delete() { files.delete(this.uri); }
        write(value) { files.set(this.uri, { value }); }
        async text() { return files.get(this.uri).value; }
        async digest(algorithm) {
            assert.equal(algorithm, 'SHA-256');
            return files.get(this.uri).digest;
        }
        move(destination) {
            files.set(destination.uri, files.get(this.uri));
            this.delete();
            this.uri = destination.uri;
        }
        static createDownloadTask(url, file, options) { return new Task(url, file, options); }
    }

    class Task {
        constructor(url, file, options) { Object.assign(this, { url, file, options }); }
        downloadAsync() {
            return new Promise((resolve, reject) => {
                this.resolve = resolve;
                this.reject = reject;
                transfers.push(this);
            });
        }
        async pauseAsync() { this.resolve(null); }
        cancel() { this.reject(new Error('cancelled')); }
        release() {}
        savable() { return { url: this.url, fileUri: this.file.uri, isDirectory: false, resumeData: 'checkpoint' }; }
        resumeAsync() { this.resumed = true; return this.downloadAsync(); }
        finish(digest) {
            files.set(this.file.uri, { digest, size: metadata.localModel.bytes });
            this.resolve(this.file);
        }
        static fromSavable(state, options) { return new Task(state.url, new File(state.fileUri), options); }
    }

    const local = { exports: {} };
    const dependencies = {
        './model': metadata,
        'expo-device': { totalMemory: 4_000_000_000, supportedCpuArchitectures: ['arm64-v8a'] },
        'expo-file-system': { Directory, DownloadTask: Task, File, Paths: { document: { uri: 'file:///documents' }, availableDiskSpace: diskSpace } },
        'react-native': { Platform: { OS: 'android' }, TurboModuleRegistry: { get: name => name === 'RNLlama' ? {} : null } },
    };
    new Function('require', 'module', 'exports', storageCode)(name => dependencies[name], local, local.exports);
    return { storage: local.exports.modelStorage, transfers, files, target };
}

const tick = () => new Promise(resolve => setImmediate(resolve));

test('um único download é instalado após verificar SHA-256 e reconhecido na próxima inicialização', async () => {
    const { storage, transfers, files, target } = loadStorage();
    await storage.refresh();
    const download = storage.download();
    assert.equal(storage.download(), download);
    await tick();
    assert.equal(transfers.length, 1);
    assert.equal(files.has(target), false);
    transfers[0].options.onProgress({ bytesWritten: metadata.localModel.bytes / 2 });
    assert.equal(storage.getSnapshot().progress, 50);
    transfers[0].finish(metadata.localModel.sha256);
    await download;
    assert.equal(await storage.modelUri(), target);

    const reopened = loadStorage({ files }).storage;
    await reopened.refresh();
    assert.equal(reopened.getSnapshot().status, 'ready');
    await reopened.remove();
    assert.equal(reopened.getSnapshot().status, 'missing');
    assert.equal(files.has(target), false);
});

test('retoma um checkpoint salvo e descarta uma cópia corrompida', async () => {
    const first = loadStorage();
    await first.storage.refresh();
    const download = first.storage.download();
    await tick();
    await first.storage.pause();
    await download;
    const next = loadStorage({ files: first.files });
    await next.storage.refresh();
    assert.equal(next.storage.getSnapshot().status, 'paused');
    const resume = next.storage.download();
    await tick();
    assert.equal(next.transfers[0].resumed, true);
    next.transfers[0].finish('corrupt');
    await resume;
    assert.equal(next.storage.getSnapshot().status, 'error');
    assert.equal(next.files.has(next.target), false);
});

test('recusa falta de espaço e permite cancelar sem instalar o arquivo incompleto', async () => {
    const low = loadStorage({ diskSpace: 1 });
    await low.storage.refresh();
    await low.storage.download();
    assert.match(low.storage.getSnapshot().error, /Espaço insuficiente/);
    assert.equal(low.transfers.length, 0);

    const enough = loadStorage();
    await enough.storage.refresh();
    const download = enough.storage.download();
    await tick();
    await enough.storage.cancel();
    await download;
    assert.equal(enough.storage.getSnapshot().status, 'missing');
    assert.equal(enough.files.has(enough.target), false);
});
