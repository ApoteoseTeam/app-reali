import { mealTypes, type ChatSource, type DailyMetrics, type MealService, type MealType, type Range } from '../api/reali';
import { savedPeriods } from '../offline/periods';
import type { OfflineEntry } from '../offline/periods';
import { isOfflineLeaseValid } from '../offline/policy';
import { addDays, dateLabel, dateTimeLabel, localDate, monthRange, weekDays } from '../services/dates';
import type { Workspace } from '../session/provider';

type Answer = { content: string; sources?: ChatSource[] };
type Reader = {
    entries(prefix: string): Promise<OfflineEntry[]>;
    read<T>(key: string): Promise<T | undefined>;
};
type Metric = 'total_student_entries' | 'total_served_plates' | 'total_forecast_plates';

const metricDetails: Record<Metric, { label: string; capability: string; source: string }> = {
    total_student_entries: { label: 'entradas registradas', capability: 'indicators', source: 'CACHED_STUDENT_COUNTS' },
    total_served_plates: { label: 'pratos servidos', capability: 'meal_history', source: 'CACHED_PLATE_COUNTS' },
    total_forecast_plates: { label: 'pratos previstos', capability: 'forecast', source: 'CACHED_FORECASTS' },
};
const unavailable = { content: 'O aparelho ainda não tem os dados solicitados para esse período. Conecte-se para atualizar os dados da escola.' };
const expired = { content: 'Entre com uma conta da escola e com acesso offline válido para consultar os dados salvos.' };
const redirectToApp = { content: 'Posso ajudar com o app Reali. O que você quer fazer no aplicativo?' };

export function canReadSchoolOffline(workspace: Workspace | null, verifiedAt: number) {
    return Boolean(workspace?.school && workspace.storagePrefix && !workspace.scope.signal?.aborted
        && (workspace.member.capabilities?.includes('realinova_full') || workspace.member.capabilities?.includes('realinova_limited'))
        && isOfflineLeaseValid(verifiedAt));
}

function questionPeriod(text: string, today: string, menu: boolean): Range | undefined {
    const date = text.match(/\b(\d{4}-\d{2}-\d{2}|\d{2}\/\d{2}\/\d{4})\b/g);
    if (date) {
        const dates = date.map(value => value.includes('/') ? value.split('/').reverse().join('-') : value);
        if (dates.length > 2 || dates.some(value => {
            const parsed = Date.parse(value);
            return !Number.isFinite(parsed) || new Date(parsed).toISOString().slice(0, 10) !== value;
        })) return;
        return { start_date: dates[0], end_date: dates.at(-1)! };
    }
    if (/\b\d{1,2}\/\d{1,2}\b|\b(segunda-feira|terca-feira|quarta-feira|quinta-feira|sexta-feira|sabado|domingo)\b/.test(text)) return;
    const last = text.match(/\bultimos\s+(\d+)\s+dias\b/);
    if (last) {
        const count = Number(last[1]);
        if (count < 1 || count > 30) return;
        return { start_date: addDays(today, 1 - count), end_date: today };
    }
    if (/\bsemana\b/.test(text)) {
        const offset = /semana passada|ultima semana/.test(text) ? -7 : /proxima semana|semana que vem/.test(text) ? 7 : 0;
        if (/\b(retrasada|retrasado)\b/.test(text)) return;
        const days = weekDays(addDays(today, offset));
        return { start_date: days[0], end_date: !menu && !offset ? today : days[6] };
    }
    if (/\bmes\b/.test(text)) {
        const current = today.slice(0, 7);
        if (/mes passado|ultimo mes/.test(text)) return monthRange(addDays(current + '-01', -1).slice(0, 7));
        if (/\b(proximo|retrasado)\b/.test(text)) return;
        return { start_date: current + '-01', end_date: menu ? monthRange(current).end_date : today };
    }
    if (/\b(ano|trimestre|bimestre|semestre|comparar|comparacao)\b/.test(text)) return;
    const day = /\banteontem\b/.test(text) ? addDays(today, -2) : /\bontem\b/.test(text) ? addDays(today, -1)
        : /\bamanha\b/.test(text) ? addDays(today, 1) : today;
    return { start_date: day, end_date: day };
}

const rangeLabel = ({ start_date, end_date }: Range) =>
    start_date === end_date ? dateLabel(start_date) : `${dateLabel(start_date)} a ${dateLabel(end_date)}`;

