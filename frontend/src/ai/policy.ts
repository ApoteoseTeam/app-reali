export type AIMode = 'automatic' | 'online' | 'offline';
export type Connection = 'connected' | 'disconnected' | 'unknown';
export type ProviderId = 'online' | 'local';

export function chooseProvider(mode: AIMode, connection: Connection, localReady: boolean, localThread: boolean): ProviderId {
    if (mode === 'offline') return 'local';
    if (mode === 'online') return 'online';
    return localThread || (connection === 'disconnected' && localReady) ? 'local' : 'online';
}

export function canFallback(mode: AIMode, localReady: boolean, error: { status: number; code: string }): boolean {
    if (mode !== 'automatic' || !localReady) return false;
    return (error.status === 0 && ['OFFLINE', 'TIMEOUT'].includes(error.code))
        || ['AI_PROVIDER_UNAVAILABLE', 'AI_PROVIDER_INVALID_RESPONSE', 'AI_PROVIDER_RATE_LIMITED', 'AI_TIMEOUT'].includes(error.code)
        || (error.code === 'HTTP_ERROR' && error.status >= 500);
}

export interface ChatProvider<Request, Reply> {
    id: ProviderId;
    send(request: Request, signal: AbortSignal, onText?: (text: string) => void): Promise<Reply>;
}
