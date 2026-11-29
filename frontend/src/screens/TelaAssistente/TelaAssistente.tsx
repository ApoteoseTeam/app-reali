import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { ArrowLeft, History, Plus, Send, Settings, Square } from 'lucide-react-native';

import type { ChatSource, Conversation } from '../../api/reali';
import { useAISettings } from '../../ai/AISettings';
import { localModel } from '../../ai/model';
import { Button } from '../../components/Button/Button';
import { ChatMessage } from '../../components/ChatMessage/ChatMessage';
import { Header } from '../../components/header/header';
import { IconButton } from '../../components/IconButton/IconButton';
import { Input } from '../../components/Input/Input';
import { useHybridChat } from '../../hooks/useHybridChat';
import { dateLabel } from '../../services/dates';
import { api, useSession } from '../../session/provider';
import { colors } from '../../theme/colors';
import { styles } from './styles';

const perguntasRapidas = [
    'Quantos alunos entraram hoje?',
    'Quantos pratos foram servidos ontem?',
    'Quantos pratos foram previstos hoje?',
];
const perguntasLocais = ['Como funciona o modo offline do Reali?', 'Como o Reali ajuda a planejar a merenda?'];
const perguntasSalvas = ['Quantos alunos vieram essa semana?', 'Quantos pratos foram servidos hoje?', 'Qual é o cardápio de hoje?'];

const fontes: Record<string, string> = {
    STUDENT_COUNTS: 'Contagem de entradas',
    PLATE_COUNTS: 'Pratos servidos',
    MEAL_FORECASTS: 'Previsão de refeições',
    DAILY_METRICS: 'Indicadores diários',
    MEAL_SERVICE_METRICS: 'Serviços de refeição',
    PERIOD_COMPARISON: 'Comparação entre períodos',
    SCHOOL_PERFORMANCE: 'Indicadores da escola',
    SCHOOL_COMPARISON: 'Comparação entre escolas',
    CACHED_STUDENT_COUNTS: 'Entradas salvas no aparelho',
    CACHED_PLATE_COUNTS: 'Pratos servidos salvos no aparelho',
    CACHED_FORECASTS: 'Previsões salvas no aparelho',
    CACHED_MENU: 'Cardápio salvo no aparelho',
};

function sourceLabel({ ref, type, period }: ChatSource) {
    const label = fontes[type] ?? 'Indicadores do Reali';
    const start = dateLabel(period.start_date);
    const end = dateLabel(period.end_date);
    const previous = period.previous;
    const comparison = previous ? ` · comparação com ${dateLabel(previous.start_date)} a ${dateLabel(previous.end_date)}` : '';
    return `[${ref}] ${label} · ${start === end ? start : `${start} a ${end}`}${comparison}`;
}

type Props = { onVoltar: () => void; onSettings?: () => void; localOnly?: boolean };
export default function TelaAssistente({ onVoltar, onSettings, localOnly }: Props) {
    const { mode } = useAISettings();
    const { offline } = useSession();
    const [showHistory, setShowHistory] = useState(false);
    const [conversation, setConversation] = useState<Conversation>();
    const [session, setSession] = useState(0);

    function openChat(next?: Conversation) {
        setConversation(next);
        setSession(current => current + 1);
        setShowHistory(false);
    }

    const historyVisible = showHistory && !offline && !localOnly && mode !== 'offline';
    return (
        <View style={styles.screen}>
            <View style={historyVisible ? styles.hidden : styles.screen}>
                <ChatSession key={session} conversation={conversation} onVoltar={onVoltar}
                    onSettings={onSettings} localOnly={localOnly} onHistory={() => setShowHistory(true)} onNewChat={() => openChat()} />
            </View>
            {historyVisible && <ConversationHistory onBack={() => setShowHistory(false)}
                onNewChat={() => openChat()} onSelect={openChat} />}
        </View>
    );
}

