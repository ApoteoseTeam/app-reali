# RealInova no dispositivo

## Usar a escola sem conexão

Em **Cardápio**, a cozinha pode iniciar o preparo, iniciar a distribuição e finalizar uma refeição já baixada. O app móvel guarda essas etapas com seus horários, indica quais estão pendentes e as envia em ordem quando a conexão e a sessão voltarem. Se precisar entrar de novo, use a mesma conta e escola para retomar o envio. Se o servidor recusar uma etapa, o Cardápio mostra o motivo e as opções para tentar novamente ou descartar as pendências conflitantes da refeição.

Em **Perfil → Acesso offline**, confira a data e o horário de validade, a última atualização no aparelho e os períodos salvos de cada tela. Sem conexão, as consultas podem abrir o último período baixado mesmo após a virada do dia, da semana ou do mês. Os seletores de período oferecem as cópias disponíveis no aparelho.

Entre uma vez com internet, selecione a escola e confira em **Perfil** quando os dados estiverem preparados para uso offline. A build nativa prepara os dados disponíveis do dia no painel, da semana no cardápio e no histórico, e do mês nos relatórios, de acordo com as permissões da conta. Outros períodos consultados também podem ficar salvos. A cópia é criptografada com SQLCipher e pode ser reaberta sem rede por até 48 horas da última verificação online. Sair da conta limpa a cópia local.

Para testar, abra o app conectado, confira as telas, ative o modo avião, feche o app e abra novamente. O banner **Modo offline** identifica as consultas locais. Desative o modo avião e confirme que o app revalida o acesso e atualiza os dados. Se o servidor revogar o acesso, a aplicação volta a exigir login. Troca de escola, alterações de perfil e senha e geração de novos PDFs exigem conexão. A sincronização atual atualiza as consultas já oferecidas pelo app. O SQLCipher exige um novo APK ou Development Build.

O RealInova oferece três modos em **Perfil → Inteligência Artificial** e na engrenagem do chat. **Online** usa a API institucional do Reali. **Offline** usa Llama 3.2 1B Instruct no aparelho. **Automático** dá preferência à API online e começa uma conversa local quando falta conexão ou o serviço fica indisponível, desde que o modelo esteja instalado. Uma conversa iniciada no dispositivo continua local quando a conexão volta. Abra **Nova conversa** para voltar a escolher o provedor automaticamente.

O Llama local orienta sobre como usar o aplicativo Reali. No chat offline, o RealInova também pode consultar entradas, pratos servidos, previsões dos últimos 30 dias e os cardápios já baixados, conforme a escola e as permissões da conta. Essas respostas usam a cópia no aparelho e indicam o período, a fonte e eventuais lacunas. Abra o app com a API acessível para baixar uma cópia atualizada. As consultas aos dados salvos estão disponíveis mesmo sem instalar o modelo. Conversas locais ficam em memória enquanto a tela de chat está aberta. Elas não entram no histórico online nem são anexadas a uma requisição da API.

## Preparar a build Android

Use o Node.js indicado pelo README e instale as ferramentas Android recomendadas pelo Expo SDK 58 para compilação local. O projeto usa React Native 0.88 e `llama.rn` 0.13.0-rc.12, que integra `llama.cpp`. O config plugin `llama.rn` é aplicado pelo Expo. A build inicial usa CPU, sem OpenCL nem Hexagon. A integração precisa de uma build nativa de 64 bits. O Expo Go e o navegador continuam com o chat online.

Na pasta `frontend`:

```powershell
npm ci
npx expo prebuild --platform android
npx expo run:android --device
```

Para usar uma Development Build produzida pelo EAS, configure `EXPO_PUBLIC_API_URL` para uma API alcançável pelo celular, instale o APK gerado, e inicie o Metro na mesma rede do aparelho:

```powershell
npx eas-cli build --platform android --profile development
npx expo start --dev-client
```

O `postinstall` de `llama.rn` obtém os artefatos nativos da própria release. Em ambientes com política de aprovação de scripts npm, permita esse `postinstall` depois de revisar a release. A IA local exige pelo menos 3 GB de RAM reportada pelo dispositivo. O GGUF é baixado pelo usuário após instalar o aplicativo e fica fora do APK.

