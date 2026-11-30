import { Pressable, ScrollView, Text, View, Image } from 'react-native';
import { MessageCircle, UserRound } from 'lucide-react-native';

import { Card } from '../../components/Card/Card';
import { IconButton } from '../../components/IconButton/IconButton';
import { Kpicard } from '../../components/KpiCard/KpiCard';
import { colors } from '../../theme/colors';
import { styles } from './styles';

type HomeProps = {
    resumo?: Resumo;
    profilePhoto?: string;
    showIndicators?: boolean;
    onPerfilPress?: () => void;
    onAssistentePress?: () => void;
};

type Resumo = {
    nome: string; escola: string; data: string; alunos: number | null;
    refeicoesServidas: number | null; refeicao: string; cardapio?: string; consumo: string; aviso: string;
};

export default function Home({
    resumo,
    profilePhoto,
    showIndicators = true,
    onPerfilPress,
    onAssistentePress,
}: HomeProps = {}) {
    return (
        <View style={styles.screen}>
            <View style={styles.header}>
                <Image style={styles.logo}
                    source={require('../../assets/r-logotipo-branca.png')}
                    resizeMode="contain"
                    accessibilityLabel="Reali"></Image>
                <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Abrir perfil"
                    onPress={() => onPerfilPress?.()}
                    style={styles.profile}
                >
                    {profilePhoto ? (
                        <Image
                            source={{ uri: 'data:image/jpeg;base64,' + profilePhoto }}
                            style={styles.profilePhoto}
                        />
                    ) : (
                        <UserRound size={18} color={colors.white} />
                    )}
                </Pressable>
            </View>

            <ScrollView
                style={styles.scroll}
                contentContainerStyle={styles.content}
                showsVerticalScrollIndicator={false}
            >
                <View style={styles.greeting}>
                    <Text accessibilityRole="header" style={styles.title}>
                        Bom dia, {resumo?.nome}
                    </Text>
                    <Text style={styles.secundaryText}>{resumo?.escola}</Text>
                </View>

                {showIndicators ? <>
                    <View style={styles.indicator}>
                        <Text style={styles.date}>{resumo?.data}</Text>
                        <Kpicard
                            variant="gestao"
                            title="Alunos registrados"
                            value={resumo?.alunos ?? null}
                        />
                    </View>

                    <View style={styles.indicator}>
                        <Text style={styles.date}>{resumo?.data}</Text>
                        <Kpicard
                            variant="gestao"
                            title="Refeições servidas"
                            value={resumo?.refeicoesServidas ?? null}
                            style={styles.servedIndicator}
                        />
                    </View>

                    <Card style={styles.snack}>
                        <Text style={styles.secundaryText}>Refeição do dia</Text>
                        <Text style={styles.titleSnack}>{resumo?.refeicao}</Text>
                        <Text style={styles.textSnack}>
                            {resumo?.cardapio ? `${resumo.cardapio} · ` : ''}{resumo?.consumo}
                        </Text>
                    </Card>

                    <View style={styles.alert}>
                        <Text style={styles.textAlert}>
                            <Text style={styles.bold}>Ponto de atenção: </Text>
                            {resumo?.aviso}
                        </Text>
                    </View>
                </> : <Text style={styles.secundaryText}>Os indicadores da escola estão indisponíveis para seu acesso.</Text>}
            </ScrollView>

            {onAssistentePress && (
                <View style={styles.assistant}>
                    <Text style={styles.balloon}>
                        Oi! Aqui é o seu assistente virtual. No que posso te ajudar?
                    </Text>

                    <IconButton
                        icon={MessageCircle}
                        size={30}
                        color={colors.white}
                        accessibilityLabel="Abrir assistente virtual"
                        onPress={onAssistentePress}
                        style={styles.assistantButton}
                    />
                </View>
            )}
        </View>
    );
}