function ChatSession({ conversation, onVoltar, onSettings, localOnly, onHistory, onNewChat }: Props & {
    conversation?: Conversation; onHistory: () => void; onNewChat: () => void;
}) {
    const { workspace, offline } = useSession();
    const chat = useHybridChat(workspace?.scope, workspace?.school?.id, conversation, localOnly, offline);
    const [draft, setDraft] = useState('');
    const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
    const canSend = chat.canSend && Boolean(chat.retry || draft.trim());
    const local = chat.provider === 'local';
    const archived = !local && conversation?.status === 'ARCHIVED';

    async function send(message: string) {
        if (!chat.canSend) return;
        setDraft(message);
        if (await chat.send(message)) setDraft('');
    }

    return (
        <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <Header name="RealInova" containerStyle={styles.header} titleStyle={styles.headerTitle}
                titleContent={
                    <Image
                        source={require('../../assets/reallnova_att.png')}
                        style={styles.chatbotLogo}
                        resizeMode="contain"
                        accessibilityLabel="RealInova"
                    />
                }
                left={<HeaderAction icon={ArrowLeft} label="Voltar" onPress={onVoltar} />}
                right={<View style={styles.headerActions}>
                    {!offline && !local && workspace && <HeaderAction icon={History} label="Conversas anteriores" onPress={onHistory} disabled={chat.sending} />}
                    <HeaderAction icon={Plus} label="Nova conversa" onPress={onNewChat} disabled={chat.sending} />
                    {onSettings && <HeaderAction icon={Settings} label="Configurações de inteligência artificial" onPress={onSettings} disabled={chat.sending} />}
                </View>}
            />

            <ScrollView ref={scrollRef} style={styles.conversation} contentContainerStyle={styles.conversationContent}
                keyboardShouldPersistTaps="handled"
                onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
            >
                <Text accessibilityLiveRegion="polite" style={styles.provider}>
                    {local ? (chat.model.status === 'ready' ? `No dispositivo · ${localModel.name}` : 'No dispositivo') : 'RealInova online'}
                </Text>
                {chat.fallback && <Text style={styles.status}>O serviço online ficou indisponível. Esta conversa continua no dispositivo.</Text>}
                {offline && !local && <Text style={styles.status}>Conecte-se para usar o RealInova online ou escolha Offline nas configurações.</Text>}
                {local && chat.model.status !== 'ready' && <Text accessibilityRole="alert" style={styles.status}>
                    {chat.canConsult ? 'Os dados salvos da escola podem ser consultados aqui. Instale o Llama para receber ajuda sobre o Reali offline.'
                        : chat.model.error ?? 'Instale o Llama nas configurações de Inteligência Artificial para conversar offline.'}
                </Text>}
                {(local || !conversation) && !chat.messages.length && !chat.sending && !chat.retry && (
                    <>
                        <ChatMessage remetente="assistente"
                            mensagem={local ? (chat.canConsult ? 'Posso consultar entradas, pratos servidos, previsões e cardápios salvos desta escola, conforme seu perfil.'
                                : 'Posso ajudar você a usar o Reali, incluindo cardápios, previsão de refeições e acesso offline.')
                                : 'Olá! Sou o RealInova. Posso ajudar a consultar contagens de entradas, pratos servidos e previsões de refeições.'} />
                        <View style={styles.suggestions}>
                            {(local ? (chat.canConsult ? perguntasSalvas : perguntasLocais) : perguntasRapidas).map(pergunta => (
                                <Button key={pergunta} label={pergunta} onPress={() => void send(pergunta)}
                                    disabled={!chat.canSend} style={styles.suggestionButton} textStyle={styles.suggestionText} />
                            ))}
                        </View>
                    </>
                )}
                {chat.loading && <Loading label="Carregando conversa…" />}
                {!local && !chat.loading && !chat.loadError && conversation && !chat.messages.length && (
                    <Text style={styles.status}>Esta conversa ainda não tem mensagens.</Text>
                )}
                {chat.messages.map(message => (
                    <ChatMessage key={message.id}
                        remetente={message.role === 'USER' ? 'usuario' : 'assistente'}
                        mensagem={message.content || (message.status === 'PENDING'
                            ? chat.waiting ? 'Consultando os dados…' : 'A execução ficou pendente. Você pode enviar a pergunta novamente.'
                            : 'O RealInova não conseguiu responder a esta pergunta.')}
                        fontes={message.sources.map(source => ({ id: source.ref, label: sourceLabel(source) }))}
                    />
                ))}
                {chat.sending && <Loading label="RealInova está respondendo…" />}
                {chat.loadError ? (
                    <>
                        <Text accessibilityRole="alert" style={styles.status}>
                            {chat.loadError}
                        </Text>
                        <Button label="Atualizar conversa" onPress={() => void chat.reload()} />
                    </>
                ) : null}
                {chat.sendError ? (
                    <Text accessibilityRole="alert" style={styles.status}>
                        {chat.sendError}
                    </Text>
                ) : null}
                {archived && <Text style={styles.status}>Conversa arquivada. Abra uma nova conversa para continuar.</Text>}
                {!local && !workspace && <Text style={styles.status}>O RealInova precisa de acesso a uma instituição.</Text>}
            </ScrollView>

            {!archived && (local || workspace) && (
                <View style={styles.composer}>
                    {chat.retry ? (
                        <View style={styles.composerRow}>
                            <Button label={chat.sending ? 'Verificando…' : 'Verificar envio'} disabled={!chat.canSend}
                                onPress={() => void send(chat.retry?.message ?? '')} />
                        </View>
                    ) : (
                        <View style={styles.composerRow}>
                            <Input value={chat.sending ? '' : draft} onChangeText={setDraft} editable={chat.canSend}
                                placeholder="Digite sua pergunta" placeholderTextColor="#64736A" maxLength={2000}
                                returnKeyType="send" onSubmitEditing={() => void send(draft)}
                                accessibilityLabel="Digite sua pergunta" style={styles.messageInput} />
                            {local && chat.sending && chat.stop ? (
                                <IconButton icon={Square} color={colors.white} size={19} accessibilityLabel="Interromper geração"
                                    onPress={chat.stop} style={styles.sendButton} />
                            ) : <IconButton icon={Send} color={colors.white} size={21} accessibilityLabel="Enviar mensagem"
                                onPress={() => void send(draft)} disabled={!canSend} style={styles.sendButton} />}
                        </View>
                    )}
                    <Text style={styles.privacyHint}>
                        {local ? 'Conversas locais ficam nesta sessão do aplicativo.'
                            : `${workspace?.school?.name ?? workspace?.organization.name ?? ''} · Evite enviar nomes de alunos.`}
                    </Text>
                </View>
            )}
        </KeyboardAvoidingView>
    );
}

