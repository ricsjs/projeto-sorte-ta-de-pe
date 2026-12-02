# Projeto Sorte Tá de Pé

Loja de produtos digitais de viagem (PDF) que dão números da sorte. O cliente cria uma conta, escolhe os produtos e paga tudo num PIX. O sistema reserva os números do sorteio ativo e envia por e-mail os números e os links de download dos PDFs comprados. O operador acompanha as vendas e exporta o retorno para a Capemisa.

- **Backend:** PHP 8.1+ puro, sem Composer (`backend-php/`)
- **Frontend:** React com Vite (`frontend/`). O build gera arquivos estáticos, que o próprio PHP entrega
- **Banco:** SQLite (padrão) ou MySQL
- **Pagamento:** InfinitePay (Checkout Integrado) ou Asaas (PIX). Para demonstração, existe um modo simulado
- **E-mail:** envio real por SMTP. WhatsApp ainda simulado

## Instalar

O repositório não traz segredos, bancos nem o build do frontend. Depois de clonar:

```
cd frontend && npm install && npm run build      # gera frontend/dist (Node 18+)
cd ../backend-php && cp .env.example .env        # preencha o .env
php -S 127.0.0.1:8000 index.php                  # local; em produção use Apache ou Nginx
```

Abra http://localhost:8000. Para desenvolver o frontend com recarga automática, rode `npm run dev` em `frontend/` com o PHP ligado.

Ficam fora do Git (ver `.gitignore`): `.env`, `*.db` e `backend-php/data/`, `node_modules/` e `frontend/dist/`.

**Requisitos do PHP:** extensões `pdo_sqlite` ou `pdo_mysql`, `curl`, `openssl`, `zip`, `mbstring` e `fileinfo`.

## Hospedagem

- **Apache:** suba `backend-php/` e `frontend/dist/` mantendo a estrutura (`frontend/dist` ao lado de `backend-php`). O `.htaccess` envia tudo para o `index.php` e bloqueia `data/`, `src/`, `ferramentas/` e `.env`.
- **Nginx:** aponte todas as rotas para `index.php`. Em PHP-FPM, o e-mail sai em segundo plano depois da resposta ao webhook.
- O frontend pode ficar em outro caminho se você definir `FRONTEND_DIST`.

## Estrutura

```
backend-php/
  index.php                 roteador da API e entrega do site
  src/app.php               regras: clientes, vendas, pagamento, sorteios, painel
  src/produtos.php          catálogo (preço, números por unidade, PDF) e downloads
  src/db.php                banco (SQLite/MySQL), .env e respostas HTTP
  src/operadores.php        login e acessos do painel
  src/infinitepay.php       Checkout Integrado da InfinitePay
  src/asaas.php             cobrança PIX do Asaas
  src/email.php             cliente SMTP próprio (STARTTLS/SSL, MIME, anexo)
  src/planilha.php          leitura de XLSX e CSV
  ferramentas/sqlite_para_mysql.php   migra os dados do SQLite para o MySQL
  data/produtos/*.pdf       PDFs dos produtos (fora do Git; suba no servidor à mão)
  lote_exemplo_capemisa.xlsx / .csv   lote de exemplo com 50 números
  numeros_exemplo.csv       lote curto (8), para testar esgotamento
frontend/src/
  Loja.jsx                  loja, cadastro, conta do cliente, pagamento
  Painel.jsx                painel do operador e do administrador
  api.js                    chamadas HTTP
```

## Conta do cliente

O comprador se cadastra uma vez, com nome, CPF validado, e-mail, WhatsApp e senha. Depois, entra com o e-mail ou o CPF e compra quantas vezes quiser.

- **Compra:** o cliente escolhe a quantidade de cada produto (até 50 de cada) e paga tudo num PIX. Os números de cada produto somam, até 100 por compra e limitados ao estoque.
- **Reserva:** no pagamento, todos os números da compra são reservados de uma vez. Se o estoque não cobrir, nenhum é reservado e a venda fica `sem_numero`. Os PDFs ficam liberados mesmo assim.
- **Área do cliente:** mostra os números de cada sorteio, os PDFs para baixar, as compras e os pagamentos pendentes.
- **Editar cadastro:** o cliente troca o WhatsApp e a senha, sempre confirmando a senha atual. Quando a senha muda, as outras sessões são encerradas.

## Produtos

O catálogo fica em `backend-php/src/produtos.php`:

