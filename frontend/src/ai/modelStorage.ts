import { unsupportedModel, type ModelState } from './model';

const snapshot: ModelState = { status: 'unsupported', progress: 0, error: unsupportedModel };

export const modelStorage = {
    supported: false,
    getSnapshot: () => snapshot,
    subscribe: (_listener: () => void) => () => {},
    refresh: async () => {},
    download: async () => {},
    pause: async () => {},
    cancel: async () => {},
    remove: async () => {},
    modelUri: async (): Promise<string> => { throw new Error(unsupportedModel); },
};
