import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, Text, View } from 'react-native';

import { mealTypes, weeklyMealsKey, type MealService, type MealServiceInput, type MealStatus } from '../../api/reali';
import { Banner } from '../../components/Banner/Banner';
import { Button } from '../../components/Button/Button';
import { MenuDayCard } from '../../components/MenuDayCard/MenuDayCard';
import { PeriodSelector } from '../../components/PeriodSelector/PeriodSelector';
import { Header } from '../../components/header/header';
import { useRemote } from '../../hooks/useRemote';
import type { useMealOperations } from '../../hooks/useMealOperations';
import { actionKey, mealActions, mealOperationState } from '../../offline/mealQueue';
import { adjacentSavedPeriods, selectSavedPeriod, type SavedPeriod } from '../../offline/periods';
import { addDays, dateLabel, dateTimeLabel, localDate, weekDays } from '../../services/dates';
import { api, useSession } from '../../session/provider';
import AdicionarCardapio from '../AdicionarCardapio/AdicionarCardapio';
import { styles } from './styles';

const mealStatuses: Record<MealStatus, string> = {
    PLANNED: 'Planejada', PREPARING: 'Em preparo', SERVING: 'Em distribuição', FINISHED: 'Finalizada', CANCELLED: 'Cancelada',
};

export default function Cardapio({ offlinePeriods, operations }: {
    offlinePeriods?: SavedPeriod[];
    operations: ReturnType<typeof useMealOperations>;
}) {
    const { workspace, can, offline } = useSession();
    const [weekDate, setWeekDate] = useState<string>();
    const [editor, setEditor] = useState<{ meal?: MealService }>();
    const [saved, setSaved] = useState(false);
    const school = workspace?.school;
    const scope = workspace?.scope;
    const canManage = can('manage_meals');
    const canEdit = canManage && !offline;
    const today = localDate();
    const requestedWeek = weekDays(weekDate ?? today)[0];
    const savedWeeks = offline ? offlinePeriods?.filter(period => period.kind === 'menu') ?? [] : [];
    const savedWeek = selectSavedPeriod(savedWeeks, period => Boolean(weekDate) && period.start === requestedWeek);
    const adjacent = adjacentSavedPeriods(savedWeeks, savedWeek);
    const days = weekDays(savedWeek?.start ?? requestedWeek);
    const start = days[0];
    const end = days[6];
    const metricsEnd = end > today ? today : end;
    const savedMetrics = offline ? offlinePeriods?.find(period => period.kind === 'menuMetrics' && period.start === start) : undefined;

    const menu = useRemote(weeklyMealsKey(start), signal => api.mealServices(scope!, {
        school: school!.id, start_date: start, end_date: end,
    }, signal), Boolean(scope && school && !editor && (!offline || offlinePeriods)), 60000);
    const metrics = useRemote(savedMetrics?.key ?? `menu/${start}/${metricsEnd}`, signal => api.all(
        () => api.mealMetrics(scope!, { school: school!.id, start_date: start, end_date: metricsEnd }, signal),
        { scope, signal }), Boolean(scope && school && can('forecast') && (offline ? savedMetrics : start <= metricsEnd)));
    const refreshMenu = menu.refresh;
    const refreshMetrics = metrics.refresh;
    useEffect(() => {
        if (operations.revision && !offline) {
            refreshMenu();
            refreshMetrics();
        }
    }, [operations.revision, offline, refreshMenu, refreshMetrics]);

    function changeWeek(offset: number) {
        const next = offline ? (offset < 0 ? adjacent.previous : adjacent.next)?.start : addDays(start, offset);
        if (!next) return;
        setSaved(false);
        setWeekDate(next);
    }

    async function save(draft: Omit<MealServiceInput, 'school'>) {
        if (!scope || !school || !canEdit) throw new Error('Conecte-se com uma conta de gestão para salvar.');
        const meal = editor?.meal
            ? await api.updateMealPreparations(scope, editor.meal.id, draft.preparations)
            : await api.createMealService(scope, { ...draft, school: school.id });
        setWeekDate(meal.date);
        setEditor(undefined);
        setSaved(true);
    }

    const forecasts = new Map((!offline || savedMetrics ? metrics.data : undefined)?.map(meal => [meal.id, meal.total_forecast_plates]));
    const meals = [...(menu.data ?? [])].filter(meal => meal.status !== 'CANCELLED')
        .sort((first, second) => first.scheduled_time.localeCompare(second.scheduled_time));
    const pending = operations.entries.filter(entry => !entry.confirmed);
    const conflicts = pending.filter(entry => entry.error);

    return (
        <View style={styles.screen}>
            <Header name="Cardápio da semana" right={null} containerStyle={styles.header} titleStyle={styles.title} />
            <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
                <PeriodSelector
                    periodo={`${dateLabel(start)} a ${dateLabel(end)}`}
                    labelAnterior="Semana anterior" labelProximo="Próxima semana"
                    onAnterior={() => changeWeek(-7)} onProximo={() => changeWeek(7)}
                    disablePrevious={offline && !adjacent.previous} disableNext={offline && !adjacent.next}
                />
                {savedWeek && menu.data && <Text style={styles.saved}>Salvo em {dateTimeLabel(savedWeek.written)}</Text>}
                {canEdit && <Button label="Adicionar cardápio" onPress={() => { setSaved(false); setEditor({}); }} />}
                {canManage && offline && <Banner mensagem="Conecte-se para adicionar ou editar cardápios." />}
                {saved && <Text style={styles.success} accessibilityLiveRegion="polite">Cardápio salvo.</Text>}
                {operations.available && !operations.ready && !operations.error && (
                    <ActivityIndicator accessibilityLabel="Carregando registros da cozinha" />
                )}
                {operations.error && (
                    <>
                        <Banner tipo="erro" mensagem={operations.error} />
                        {!operations.ready && <Button label="Tentar carregar registros" onPress={operations.reload} />}
                    </>
                )}
                {!!pending.length && (
                    <Banner titulo="Registros da cozinha" mensagem={!operations.supportsOffline
                        ? 'A API precisa ser atualizada para receber os registros pendentes.'
                        : operations.busy && !offline ? 'Sincronizando registros com a escola…'
                            : `${pending.length} ${pending.length === 1 ? 'registro pendente' : 'registros pendentes'} no aparelho.`} />
                )}
                {offline && operations.available && !operations.supportsOffline && (
                    <Banner mensagem="Conecte-se a uma API atualizada para habilitar os registros offline da cozinha." />
                )}
                {conflicts.map(entry => (
                    <View key={actionKey(entry)} style={styles.conflict}>
                        <Banner tipo="alerta"
                            titulo={`${mealTypes[entry.mealType]} · ${dateLabel(entry.date)} · ${entry.scheduledTime.slice(0, 5)}`}
                            mensagem={`${mealActions[entry.action].label}: ${entry.error}`} />
                        {!offline && operations.supportsOffline && (
                            <Button label="Tentar enviar novamente" disabled={operations.busy} onPress={() => void operations.retry(entry)} />
                        )}
                        <Button label="Descartar pendências desta refeição" disabled={operations.busy}
                            onPress={() => Alert.alert('Descartar pendências?', 'As etapas ainda pendentes desta refeição serão removidas do aparelho.', [
                                { text: 'Voltar', style: 'cancel' },
                                { text: 'Descartar', style: 'destructive', onPress: () => void operations.discard(entry.mealId) },
                            ])} />
                    </View>
                ))}
                {((offline && !offlinePeriods) || (menu.loading && !menu.data)) && (
                    <ActivityIndicator accessibilityLabel="Carregando cardápio" />
                )}
                {menu.error && (
                    <>
                        <Banner tipo={offline ? 'info' : 'erro'} mensagem={menu.error.message} />
                        {!offline && <Button label="Tentar novamente" onPress={menu.refresh} />}
                    </>
                )}
                {menu.data && days.map(day => (
                    <MenuDayCard
                        key={day}
                        dia={dateLabel(day)}
                        refeicoes={meals.filter(meal => meal.date === day).map(meal => {
                            const state = mealOperationState(meal.status, operations.entries.filter(entry => entry.mealId === meal.id));
                            return {
                                id: meal.id,
                                nome: mealTypes[meal.meal_type],
                                horario: meal.scheduled_time.slice(0, 5),
                                preparacoes: meal.preparations ?? [],
                                planejamento: forecasts.get(meal.id),
                                situacao: operations.available ? mealStatuses[state.status] : undefined,
                                pendente: Boolean(state.pending),
                                operacao: operations.available && state.action && meal.date <= today
                                    ? { label: mealActions[state.action].label, run: () => void operations.record(meal),
                                        disabled: !operations.ready || operations.busy ||
                                            (!operations.supportsOffline && (offline || state.pending > 0)) }
                                    : undefined,
                                editar: canEdit && state.status === 'PLANNED' && !state.pending
                                    ? () => { setSaved(false); setEditor({ meal }); }
                                    : undefined,
                            };
                        })}
                    />
                ))}
            </ScrollView>
            {editor && canManage && (
                <AdicionarCardapio
                    initialDate={today >= start && today <= end ? today : start}
                    meal={editor.meal}
                    offline={offline}
                    onSalvar={save}
                    onVoltar={() => setEditor(undefined)}
                />
            )}
        </View>
    );
}
