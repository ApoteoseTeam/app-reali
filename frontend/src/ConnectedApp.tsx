import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Alert, Platform, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { initialWindowMetrics, SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { api, SessionProvider, useSession } from './session/provider';
import { mealTypes } from './api/reali';
import { AISettingsProvider } from './ai/AISettings';
import { modelStorage } from './ai/modelStorage';
import { prepareOfflineData } from './offline/sync';
import { savedPeriods, selectSavedPeriod, type SavedPeriod } from './offline/periods';
import { offlineLease } from './offline/policy';
import { offlineStore } from './offline/storage';
import { colors } from './theme/colors';
import { SafeModal } from './components/SafeModal/SafeModal';
import { useRemote } from './hooks/useRemote';
import { useMealOperations } from './hooks/useMealOperations';
import { dateLabel, dateTimeLabel, localDate, longDateLabel } from './services/dates';
import TelaInicial from './screens/TelaInicial/TelaInicial';
import Cardapio from './screens/Cardapio/Cardapio';
import Login from './screens/loginCadastro/loginCadastro';
import Home from './screens/HomeGestao/Home';
import HomeCozinha from './screens/HomeCozinha/HomeCozinha';
import PerfilUsuario from './screens/PerfilUsuario/PerfilUsuario';
import Relatorio from './screens/Relatorio/Relatorio';
import TelaAssistente from './screens/TelaAssistente/TelaAssistente';
import Historico from './screens/Historico/Historico';
import ConfiguracoesIA from './screens/ConfiguracoesIA/ConfiguracoesIA';
import SelecionarContexto from './screens/SelecionarContexto/SelecionarContexto';
import { BottomTabs } from './components/BottomTabs/BottomTabs';

type Screen = 'home' | 'perfil' | 'cardapio' | 'relatorio' | 'historico' | 'assistente' | 'configuracoesIA';
type Inventory = { prefix: string; offline: boolean; periods: SavedPeriod[]; error?: boolean };

const phoneBezel = 8;
const phoneFrameWidth = 390 + 2 * phoneBezel;
const phoneFrameHeight = 844 + 2 * phoneBezel;
const phoneMargin = 24;

function SignedIn() {
  const [requestedScreen, setScreen] = useState<Screen>('home');
  const [showContext, setShowContext] = useState(false);
  const [settingsBack, setSettingsBack] = useState<Screen>('perfil');
  const [prepared, setPrepared] = useState<{ verifiedAt: number; complete: boolean }>();
  const [inventory, setInventory] = useState<Inventory>();
  const { me, workspace, selecting, offline, verifiedAt, can } = useSession();
  const mealOperations = useMealOperations();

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
    showProfileTab = true,
  ) => (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1 }}>
        {content}
      </View>

      <BottomTabs
        activeTab={activeTab}
        showRelatorios={canOpenReports}
        showHistorico={canOpenHistory}
        showPerfil={showProfileTab}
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
  const prefix = workspace?.storagePrefix;
  const readInventory = Boolean(prefix && (offline || screen === 'perfil'));
  const currentInventory = inventory?.prefix === prefix && inventory?.offline === offline ? inventory : undefined;
  const periods = currentInventory?.periods;

  useEffect(() => {
    if (!readInventory || !prefix) return;
    let active = true;
    void offlineStore.entries(prefix).then(rows => {
      if (active) setInventory({ prefix, offline, periods: savedPeriods(rows) });
    }).catch(() => {
      if (active) setInventory({ prefix, offline, periods: [], error: true });
    });
    return () => { active = false; };
  }, [readInventory, prefix, offline, prepared, verifiedAt]);

  const today = localDate();
  const savedDashboard = offline && selectSavedPeriod(periods?.filter(period => period.kind === 'dashboard') ?? [],
    period => period.start === today);
  const dashboardDate = savedDashboard ? savedDashboard.start : today;
  const query = { school: school?.id, date: dashboardDate };

  const dashboard = useRemote('dashboard/' + dashboardDate, signal => api.dashboard(scope!, query, signal),
    Boolean(scope && school && showIndicators && screen === 'home' && (!offline || periods)), 60000);

  const error = dashboard.error?.message;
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
        onConfiguracoesIA={() => openSettings('perfil')} statusOffline={preparation}
        offlinePeriods={periods} offlineInventoryError={currentInventory?.error} />
      {!offline && showContext && <SafeModal visible animationType="slide" onRequestClose={closeContext}>
        <SelecionarContexto onCancel={closeContext} onComplete={() => setShowContext(false)} />
      </SafeModal>}
    </>);
  }

  if (screen === 'cardapio') {
    return withTabs(<Cardapio offlinePeriods={periods} operations={mealOperations} />);
  }

  if (screen === 'historico') {
    return withTabs(<Historico offlinePeriods={periods} />);
  }

  if (screen === 'relatorio') {
    return withTabs(<Relatorio offlinePeriods={periods} />);
  }

  const data = dashboard.data;
  const meal = data?.meal_services[0];
  const name = me?.user.full_name || me?.user.email || '—';
  const offlineDashboardNotice = offline && showIndicators ? (
    !periods || dashboard.loading ? 'Carregando dados salvos…'
      : dashboard.error?.message ?? (savedDashboard && data ? `Dados salvos em ${dateTimeLabel(savedDashboard.written)}` : undefined)
  ) : undefined;

  if (kitchenLayout && showIndicators) {
    return withTabs(<>
      {offlineDashboardNotice && <Text style={offlineStyles.banner}>{offlineDashboardNotice}</Text>}
      <HomeCozinha
        nome={name}
        dataTurno={dateLabel(data?.reference_date ?? dashboardDate)}
        isToday={(data?.reference_date ?? dashboardDate) === today}
        presentes={data?.total_student_entries}
        totalPlanejado={data?.total_forecast_plates}
        showForecast={showForecast}
        onPerfilPress={profile}
        onCardapioPress={cardapio}
        onHistoricoPress={history}
        onRelatoriosPress={report}
        onAssistentePress={assistant}
      />
    </>);
  }

  return withTabs(
    <Home
      onAssistentePress={assistant}
      profilePhoto={me?.user.profile_photo}
      onPerfilPress={profile}
      showIndicators={showIndicators}
      resumo={{
        nome: name,
        escola: school?.name ?? '—',
        data: longDateLabel(data?.reference_date ?? dashboardDate),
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
        aviso: offlineDashboardNotice ?? (data?.calculated_at
          ? `Atualizado em ${new Date(
            data.calculated_at,
          ).toLocaleString('pt-BR')}`
          : 'Sem atualização registrada.'),
      }}
    />,
    false,
  );
}

