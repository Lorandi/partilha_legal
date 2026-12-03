# Partilha Legal

Simulação clara e organizada da partilha sucessória.

## Estado do projeto

O repositório está sendo construído por migração seletiva de uma implementação existente. Nesta etapa, somente a configuração-base foi incorporada; domínio, persistência e interface serão migrados em etapas revisadas separadamente.

## Tecnologias

- Angular standalone
- TypeScript
- Firebase Authentication
- Cloud Firestore
- Vitest

## Configuração local do Firebase

O repositório mantém apenas o contrato de configuração em `src/environments/environment.example.ts`, sem identificadores ativos.

1. Copie `src/environments/environment.example.ts` para `src/environments/environment.ts`.
2. Copie `src/environments/environment.prod.example.ts` para `src/environments/environment.prod.ts`.
3. Preencha os dois arquivos locais com os dados do projeto Firebase exclusivo do Partilha Legal.

`environment.ts` e `environment.prod.ts` são ignorados pelo Git e não devem ser enviados ao repositório.

## Limite de uso

O Partilha Legal é uma ferramenta de apoio à estruturação e à simulação da partilha patrimonial. Os resultados devem ser conferidos por profissional habilitado e não substituem análise jurídica do caso concreto.
