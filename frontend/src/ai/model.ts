export const localModel = {
    name: 'Llama 3.2 1B Instruct Q4_K_M',
    filename: 'Llama-3.2-1B-Instruct-Q4_K_M.gguf',
    url: 'https://huggingface.co/bartowski/Llama-3.2-1B-Instruct-GGUF/resolve/067b946cf014b7c697f3654f621d577a3e3afd1c/Llama-3.2-1B-Instruct-Q4_K_M.gguf',
    sha256: '6f85a640a97cf2bf5b8e764087b1e83da0fdb51d7c9fab7d0fece9385611df83',
    bytes: 807694464,
    license: 'https://huggingface.co/meta-llama/Llama-3.2-1B-Instruct/blob/main/LICENSE.txt',
};

export type ModelState = {
    status: 'unsupported' | 'checking' | 'missing' | 'downloading' | 'paused' | 'verifying' | 'ready' | 'error';
    progress: number;
    error?: string;
};

export const unsupportedModel = 'A IA local requer uma build nativa de 64 bits com llama.rn.';
