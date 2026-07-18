# Documento de Requisitos de Produto (PRD) — Boletim Central Displan

Este Documento de Requisitos de Produto (PRD - Product Requirement Document) especifica de forma exaustiva o escopo funcional, regras de negócios, fluxos de dados, mapeamento de seletores de interface e matrizes de casos de teste para o sistema **Boletim Central Displan (Controle de Diários de Bordo e Telemetria Eletrônica)**. 

Este PRD foi estruturado especificamente para ser interpretado por ferramentas de teste automatizados (como Playwright, Cypress, Selenium, e agentes de testes autônomos baseados em IA) para a geração de casos de teste, varredura de bugs, testes de regressão visual e validação de regras de negócios.

---

## 1. Visão Geral e Arquitetura do Sistema

O **Boletim Central Displan** é um software de controle operacional de transporte rodoviário focado em conformidade, auditoria em tempo real e diários de bordo digitais. Ele centraliza informações de viagens, motoristas, veículos e logs para o despacho logístico.

### 1.1 stack Tecnológica e Roteamento
- **Framework**: Next.js 15+ com App Router (Single-View baseado em Estado para controle total e prevenção de latência em iFrames).
- **Estilização**: Tailwind CSS v4 para responsividade em painéis de despacho e telas industriais/tablets de veículos.
- **Iconografia**: Lucide-React para sinalizações visuais padronizadas.
- **Persistência de Dados**: Sincronização síncrona com `localStorage` do navegador para resiliência contra quedas de sinal de internet nos pátios de carga.

### 1.2 Mecanismo de Persistência Síncrona (Chaves de Teste)
As ferramentas de teste podem ler ou injetar estados diretamente no navegador usando as seguintes chaves de persistência:
- `"displan_trips"`: Armazena o vetor de viagens ativas (`Trip[]`).
- `"displan_vehicles"`: Armazena a lista de frota ativa (`Vehicle[]`).
- `"displan_drivers"`: Armazena a lista de motoristas cadastrados (`Driver[]`).
- `"displan_operators"`: Armazena a lista de operadores autorizados (`Operator[]`).
- `"displan_audit_logs"`: Armazena a lista histórica de auditoria eletrônica para conformidade de seguro de carga.

---

## 2. Mapa de Seletores de Elementos Críticos (Locator Blueprint)

Para que os scripts de teste localizem os elementos da interface sem ambiguidades, utilize o mapeamento de seletores abaixo:

### 2.1 Navegação Geral (Tabs)
- **Aba Painel Geral**: `button#tab-monitoring`
- **Aba Viagens Ativas (Boletins)**: `button#tab-active_trips`
- **Aba Controle de Frota**: `button#tab-fleet`
- **Aba Cadastro de Motoristas**: `button#tab-drivers`
- **Aba Operadores**: `button#tab-users`
- **Aba Central de Dados (Logs)**: `button#tab-database`

### 2.2 Viagens Ativas — Cabeçalho e Controles Globais
- **Barra de Pesquisa de Viagens**: `input[placeholder*="Pesquise por motorista, placa"]`
- **Seletor de Manifesto Filtrado**: `select[class*="appearance-none bg-[#0f172a]"]`
- **Botão Excluir Manifesto**: `button:has-text("Excluir Manifesto")`
- **Botão Imprimir Boletim**: `button:has-text("Imprimir Boletim")`
- **Botão Exportar PDF**: `button:has-text("Exportar PDF")`

### 2.3 Viagens Ativas — Formulário de Metadados
- **Campo Motorista**: `input[value][class*="text-slate-900 bg-transparent"]:nth-of-type(1)`
- **Campo Ajudante**: `input[placeholder="Julio C."]`, `input[value="Julio C."]`
- **Campo Frota**: `input[placeholder="142"]`
- **Campo Placa**: `input font-mono (ex: DPF0H33-2)`
- **Campo KM Inicial**: `input[type="number"][value] (Controle de KM Rodado)`
- **Campo KM Final**: `input[placeholder="KM"]` (Odômetro de chegada)
- **Indicador de KM Rodado**: Elemento que exibe o resultado do cálculo do KM em tempo real.

