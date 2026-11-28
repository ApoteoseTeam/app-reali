import { createContext, type ReactNode, useCallback, useContext, useEffect, useRef, useState } from "react";
import { AppState, Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import { getNetworkStateAsync, useNetworkState } from 'expo-network';

import { apiBase, ApiError, HttpClient, type Scope } from "../api/client";
import { RealiApi, type Me, type Member, type Organization, type ProfileUpdate, type School } from "../api/reali";
import { SessionTokens } from "./tokens";
import { isOfflineLeaseValid, isTemporarilyUnavailable, offlineDataKey, offlineLease } from '../offline/policy';
import { offlineStore } from '../offline/storage';

const refreshKey = "reali.refresh.v1";
const tokens = new SessionTokens({
  read: () => Platform.OS === "web" ? Promise.resolve(null) : SecureStore.getItemAsync(refreshKey),
  write: value => Platform.OS === "web" ? Promise.resolve() : value
    ? SecureStore.setItemAsync(refreshKey, value, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY })
    : SecureStore.deleteItemAsync(refreshKey),
});
function getApiBase() {
  const host = Platform.OS === "android" ? "10.0.2.2" : "127.0.0.1";
  const fallback = __DEV__ ? `http://${host}:8000/api/v1` : undefined;
  return apiBase(process.env.EXPO_PUBLIC_API_URL || fallback, __DEV__);
}
const http = new HttpClient(getApiBase, tokens);
tokens.attach(http);
export const api = new RealiApi(http);

type Selection = {organization?: string; school?: string};
export type SessionStatus = "INITIALIZING" | "UNAUTHENTICATED" | "AUTHENTICATED" | "SESSION_EXPIRED" | "ACCOUNT_DISABLED";
export type Workspace = {
  key: string; scope: Scope; organization: Organization; member: Member;
  schools: School[]; school: School | null; cache: Map<string, unknown>; storagePrefix?: string;
};
type State = {status: SessionStatus; me: Me | null; organizations: Organization[]; workspace: Workspace | null; error: string | null; selecting: boolean; offline: boolean; verifiedAt: number};
const initial: State = {status:"INITIALIZING",me:null,organizations:[],workspace:null,error:null,selecting:false,offline:false,verifiedAt:0};
type OfflineWorkspace = {
  me: Me; organizations: Organization[]; organization: Organization; schools: School[]; school: School; verifiedAt: number;
};
type Session = State & {
  signIn(email: string, password: string): Promise<void>;
  signOut(): Promise<void>;
  updateProfile(update: ProfileUpdate): Promise<void>;
  select(organization: string, school?: string): Promise<void>;
  revalidate(): Promise<void>;
  retry(): void;
  can(name:string): boolean;
};
const Context = createContext<Session | null>(null);

async function readPreference(user: number): Promise<Selection> {
  const key = `reali.scope.${user}`;
  try {
    const value = Platform.OS === "web" ? localStorage.getItem(key) : await SecureStore.getItemAsync(key);
    return (JSON.parse(value ?? "{}") ?? {}) as Selection;
  }
  catch { return {}; }
}
function savePreference(user:number, selection:Selection) {
  const key = `reali.scope.${user}`;
  const value = JSON.stringify(selection);
  if (Platform.OS === "web") {
    try { localStorage.setItem(key, value); } catch { /* Storage can be disabled. */ }
  } else {
    void SecureStore.setItemAsync(key, value).catch(() => undefined);
  }
}

function sessionStorageKey() {
  const id = tokens.offlineSession();
  return id && offlineStore.available ? `session:${getApiBase()}:${id}` : null;
}

function storagePrefix(organization: Organization, school: School | null, member: Member) {
  const id = tokens.offlineSession();
  return id && offlineStore.available && school
    ? offlineDataKey(id, organization.id, school.id, member.role, member.capabilities ?? []) : undefined;
}

