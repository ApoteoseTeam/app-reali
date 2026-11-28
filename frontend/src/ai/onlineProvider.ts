import type { Scope } from '../api/client';
import type { ChatRequest, ChatResult } from '../api/reali';
import { api } from '../session/provider';
import type { ChatProvider } from './policy';

export const onlineProvider: ChatProvider<{ scope: Scope; body: ChatRequest }, ChatResult> = {
    id: 'online',
    send: ({ scope, body }, signal) => api.chat(scope, body, signal),
};
