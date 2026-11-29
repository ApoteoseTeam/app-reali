import { useState } from 'react';
import { Alert, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ArrowLeft } from 'lucide-react-native';

import { useAISettings, useLocalModel } from '../../ai/AISettings';
import { releaseLocalRuntime } from '../../ai/localProvider';
import { localModel, type ModelState } from '../../ai/model';
import { modelStorage } from '../../ai/modelStorage';
import { chooseProvider, type AIMode } from '../../ai/policy';
import { Button } from '../../components/Button/Button';
import { Header } from '../../components/header/header';
import { IconButton } from '../../components/IconButton/IconButton';
import { ProgressBar } from '../../components/progressbar/Progressbar';
import { SegmentedControl } from '../../components/SegmentedControl/SegmentedControl';
import { colors } from '../../theme/colors';

const modeNames: Record<AIMode, string> = { automatic: 'Automático', online: 'Online', offline: 'Offline' };
const statusNames: Record<ModelState['status'], string> = {
    unsupported: 'Indisponível nesta build', checking: 'Verificando instalação', missing: 'Não instalado',
    downloading: 'Baixando', paused: 'Pausado', verifying: 'Verificando integridade', ready: 'Instalado', error: 'Instalação indisponível',
};

export default function ConfiguracoesIA({ onBack, onLocalChat }: { onBack: () => void; onLocalChat?: () => void }) {
    const { mode, loading, saving, connection, setMode } = useAISettings();
    const model = useLocalModel();
    const [error, setError] = useState('');
    const ready = model.status === 'ready';
    const downloading = model.status === 'downloading';
    const paused = model.status === 'paused';
    const configuredProvider = chooseProvider(mode, connection, ready, false);
    const modelSize = `${Math.round(localModel.bytes / 1_000_000)} MB`;

    function selectMode(label: string) {
        if (loading || saving) return;
        const value = (Object.keys(modeNames) as AIMode[]).find(item => modeNames[item] === label);
        if (!value || value === mode) return;
        setError('');
        void setMode(value).catch(() => setError('Não foi possível salvar a preferência de IA.'));
    }

    function download() {
        if (paused) {
            void modelStorage.download();
            return;
        }
        Alert.alert('Baixar modelo local?', `O download usa ${modelSize}. Use uma rede Wi-Fi e consulte a licença do Llama nesta tela.`, [
            { text: 'Voltar', style: 'cancel' },
            { text: 'Baixar', onPress: () => void modelStorage.download() },
        ]);
    }

    function remove() {
        Alert.alert('Excluir modelo local?', 'Você pode baixar o modelo novamente quando precisar.', [
            { text: 'Voltar', style: 'cancel' },
            { text: 'Excluir', style: 'destructive', onPress: () => void releaseLocalRuntime().then(() => modelStorage.remove()) },
        ]);
    }

    return (
        <View style={styles.screen}>
            <Header name="Inteligência Artificial" right={null} containerStyle={styles.header} titleStyle={styles.headerTitle}
                left={<IconButton icon={ArrowLeft} color={colors.white} accessibilityLabel="Voltar" onPress={onBack} style={styles.back} />} />
            <ScrollView contentContainerStyle={styles.content}>
                <View style={styles.card}>
                    <Text accessibilityRole="header" style={styles.title}>Modo do assistente</Text>
                    <SegmentedControl opcoes={modelStorage.supported ? Object.values(modeNames) : ['Automático', 'Online']}
                        selecionado={modeNames[mode]} aoSelecionar={selectMode} />
                    <Text style={styles.text}>Conexão · {connection === 'connected' ? 'Online' : connection === 'disconnected' ? 'Sem internet' : 'Verificando'}</Text>
                    <Text style={styles.text}>Modelo da nova conversa · {loading ? 'Carregando…' : configuredProvider === 'online'
                        ? 'RealInova online' : ready ? localModel.name : 'Llama pendente de instalação'}</Text>
                    <Text style={styles.text}>O modo Offline mantém a conversa no dispositivo. O modo Automático pode usar o serviço online.</Text>
                    {error && <Text accessibilityRole="alert" style={styles.text}>{error}</Text>}
                </View>
                <View style={styles.card}>
                    <Text accessibilityRole="header" style={styles.title}>Modelo local</Text>
                    <Text style={styles.text}>{localModel.name} · {modelSize}</Text>
                    <Text accessibilityLiveRegion="polite" style={styles.text}>{statusNames[model.status]} · Llama para orientações {ready ? 'disponível' : 'indisponível'}</Text>
                    {(downloading || paused || model.status === 'verifying') && <>
                        <ProgressBar progress={model.progress} accessibilityLabel="Download do Llama" />
                        <Text style={styles.text}>{model.progress}%</Text>
                    </>}
                    {model.error && <Text style={styles.text}>{model.error}</Text>}
                    {modelStorage.supported && ['missing', 'paused', 'error'].includes(model.status) &&
                        <Button label={paused ? 'Retomar download' : 'Baixar modelo'} disabled={connection === 'disconnected'} onPress={download} />}
                    {downloading && <Button label="Pausar download" onPress={() => void modelStorage.pause()} />}
                    {(downloading || paused) && <Button label="Cancelar download" onPress={() => void modelStorage.cancel()} />}
                    {ready && <Button label="Excluir modelo" onPress={remove} />}
                    {ready && !loading && mode !== 'online' && onLocalChat && <Button label="Abrir chat local" onPress={onLocalChat} />}
                    <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(localModel.license)
                        .catch(() => setError('Não foi possível abrir a licença.'))}>
                        <Text style={styles.license}>Built with Llama · Licença Llama 3.2</Text>
                    </Pressable>
                </View>
            </ScrollView>
        </View>
    );
}

const styles = StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    header: { minHeight: 60, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, backgroundColor: colors.azulGestao },
    headerTitle: { fontSize: 18, fontWeight: '700', color: colors.white, marginLeft: 4 },
    back: { backgroundColor: 'transparent' },
    content: { width: '100%', maxWidth: 640, alignSelf: 'center', padding: 16, gap: 12 },
    card: { borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 16, gap: 12, backgroundColor: colors.white },
    title: { color: colors.primary, fontSize: 17, fontWeight: '700' },
    text: { color: colors.primary, fontSize: 14 },
    license: { color: colors.secondaryDark, textDecorationLine: 'underline' },
});