export function SessionProvider({children}:{children:ReactNode}) {
  const [state, setState] = useState(initial);
  const saved = useRef(state);
  const revision = useRef(0);
  const tenantAbort = useRef<AbortController | null>(null);
  const loading = useRef<AbortController | null>(null);
  const signing = useRef(false);
  const refreshContext = useRef<Promise<void> | null>(null);
  const network = useNetworkState();

  const commit = useCallback((next:State) => { saved.current = next; setState(next); }, []);
  const isolate = useCallback(() => {
    loading.current?.abort();
    tenantAbort.current?.abort();
    saved.current.workspace?.cache.clear();
    return ++revision.current;
  }, []);

  const restoreOffline = useCallback(async (run: number) => {
    try {
      const key = sessionStorageKey();
      const snapshot = key ? await offlineStore.read<OfflineWorkspace>(key) : undefined;
      if (!snapshot || run !== revision.current || !isOfflineLeaseValid(snapshot.verifiedAt)) return false;
      const { me, organizations, organization, schools, school, verifiedAt } = snapshot;
      const member = me.memberships.find(item => item.organization === organization.id && item.is_active);
      if (!member || !organization.is_active || !school.is_active || school.organization !== organization.id
        || !schools.some(item => item.id === school.id && item.is_active)) return false;
      tenantAbort.current = new AbortController();
      const workspace: Workspace = {
        key: `${me.user.id}:${organization.id}:${school.id}:${run}`, cache: new Map(),
        scope: { organization: organization.id, signal: tenantAbort.current.signal },
        organization, member, schools, school, storagePrefix: storagePrefix(organization, school, member),
      };
      commit({status:'AUTHENTICATED', me, organizations, workspace, error:null, selecting:false, offline:true, verifiedAt});
      return true;
    } catch {
      return false;
    }
  }, [commit]);

  const hydrate = useCallback(async (selection?:Selection, preserve=false) => {
    if (refreshContext.current && preserve) return refreshContext.current;
    const original = saved.current;
    const run = preserve || selection ? ++revision.current : isolate();
    loading.current?.abort();
    const controller = new AbortController();
    loading.current = controller;
    if (!preserve) commit({...original,workspace:selection ? original.workspace : null,selecting:true,error:null});
    const task = (async () => {
      try {
        const [me, allOrganizations] = await Promise.all([api.me(controller.signal), api.organizations(controller.signal)]);
        const organizations = allOrganizations.filter(org => org.is_active && me.memberships.some(member => member.is_active && member.organization === org.id));
        const pref = selection ?? (original.workspace ? {organization:original.workspace.organization.id,school:original.workspace.school?.id} : await readPreference(me.user.id));
        let organization = organizations.find(item=>item.id===pref.organization)
          ?? (!selection && organizations.length===1 ? organizations[0] : undefined);
        let member = me.memberships.find(item=>item.is_active && item.organization===organization?.id);
        let schools:School[] = [];
        if (organization && member) {
          try { schools = (await api.schools({organization:organization.id,signal:controller.signal})).filter(school => school.is_active); }
          catch (error) {
            if (!(error instanceof ApiError) || error.status !== 403) throw error;
            organization = undefined;
            member = undefined;
          }
        }
        if (run !== revision.current) return;
        const school = schools.find(item=>item.id===pref.school) ?? (!selection?.school && schools.length===1 ? schools[0]:null);
        if (selection && (!organization || !member || !school)) {
          throw new ApiError(404, "SELECTION_UNAVAILABLE", "A organização ou escola selecionada está indisponível. Atualize os acessos.");
        }
        const previous = original.workspace;
        const same = preserve && previous && organization?.id === previous.organization.id && school?.id === previous.school?.id
          && member?.role === previous.member.role
          && JSON.stringify(member?.capabilities) === JSON.stringify(previous.member.capabilities)
          && JSON.stringify(schools.map(item=>item.id)) === JSON.stringify(previous.schools.map(item=>item.id));
        if (!same) {
          tenantAbort.current?.abort();
          previous?.cache.clear();
          tenantAbort.current = new AbortController();
        }
        const workspace = organization && member
          ? {...(same ? {key:previous.key,cache:previous.cache,scope:previous.scope} :
              {key:`${me.user.id}:${organization.id}:${school?.id??""}:${run}`,cache:new Map<string,unknown>(),scope:{organization:organization.id,signal:tenantAbort.current?.signal},
                storagePrefix:storagePrefix(organization,school,member)}),
              organization,member,schools,school}
          : null;
        if (workspace?.school) savePreference(me.user.id,{organization:workspace.organization.id,school:workspace.school.id});
        const lostAccess = Boolean(pref.organization && organization?.id !== pref.organization || pref.school && school?.id !== pref.school);
        const verifiedAt = Date.now();
        commit({status:"AUTHENTICATED",me,organizations,workspace,selecting:false,offline:false,verifiedAt,error:lostAccess?"Seu acesso institucional mudou. Confira as escolas disponíveis.":null});
        const key = sessionStorageKey();
        if (key && workspace?.school) {
          const { id, email, full_name } = me.user;
          const snapshot: OfflineWorkspace = { me:{...me,user:{id,email,full_name}}, organizations, organization:workspace.organization,
            school:workspace.school, schools:workspace.schools, verifiedAt };
          await offlineStore.write(key, snapshot).catch(() => undefined);
        } else if (key) {
          await offlineStore.remove(key).catch(() => undefined);
        }
      } catch (cause) {
        if (run !== revision.current) return;
        const message = cause instanceof Error ? cause.message : "Não foi possível verificar a sessão.";
        if (cause instanceof ApiError && [401,403].includes(cause.status)) {
          tokens.clear();
          void offlineStore.clear().catch(() => undefined);
          isolate();
          commit({...initial,status:"SESSION_EXPIRED",error:message});
        } else if (!selection && cause instanceof ApiError && isTemporarilyUnavailable(cause) && offlineStore.available) {
          if (original.workspace?.storagePrefix && isOfflineLeaseValid(original.verifiedAt)) {
            commit({...original,offline:true,selecting:false,error:null});
          } else if (!await restoreOffline(run) && run === revision.current) {
            commit({...saved.current,selecting:false,error:message});
          }
        } else if (selection) {
          commit({...saved.current,selecting:false});
          throw cause;
        } else {
          commit({...saved.current,selecting:false,error:message});
        }
      }
    })();
    if (preserve) refreshContext.current = task;
    try { await task; }
    finally { if (refreshContext.current === task) refreshContext.current = null; }
  }, [commit,isolate,restoreOffline]);

  const initialize = useCallback(async () => {
    if (signing.current) return;
    signing.current = true;
    const run = isolate();
    commit(initial);
    try {
      const restored = await tokens.restore(false);
      if (run !== revision.current) return;
      if (restored) {
        const network = offlineStore.available ? await getNetworkStateAsync().catch(() => undefined) : undefined;
        if (network?.isConnected === false || network?.isInternetReachable === false) {
          if (!await restoreOffline(run) && run === revision.current) commit({...initial,status:"UNAUTHENTICATED",error:"Conecte-se para preparar ou atualizar o acesso offline."});
          return;
        }
        await tokens.refresh(tokens.credentials());
        if (run !== revision.current) return;
        await hydrate();
        if (saved.current.status === "INITIALIZING") commit({...saved.current, status:"UNAUTHENTICATED"});
      }
      else commit({...initial,status:"UNAUTHENTICATED"});
    } catch (error) {
      if (error instanceof ApiError && isTemporarilyUnavailable(error) && await restoreOffline(run)) return;
      if (run === revision.current) commit({...initial,status:"UNAUTHENTICATED",error:error instanceof Error?error.message:"Não foi possível recuperar a sessão."});
    } finally { signing.current = false; }
  },[commit,hydrate,isolate,restoreOffline]);

  useEffect(() => {
    tokens.onExpired = status => {
      isolate();
      void offlineStore.clear().catch(() => undefined);
      commit({...initial,status,error:status==="ACCOUNT_DISABLED"?"Sua conta está desativada.":"Sua sessão expirou. Entre novamente."});
    };
    let mounted=true;
    void Promise.resolve().then(()=>{if(mounted)void initialize();});
    return () => { mounted=false;tokens.onExpired = undefined; };
  },[commit,initialize,isolate]);

  const revalidate = useCallback(async () => {
    const current = saved.current;
    if (current.status !== 'AUTHENTICATED' || current.selecting || signing.current) return;
    if (current.offline && !isOfflineLeaseValid(current.verifiedAt)) {
      isolate();
      commit({...initial,status:'UNAUTHENTICATED',error:'Conecte-se à internet para renovar seu acesso offline.'});
      return;
    }
    const run = revision.current;
    try {
      if (current.offline) {
        const connection = await getNetworkStateAsync().catch(() => undefined);
        if (connection?.isConnected === false || connection?.isInternetReachable === false || run !== revision.current) return;
      }
      if (!tokens.credentials().access) await tokens.refresh(tokens.credentials());
      if (run === revision.current) await hydrate(undefined,true);
    } catch (error) {
      if (run === revision.current && !(error instanceof ApiError && isTemporarilyUnavailable(error))) {
        isolate();
        tokens.clear();
        void offlineStore.clear().catch(() => undefined);
        commit({...initial,status:'SESSION_EXPIRED',error:'Entre novamente para renovar seu acesso.'});
      }
    }
  },[commit,hydrate,isolate]);

  useEffect(() => {
    if (!offlineStore.available) return;
    if (network.isConnected === true && network.isInternetReachable !== false) void revalidate();
    if (network.isConnected === false || network.isInternetReachable === false) {
      const current = saved.current;
      if (current.status === 'AUTHENTICATED' && !current.offline && current.workspace?.storagePrefix && isOfflineLeaseValid(current.verifiedAt)) {
        commit({...current,offline:true,error:null});
      }
    }
  }, [commit, network.isConnected, network.isInternetReachable, revalidate]);

  useEffect(() => {
    if (!state.offline) return;
    const timer = setTimeout(() => void revalidate(), Math.max(0, state.verifiedAt + offlineLease - Date.now()));
    return () => clearTimeout(timer);
  }, [state.offline, state.verifiedAt, revalidate]);

  useEffect(() => {
    const listener = AppState.addEventListener("change", value => { if (value === "active") void revalidate(); });
    return () => listener.remove();
  },[revalidate]);

  const signIn = async (email:string,password:string) => {
    if (signing.current) throw new ApiError(0,"BUSY","Aguarde a operação em andamento.");
    signing.current = true;
    try {
      const credentials = tokens.credentials();
      const session = await api.login(email,password);
      await tokens.accept(session,credentials.generation,true);
      await hydrate();
      if (saved.current.status !== "AUTHENTICATED") {
        if (saved.current.status !== "SESSION_EXPIRED") commit({...initial,error:saved.current.error});
        throw new ApiError(0,"SESSION_VALIDATION",saved.current.error ?? "Não foi possível validar o acesso.");
      }
    } finally { signing.current=false; }
  };

  const signOut = async () => {
    if (signing.current) return;
    signing.current=true;
    isolate();
    commit({...initial,status:"UNAUTHENTICATED"});
    try { await Promise.all([tokens.logout(), offlineStore.clear().catch(() => undefined)]); }
    catch (error) {
      const message = error instanceof ApiError && error.code === "SECURE_STORAGE"
        ? error.message : "A sessão local foi encerrada. A confirmação de saída no servidor ficou indisponível.";
      commit({...initial,status:"UNAUTHENTICATED",error:message});
    } finally { signing.current=false; }
  };

  const updateProfile = async (update: ProfileUpdate) => {
    if (saved.current.offline) throw new ApiError(0,'OFFLINE','Conecte-se para alterar seu perfil.');
    const generation = tokens.credentials().generation;
    const user = await api.updateProfile(update);
    await refreshContext.current;
    const current = saved.current;
    if (tokens.credentials().generation === generation && current.me?.user.id === user.id) {
      commit({...current, me:{...current.me, user}});
    }
  };

  return <Context.Provider value={{...state, signIn, signOut, updateProfile, select:(organization,school)=>{
    if (state.offline) return Promise.reject(new ApiError(0,'OFFLINE','Conecte-se para trocar de escola.'));
    return hydrate({organization,school});
  },
    revalidate, retry:()=>{ void initialize(); },can:name=>state.workspace?.member.capabilities?.includes(name) ?? false}}>
    {children}
  </Context.Provider>;
}
export function useSession() {
  const value = useContext(Context);
  if (!value) throw new Error("SessionProvider ausente");
  return value;
}