| Produto | Preço | Números por unidade | PDF |
|---|---|---|---|
| Roteiro Gramado | R$ 9,97 | 5 | `data/produtos/roteiro-gramado.pdf` |
| Roteiro João Pessoa | R$ 9,97 | 5 | `data/produtos/roteiro-joao-pessoa.pdf` |
| Manual Monte sua Mala: Primavera, Verão, Outono, Inverno | R$ 3,00 | 1 | `data/produtos/mala-<estação>.pdf` |
| Livro para colorir: Uma aventura em Foz do Iguaçu | R$ 5,00 | 2 | `data/produtos/colorir-livro-1.pdf` |
| Livro para colorir: Uma aventura em João Pessoa | R$ 5,00 | 2 | `data/produtos/colorir-livro-2.pdf` |

- **Produto novo:** acrescente uma linha em `PRODUTOS` e coloque o PDF no caminho indicado. Um produto sem PDF no servidor fica fora da loja, e o card "E-mail" do painel aponta o arquivo que falta.
- **Histórico:** cada venda guarda os itens com nome, preço e números do momento da compra (tabela `venda_itens`). Mudar o catálogo não altera as vendas antigas. As vendas de antes do catálogo contam como Roteiro Gramado, com 1 número por unidade.
- **Entrega:** os PDFs não vão anexados, porque alguns passam do limite de tamanho dos provedores de e-mail (o livro tem 81 MB). O e-mail traz um link por produto, `/api/downloads/<token>/<produto>`. O token é exclusivo de cada compra e o link só funciona com o pagamento confirmado e a venda não cancelada. Os links não expiram e também aparecem na conta do cliente.
- **Endereço dos links:** usa `URL_PUBLICA` ou, sem ela, o domínio da requisição. Em produção, defina `URL_PUBLICA` para que os links do e-mail apontem sempre para o domínio certo.

## Painel

O painel abre pelo endereço `/painel` (não há link para ele na loja) e exige um login próprio, separado da conta de cliente.

| Perfil | Pode |
|---|---|
| Administrador | tudo o que o operador faz, mais cadastrar sorteios, criar e remover acessos e zerar a base |
| Operador | importar lotes, ver vendas e clientes, reenviar, cancelar, pausar a loja e exportar |

- **Primeiro acesso:** o primeiro administrador vem de `ADMIN_NOME`, `ADMIN_EMAIL` e `ADMIN_SENHA` no `.env`, e só é criado quando ainda não existe nenhum acesso. Depois disso, as senhas ficam no banco.
- **Sessão:** dura 12 horas. Depois de 8 tentativas de login erradas em 15 minutos, aquele IP fica bloqueado.
- **Exportação:** gera o CSV de retorno para a Capemisa, com uma linha por número e os dados do titular, e pode ser filtrada por sorteio.

## Sorteios

O painel cadastra quantos sorteios quiser, cada um com nome, data e seus próprios números. Só um fica ativo por vez.

- **Venda:** a loja vende apenas números do sorteio ativo. Sem sorteio ativo, a loja fica fechada.
- **Troca de sorteio:** cada venda guarda o sorteio em que foi feita. Um pagamento gerado antes da troca recebe números do sorteio original.
- **Importação:** o operador escolhe o sorteio que recebe o lote. O mesmo número pode existir em sorteios diferentes, mas não pode repetir dentro do mesmo sorteio.
- **Gestão:** só administradores criam, editam, ativam e removem sorteios. Só dá para remover um sorteio inativo e sem vendas.

## Pagamento

O provedor é escolhido com `PAGAMENTO` no `.env`.

### InfinitePay (`PAGAMENTO=infinitepay`)

Defina `INFINITEPAY_HANDLE` com a InfiniteTag, sem o `$`. O checkout externo precisa estar ativado no app da InfinitePay.

- **Link de pagamento:** cada compra cria um link (`POST /links`, valores em centavos). O cliente paga na página da InfinitePay, por PIX ou cartão, e volta para `/?pagamento=<order_nsu>`.
- **Confirmação:** chega pelo webhook `POST /api/webhook/infinitepay` e pela volta do cliente (`POST /api/pagamento/infinitepay/retorno`).
- **Conferência:** o webhook não tem assinatura, então todo aviso é conferido em `POST /payment_check` antes de liberar os números, e o valor pago precisa bater com o da venda.
- **Endereços:** o endereço de volta e o do webhook usam o domínio da requisição. Para fixar outro, defina `URL_PUBLICA`.