Para gerar um **APK de release** para instalação direta, use o perfil `production-apk` e configure `EXPO_PUBLIC_API_URL` em HTTPS no ambiente EAS de produção. O APK de release carrega seu bundle JS do próprio dispositivo, o que permite testar o primeiro lançamento após ativar o modo avião sem depender do Metro.

```powershell
npx eas-cli build --platform android --profile production-apk
```

## Teste no Samsung Galaxy A15

1. Com internet, instale o APK e faça login. Abra o chat no modo Online e consulte um indicador autorizado. Confira a identificação **RealInova online**.
2. Abra **Inteligência Artificial**, toque em **Baixar modelo** e autorize o download de cerca de 808 MB. Se necessário, pause e retome o download. Aguarde a verificação SHA-256 e o estado **Instalado**.
3. Selecione **Offline**, ative modo avião e faça uma pergunta geral, como “Como planejar as porções da merenda?”. Confira a identificação **No dispositivo** e teste o botão **Interromper geração** durante a resposta.
4. Feche completamente o app. Reabra em modo avião. Na tela inicial ou no login, abra **Inteligência Artificial → Abrir chat local**. Confirme que o modelo continua instalado e que uma nova pergunta recebe resposta.
5. Restaure a conexão e teste o modo Automático. Com uma sessão institucional, abra uma nova conversa e verifique a resposta online. Em uma segunda conversa, desligue a rede, confirme o fallback local e restabeleça a conexão para conferir que a conversa continua local.
6. Exclua o modelo e verifique se a tela oferece baixá-lo novamente. Teste também cancelamento e retomada. Uma interrupção em que o sistema não fornece checkpoint exige reiniciar a transferência.

Parâmetros iniciais de inferência: 1.024 tokens de contexto, limite de 256 tokens por resposta, temperatura 0,7, três threads de CPU e uma geração por vez. O app mede o prompt usando o tokenizer do GGUF e descarta as interações mais antigas para manter o limite. Ele libera o contexto ao sair do chat, ao entrar em segundo plano ou após 25 segundos sem uso. O desempenho e o consumo de memória devem ser medidos no aparelho físico.

## Modelo e licença

Built with Llama. O modelo usa a [Licença Comunitária Llama 3.2 da Meta](https://huggingface.co/meta-llama/Llama-3.2-1B-Instruct/blob/main/LICENSE.txt) e a [Política de Uso Aceitável](https://huggingface.co/meta-llama/Llama-3.2-1B-Instruct/blob/main/USE_POLICY.md). O download aponta para a [quantização Q4_K_M de bartowski](https://huggingface.co/bartowski/Llama-3.2-1B-Instruct-GGUF/blob/067b946cf014b7c697f3654f621d577a3e3afd1c/Llama-3.2-1B-Instruct-Q4_K_M.gguf), em uma revisão fixa. O aplicativo confere 807.694.464 bytes e o SHA-256 antes de instalar. Para redistribuir os pesos, inclua o texto da licença e o aviso de atribuição especificado pela Meta.

**Atribuição:** Llama 3.2 is licensed under the Llama 3.2 Community License, Copyright © Meta Platforms, Inc. All Rights Reserved.

Referências técnicas: [llama.rn](https://github.com/mybigday/llama.rn), [Expo File System SDK 58](https://docs.expo.dev/versions/v58.0.0/sdk/filesystem/) e [Development Builds](https://docs.expo.dev/develop/development-builds/introduction/).

## Verificações no computador

```powershell
node --test tests/ai-*.test.cjs
npx tsc --noEmit
```

## Arquivos da implementação

- `src/ai/` contém as preferências, a política de roteamento, os adaptadores online e local e o armazenamento do GGUF.
- `src/hooks/useHybridChat.ts`, `src/hooks/useLocalChat.ts` e `src/hooks/useRealInova.ts` integram seleção de provedor, geração, cancelamento e histórico.
- `src/screens/ConfiguracoesIA/`, `src/screens/TelaAssistente/` e `src/components/progressbar/Progressbar.tsx` exibem controles do modelo e o provedor da conversa.
- `src/ConnectedApp.tsx` e as telas de perfil, boas-vindas e login disponibilizam os pontos de entrada para as configurações.
- `app.json`, `eas.json`, `package.json` e `package-lock.json` definem o plugin nativo, os perfis de build e as dependências.
- `tests/ai-policy.test.cjs` e `tests/ai-model-storage.test.cjs` cobrem roteamento, integridade e ciclo de download.
