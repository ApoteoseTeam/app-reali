import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { initialWindowMetrics, SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { api, SessionProvider, useSession } from './session/provider';
import { mealTypes } from './api/reali';
import { AISettingsProvider } from './ai/AISettings';
import { modelStorage } from './ai/modelStorage';
import { prepareOfflineData } from './offline/sync';
import { colors } from './theme/colors';
import { SafeModal } from './components/SafeModal/SafeModal';
import { useRemote } from './hooks/useRemote';
import { dateLabel, localDate, weekDays } from './services/dates';
import TelaInicial from './screens/TelaInicial/TelaInicial';
import CardapioGestao from './screens/CardapioGestao/CardapioGestao';
import Login from './screens/loginCadastro/loginCadastro';
import Home from './screens/HomeGestao/Home';
import HomeCozinha from './screens/HomeCozinha/HomeCozinha';
import PerfilUsuario from './screens/PerfilUsuario/PerfilUsuario';
import Cardapio from './screens/CardapioCozinha/CardapioCozinha';
import Relatorio from './screens/Relatorio/Relatorio';
import TelaAssistente from './screens/TelaAssistente/TelaAssistente';
import Historico from './screens/Historico/Historico';
import ConfiguracoesIA from './screens/ConfiguracoesIA/ConfiguracoesIA';
import SelecionarContexto from './screens/SelecionarContexto/SelecionarContexto';
import { BottomTabs } from './components/BottomTabs/BottomTabs';

type Screen = 'home' | 'perfil' | 'cardapio' | 'relatorio' | 'historico' | 'assistente' | 'configuracoesIA';

function SignedIn() {
  const [requestedScreen, setScreen] = useState<Screen>('home');
  const [showContext, setShowContext] = useState(false);
  const [settingsBack, setSettingsBack] = useState<Screen>('perfil');
  const [prepared, setPrepared] = useState<{ verifiedAt: number; complete: boolean }>();
  const { me, workspace, selecting, offline, verifiedAt, can } = useSession();

  // Permissões
  const canOpenMenu =
    can('manage_meals') ||
    can('prepare');

  const canOpenReports = can('analytics_reports');
  const canOpenHistory = can('meal_history');

  const allowed: Record<Screen, boolean> = {
    home: true,
    perfil: true,
    configuracoesIA: true,
    cardapio: canOpenMenu,
    historico: canOpenHistory,
    relatorio: canOpenReports,
    assistente: can('realinova_full') || can('realinova_limited'),
  };

  const screen = allowed[requestedScreen] ? requestedScreen : 'home';

  const open = (target: Screen) => allowed[target] ? () => setScreen(target) : undefined;

  const home = () => setScreen('home');
  const profile = () => setScreen('perfil');

  const cardapio = open('cardapio');
  const report = open('relatorio');
  const history = open('historico');
  const assistant = open('assistente');

  // Estado da aba ativa
  const activeTab =
    screen === 'perfil'
      ? 'perfil'
      : screen === 'cardapio'
        ? 'cardapios'
        : screen === 'relatorio'
          ? 'relatorios'
          : screen === 'historico'
            ? 'historico'
            : 'home';


  // Rodapé compartilhado
  const withTabs = (
    content: ReactNode,
  ) => (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1 }}>
        {content}
      </View>

      <BottomTabs
        activeTab={activeTab}
        showRelatorios={canOpenReports}
        showHistorico={canOpenHistory}
        showPerfil
        showCardapios={canOpenMenu}
        onHomePress={home}
        onRelatoriosPress={report}
        onCardapiosPress={cardapio}
        onHistoricoPress={history}
        onPerfilPress={profile}
      />
    </View>
  );

  const showIndicators = can('indicators');
  const showForecast = can('forecast');
  const kitchenLayout = can('prepare') && !can('manage_meals');
  const scope = workspace?.scope;
  const school = workspace?.school;

  const today = localDate();
  const query = { school: school?.id, date: today };

  const dashboard = useRemote('dashboard/' + today, signal => api.dashboard(scope!, query, signal),
    Boolean(scope && school && showIndicators && screen === 'home'), 60000);

  const days = weekDays(today);
  const end = days[6] > today ? today : days[6];

  const menu = useRemote(`menu/${days[0]}/${end}`, signal => api.all(
    () => api.mealMetrics(scope!, { school: school?.id, start_date: days[0], end_date: end }, signal),
    { scope, signal }), Boolean(scope && school && screen === 'cardapio'));
  const error = dashboard.error?.message ?? menu.error?.message;
  const workspaceRef = useRef(workspace);

  useEffect(() => { workspaceRef.current = workspace; }, [workspace]);
  useEffect(() => {
    const current = workspaceRef.current;
    if (offline || !current?.storagePrefix) return;
    const controller = new AbortController();
    void prepareOfflineData(current, controller.signal).catch(() => false).then(complete => {
      if (!controller.signal.aborted) setPrepared({verifiedAt,complete});
    });
    return () => controller.abort();
  }, [offline, verifiedAt, workspace?.key]);

  useEffect(() => {
    if (error && !offline) Alert.alert('Não foi possível carregar os dados', error);
  }, [error, offline]);

  const openSettings = (from: Screen) => {
    setSettingsBack(from);
    setScreen('configuracoesIA');
  };

  if (screen === 'configuracoesIA') {
    return <ConfiguracoesIA onBack={() => setScreen(settingsBack)} />;
  }
  if (screen === 'assistente') {
    return <TelaAssistente onVoltar={home} onSettings={() => openSettings('assistente')} />;
  }
  if (screen === 'perfil') {
    const closeContext = () => { if (!selecting) setShowContext(false); };
    const preparation = offline ? 'Consultando dados salvos' : !workspace?.storagePrefix ? undefined
      : prepared?.verifiedAt !== verifiedAt ? 'Preparando dados para uso offline…'
      : prepared.complete ? 'Dados do período atual preparados para uso offline' : 'Alguns dados ainda estão indisponíveis offline';
    return withTabs(<>
      <PerfilUsuario onVoltar={home} onSelecionarContexto={offline ? undefined : () => setShowContext(true)}
        onConfiguracoesIA={() => openSettings('perfil')} statusOffline={preparation} />
      {!offline && showContext && <SafeModal visible animationType="slide" onRequestClose={closeContext}>
        <SelecionarContexto onCancel={closeContext} onComplete={() => setShowContext(false)} />
      </SafeModal>}
    </>);
  }

  if (screen === 'cardapio') {
    const menuProps = {
      periodo: `${dateLabel(days[0])} a ${dateLabel(days[6])}`,

      dias: days.map(day => {
        const meals =
          menu.data?.filter(
            item => item.reference_date === day,
          ) ?? [];

        return {
          dia: dateLabel(day),

          refeicoes: meals.map(item => ({
            nome: mealTypes[item.meal_type],
            preparacoes: [],
          })),

          planejamento:
            showForecast && meals.length === 1
              ? meals[0].total_forecast_plates ?? undefined
              : undefined,
        };
      }),

      onInicioPress: home,
    };
    return withTabs(<View style={offlineStyles.screen}>
      {offline && menu.error && <Text style={offlineStyles.banner}>{menu.error.message}</Text>}
      {kitchenLayout ? <Cardapio {...menuProps} onPerfilPress={profile} onHistoricoPress={history} />
        : <CardapioGestao {...menuProps} onRelatoriosPress={report} onHistoricoPress={history} />}
    </View>);
  }

  if (screen === 'historico') {
    return withTabs(<Historico />);
  }

  if (screen === 'relatorio') {
    return withTabs(<Relatorio />);
  }

  const data = dashboard.data;
  const meal = data?.meal_services[0];
  const name = me?.user.full_name || me?.user.email || '—';

  if (kitchenLayout && showIndicators) {
    return withTabs(
      <HomeCozinha
        nome={name}
        dataTurno={dateLabel(data?.reference_date ?? today)}
        presentes={data?.total_student_entries}
        totalPlanejado={data?.total_forecast_plates}
        showForecast={showForecast}
        onPerfilPress={profile}
        onCardapioPress={cardapio}
        onHistoricoPress={history}
        onRelatoriosPress={report}
        onAssistentePress={assistant}
      />,
    );
  }

  return withTabs(
    <Home
      onAssistentePress={assistant}
      profilePhoto={me?.user.profile_photo}
      onPerfilPress={profile}
      showIndicators={showIndicators}
      onCardapioPress={cardapio}
      onRelatoriosPress={report}
      onHistoricoPress={history}
      resumo={{
        nome: name,
        escola: school?.name ?? '—',
        data: dateLabel(data?.reference_date ?? today),
        alunos: data?.total_student_entries ?? null,
        refeicoesServidas:
          data?.total_served_plates ?? null,
        refeicao: meal
          ? mealTypes[meal.meal_type]
          : 'Sem refeição registrada',
        cardapio: showForecast
          ? (
            meal?.total_forecast_plates == null
              ? 'Previsão indisponível'
              : `Previsão: ${meal.total_forecast_plates} pratos`
          )
          : undefined,
        consumo:
          meal?.total_served_plates == null
            ? 'Sem contagem'
            : `${meal.total_served_plates} pratos servidos`,
        aviso: offline && dashboard.error
          ? dashboard.error.message
          : data?.calculated_at
          ? `Atualizado em ${new Date(
            data.calculated_at,
          ).toLocaleString('pt-BR')}`
          : 'Sem atualização registrada.',
      }}
    />,
  );
}

