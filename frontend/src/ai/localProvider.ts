import { unsupportedModel } from './model';
import type { ChatProvider } from './policy';

export type LocalMessage = { role: 'user' | 'assistant'; content: string };

export const localProvider: ChatProvider<LocalMessage[], string> = {
    id: 'local',
    async send() { throw new Error(unsupportedModel); },
};

export async function releaseLocalRuntime() {}