### 2.4 Viagens Ativas — Percurso Detalhado (Tabela de Paradas)
- **Botão Adicionar Destino**: `button:has-text("Adicionar Destino")`
- **Linha de Parada (Row)**: `tr[class*="hover:bg-slate-50"]`
- **Input Nome do Destino**: No escopo da linha: `input[type="text"][class*="text-slate-900 font-sans uppercase"]`
- **Input Início da Parada**: No escopo da linha: `input[type="text"][class*="text-slate-800 font-mono"]`
- **Input Chegada da Parada**: No escopo da linha: `input[type="text"][class*="text-slate-800 font-mono"]`
- **Select Status da Parada**: No escopo da linha: `select` (Contém opções: `ROTA FINALIZADA`, `CHEGADA NO CLIENTE`, `EM ANDAMENTO`, `PENDENTE`)
- **Input Paradas/Observação**: No escopo da linha: `input` (Edição de observação adicional)
- **Botão Excluir Parada**: No escopo da linha: `button:has(svg[class*="text-red-400"])` ou lixeira.

---

## 3. Especificações Funcionais e Regras de Negócios

### 3.1 Busca e Seleção de Boletins de Viagem (Aba Viagens Ativas)
- **Entrada de Busca**: O usuário insere um termo de busca no input superior.
- **Processamento de Filtro**:
  - A busca deve filtrar dinamicamente a lista de viagens disponíveis.
  - O filtro deve testar se o termo é uma substring (case-insensitive) do: **Nome do Motorista**, **Placa do Veículo**, **Número da Frota** ou **ID do Manifesto**.
  - **Efeito Colateral Crítico**: Ao digitar um termo, se houver qualquer viagem que satisfaça o critério, o sistema deve **selecionar automaticamente a primeira viagem correspondente** como a viagem ativa atual no painel.
- **Seletor de Manifesto (Dropdown)**: Deve listar estritamente as viagens filtradas no passo anterior, mantendo a viagem ativa selecionada como a opção padrão.

### 3.2 Máquina de Estados e Gatilhos de Horários das Paradas
Cada parada de entrega operacional possui um ciclo de vida controlado pelo status. A transição de status dispara alterações automatizadas nos horários registrados para evitar que o motorista precise preencher manualmente dados repetitivos:

```
                  ┌──────────────────────────────────────────────┐
                  │                   PENDENTE                   │
                  └──────────────────────┬───────────────────────┘
                                         │
                                         ▼
                  ┌──────────────────────────────────────────────┐
                  │                 EM ANDAMENTO                 │ <───┐ (Reseta Chegada para "--:--")
                  └──────────────────────┬───────────────────────┘     │
                                         │                             │
                                         ▼                             │
                  ┌──────────────────────────────────────────────┐     │
                  │              CHEGADA NO CLIENTE              ├─────┘
                  │   (Registra automatico "liveClock" atual)    │
                  └──────────────────────┬───────────────────────┘
                                         │
                                         ▼
                  ┌──────────────────────────────────────────────┐
                  │               ROTA FINALIZADA                │
                  │(Registra "liveClock" se Chegada estiver vazia)
                  └──────────────────────────────────────────────┘
```

#### Regras de Transição de Status e Tratamento de Horários (Gatilhos de Teste)
1. **Transição para `CHEGADA NO CLIENTE`**:
   - **Gatilho**: Ao selecionar "CHEGADA NO CLIENTE" no dropdown de status de uma parada.
   - **Ação**: O campo "Chegada" daquela linha deve ser automaticamente atualizado com o valor atual do relógio dinâmico do sistema (`liveClock`), contendo o horário preciso no formato `HH:MM:SS`.
   - **Registro**: Deve emitir um log de conformidade e auditoria com severidade `info`.

2. **Transição para `EM ANDAMENTO`**:
   - **Gatilho**: Ao selecionar "EM ANDAMENTO" no dropdown de status.
   - **Ação**: O campo "Chegada" daquela linha deve ser resetado imediatamente para o valor de placeholder `"--:--"`. Isso permite que o usuário desfaça erros de digitação sem deixar vestígios de horários inválidos na folha de ponto.

