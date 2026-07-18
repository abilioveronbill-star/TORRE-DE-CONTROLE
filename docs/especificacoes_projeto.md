# Especificações do Projeto — Boletim Central Displan (Diários de Bordo)

Este documento descreve detalhadamente as regras de negócio, estruturas de dados, fluxos de interação e especificações de layout do sistema **Boletim Central Displan**. O objetivo deste documento é servir de guia técnico definitivo para a criação de suítes de testes automatizados (unitários, de integração e ponta a ponta/E2E).

---

## 1. Visão Geral da Aplicação

A aplicação **Boletim Central Displan** é um painel completo para gestão de frotas, motoristas, operadores e, principalmente, controle em tempo real dos diários de bordo e boletins de viagens ativas. 

O sistema é construído utilizando **React**, **Next.js 15+ (App Router)** e estilizado com **Tailwind CSS**, priorizando alta fidelidade visual, feedback interativo imediato, facilidade de uso em dispositivos móveis e desktops, e persistência local refinada de estados.

---

## 2. Estrutura de Abas (Navegação)

A aplicação é estruturada como um aplicativo de visualização única baseado em abas de estado. O estado `activeTab` determina a tela renderizada:

1. **`monitoring` (Painel Geral)**: Métricas consolidadas, lista de viagens resumidas e indicadores de status em tempo real.
2. **`active_trips` (Viagens Ativas - Detalhamento)**: Foco principal do controle operacional, onde são gerenciados os boletins individuais, paradas de entrega, registros de KM e status de trânsito.
3. **`fleet` (Controle da Frota)**: Cadastro e acompanhamento de status de veículos (placa, número de frota, nível de combustível, inspeção).
4. **`drivers` (Cadastro de Motoristas)**: Acompanhamento de motoristas vinculados (Fixo/Agregado, avaliações, status).
5. **`users` (Operadores do Sistema)**: Controle de acessos de operadores (Admin/Operador, e-mail, status).
6. **`database` (Central de Dados)**: Visualização de logs de auditoria e depuração de estado da aplicação.

---

## 3. Modelo de Dados (Schemas)

Para garantir que os testes validem os tipos corretamente, a aplicação utiliza as seguintes interfaces TypeScript:

```typescript
type TripStatus = "Alerta" | "Em Trânsito" | "Parado" | "Finalizada";

interface DeliveryStop {
  destino: string;       // Nome do destino/cliente
  inicio: string;        // Horário de início da jornada para a parada (HH:MM:SS)
  chegada: string;       // Horário de chegada real no cliente (HH:MM:SS ou "--:--")
  status: string;        // Status da parada ("PENDENTE", "EM ANDAMENTO", "CHEGADA NO CLIENTE", "ROTA FINALIZADA")
  observacao: string;    // Observações ou paradas adicionais (ex: parada para refeição, abastecimento)
}

interface Trip {
  id: string;               // Identificador único (ex: #V-78709)
  plate: string;            // Placa do veículo (ex: DPF0H33-2)
  driverName: string;       // Nome do motorista
  assistantName?: string;   // Nome do ajudante auxiliar de carga
  status: TripStatus;       // Status macro da viagem
  macro: string;            // Rota macro (ex: Curitiba - PR)
  originCity?: string;      // Cidade de origem
  destinationCity?: string; // Cidade de destino
  destinationName?: string; // Nome do local de entrega
  observations?: string;    // Observações gerais da viagem
  departureTime: string;    // Horário de saída (HH:MM)
  initialKm: number;        // Odômetro de partida (ex: 120000)
  finalKm: number | string; // Odômetro de chegada (editável)
  efficiency: number;       // Eficiência calculada (0 a 100)
  signalization: string;    // Status do sinal do rastreador (ex: "Há 2 min", "Sem Sinal")
  stops?: DeliveryStop[];   // Array de paradas sequenciais de entrega
  date?: string;            // Data do boletim
  fleetNumber?: string;     // Número identificador da frota (ex: FROTA 522)
}

interface Vehicle {
  plate: string;
  fleetNumber: string;
  model: string;
  status: "EM ROTA" | "DISPONÍVEL" | "MANUTENÇÃO";
  fuelLevel: number;
  inspection: "OK" | "PENDENTE";
}

interface Driver {
  id: string;
  name: string;
  rating?: number;
  type: "FIXO" | "AGREGADO";
  status: "Ativo" | "Inativo";
  licenseCategory: string;
}
```

