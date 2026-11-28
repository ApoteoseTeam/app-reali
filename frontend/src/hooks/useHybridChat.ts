import { useEffect, useRef, useState } from 'react';

import { useAISettings, useLocalModel } from '../ai/AISettings';
import { canFallback, chooseProvider } from '../ai/policy';
import type { Scope } from '../api/client';
import type { Conversation } from '../api/reali';
import { useLocalChat } from './useLocalChat';
import { useRealInova } from './useRealInova';

export function useHybridChat(scope?: Scope, school?: string, conversation?: Conversation, localOnly = false, serviceOffline = false) {
    const settings = useAISettings();
    const model = useLocalModel();
    const mode = localOnly ? 'offline' : settings.mode;
    const ready = model.status === 'ready';
    const [localThread, setLocalThread] = useState(false);
    const [fallback, setFallback] = useState(false);
    const local = useLocalChat(ready);
    const provider = chooseProvider(mode, serviceOffline ? 'disconnected' : settings.connection, ready, localThread);
    const sendLocal = local.send;
    const latest = useRef({ mode, ready, sendLocal });
    useEffect(() => { latest.current = { mode, ready, sendLocal }; }, [mode, ready, sendLocal]);

    const online = useRealInova(!serviceOffline && !settings.loading && mode !== 'offline' && (!localThread || mode === 'online') ? scope : undefined,
        school, provider === 'online' ? conversation : undefined, (message, error) => {
            const current = latest.current;
            if (!canFallback(current.mode, current.ready, error)) return false;
            setLocalThread(true);
            setFallback(true);
            void current.sendLocal(message);
            return true;
        });

    const currentProvider = mode !== 'offline' && online.sending && provider === 'local' && !localThread ? 'online' : provider;
    return {
        ...online,
        ...(currentProvider === 'local' ? {
            ...local,
            waiting: local.sending,
            loading: false,
            retry: undefined,
            loadError: '',
            async send(message: string) {
                if (!local.canSend || !message.trim()) return false;
                setLocalThread(true);
                return local.send(message);
            },
        } : { stop: undefined }),
        provider: currentProvider, mode, fallback, model,
        canSend: !settings.loading && (currentProvider === 'local' ? local.canSend : online.canSend),
    };
}
