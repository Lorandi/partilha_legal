# Partilha Legal

Aplicação web para organizar informações de inventário e apoiar a simulação de partilha sucessória.

**Aplicação publicada:** [https://lorandi.github.io/partilha_legal/](https://lorandi.github.io/partilha_legal/)

## Sobre o projeto

Este software foi desenvolvido como parte do Trabalho de Conclusão do Curso de Tecnologia em Sistemas para Internet do **Instituto Federal de Educação, Ciência e Tecnologia do Rio Grande do Sul (IFRS) — Campus Porto Alegre**.

- **Título do TCC:** *Partilha Legal: uma aplicação web de apoio à estruturação e à simulação da partilha de bens no direito sucessório brasileiro*
- **Autor:** Rodrigo Pedroso Lorandi
- **Orientadora:** Márcia Hafele Islabão Franco

O projeto possui finalidade **acadêmica, pedagógica e experimental**. Ele não substitui orientação jurídica, fiscal ou documental de profissional habilitado. Os resultados são simulações e dependem dos dados informados e das regras contempladas pela aplicação.

## Funcionalidades

- autenticação com Google ou e-mail e senha;
- inventários separados por usuário;
- cadastro de herdeiros, bens, dívidas, colações e disposições testamentárias;
- cálculo de quotas, com separação entre meação e herança;
- sugestão automática e divisão manual de bens;
- estimativa de ITCMD para as 27 unidades federativas;
- relatório configurável para impressão ou geração de PDF;
- área administrativa para usuários, planos demonstrativos e parâmetros de ITCMD.

As identificações **Free** e **Pro** são demonstrativas e não bloqueiam funcionalidades.

## Tecnologias

- Angular e TypeScript;
- AngularFire;
- Firebase Authentication;
- Cloud Firestore;
- Vitest.

## Como executar localmente

### Pré-requisitos

- Node.js 22;
- npm;
- um projeto no Firebase.

### 1. Clone o projeto e instale as dependências

```bash
git clone https://github.com/Lorandi/partilha_legal.git
cd partilha_legal
npm ci
```

### 2. Configure o Firebase

Copie os arquivos de exemplo:

```text
src/environments/environment.example.ts      → src/environments/environment.ts
src/environments/environment.prod.example.ts → src/environments/environment.prod.ts
```

Preencha a propriedade `firebase` dos dois arquivos com a configuração do seu aplicativo Web no Firebase.

No console do Firebase:

1. habilite os provedores **Google** e **E-mail/senha** em Authentication;
2. crie um banco Cloud Firestore;
3. publique as regras do arquivo `firestore.rules`;
4. confirme que `localhost` está entre os domínios autorizados do Authentication.

A configuração pública do SDK Web do Firebase identifica o projeto, mas não concede acesso irrestrito ao banco. A proteção dos dados depende principalmente das regras do Firestore e da configuração correta dos serviços.

### 3. Inicie a aplicação

```bash
npm start
```

Acesse [http://localhost:4200](http://localhost:4200).

## Acesso administrativo opcional

Para liberar a área administrativa, crie manualmente no Firestore um documento na coleção `admins`, usando o UID do usuário autenticado como identificador do documento. Depois, acesse a rota `/admin`.

Os parâmetros iniciais de ITCMD permanecem disponíveis no código como referência local. Ao salvar pela primeira vez em `/admin/itcmd`, eles são gravados na coleção `itcmd_parametros` do Firestore.

## Testes e build

```bash
npm test
npm run build
```

Também estão disponíveis:

```bash
npm run test:coverage
npm run check:unsafe-casts
```

## Publicação no GitHub Pages

O workflow `.github/workflows/deploy.yml` executa os testes, gera o build e publica a aplicação no GitHub Pages. Para utilizá-lo em outro repositório, cadastre os valores do Firebase nos GitHub Actions Secrets esperados pelo workflow e autorize o domínio do GitHub Pages no Firebase Authentication.

## Aviso

O Partilha Legal é um recurso educacional de apoio à organização e à simulação patrimonial. A legislação aplicável e os dados do caso concreto devem ser conferidos antes de qualquer uso prático.
