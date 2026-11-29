import { Text, View } from 'react-native';

import type { MealPreparation } from '../../api/reali';
import { Button } from '../Button/Button';
import { PreparationRow } from '../PreparationRow/PreparationRow';
import { styles } from './styles';

type Refeicao = {
    id: string;
    nome: string;
    horario: string;
    preparacoes: MealPreparation[];
    planejamento?: number | null;
    editar?: () => void;
    situacao?: string;
    pendente?: boolean;
    operacao?: { label: string; run: () => void; disabled: boolean };
};

type Props = {
    dia: string;
    refeicoes: Refeicao[];
};

export function MenuDayCard({ dia, refeicoes }: Props) {
    return (
        <View style={styles.container}>
            <Text accessibilityRole="header" style={styles.day}>{dia}</Text>
            {!refeicoes.length && <Text style={styles.situation}>Nenhuma refeição cadastrada.</Text>}
            {refeicoes.map(({ id, nome, horario, preparacoes, planejamento, editar, situacao, pendente, operacao }) => (
                <View key={id} style={styles.meal}>
                    <PreparationRow
                        refeicao={`${nome} · ${horario}`}
                        preparacoes={preparacoes.map(({ name, quantity, unit }) =>
                            `${name} · ${Number(quantity).toLocaleString('pt-BR', { maximumFractionDigits: 3 })} ${unit}`)}
                    />
                    {!preparacoes.length && <Text style={styles.situation}>Preparações ainda não cadastradas.</Text>}
                    {planejamento != null && (
                        <Text style={styles.situation}>Previsão de {planejamento.toLocaleString('pt-BR')} pratos</Text>
                    )}
                    {situacao && <Text style={styles.situation} accessibilityLiveRegion="polite">
                        {situacao}{pendente ? ' · Aguardando sincronização' : ''}
                    </Text>}
                    {operacao && <Button label={operacao.label} disabled={operacao.disabled}
                        accessibilityLabel={`${operacao.label} de ${nome}, ${dia}, ${horario}`}
                        style={styles.edit} onPress={operacao.run} />}
                    {editar && <Button label="Editar preparações" accessibilityLabel={`Editar preparações de ${nome}, ${dia}, ${horario}`}
                        style={styles.edit} onPress={editar} />}
                </View>
            ))}
        </View>
    );
}
