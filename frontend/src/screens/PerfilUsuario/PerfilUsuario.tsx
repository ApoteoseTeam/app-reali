import { useRef, useState } from 'react';
import { View, Text, Image, ScrollView, TextInput, TouchableOpacity } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Undo2, Settings, Pencil, CircleUser, Phone, MapPin, Building2, Lock, Database, type LucideIcon } from 'lucide-react-native';
import { Button } from '../../components/Button/Button';
import { IconButton } from '../../components/IconButton/IconButton';
import { Header } from '../../components/header/header';
import { colors } from '../../theme/colors';
import { api, useSession } from '../../session/provider';
import { mealTypes, roleNames } from '../../api/reali';
import { savedPeriodLabel, type SavedPeriod } from '../../offline/periods';
import { offlineLease } from '../../offline/policy';
import { dateTimeLabel } from '../../services/dates';
import { styles } from './styles';
import { LogoutModal } from '../../components/LogoutModal/LogoutModal';

type LinhaProps = {
  icone: LucideIcon;
  texto: string;
  onPress?: () => void;
};


const Linha = ({ icone: Icone, texto, onPress }: LinhaProps) => {
  const conteudo = (
    <>
      <Icone size={20} color={colors.primary} />
      <Text style={styles.lineText}>{texto}</Text>
    </>
  );

  if (onPress) {
    return (
      <TouchableOpacity
        style={styles.line}
        onPress={onPress}
        activeOpacity={0.7}
        accessibilityRole="button"
      >
        {conteudo}
      </TouchableOpacity>
    );
  }

  return <View style={styles.line}>{conteudo}</View>;
};

const periodNames: Record<SavedPeriod['kind'], string> = {
  dashboard: 'Painel', menu: 'Cardápio', menuMetrics: 'Previsão do cardápio', chatMetrics: 'Indicadores do RealInova',
  history: 'Histórico', report: 'Relatório mensal', mealMetrics: 'Relatório diário',
};

