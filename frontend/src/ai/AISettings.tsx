import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useNetworkState } from 'expo-network';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { modelStorage } from './modelStorage';
import type { AIMode, Connection } from './policy';

const storageKey = 'reali.ai.mode';

type AISettingsValue = { mode: AIMode; loading: boolean; saving: boolean; connection: Connection; setMode(mode: AIMode): Promise<void> };
const AISettingsContext = createContext<AISettingsValue | null>(null);

export function AISettingsProvider({ children }: { children: ReactNode }) {
    const [mode, setModeState] = useState<AIMode>('automatic');
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const writing = useRef(false);
    const { isConnected, isInternetReachable } = useNetworkState();
    const connection: Connection = isConnected === false || isInternetReachable === false ? 'disconnected'
        : isConnected === true ? 'connected' : 'unknown';

    useEffect(() => {
        let active = true;
        async function load() {
            try {
                const stored = Platform.OS === 'web' ? globalThis.localStorage.getItem(storageKey) : await SecureStore.getItemAsync(storageKey);
                if (active && (stored === 'online' || stored === 'offline')) setModeState(stored);
            } catch {
                // Without a readable preference, require an explicit mode before sending.
                if (active && Platform.OS !== 'web') setModeState('offline');
            } finally {
                if (active) setLoading(false);
            }
        }
        void load();
        void modelStorage.refresh();
        return () => { active = false; };
    }, []);

    async function setMode(next: AIMode) {
        if (writing.current) return;
        writing.current = true;
        setSaving(true);
        try {
            if (Platform.OS === 'web') globalThis.localStorage.setItem(storageKey, next);
            else await SecureStore.setItemAsync(storageKey, next);
            setModeState(next);
        } finally {
            writing.current = false;
            setSaving(false);
        }
    }

    return <AISettingsContext.Provider value={{ mode, loading, saving, connection, setMode }}>{children}</AISettingsContext.Provider>;
}

export function useAISettings() {
    const value = useContext(AISettingsContext);
    if (!value) throw new Error('AISettingsProvider is required');
    return value;
}

export function useLocalModel() {
    return useSyncExternalStore(modelStorage.subscribe, modelStorage.getSnapshot, modelStorage.getSnapshot);
}