function SessionScreen() {
  const { status, me, workspace, error, offline, verifiedAt } = useSession();
  const hasSchool = Boolean(workspace?.school);

  useEffect(() => {
    if (error && (status !== 'AUTHENTICATED' || hasSchool)) Alert.alert('Reali', error);
  }, [error, status, hasSchool]);

  if (status === 'AUTHENTICATED') {
    if (!workspace?.school) return <SelecionarContexto key={me?.user.id} />;
    return <View style={offlineStyles.screen}>
      {offline && <Text accessibilityLiveRegion="polite" style={offlineStyles.banner}>
        Modo offline · Acesso válido até {dateTimeLabel(verifiedAt + offlineLease)}
      </Text>}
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
  const { width } = useWindowDimensions();
  const isWeb = Platform.OS === 'web';
  const showPhoneFrame = isWeb && width >= phoneFrameWidth + 2 * phoneMargin;

  return <SafeAreaProvider initialMetrics={initialWindowMetrics}>
    <StatusBar style="dark" />
    <View style={[appStyles.root, showPhoneFrame && appStyles.webCanvas]}>
      <SafeAreaView style={[appStyles.safeArea, isWeb && appStyles.webViewport, showPhoneFrame && appStyles.webPhone]}>
        <AISettingsProvider><SessionProvider><SessionScreen /></SessionProvider></AISettingsProvider>
      </SafeAreaView>
    </View>
  </SafeAreaProvider>;
}

const appStyles = StyleSheet.create({
  root: { flex: 1 },
  safeArea: { flex: 1, backgroundColor: colors.white },
  webViewport: { overflow: 'hidden' },
  webCanvas: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: phoneMargin,
    backgroundColor: colors.white,
  },
  webPhone: {
    width: phoneFrameWidth,
    maxHeight: phoneFrameHeight,
    borderWidth: phoneBezel,
    borderColor: '#1A222C',
    borderRadius: 36,
  },
});

const offlineStyles = StyleSheet.create({
  screen: { flex: 1 },
  banner: { backgroundColor: colors.surfaceLight, color: colors.primary, padding: 8, textAlign: 'center' },
});