function HeaderAction({ icon, label, onPress, disabled }: {
    icon: typeof ArrowLeft; label: string; onPress: () => void; disabled?: boolean;
}) {
    return <IconButton icon={icon} color={colors.white} size={21} accessibilityLabel={label}
        onPress={onPress} disabled={disabled} style={styles.headerButton} />;
}

function Loading({ label }: { label: string }) {
    return <View style={styles.loading}>
        <ActivityIndicator color={colors.secondary} />
        <Text accessibilityLiveRegion="polite" style={styles.status}>{label}</Text>
    </View>;
}

function ConversationHistory({ onBack, onNewChat, onSelect }: {
    onBack: () => void; onNewChat: () => void; onSelect: (item: Conversation) => void;
}) {
    const { workspace } = useSession();
    const scope = workspace?.scope;
    const schoolId = workspace?.school?.id ?? null;
    const [conversations, setConversations] = useState<Conversation[]>();
    const [error, setError] = useState('');
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        if (!scope) return;
        const controller = new AbortController();
        void api.conversations(scope, controller.signal).then(rows => {
            if (controller.signal.aborted) return;
            const currentSchool = rows.filter(item => item.school_id === schoolId);
            setConversations(currentSchool.sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at)));
        }).catch(error => {
            if (!controller.signal.aborted) setError(error instanceof Error ? error.message : 'Não foi possível carregar as conversas.');
        });
        return () => controller.abort();
    }, [scope, schoolId, attempt]);

    return (
        <View style={styles.screen}>
            <Header name="Conversas anteriores" containerStyle={styles.header} titleStyle={styles.headerTitle}
                left={<HeaderAction icon={ArrowLeft} label="Voltar ao chat" onPress={onBack} />}
                right={<HeaderAction icon={Plus} label="Nova conversa" onPress={onNewChat} />} />
            <ScrollView style={styles.conversation} contentContainerStyle={styles.conversationContent}>
                {!scope && <Text style={styles.status}>Vincule uma instituição para consultar suas conversas.</Text>}
                {scope && !conversations && !error && <Loading label="Carregando conversas…" />}
                {error ? (
                    <>
                        <Text accessibilityRole="alert" style={styles.status}>
                            {error}
                        </Text>
                        <Button
                            label="Tentar novamente"
                            onPress={() => {
                                setError('');
                                setAttempt(current => current + 1);
                            }}
                        />
                    </>
                ) : null}
                {conversations?.length === 0 && <Text style={styles.status}>Nenhuma conversa salva neste contexto.</Text>}
                {conversations?.map(item => (
                    <Pressable key={item.id} style={styles.conversationItem} accessibilityRole="button" onPress={() => onSelect(item)}>
                        <Text style={styles.conversationTitle}>{item.title === 'Nova conversa' ? 'Conversa com RealInova' : item.title}</Text>
                        <Text style={styles.status}>
                            {new Date(item.updated_at).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}
                            {item.status === 'ARCHIVED' ? ' · Arquivada' : ''}
                        </Text>
                    </Pressable>
                ))}
            </ScrollView>
        </View>
    );
}