---

## 4. Regras de Negócio e Comportamento Operacional

### 4.1 Aba de Pesquisa e Filtros (Viagens Ativas)
Para facilitar a localização dos diários de bordo, a interface de **Viagens Ativas (`active_trips`)** conta com um painel de pesquisa superior composto de:
- **Input de Pesquisa (`activeTripSearch`)**:
  - Filtra dinamicamente a lista de boletins.
  - A busca é realizada de forma case-insensitive comparando com: **Nome do Motorista**, **Placa do Veículo**, **Número da Frota** ou **ID do Boletim**.
  - Digitar um termo seleciona automaticamente o primeiro boletim correspondente encontrado.
  - Botão de "Limpar" limpa a pesquisa e redefine os filtros.
- **Seletor de Boletins (Select Dropdown)**:
  - Exibe apenas os boletins resultantes do filtro de busca.
  - Permite alternar rapidamente entre os boletins correspondentes.

---

### 4.2 Controle Dinâmico das Paradas de Entrega (`DeliveryStop`)
Cada boletim possui uma lista de paradas operacionais sob a tabela **"Percurso Detalhado"**. O preenchimento dos horários operacionais é automatizado com base na mudança de status de cada parada:

| Status Selecionado | Comportamento do Campo "Chegada" | Descrição do Fluxo |
| :--- | :--- | :--- |
| **`PENDENTE`** | Mantém `--:--` ou valor inserido. | Status inicial de paradas ainda não iniciadas. |
| **`EM ANDAMENTO`** | Reseta automaticamente para **`--:--`**. | Indica que o veículo está em deslocamento para aquele destino. Limpa marcas de chegada prévias. |
| **`CHEGADA NO CLIENTE`** | Preenche automaticamente com o **Horário Atual** (Live Clock). | Aciona o gatilho eletrônico de chegada. Registra no odômetro o tempo real do momento da ação. |
| **`ROTA FINALIZADA`** | Preenche automaticamente com o **Horário Atual** se estiver vazio, `--:--` ou `PENDENTE`. | Marca a conclusão do trecho. Garante que haja um horário de chegada válido registrado para cálculo operacional. |

#### Ações Adicionais:
- **Adicionar Destino**: O botão `Adicionar Destino` insere dinamicamente uma nova parada ao fim da lista com:
  - Destino padrão: `"NOVO DESTINO"`
  - Início padrão: Horário atual do relógio (`liveClock`)
  - Chegada padrão: `"--:--"`
  - Status padrão: `"EM ANDAMENTO"`
- **Excluir Destino**: Botão com ícone de lixeira que remove imediatamente a parada selecionada do vetor, atualizando o estado persistido.

---

### 4.3 Controle de Quilometragem (KM Rodado)
O cálculo da quilometragem percorrida durante a rota é automatizado para evitar falhas de digitação dos operadores:
- **KM Inicial (`initialKm`)**: Valor estático de partida do veículo, obtido do cadastro inicial da viagem.
- **KM Final (`finalKm`)**: Campo editável (input numérico).
- **Cálculo do KM Rodado**:
  - Calculado em tempo real: $\text{KM Rodado} = \text{KM Final} - \text{KM Inicial}$
  - Se `finalKm` não for um número válido, for vazio ou for menor que `initialKm`, o KM Rodado exibido é **`0 km`**.
  - O cálculo aceita strings numéricas que são convertidas internamente para inteiros de forma segura.

---

### 4.4 Sincronização Eletrônica e Auditoria
- **Relógio Ativo (`liveClock`)**: Um relógio de alta precisão atualizado a cada segundo simula a telemetria em tempo real do sistema de rastreamento.
- **Log de Auditoria**: Qualquer alteração manual de status, inclusão ou exclusão de paradas gera uma entrada estruturada no histórico de auditoria (`addAuditLog`) contendo nível de severidade (info, alert), mensagem detalhada e referência do manifesto associado.
- **Persistência Local**: Todas as modificações no estado dos boletins são salvas de forma síncrona no `localStorage` sob a chave `"displan_trips"`.