function SessionScreen() {
  const { status, me, workspace, error, offline } = useSession();
  const hasSchool = Boolean(workspace?.school);

  useEffect(() => {
    if (error && (status !== 'AUTHENTICATED' || hasSchool)) Alert.alert('Reali', error);
  }, [error, status, hasSchool]);

  if (status === 'AUTHENTICATED') {
    if (!workspace?.school) return <SelecionarContexto key={me?.user.id} />;
    return <View style={offlineStyles.screen}>
      {offline && <Text accessibilityLiveRegion="polite" style={offlineStyles.banner}>Modo offline · Dados salvos no aparelho</Text>}
      <SignedIn key={workspace.key} />
    </View>;
  }
  return <SignedOut sessionExpired={status === 'SESSION_EXPIRED'} />;
}

function SignedOut({ sessionExpired }: { sessionExpired: boolean }) {
  const [showLogin, setShowLogin] = useState(false);
  const [aiScreen, setAIScreen] = useState<'settings' | 'chat' | null>(null);
  const openSettings = modelStorage.supported ? () => setAIScreen('settings') : undefined;
  if (aiScreen === 'settings') {
    return <ConfiguracoesIA onBack={() => setAIScreen(null)} onLocalChat={() => setAIScreen('chat')} />;
  }
  if (aiScreen === 'chat') {
    return <TelaAssistente localOnly onVoltar={() => setAIScreen('settings')} onSettings={() => setAIScreen('settings')} />;
  }
  if (showLogin || sessionExpired) return <Login onConfiguracoesIA={openSettings} />;
  return <TelaInicial onEntrar={() => setShowLogin(true)} onConfiguracoesIA={openSettings} />;
}

export default function App() {
  return <SafeAreaProvider initialMetrics={initialWindowMetrics}>
    <StatusBar style="dark" />
    <SafeAreaView style={appStyles.safeArea}>
      <AISettingsProvider><SessionProvider><SessionScreen /></SessionProvider></AISettingsProvider>
    </SafeAreaView>
  </SafeAreaProvider>;
}

const appStyles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.white },
});

const offlineStyles = StyleSheet.create({
  screen: { flex: 1 },
  banner: { backgroundColor: colors.surfaceLight, color: colors.primary, padding: 8, textAlign: 'center' },
});