export async function answerSchoolOffline(
    question: string, workspace: Workspace | null, verifiedAt: number, reader: Reader, today = localDate(),
): Promise<Answer | undefined> {
    const text = question.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').trim();
    if (/^(bom dia|boa tarde|boa noite|oi|ola)[?!.]*$/.test(text)) {
        const greeting = text.replace(/[?!.]+$/, '');
        const reply = greeting === 'ola' || greeting === 'oi' ? 'Olá' : greeting[0].toUpperCase() + greeting.slice(1);
        return { content: `${reply}! Como posso ajudar você a usar o Reali?` };
    }
    const aboutApp = /\b(app|aplicativo|reali|realinova|offline|perfil|login|senha|cardapios?|merenda|cozinha|refeic(?:ao|oes)|previs(?:ao|oes)|preparo|distribuicao|historico|pdf|relatorios?|indicadores?|sincroniz(?:ar|acao)|dados salvos|periodos salvos|alimentacao escolar)\b/.test(text);
    if (/\b(onde|como|ver|consultar)\b.*\bperiodos salvos\b/.test(text)) {
        return { content: 'No Reali, abra Perfil → Acesso offline → Ver períodos salvos.' };
    }
    if (/\b(como|em que)\b.*\breali\b.*\bajuda(?:r)?\b.*\bcozinha\b/.test(text)) {
        return { content: 'Em Cardápio, a cozinha consulta preparações e quantidades. Na mesma tela, pode registrar o preparo, a distribuição e a finalização da refeição.' };
    }
    if (/^(como|o que e|o que significa|por que|me explique|sugira|crie)\b/.test(text)) {
        return aboutApp ? undefined : redirectToApp;
    }
    const menu = /\bcardapios?\b|\bqual (?:e a |vai ser a )?merenda\b|\bo que (?:tem|vai ter) (?:de|no) almoco\b/.test(text);
    const presence = /\b(alunos? (?:unicos?|distintos?)|presenca individual|nomes? (?:dos|de) alunos|desperdicio|sobras|faltaram|saidas?|ausencias?)\b/.test(text);
    const metrics: Metric[] = [];
    if (/\balunos?\b|\bentradas?\b|\b(compareceram|presenca)\b/.test(text)) metrics.push('total_student_entries');
    if (/\bprev(?:is(?:ao|oes)|ist[oa]s?)\b/.test(text)) metrics.push('total_forecast_plates');
    if (/\bpratos?\b/.test(text) && /\b(servid[oa]s?|distribuid[oa]s?|entregues?)\b/.test(text)) {
        metrics.push('total_served_plates');
    }
    if (!menu && !metrics.length && !presence && !/\b(relatorios?|indicadores?|dados da escola|contagens?|pratos?)\b/.test(text)) {
        return aboutApp ? undefined : redirectToApp;
    }
    if (presence) return { content: 'As cópias do Reali incluem contagens de entradas, pratos servidos, previsões e cardápios conforme o perfil. Elas não permitem identificar alunos únicos, ausências, saídas, nomes ou desperdício.' };
    if (!canReadSchoolOffline(workspace, verifiedAt)) return expired;
    if (/\b(outras? escolas?|todas as escolas|comparar escolas)\b/.test(text)) {
        return { content: 'A consulta offline usa os dados da escola selecionada. Conecte-se para trocar de escola ou fazer comparações autorizadas.' };
    }
    const { school, member, storagePrefix: prefix } = workspace!;
    const caps = member.capabilities ?? [];
    if ((!menu && metrics.length !== 1) || (menu && metrics.length)) {
        return { content: 'Qual informação deseja consultar? Pergunte por entradas de alunos, pratos servidos, pratos previstos ou cardápio, um por vez.' };
    }
    const meal = (Object.keys(mealTypes) as MealType[]).find(type => {
        const label = mealTypes[type].toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');
        return new RegExp('\\b' + label + '\\b').test(text);
    });
    if (!menu && meal) return { content: 'A consulta offline de indicadores soma todas as refeições da escola. Para filtrar por tipo de refeição, consulte o Histórico ou use o RealInova online.' };
    if (menu ? !caps.includes('manage_meals') && !caps.includes('prepare')
        : !caps.includes(metricDetails[metrics[0]].capability)) {
        return { content: 'Seu perfil não pode consultar essa informação.' };
    }
    const period = questionPeriod(text, today, menu);
    if (!period || period.end_date < period.start_date || period.end_date > addDays(period.start_date, 30)
        || (!menu && period.end_date > today)) {
        return { content: 'Informe um período válido. Exemplos: hoje, ontem, esta semana, semana passada ou uma data no formato DD/MM/AAAA.' };
    }
    if (!menu && member.role === 'COOK' && period.start_date < addDays(today, -29)) {
        return { content: 'O perfil de cozinha pode consultar indicadores dos últimos 30 dias.' };
    }

    try {
        const periods = savedPeriods(await reader.entries(prefix!));
        const { start_date: start, end_date: end } = period;
        const inPeriod = (day: string) => day >= start && day <= end;
        if (menu) {
            const weeks = periods.filter(item => item.kind === 'menu').filter(item => item.start <= end && item.end >= start);
            const loaded = await Promise.all(weeks.map(async item => ({ item, data: await reader.read<MealService[]>(prefix! + item.key) })));
            const available = loaded.filter(row => Array.isArray(row.data));
            if (!canReadSchoolOffline(workspace, verifiedAt)) return expired;
            if (!available.length) return unavailable;
            const complete = Array.from({ length: 1 + Math.round((Date.parse(end) - Date.parse(start)) / 86400000) },
                    (_, offset) => addDays(start, offset)).every(day => available.some(row => day >= row.item.start && day <= row.item.end));
            const meals = available.flatMap(row => row.data!)
                .filter(row => row.school === school!.id && inPeriod(row.date) && row.status !== 'CANCELLED' && (!meal || row.meal_type === meal))
                .sort((a, b) => a.date.localeCompare(b.date) || a.scheduled_time.localeCompare(b.scheduled_time));
            const intro = `Cardápio de ${school!.name} · ${rangeLabel(period)}. ${complete ? '' : 'Parte do período ainda não está salva. '}`;
            const details = meals.slice(0, 12).map(row => {
                const preparations = row.preparations?.map(item => `${item.name} (${Number(item.quantity).toLocaleString('pt-BR')} ${item.unit})`).join(', ');
                return `${dateLabel(row.date)} · ${mealTypes[row.meal_type]}: ${preparations || 'preparações não cadastradas'}`;
            });
            return {
                content: [intro.trim(), ...details, meals.length > 12 ? 'Há outras refeições. Consulte um período menor ou abra o Cardápio.'
                    : !meals.length ? 'Nenhuma refeição correspondente nas semanas baixadas.' : ''].filter(Boolean).join('\n'),
                sources: available.map(({ item }, index) => ({
                    ref: index + 1, type: 'CACHED_MENU', period: { start_date: item.start, end_date: item.end },
                })),
            };
        }

        const candidates = periods.filter(item => item.kind === 'chatMetrics');
        const saved = candidates.find(item => item.start <= start && item.end >= end)
            ?? candidates.find(item => item.start <= end && item.end >= start);
        if (!saved) return unavailable;
        const rows = await reader.read<DailyMetrics[]>(prefix! + saved.key);
        if (!canReadSchoolOffline(workspace, verifiedAt)) return expired;
        const field = metrics[0];
        const observed = rows?.filter(row => row.school === school!.id && inPeriod(row.reference_date)) ?? [];
        if (!observed.length) return unavailable;
        const days = new Map(observed.filter(row => typeof row[field] === 'number' && Number.isFinite(row[field]))
            .map(row => [row.reference_date, row]));
        if (!days.size) {
            return { content: `Nenhum valor de ${metricDetails[field].label} para ${rangeLabel(period)} na cópia de ${school!.name}, salva em ${dateTimeLabel(saved.written)}.` };
        }
        const expected = 1 + Math.round((Date.parse(end) - Date.parse(start)) / 86400000);
        const values = [...days.values()];
        const total = values.reduce((sum, row) => sum + row[field]!, 0);
        const coverage = days.size < expected ? ` Total parcial: ${days.size} de ${expected} dias com dados.` : '';
        const caveat = field === 'total_student_entries' ? ' São registros de entrada, não uma contagem de alunos distintos.' : '';
        const stale = values.some(row => row.stale || ['PROVISIONAL', 'PARTIAL'].includes(row.data_status ?? ''))
            ? ' Alguns indicadores ainda podiam mudar no servidor.' : '';
        return {
            content: `${school!.name} · ${rangeLabel(period)}: ${total.toLocaleString('pt-BR')} ${metricDetails[field].label}.${coverage}${caveat}${stale} Cópia salva em ${dateTimeLabel(saved.written)}.`,
            sources: [{ ref: 1, type: metricDetails[field].source,
                period: { start_date: saved.start > start ? saved.start : start, end_date: saved.end < end ? saved.end : end } }],
        };
    } catch {
        return { content: 'Não foi possível ler os dados salvos desta escola. Conecte-se para atualizar a cópia local.' };
    }
}
