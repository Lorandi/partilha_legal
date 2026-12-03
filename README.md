# Partilha Legal

Aplicação web para organizar informações de inventário e apoiar a simulação de partilha sucessória.

## Funcionalidades

- página pública de apresentação na rota `/`, com acesso a `/entrar`; usuários autenticados são encaminhados ao inventário;
- autenticação com Google ou e-mail e senha;
- recuperação de senha;
- criação, edição e exclusão de inventários;
- cadastro dos dados do falecido, cônjuge ou companheiro e regime de bens;
- cadastro de herdeiros e vínculos de representação;
- cadastro de bens, dívidas e colações;
- registro de disposições testamentárias;
- apuração de quotas, com a meação separada da herança;
- sugestão editável e divisão manual de bens;
- estimativa de ITCMD por herdeiro, a partir de parâmetros versionados no código;
- relatório configurável gerado pela impressão do navegador;
- persistência dos dados por usuário no Cloud Firestore.

## Tecnologias

- Angular com componentes standalone;
- TypeScript;
- AngularFire;
- Firebase Authentication;
- Cloud Firestore;
- Vitest.

## Pré-requisitos

- Node.js;
- npm;
- um projeto Firebase com Authentication e Cloud Firestore habilitados.

## Instalação

Clone o repositório e instale as dependências:

```bash
npm ci
```

## Configuração do Firebase

O repositório contém somente arquivos de exemplo, sem credenciais ativas.

1. Copie `src/environments/environment.example.ts` para `src/environments/environment.ts`.
2. Copie `src/environments/environment.prod.example.ts` para `src/environments/environment.prod.ts`.
3. Preencha a propriedade `firebase` dos dois arquivos com a configuração do seu projeto Firebase.
4. No Firebase Authentication, habilite os provedores Google e E-mail/senha.
5. Crie o banco Cloud Firestore e aplique as regras disponíveis em `firestore.rules`.
6. Adicione o domínio da aplicação à lista de domínios autorizados do Firebase Authentication quando necessário.

Os arquivos `environment.ts` e `environment.prod.ts` são ignorados pelo Git. Não envie configurações privadas ou credenciais ao repositório.

## Execução local

Inicie o servidor de desenvolvimento:

```bash
npm start
```

A aplicação será disponibilizada no endereço informado pelo Angular CLI, normalmente `http://localhost:4200`.

## Testes

Execute a suíte de testes:

```bash
npm test
```

Para executar com cobertura:

```bash
npm run test:coverage
```

O projeto também possui uma verificação para casts TypeScript inseguros:

```bash
npm run check:unsafe-casts
```

## Build de produção

Gere o build otimizado:

```bash
npm run build
```

O comando de build executa previamente a verificação de casts inseguros.

## Publicação no GitHub Pages

A publicação usa GitHub Pages de projeto, com base `/partilha_legal/`, por meio do workflow `.github/workflows/deploy.yml`. Os valores ativos do Firebase **não** são versionados: o workflow os gera durante a execução a partir de GitHub Secrets (`scripts/generate-environments.mjs`) e os descarta junto com o ambiente de build.

Checklist para quem publica:

1. Em **Settings > Pages**, selecione **GitHub Actions** como fonte.
2. Em **Settings > Secrets and variables > Actions**, cadastre os secrets obrigatórios: `PL_FIREBASE_API_KEY`, `PL_FIREBASE_AUTH_DOMAIN`, `PL_FIREBASE_PROJECT_ID`, `PL_FIREBASE_STORAGE_BUCKET`, `PL_FIREBASE_MESSAGING_SENDER_ID` e `PL_FIREBASE_APP_ID`. Cadastre `PL_FIREBASE_MEASUREMENT_ID` somente se for usado.
3. No Firebase Authentication, adicione `lorandi.github.io` aos domínios autorizados e confirme que os provedores Google e E-mail/senha estão habilitados.
4. Aplique `firestore.rules` ao projeto Firebase correto, por processo controlado por você. Não torne as regras públicas.
5. Depois de revisar e commitar, faça push para `main` e acompanhe o workflow na aba Actions (também é possível acioná-lo manualmente).
6. Valide a URL `https://lorandi.github.io/partilha_legal/`.

Para validar a geração dos ambientes localmente:

```bash
npm run test:environments
```

O arquivo `public/404.html` encaminha links diretos (por exemplo, `/partilha_legal/entrar`) para a aplicação, que restaura a rota ao carregar.

## Estrutura principal

```text
src/app/
├── application/     # Estado e casos de uso da aplicação
├── domain/          # Entidades e regras de negócio
├── home/            # Autenticação e lista de inventários
├── landing/         # Apresentação pública
├── infrastructure/  # Firebase e persistência
├── inventario/      # Formulários e fluxo do inventário
└── shared/          # Componentes, diretivas e validações compartilhadas
```

## Limites de uso

O Partilha Legal é uma ferramenta de apoio à organização e à simulação patrimonial. Seus resultados dependem dos dados informados e devem ser conferidos por profissional habilitado. A aplicação não substitui análise jurídica, fiscal ou documental do caso concreto.
