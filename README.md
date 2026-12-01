# FM Career Hub

Aplicação web para gerir uma carreira no Football Manager.

## Funcionalidades nesta versão
- Autenticação Supabase por email e palavra-passe.
- Leitura do plantel já existente na carreira da conta.
- Pesquisa e filtro por estado.
- Criar, editar e retirar jogadores da carreira.
- Snapshots CA/PA para preservar a evolução dos jogadores.
- Importação CSV/JSON com correspondência por nome.
- Exportação CSV e backup JSON.
- Persistência Supabase com Row Level Security.

## Desenvolvimento
1. `npm install`
2. Copia `.env.example` para `.env.local` e preenche as variáveis.
3. `npm run dev`

Variáveis necessárias: `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.

Nunca coloques uma chave `service_role` ou `secret` no frontend.

## Migração pendente
O parser binário de ficheiros de save `.fm` do dashboard HTML original ainda requer migração e testes específicos por versão do Football Manager.


## Módulos de análise da carreira

A área de carreira inclui agora vistas dedicadas a:
- Jogos e resultados, com filtros por época/competição/resultado e detalhe de estatísticas individuais por partida.
- Transferências, com pesquisa, tipo de movimento, clubes, valores na moeda original, variáveis, salários e contrato.
- Análise individual, com evolução de CA/PA/atributos, estatísticas por época e comparação entre dois jogadores.
- Recordes, com rankings de golos, assistências, jogos, minutos e classificação média, filtráveis por época e competição.
- História do clube, com cronologia de épocas, jogos, títulos, passagens do treinador e transferências, além do resumo desportivo por época.
- Dashboard/Visão geral, com indicadores da carreira, resultados recentes, mercado e palmarés.

Os módulos consultam os registos já existentes e não executam importações, migrações ou operações de escrita. Os valores de transferências são apresentados na moeda gravada em cada registo, sem conversão cambial presumida.