export default function PerfilUsuario({
  onVoltar, onSelecionarContexto, onConfiguracoesIA, statusOffline, offlinePeriods, offlineInventoryError,
}: {
  onVoltar?: () => void;
  onSelecionarContexto?: () => void;
  onConfiguracoesIA?: () => void;
  statusOffline?: string;
  offlinePeriods?: SavedPeriod[];
  offlineInventoryError?: boolean;
} = {}) {
  const { me, workspace, signOut, updateProfile, offline, verifiedAt } = useSession();
  const [showSavedPeriods, setShowSavedPeriods] = useState(false);
  const [editor, setEditor] = useState<'profile' | 'password' | null>(null);
  const [name, setName] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const running = useRef(false);
  const role = workspace?.member.role;
  const photo = me?.user.profile_photo;
  const [logoutVisible, setLogoutVisible] = useState(false);

  function openEditor(next: typeof editor) {
    if (running.current) return;
    if (next && offline) {
      setMessage('Conecte-se para alterar o perfil ou a senha.');
      return;
    }
    setName(me?.user.full_name ?? '');
    setCurrentPassword('');
    setPassword('');
    setConfirmation('');
    setMessage('');
    setEditor(next);
  }

  async function run(operation: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setMessage('');
    try {
      await operation();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Não foi possível concluir a operação.');
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  function changePhoto() {
    void run(async () => {
      if (offline) throw new Error('Conecte-se para alterar a foto do perfil.');
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        base64: true,
        quality: 0.6,
      });
      if (result.canceled) return;
      const photo = result.assets[0]?.base64;
      if (!photo) throw new Error('Não foi possível ler a foto selecionada.');
      if (photo.length > 2_000_000) throw new Error('Selecione uma imagem de até 1,5 MB.');
      await updateProfile({ profile_photo: photo });
      setMessage('Foto atualizada.');
    });
  }

  function saveProfile() {
    void run(async () => {
      if (!name.trim()) throw new Error('Informe seu nome.');
      await updateProfile({ full_name: name.trim() });
      setEditor(null);
      setMessage('Perfil atualizado.');
    });
  }

  function savePassword() {
    void run(async () => {
      if (offline) throw new Error('Conecte-se para alterar a senha.');
      if (!currentPassword) throw new Error('Informe sua senha atual.');
      if (password.length < 12) throw new Error('A nova senha deve ter pelo menos 12 caracteres.');
      if (password !== confirmation) throw new Error('As senhas devem coincidir.');
      await api.changePassword(currentPassword, password, confirmation);
      await signOut();
    });
  }

  return (
    <ScrollView style={styles.container} keyboardShouldPersistTaps="handled">
      <View style={styles.topProfile}>
        <View style={styles.topBackground} />

        <Header
          name="MEU PERFIL"
          containerStyle={styles.top}
          titleStyle={styles.title}
          left={
            <IconButton
              icon={Undo2}
              color={colors.white}
              size={24}
              style={styles.topIcon}
              accessibilityLabel="Voltar"
              onPress={() => onVoltar?.()}
            />
          }
          right={<View style={styles.iconSpacer} />}
        />

        <View style={styles.avatarArea}>

          <View style={styles.avatarBorder}>
            <Image
              source={photo ? { uri: 'data:image/jpeg;base64,' + photo } : require('../../assets/foto-de-perfil.jpg')}
              style={styles.avatar} />

          </View>
          <IconButton
            icon={Pencil}
            color={colors.white}
            size={16}
            style={styles.edit}
            accessibilityLabel="Alterar foto"
            onPress={changePhoto}
          />
        </View>
      </View>

      <Text style={styles.name}>{me?.user.full_name || me?.user.email || "—"}</Text>
      <Text style={styles.position}>{role ? roleNames[role] ?? role : "—"}</Text>

      <View style={styles.content}>
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Dados pessoais</Text>
          <Linha icone={CircleUser} texto={me?.user.email ?? "—"} />
          <Linha icone={Phone} texto="—" />
          <Linha icone={MapPin} texto={workspace?.school?.name ?? "—"} />
        </View>

        <View style={[styles.card, styles.cardAccount]}>
          <Text style={styles.cardTitle}>Minha conta</Text>
          {onSelecionarContexto && (
            <Linha icone={Building2} texto="Trocar organização ou escola" onPress={onSelecionarContexto} />
          )}
            {onConfiguracoesIA && <Linha icone={Settings} texto="Inteligência Artificial" onPress={onConfiguracoesIA} />}
          <Linha
            icone={Settings}
            texto="Editar perfil"
            onPress={() => openEditor('profile')}
          />
          <Linha
            icone={Lock}
            texto="Editar senha"
            onPress={() => openEditor('password')}
          />
        </View>

        {statusOffline && (
          <View style={styles.card}>
            <Text accessibilityRole="header" style={styles.cardTitle}>Acesso offline</Text>
            <Text style={styles.offlineLabel}>Válido até {dateTimeLabel(verifiedAt + offlineLease)}</Text>
            <Text style={styles.offlineDetail}>{statusOffline}</Text>
            {offlineInventoryError ? (
              <Text accessibilityRole="alert" style={styles.offlineDetail}>Não foi possível consultar os dados salvos.</Text>
            ) : offlinePeriods?.length ? (
              <>
                <Text style={styles.offlineDetail}>
                  Última atualização no aparelho em {dateTimeLabel(offlinePeriods[0].written)}
                </Text>
                <TouchableOpacity style={[styles.line, styles.offlineToggle]} accessibilityRole="button"
                  accessibilityState={{ expanded: showSavedPeriods }}
                  onPress={() => setShowSavedPeriods(value => !value)}>
                  <Database size={20} color={colors.primary} accessible={false} />
                  <Text style={styles.lineText}>{showSavedPeriods ? 'Ocultar períodos salvos' : 'Ver períodos salvos'}</Text>
                </TouchableOpacity>
                {showSavedPeriods && offlinePeriods.map(period => (
                  <View key={period.key} style={styles.offlinePeriod}>
                    <Text style={styles.offlineLabel}>
                      {periodNames[period.kind]}{period.kind === 'history' ? ` · ${mealTypes[period.mealType]}` : ''}
                    </Text>
                    <Text style={styles.offlineDetail}>{savedPeriodLabel(period)}</Text>
                    <Text style={styles.offlineDetail}>Salvo em {dateTimeLabel(period.written)}</Text>
                  </View>
                ))}
              </>
            ) : (
              <Text style={styles.offlineDetail}>{offlinePeriods ? 'Nenhum período salvo no aparelho.' : 'Consultando períodos salvos…'}</Text>
            )}
          </View>
        )}

        {editor && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>{editor === 'profile' ? 'Editar perfil' : 'Editar senha'}</Text>
            {editor === 'profile' ? (
              <>
                <Text>Nome completo</Text>
                <TextInput accessibilityLabel="Nome completo" autoComplete="name" style={styles.input}
                  value={name} onChangeText={setName} maxLength={160} editable={!busy} />
              </>
            ) : (
              <>
                <Text>Senha atual</Text>
                <TextInput accessibilityLabel="Senha atual" autoComplete="current-password" style={styles.input}
                  value={currentPassword} onChangeText={setCurrentPassword} secureTextEntry maxLength={256} editable={!busy} />
                <Text>Nova senha (mínimo de 12 caracteres)</Text>
                <TextInput accessibilityLabel="Nova senha" autoComplete="new-password" style={styles.input}
                  value={password} onChangeText={setPassword} secureTextEntry maxLength={256} editable={!busy} />
                <Text>Confirme a nova senha</Text>
                <TextInput accessibilityLabel="Confirme a nova senha" autoComplete="new-password" style={styles.input}
                  value={confirmation} onChangeText={setConfirmation} secureTextEntry maxLength={256} editable={!busy} />
                <Text>Você precisará entrar novamente após salvar.</Text>
              </>
            )}
            <Button label="Salvar" disabled={busy} onPress={editor === 'profile' ? saveProfile : savePassword} />
            <Button label="Cancelar" disabled={busy} onPress={() => openEditor(null)} />
          </View>
        )}
        {(busy || message) ? (<Text accessibilityLiveRegion="polite">{busy ? 'Processando…' : message} </Text>
        ) : null}
        <Button
          label="Sair da conta"
          style={styles.exitButton}
          textStyle={styles.exitButtonText}
          onPress={() => setLogoutVisible(true)}
          disabled={busy}
        />

        <LogoutModal
          visible={logoutVisible}
          onCancel={() => setLogoutVisible(false)}
          onConfirm={() => {
            setLogoutVisible(false);
            void run(signOut);
          }}
        />
      </View>
    </ScrollView>
  );
}