3. **Transição para `ROTA FINALIZADA`**:
   - **Gatilho**: Ao selecionar "ROTA FINALIZADA" no dropdown de status.
   - **Ação**: Se o campo "Chegada" correspondente estiver vazio, for `"--:--"` ou `"PENDENTE"`, o sistema deve preencher automaticamente o campo com o valor do relógio atual do sistema (`liveClock`). Se o campo já contiver um horário previamente definido, o valor existente **não deve ser sobrescrito** para preservar o registro histórico exato da chegada.

4. **Inclusão Dinâmica de Nova Parada ("Adicionar Destino")**:
   - **Gatilho**: Clique no botão "Adicionar Destino".
   - **Ação**: Uma nova linha é adicionada ao final da tabela de percurso detalhado com:
     - Destino: `"NOVO DESTINO"`
     - Início: Horário do relógio atual do sistema (`liveClock`)
     - Chegada: `"--:--"`
     - Status: `"EM ANDAMENTO"` (Garantindo que a nova parada herde automaticamente o status ativo de trânsito).
     - Observação: Campo de texto livre em branco.

### 3.3 Regras de Cálculo Matemático do KM Rodado
O cálculo de quilometragem percorrida na viagem é um dos principais indicadores de custos e consumo do veículo:
- **Fórmula de Cálculo**: 
$$\text{KM Rodado} = \text{KM Final} - \text{KM Inicial}$$
- **Validações Obrigatórias de Entrada**:
  - Se `KM Final` não for um número válido (ex: vazio, letras, caracteres especiais), o resultado exibido para o KM Rodado deve ser `0 km`.
  - Se `KM Final` for menor do que o `KM Inicial` (ex: tentativa de adulteração de odômetro ou erro de digitação), o KM Rodado exibido deve ser imediatamente forçado para `0 km` para evitar divergência de dados no fechamento contábil.
  - A interface deve exibir o resultado de forma dinâmica e reativa, sem necessidade de cliques em botões de confirmação para salvar.

---

## 4. Matriz de Casos de Teste para Automação (QA Blueprint)

A tabela abaixo define os roteiros exatos para a criação de scripts automatizados de validação ponta a ponta (E2E), garantindo a ausência de bugs na aplicação.

### 4.1 Cenários de Teste: Máquina de Estados e Eventos Temporais

| ID do Caso | Descrição do Caso de Teste | Ações de Entrada do Teste | Resultado Esperado (Critério de Aceite) |
| :--- | :--- | :--- | :--- |
| **TC-001** | Validação de Transição de Chegada Eletrônica | 1. Acessar a aba `active_trips`. <br>2. Localizar a primeira linha da tabela de percurso. <br>3. Alterar o valor do select de Status para `CHEGADA NO CLIENTE`. | O input de horário de chegada deve ser imediatamente preenchido com o valor de `liveClock` atual. |
| **TC-002** | Reversão de Status para Trânsito | 1. Selecionar uma parada com horário de chegada preenchido (ex: `11:30:00`). <br>2. Alterar o status para `EM ANDAMENTO`. | O horário de chegada deve ser limpo, exibindo `"--:--"`. |
| **TC-003** | Finalização de Rota com Preservação de Dados | 1. Selecionar uma parada com horário de chegada já preenchido manualmente (ex: `10:15:00`). <br>2. Alterar o status para `ROTA FINALIZADA`. | O status deve mudar para "ROTA FINALIZADA", mas o horário de chegada deve continuar como `10:15:00` (não pode ser sobrescrito). |
| **TC-004** | Finalização de Rota sem Chegada Prévia | 1. Selecionar uma parada com horário de chegada igual a `"--:--"`. <br>2. Alterar o status para `ROTA FINALIZADA`. | O campo de chegada deve ser automaticamente preenchido com o `liveClock` do momento da ação. |
| **TC-005** | Inclusão Dinâmica de Rota | 1. Clicar em "Adicionar Destino". | Uma nova linha de parada deve aparecer na tabela. O campo de destino deve conter "NOVO DESTINO", início deve ser igual ao `liveClock` e status igual a "EM ANDAMENTO". |