### Asaas (`PAGAMENTO=asaas`)

| Variável | Uso |
|---|---|
| `ASAAS_API_KEY` | chave da API (`$aact_...`), entre aspas simples no `.env` |
| `ASAAS_URL` | `https://api.asaas.com/v3` (produção) ou `https://api-sandbox.asaas.com/v3` |
| `ASAAS_WEBHOOK_TOKEN` | token que o Asaas manda no header `asaas-access-token` |

- **Cliente:** antes de criar um cliente no Asaas, o sistema procura pelo CPF. As notificações do Asaas ficam desligadas.
- **Cobrança:** cada compra vira uma cobrança PIX com vencimento no dia seguinte. A tela mostra o QR Code e o copia e cola.
- **Confirmação:** chega pelo webhook `POST /api/webhook/asaas` (eventos `PAYMENT_RECEIVED` e `PAYMENT_CONFIRMED`) e também pela tela do PIX, que consulta o Asaas a cada 5 segundos.
- **Limites:** o Asaas recusa cobranças abaixo de R$ 5,00. Se a conta tiver uma lista de IPs autorizados, o IP do servidor precisa estar nela.

### Simulado (`PAGAMENTO=simulado`)

A tela mostra um botão "Simular pagamento confirmado", que chama o mesmo código do webhook real. Com um provedor real ligado, a simulação fica bloqueada.

## Banco de dados: SQLite ou MySQL

| Variável | Uso |
|---|---|
| `DB_DRIVER` | `sqlite` (padrão, arquivo `data/poc.db`) ou `mysql` |
| `DB_HOST`, `DB_PORT` | servidor MySQL (padrão `127.0.0.1:3306`) |
| `DB_NAME`, `DB_USER`, `DB_PASS` | banco e usuário. O banco precisa existir. As tabelas são criadas no primeiro acesso |

Requisitos do MySQL: versão 5.7 ou 8.x (ou MariaDB 10.2+), InnoDB e utf8mb4.

Para levar os dados do SQLite para o MySQL:

1. Crie um banco vazio no MySQL e preencha `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER` e `DB_PASS` no `.env`.
2. Rode `php ferramentas/sqlite_para_mysql.php`. Ele cria as tabelas, copia tudo mantendo os ids e confere as contagens. Se algo falhar, nada é gravado. Ele se recusa a rodar num banco que já tenha vendas, clientes ou números.
3. Troque para `DB_DRIVER=mysql` no `.env`.

O SQL das regras é o mesmo nos dois bancos. As diferenças ficam nos helpers de `src/db.php`: `agora()`, `transacao()`, `para_update()`, `concat_numeros()` e `set_cfg()`.

## E-mail

1. Preencha os dados do SMTP no `backend-php/.env`. O `.env.example` tem modelos para Gmail (senha de app) e Resend.
2. No painel, o card "E-mail" mostra "envio real". Use "Enviar teste" para conferir.

O envio roda depois que os números são gravados, então o webhook responde rápido. Se o envio falhar, a venda fica `falha_envio`, com o motivo no painel, e o botão Reenviar tenta de novo. Sem SMTP, o e-mail roda em modo simulado.

Para pôr um link do regulamento no e-mail, use `REGULAMENTO_URL`. Os PDFs dos produtos estão na seção Produtos.

## Garantias

- **Sem número duplicado:** a reserva é atômica. No SQLite, usa `BEGIN IMMEDIATE`. No MySQL, trava a venda e o sorteio (`FOR UPDATE`) e repete a transação sozinho em caso de deadlock. Esse comportamento foi testado com pagamentos simultâneos.
- **Avisos repetidos:** um webhook repetido devolve os números já reservados, sem gerar outros.
- **Grava antes de enviar:** os números ficam registrados mesmo se o envio falhar.
- **Estoque esgotado:** a venda fica `sem_numero` e a loja pausa sozinha. Importar um lote novo no sorteio ativo destrava a loja.
- **Importação:** números duplicados são rejeitados linha a linha, com o motivo.

## Ainda simulado

| Parte | Hoje | Para produção |
|---|---|---|
| WhatsApp | grava a mensagem na tabela `envios` como simulada | Meta Cloud API, Z-API etc. (`entregar_whatsapp()` em `src/app.php`) |
