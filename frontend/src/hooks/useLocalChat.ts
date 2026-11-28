import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { randomUUID } from 'expo-crypto';

import type { ConversationMessage } from '../api/reali';
import { localProvider, releaseLocalRuntime, type LocalMessage } from '../ai/localProvider';

export function useLocalChat(ready: boolean) {
    const [messages, setMessages] = useState<ConversationMessage[]>([]);
    const [sending, setSending] = useState(false);
    const [sendError, setSendError] = useState('');
    const running = useRef<AbortController | null>(null);
    const context = useRef<LocalMessage[]>([]);

    useEffect(() => {
        const subscription = AppState.addEventListener('change', state => {
            if (state !== 'background') return;
            running.current?.abort();
            void releaseLocalRuntime();
        });
        return () => {
            subscription.remove();
            running.current?.abort();
            running.current = null;
            void releaseLocalRuntime();
        };
    }, []);

    async function send(text: string) {
        const content = text.trim();
        if (!ready || !content || running.current) return false;
        const controller = new AbortController();
        running.current = controller;
        const user: LocalMessage = { role: 'user', content };
        const userId = randomUUID();
        const replyId = randomUUID();
        const created_at = new Date().toISOString();
        setSending(true);
        setSendError('');
        setMessages(current => [...current.slice(-18),
            { id: userId, role: 'USER', content, status: 'COMPLETED', sources: [], created_at },
            { id: replyId, role: 'ASSISTANT', content: '', status: 'PENDING', sources: [], created_at },
        ]);

        try {
            const reply = await localProvider.send([...context.current, user], controller.signal, value => {
                if (running.current === controller && !controller.signal.aborted) {
                    setMessages(items => items.map(item => item.id === replyId ? { ...item, content: value } : item));
                }
            });
            if (controller.signal.aborted || running.current !== controller) return false;
            const assistant: LocalMessage = { role: 'assistant', content: reply };
            context.current = [...context.current, user, assistant].slice(-8);
            setMessages(items => items.map(item => item.id === replyId ? { ...item, content: reply, status: 'COMPLETED' } : item));
            return true;
        } catch (error) {
            if (running.current === controller) {
                setMessages(items => items.filter(item => item.id !== replyId));
                setSendError(controller.signal.aborted ? 'Geração interrompida.'
                    : error instanceof Error ? error.message : 'Não foi possível gerar a resposta local.');
            }
            return false;
        } finally {
            if (running.current === controller) {
                running.current = null;
                setSending(false);
            }
        }
    }

    return { messages, sending, sendError, send, stop: () => running.current?.abort(), canSend: ready && !sending };
}