---

## 5. Diretrizes para Escrita de Testes (Estratégia de Testes)

Ao automatizar testes para esta aplicação (usando **Jest + Testing Library** ou **Playwright/Cypress**), certifique-se de validar os cenários descritos abaixo:

### 5.1 Cenários de Teste de Unidade / Integração (Componentes React)

1. **Validação do Filtro de Pesquisa de Viagem**:
   - **Dado** que o usuário digita um nome de motorista no campo de pesquisa da aba de Viagens Ativas;
   - **Quando** a busca encontra correspondentes;
   - **Então** o primeiro item compatível deve se tornar o boletim selecionado e o dropdown deve listar apenas as opções filtradas.
   - **E** ao clicar em "Limpar", a pesquisa deve ser redefinida e exibir todas as viagens disponíveis novamente.

2. **Gatilho de Status "CHEGADA NO CLIENTE"**:
   - **Dado** que um boletim está selecionado e exibe suas paradas;
   - **Quando** o operador altera o status de uma parada para `"CHEGADA NO CLIENTE"`;
   - **Então** o input de horário de chegada daquela parada específica deve ser preenchido instantaneamente com o valor atual do `liveClock` da aplicação.

3. **Reset de Chegada para "EM ANDAMENTO"**:
   - **Dado** que uma parada possui um horário de chegada preenchido (ex: `"12:13:04"`);
   - **Quando** o operador altera o status da parada de volta para `"EM ANDAMENTO"`;
   - **Então** o horário de chegada deve ser imediatamente limpo e exibir o marcador `"--:--"`.

4. **Gatilho de Finalização de Rota sem Chegada**:
   - **Dado** que uma parada possui o horário de chegada como `"--:--"`;
   - **Quando** o operador altera seu status para `"ROTA FINALIZADA"`;
   - **Então** o sistema deve atribuir automaticamente o horário atual do `liveClock` ao campo de chegada.

5. **Adição Dinâmica de Nova Parada**:
   - **Dado** que o usuário clica no botão "Adicionar Destino";
   - **Quando** a ação é processada;
   - **Então** um novo registro de parada deve aparecer na lista com o nome `"NOVO DESTINO"`, o horário de início igual ao `liveClock` atual, o horário de chegada como `"--:--"` e o status como `"EM ANDAMENTO"`.

6. **Cálculo Matemático do KM Rodado**:
   - **Dado** que o KM Inicial é `100000`;
   - **Quando** o operador insere `100450` no input de KM Final;
   - **Então** o indicador de KM Rodado deve atualizar dinamicamente para mostrar `450 km`.
   - **Quando** o operador insere um valor menor (ex: `99999`) ou inválido;
   - **Então** o indicador de KM Rodado deve mostrar `0 km` de forma segura.

---

## 6. Layout e Estilo Visual

Para testes visuais e de regressão CSS:
- **Tema Geral**: O layout é estruturado com foco em excelente contraste, fundo claro texturizado (`bg-[#f8fafc]`) com cartões em branco puro (`bg-white`) contornados por bordas sutis (`border-slate-200/90`).
- **Diferenciação Visual de Status de Paradas**:
  - `ROTA FINALIZADA`: Estilo sóbrio com fundo cinza claro (`bg-slate-100 text-slate-700 border-slate-300`).
  - `EM ANDAMENTO`: Alerta ativo com cor laranja (`bg-[#fff3e0] text-[#ef6c00] border-[#ffe0b2]`).
  - `CHEGADA NO CLIENTE`: Confirmação segura em tom verde/ciano (`bg-sky-50 text-sky-700 border-sky-200`).
  - `PENDENTE`: Elemento neutro (`bg-[#f8fafc] text-[#64748b] border-[#e2e8f0]`).
- **Acessibilidade**: Todos os textos possuem contraste em conformidade com as diretrizes de acessibilidade para garantir a perfeita legibilidade operacional no ambiente de despacho da transportadora.
