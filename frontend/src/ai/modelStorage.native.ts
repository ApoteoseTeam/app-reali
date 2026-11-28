import { Directory, DownloadTask, File, Paths, type DownloadPauseState, type DownloadProgress } from 'expo-file-system';
import { supportedCpuArchitectures, totalMemory } from 'expo-device';
import { Platform, TurboModuleRegistry } from 'react-native';

import { localModel, unsupportedModel, type ModelState } from './model';

const memoryError = totalMemory !== null && totalMemory < 3_000_000_000
    ? 'O Llama local precisa de um dispositivo com pelo menos 3 GB de RAM.' : undefined;
const has64bit = !supportedCpuArchitectures?.length || supportedCpuArchitectures.some(architecture => /64/.test(architecture));

function hasNativeLlama() {
    if (memoryError || !has64bit || (Platform.OS !== 'android' && Platform.OS !== 'ios')) return false;
    try { return Boolean(TurboModuleRegistry.get('RNLlama')); }
    catch { return false; }
}

const supported = hasNativeLlama();
const folder = new Directory(Paths.document, 'realinova');
const installed = new File(folder, localModel.filename);
const partial = new File(folder, `${localModel.filename}.partial`);
const checkpoint = new File(folder, 'download.json');
const listeners = new Set<() => void>();
let snapshot: ModelState = { status: supported ? 'checking' : 'unsupported', progress: 0, error: supported ? undefined : memoryError ?? unsupportedModel };
let operation: Promise<void> | undefined;
let transfer: DownloadTask | undefined;
let cancelled = false;

function publish(status: ModelState['status'], progress = 0, error?: string) {
    if (snapshot.status === status && snapshot.progress === progress && snapshot.error === error) return;
    snapshot = { status, progress, error };
    listeners.forEach(listener => listener());
}

function deleteFile(file: File) {
    if (file.exists) file.delete();
}

async function savedState(): Promise<DownloadPauseState | undefined> {
    if (!checkpoint.exists) return;
    try {
        const state = JSON.parse(await checkpoint.text());
        if (state.url === localModel.url && state.fileUri === partial.uri && state.isDirectory === false && typeof state.resumeData === 'string') {
            return { url: state.url, fileUri: state.fileUri, isDirectory: false, resumeData: state.resumeData };
        }
    } catch {
        // An unfinished checkpoint is disposable. The GGUF is published separately.
    }
    deleteFile(checkpoint);
}

async function verify(file: File) {
    return file.size === localModel.bytes && (await file.digest('SHA-256')).toLowerCase() === localModel.sha256;
}

function run(task: () => Promise<void>) {
    if (!supported) return Promise.resolve();
    if (operation) return operation;
    operation = Promise.resolve().then(task).catch(() => {
        publish('error', 0, 'Não foi possível acessar o armazenamento do modelo. Tente novamente.');
    }).finally(() => { operation = undefined; });
    return operation;
}

function refresh() {
    return run(async () => {
        if (snapshot.status !== 'checking') return;
        if (installed.exists) {
            publish('verifying', 100);
            if (await verify(installed)) {
                publish('ready', 100);
                return;
            }
            deleteFile(installed);
            publish('error', 0, 'O arquivo do modelo está corrompido. Baixe uma nova cópia.');
            return;
        }
        publish(await savedState() ? 'paused' : 'missing', percent(partial.size ?? 0));
    });
}

function percent(bytes: number) {
    return Math.min(100, Math.floor(100 * bytes / localModel.bytes));
}

function onProgress({ bytesWritten }: DownloadProgress) {
    if (!cancelled && snapshot.status === 'downloading') publish('downloading', percent(bytesWritten));
}

function download() {
    return run(async () => {
        if (!['missing', 'paused', 'error'].includes(snapshot.status)) return;
        const saved = await savedState();
        const previousBytes = saved ? partial.size ?? 0 : 0;
        if (Paths.availableDiskSpace < localModel.bytes - previousBytes + 128 * 1024 * 1024) {
            publish('error', percent(previousBytes), 'Espaço insuficiente. Libere espaço no dispositivo para baixar o modelo.');
            return;
        }
        folder.create({ intermediates: true, idempotent: true });
        if (!saved) deleteFile(partial);
        cancelled = false;
        publish('downloading', percent(previousBytes));
        try {
            const options = { onProgress, sessionType: 'foreground' as const };
            const task = saved ? DownloadTask.fromSavable(saved, options) : File.createDownloadTask(localModel.url, partial, options);
            transfer = task;
            const file = await (saved ? task.resumeAsync() : task.downloadAsync());
            if (cancelled) return;
            if (!file) {
                const state = task.savable();
                if (!state.resumeData) throw new Error('No resume data');
                checkpoint.write(JSON.stringify(state));
                publish('paused', snapshot.progress);
                return;
            }
            deleteFile(checkpoint);
            publish('verifying', 100);
            if (!await verify(file)) {
                deleteFile(file);
                publish('error', 0, 'A verificação SHA-256 falhou. Baixe uma nova cópia do modelo.');
                return;
            }
            deleteFile(installed);
            file.move(installed);
            publish('ready', 100);
        } catch (error) {
            if (!cancelled) {
                deleteFile(checkpoint);
                deleteFile(partial);
                const storage = error instanceof Error && /ENOSPC|disk.?space|no space/i.test(error.message);
                publish('error', 0, storage ? 'O dispositivo ficou sem espaço durante o download.'
                    : 'O download foi interrompido. Confira a conexão e tente novamente.');
            }
        } finally {
            transfer?.release();
            transfer = undefined;
            if (cancelled) {
                deleteFile(partial);
                deleteFile(checkpoint);
                publish('missing');
            }
        }
    });
}

export const modelStorage = {
    supported,
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) {
        listeners.add(listener);
        return () => { listeners.delete(listener); };
    },
    refresh,
    download,
    async pause() {
        if (snapshot.status === 'downloading') await transfer?.pauseAsync().catch(() => undefined);
    },
    async cancel() {
        if (snapshot.status === 'downloading' && transfer) {
            cancelled = true;
            transfer.cancel();
            await operation;
        } else if (snapshot.status === 'paused') {
            await run(async () => { deleteFile(partial); deleteFile(checkpoint); publish('missing'); });
        }
    },
    remove() {
        return run(async () => {
            deleteFile(installed);
            deleteFile(partial);
            deleteFile(checkpoint);
            publish('missing');
        });
    },
    async modelUri() {
        if (!supported) throw new Error(snapshot.error ?? unsupportedModel);
        await refresh();
        if (snapshot.status !== 'ready' || installed.size !== localModel.bytes) {
            if (snapshot.status === 'ready') publish('error', 0, 'O arquivo do modelo mudou. Baixe uma nova cópia.');
            throw new Error(snapshot.error ?? 'Instale o Llama nas configurações de Inteligência Artificial.');
        }
        return installed.uri;
    },
};