### 4.2 Cenários de Teste: Filtros, Pesquisas e Cálculos Operacionais

| ID do Caso | Descrição do Caso de Teste | Ações de Entrada do Teste | Resultado Esperado (Critério de Aceite) |
| :--- | :--- | :--- | :--- |
| **TC-006** | Busca Combinada (Placa/Frota) | 1. No input de pesquisa, digitar a placa de um veículo existente (ex: `DPF0H33-2`). | O sistema deve filtrar as viagens, restando apenas os correspondentes e selecionar automaticamente o boletim correto no formulário. |
| **TC-007** | Busca Sem Resultados | 1. Digitar uma string inexistente no input de busca (ex: `BUSCA_IMPOSSIVEL`). | O dropdown de boletins deve exibir "NENHUM BOLETIM ENCONTRADO" ou ficar vazio. O sistema não deve quebrar ou gerar erros de tela preta. |
| **TC-008** | Validação Matemática de Odômetro Consistente | 1. Configurar KM Inicial como `100000`. <br>2. Digitar `100450` no campo de KM Final. | O indicador de KM Rodado deve exibir exatamente `450 km`. |
| **TC-009** | Bloqueio de Adulteração / Odômetro Negativo | 1. Configurar KM Inicial como `100000`. <br>2. Digitar `99950` no campo de KM Final (valor menor que o inicial). | O indicador de KM Rodado deve exibir `0 km` (proteção lógica contra dados negativos). |
| **TC-010** | Limpeza de Busca (Reset de Estado) | 1. Digitar termo de busca. <br>2. Clicar no botão "Limpar". | A busca deve ser limpa e todas as viagens devem voltar a ficar disponíveis para seleção. |

---

## 5. Diretrizes de Regressão Visual e UI/UX (Design System Integrity)

Para ferramentas de regressão baseadas em imagem (como Percy ou Applitools), certifique-se de que os estados visuais dos elementos correspondam exatamente aos códigos de cor e tokens do Tailwind definidos no design do sistema:

### 5.1 Crachás e Estados de Alerta (Status Badges)
O sistema possui alta fidelidade de cor para diferenciar com segurança o andamento operacional na mesa de despacho logístico:

- **ROTA FINALIZADA** (Status Concluído):
  - Fundo: `bg-slate-100` (Cinza neutro de conformidade)
  - Texto: `text-slate-700`
  - Borda: `border-slate-300`
- **EM ANDAMENTO** (Status Ativo em Trânsito):
  - Fundo: `bg-[#fff3e0]` (Laranja operacional de atenção)
  - Texto: `text-[#ef6c00]`
  - Borda: `border-[#ffe0b2]`
- **CHEGADA NO CLIENTE / NO CLIENTE** (Status de Carga/Descarga ativa):
  - Fundo: `bg-sky-50` (Azul/Ciano de conexão eletrônica estável)
  - Texto: `text-sky-700`
  - Borda: `border-sky-200`
- **PENDENTE** (Status Aguardando Liberação):
  - Fundo: `bg-[#f8fafc]` (Cor neutra e fria)
  - Texto: `text-[#64748b]`
  - Borda: `border-[#e2e8f0]`

### 5.2 Teste Visual do Painel de KM Rodado
O cartão de controle de quilometragem rodada possui um tema escuro e de alta visibilidade industrial:
- Fundo do Cartão: `bg-[#0e1726]` (Preto/Azul escuro com cantos arredondados de alta densidade `rounded-2xl`).
- Indicador do Odômetro Final: Um input encapsulado em estilo LCD industrial (`bg-slate-800 text-white rounded-lg border border-slate-700`).
- Texto do Odômetro Rodado: Cor verde brilhante (`text-[#10b981]`) simulando displays luminosos de telemetria embarcada.
- O layout deve ser verificado em dispositivos móveis (`max-width: 768px`) para garantir que os campos de dados não quebrem as linhas do boletim nem gerem barras de rolagem horizontais excessivas na tela de preenchimento.
