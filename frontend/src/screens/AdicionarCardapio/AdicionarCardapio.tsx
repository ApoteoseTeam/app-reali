import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';
import { ArrowLeft, Trash2 } from 'lucide-react-native';

import { mealTypes, type MealPreparation, type MealService, type MealServiceInput, type MealType } from '../../api/reali';
import { Banner } from '../../components/Banner/Banner';
import { Button } from '../../components/Button/Button';
import { DateField } from '../../components/DateField/DateField';
import { Header } from '../../components/header/header';
import { IconButton } from '../../components/IconButton/IconButton';
import { Input } from '../../components/Input/Input';
import { SafeModal } from '../../components/SafeModal/SafeModal';
import { Select } from '../../components/select/Select';
import { dateLabel } from '../../services/dates';
import { styles } from './styles';

type Draft = Omit<MealServiceInput, 'school'>;
type Row = MealPreparation & { key: number };

const mealOptions = Object.keys(mealTypes) as MealType[];
const emptyPreparation = { name: '', quantity: '', unit: '' };
const validTime = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const validQuantity = /^\d{1,6}(?:[.,]\d{1,3})?$/;
const maxPreparations = 30;

type Props = {
    initialDate: string;
    meal?: MealService;
    offline: boolean;
    onSalvar: (draft: Draft) => Promise<void>;
    onVoltar: () => void;
};

export default function AdicionarCardapio({ initialDate, meal, offline, onSalvar, onVoltar }: Props) {
    const [date, setDate] = useState(meal?.date ?? initialDate);
    const [mealType, setMealType] = useState<MealType>(meal?.meal_type ?? 'LUNCH');
    const [time, setTime] = useState(meal?.scheduled_time.slice(0, 5) ?? '');
    const [rows, setRows] = useState<Row[]>(() => {
        const preparations = meal?.preparations?.length ? meal.preparations : [emptyPreparation];
        return preparations.map((item, key) => ({ ...item, key, quantity: item.quantity.replace('.', ',') }));
    });
    const nextKey = useRef(rows.length);
    const saving = useRef(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    function updateRow(key: number, field: keyof MealPreparation, value: string) {
        setRows(current => current.map(row => row.key === key ? { ...row, [field]: value } : row));
    }

    function close() {
        if (!saving.current) onVoltar();
    }

    async function save() {
        if (saving.current || offline) return;
        if (!meal && !validTime.test(time)) {
            setError('Informe o horário da refeição no formato HH:MM.');
            return;
        }

        const preparations = rows.map(({ name, quantity, unit }) => ({
            name: name.trim(), quantity: quantity.trim().replace(',', '.'), unit: unit.trim(),
        }));
        const invalid = preparations.findIndex(item => !item.name || !item.unit
            || !validQuantity.test(item.quantity) || Number(item.quantity) <= 0);
        if (!preparations.length || invalid >= 0) {
            setError(preparations.length
                ? `Confira o nome, a quantidade positiva e a unidade da preparação ${invalid + 1}. Use até 3 casas decimais.`
                : 'Adicione pelo menos uma preparação.');
            return;
        }

        saving.current = true;
        setBusy(true);
        setError('');
        try {
            await onSalvar({ date, meal_type: mealType, scheduled_time: time, preparations });
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : 'Não foi possível salvar o cardápio.');
        } finally {
            saving.current = false;
            setBusy(false);
        }
    }

    return (
        <SafeModal visible animationType="slide" onRequestClose={close}>
            <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
                <Header
                    name={meal ? 'Editar preparações' : 'Adicionar cardápio'}
                    containerStyle={styles.header}
                    titleStyle={styles.title}
                    left={<IconButton icon={ArrowLeft} color="#FFFFFF" accessibilityLabel="Voltar"
                        onPress={close} disabled={busy} style={styles.back} />}
                    right={<View style={styles.headerSpacer} />}
                />

                <ScrollView style={styles.scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
                    {meal ? (
                        <Text style={styles.label}>{dateLabel(date)} · {mealTypes[mealType]} · {time}</Text>
                    ) : (
                        <>
                            <DateField label="Data" value={date} onChange={setDate} />
                            <Select label="Refeição" options={Object.values(mealTypes)} value={mealTypes[mealType]}
                                onChange={value => setMealType(mealOptions.find(type => mealTypes[type] === value) ?? 'LUNCH')} />
                            <View style={styles.field}>
                                <Text style={styles.label}>Horário da refeição</Text>
                                <Input accessibilityLabel="Horário da refeição" placeholder="HH:MM" value={time}
                                    onChangeText={setTime} maxLength={5} editable={!busy} style={styles.input} />
                            </View>
                        </>
                    )}

                    <Text accessibilityRole="header" style={styles.label}>Preparações e quantidades</Text>
                    {rows.map((row, index) => (
                        <View key={row.key} style={styles.ingredient}>
                            <View style={styles.ingredientHeader}>
                                <Text style={styles.label}>Preparação {index + 1}</Text>
                                <IconButton icon={Trash2} color="#B92D23" size={18}
                                    accessibilityLabel={`Remover preparação ${index + 1}`}
                                    onPress={() => setRows(current => current.filter(item => item.key !== row.key))}
                                    disabled={busy} style={styles.remove} />
                            </View>
                            <Input accessibilityLabel={`Nome da preparação ${index + 1}`} placeholder="Ex. Arroz cozido"
                                value={row.name} maxLength={120} editable={!busy}
                                onChangeText={value => updateRow(row.key, 'name', value)} style={styles.input} />
                            <View style={styles.measurement}>
                                <Input accessibilityLabel={`Quantidade da preparação ${index + 1}`} placeholder="Quantidade"
                                    value={row.quantity} maxLength={10} keyboardType="decimal-pad" editable={!busy}
                                    onChangeText={value => updateRow(row.key, 'quantity', value)} style={[styles.input, styles.measurementInput]} />
                                <Input accessibilityLabel={`Unidade da preparação ${index + 1}`} placeholder="Unidade (ex. kg)"
                                    value={row.unit} maxLength={30} editable={!busy}
                                    onChangeText={value => updateRow(row.key, 'unit', value)} style={[styles.input, styles.measurementInput]} />
                            </View>
                        </View>
                    ))}

                    <Button label="Adicionar preparação" disabled={busy || rows.length >= maxPreparations}
                        onPress={() => {
                            const key = nextKey.current++;
                            setRows(current => [...current, { ...emptyPreparation, key }]);
                        }}
                        style={styles.outlined} textStyle={styles.blueText} />
                    {offline && <Banner tipo="alerta" mensagem="Conecte-se para salvar o cardápio." />}
                    {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
                    <Button label={busy ? 'Salvando…' : 'Salvar cardápio'} disabled={offline || busy} onPress={() => void save()}
                        style={[styles.filled, (offline || busy) && styles.disabled]} />
                </ScrollView>
            </KeyboardAvoidingView>
        </SafeModal>
    );
}
