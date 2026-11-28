import type { LlamaContext, RNLlamaOAICompatibleMessage } from 'llama.rn';

import type { LocalMessage } from './localProvider';
import { modelStorage } from './modelStorage';
import type { ChatProvider } from './policy';

const contextSize = 1024;
const replyTokens = 256;
const promptLimit = contextSize - replyTokens - 16;
const system: RNLlamaOAICompatibleMessage = {
    role: 'system',
    content: 'Você é o RealInova local. Responda em português do Brasil, brevemente. Você não tem acesso a dados do Reali, da escola ou à internet. Explique conceitos de merenda e planejamento. Nunca invente indicadores nem solicite dados pessoais.',
};

let context: LlamaContext | undefined;
let busy = false;
let releaseWhenIdle = false;
let closing: Promise<void> | undefined;
let idle: ReturnType<typeof setTimeout> | undefined;

export async function releaseLocalRuntime() {
    clearTimeout(idle);
    if (busy) {
        releaseWhenIdle = true;
        return;
    }
    if (closing) return closing;
    const current = context;
    if (!current) return;
    context = undefined;
    closing = current.release().catch(() => undefined).finally(() => { closing = undefined; });
    await closing;
}

function checkCancelled(signal: AbortSignal) {
    if (signal.aborted) throw new Error('Geração interrompida.');
}

async function preparePrompt(engine: LlamaContext, messages: LocalMessage[], signal: AbortSignal) {
    // Keep complete turns together. Measure the formatted prompt including the chat template.
    for (let first = Math.max(0, messages.length - 9); first < messages.length; first += 2) {
        checkCancelled(signal);
        const turn = [system, ...messages.slice(first)];
        const { prompt } = await engine.getFormattedChat(turn);
        if ((await engine.tokenize(prompt)).tokens.length <= promptLimit) return prompt;
    }
    throw new Error('A pergunta é longa demais para o modelo local. Reduza o texto e tente novamente.');
}

function modelError(error: unknown, fallback: string) {
    const memory = error instanceof Error && /out of memory|allocat|bad_alloc|insufficient memory/i.test(error.message);
    return new Error(memory ? 'Memória insuficiente para executar o Llama. Feche outros aplicativos e tente novamente.' : fallback);
}

export const localProvider: ChatProvider<LocalMessage[], string> = {
    id: 'local',
    async send(messages, signal, onText) {
        checkCancelled(signal);
        if (busy) throw new Error('O modelo local já está respondendo.');
        busy = true;
        clearTimeout(idle);
        let generating = false;
        const stop = () => {
            releaseWhenIdle = true;
            if (generating) void context?.stopCompletion().catch(() => undefined);
        };
        signal.addEventListener('abort', stop, { once: true });
        try {
            await closing;
            const model = await modelStorage.modelUri();
            checkCancelled(signal);
            if (!context) {
                try {
                    const { initLlama } = await import('llama.rn');
                    checkCancelled(signal);
                    context = await initLlama({
                        model, n_ctx: contextSize, n_batch: 128, n_ubatch: 64, n_threads: 3, n_parallel: 1,
                        n_gpu_layers: 0, use_mmap: true, use_mlock: false, ctx_shift: false,
                    });
                } catch (error) {
                    checkCancelled(signal);
                    throw modelError(error, 'Não foi possível inicializar o Llama nesta build ou neste dispositivo.');
                }
            }
            const prompt = await preparePrompt(context, messages, signal);
            checkCancelled(signal);
            let text = '';
            let lastUpdate = 0;
            generating = true;
            try {
                const result = await context.completion({
                    prompt, n_predict: replyTokens, temperature: 0.7,
                    stop: ['<|eot_id|>', '<|end_of_text|>'],
                }, ({ token }) => {
                    if (signal.aborted) return;
                    text += token;
                    if (Date.now() - lastUpdate >= 80) {
                        lastUpdate = Date.now();
                        onText?.(text);
                    }
                });
                checkCancelled(signal);
                const answer = result.text.trim();
                if (!answer) throw new Error('Empty completion');
                return answer;
            } catch (error) {
                releaseWhenIdle = true;
                checkCancelled(signal);
                throw modelError(error, 'O Llama não conseguiu concluir a resposta. Tente novamente.');
            }
        } finally {
            signal.removeEventListener('abort', stop);
            busy = false;
            if (releaseWhenIdle || signal.aborted) {
                releaseWhenIdle = false;
                await releaseLocalRuntime();
            } else if (context) {
                idle = setTimeout(() => void releaseLocalRuntime(), 25000);
            }
        }
    },
};
