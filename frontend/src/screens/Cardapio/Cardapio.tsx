import { useState } from 'react';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';

import { mealTypes, weeklyMealsKey, type MealService, type MealServiceInput } from '../../api/reali';
import { Banner } from '../../components/Banner/Banner';
import { Button } from '../../components/Button/Button';
import { MenuDayCard } from '../../components/MenuDayCard/MenuDayCard';
import { PeriodSelector } from '../../components/PeriodSelector/PeriodSelector';
import { Header } from '../../components/header/header';
import { useRemote } from '../../hooks/useRemote';
import { addDays, dateLabel, localDate, weekDays } from '../../services/dates';
import { api, useSession } from '../../session/provider';
import AdicionarCardapio from '../AdicionarCardapio/AdicionarCardapio';
import { styles } from './styles';

export default function Cardapio() {
    const { workspace, can, offline } = useSession();
    const [weekDate, setWeekDate] = useState<string>();
    const [editor, setEditor] = useState<{ meal?: MealService }>();
    const [saved, setSaved] = useState(false);
    const school = workspace?.school;
    const scope = workspace?.scope;
    const canManage = can('manage_meals');
    const canEdit = canManage && !offline;
    const today = localDate();
    const days = weekDays(weekDate ?? today);
    const start = days[0];
    const end = days[6];
    const metricsEnd = end > today ? today : end;

    const menu = useRemote(weeklyMealsKey(start), signal => api.mealServices(scope!, {
        school: school!.id, start_date: start, end_date: end,
    }, signal), Boolean(scope && school && !editor), 60000);
    const metrics = useRemote(`menu/${start}/${metricsEnd}`, signal => api.all(
        () => api.mealMetrics(scope!, { school: school!.id, start_date: start, end_date: metricsEnd }, signal),
        { scope, signal }), Boolean(scope && school && can('forecast') && start <= metricsEnd));

    function changeWeek(offset: number) {
        setSaved(false);
        setWeekDate(addDays(start, offset));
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

    const forecasts = new Map(metrics.data?.map(meal => [meal.id, meal.total_forecast_plates]));
    const meals = [...(menu.data ?? [])].filter(meal => meal.status !== 'CANCELLED')
        .sort((first, second) => first.scheduled_time.localeCompare(second.scheduled_time));

    return (
        <View style={styles.screen}>
            <Header name="Cardápio da semana" right={null} containerStyle={styles.header} titleStyle={styles.title} />
            <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
                <PeriodSelector
                    periodo={`${dateLabel(start)} a ${dateLabel(end)}`}
                    labelAnterior="Semana anterior" labelProximo="Próxima semana"
                    onAnterior={() => changeWeek(-7)} onProximo={() => changeWeek(7)}
                />
                {canEdit && <Button label="Adicionar cardápio" onPress={() => { setSaved(false); setEditor({}); }} />}
                {canManage && offline && <Banner mensagem="Conecte-se para adicionar ou editar cardápios." />}
                {saved && <Text style={styles.success} accessibilityLiveRegion="polite">Cardápio salvo.</Text>}
                {menu.loading && !menu.data && <ActivityIndicator accessibilityLabel="Carregando cardápio" />}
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
                        refeicoes={meals.filter(meal => meal.date === day).map(meal => ({
                            id: meal.id,
                            nome: mealTypes[meal.meal_type],
                            horario: meal.scheduled_time.slice(0, 5),
                            preparacoes: meal.preparations ?? [],
                            planejamento: forecasts.get(meal.id),
                            editar: canEdit && meal.status === 'PLANNED'
                                ? () => { setSaved(false); setEditor({ meal }); }
                                : undefined,
                        }))}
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
