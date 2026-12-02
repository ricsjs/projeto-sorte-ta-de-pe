<?php
/**
 * Catalogo da loja. Cada unidade comprada da direito a 'numeros' numeros da sorte.
 * O PDF de cada produto fica em data/produtos/ (fora do Git e bloqueado para acesso direto)
 * e chega ao cliente por link de download, que so funciona para compra paga.
 *
 * Produto novo: acrescente aqui e coloque o PDF no caminho de 'arquivo'.
 * Produto sem PDF no servidor some da loja sozinho, para nunca vender o que nao da para entregar.
 * Vendas antigas guardam nome, valor e numeros do momento da compra (tabela venda_itens).
 */

declare(strict_types=1);

const CATEGORIAS = [
    'roteiro' => 'Roteiros de viagem',
    'mala' => 'Manual Monte sua Mala',
    'colorir' => 'Livro para colorir na viagem',
];

const PRODUTOS = [
    'roteiro-gramado' => ['categoria' => 'roteiro', 'nome' => 'Roteiro Gramado', 'curto' => 'Gramado',
                          'valor' => 9.97, 'numeros' => 5, 'arquivo' => 'data/produtos/roteiro-gramado.pdf'],
    'roteiro-joao-pessoa' => ['categoria' => 'roteiro', 'nome' => 'Roteiro João Pessoa', 'curto' => 'João Pessoa',
                              'valor' => 9.97, 'numeros' => 5, 'arquivo' => 'data/produtos/roteiro-joao-pessoa.pdf'],
    'mala-primavera' => ['categoria' => 'mala', 'nome' => 'Manual Monte sua Mala: Primavera', 'curto' => 'Primavera',
                         'valor' => 3.00, 'numeros' => 1, 'arquivo' => 'data/produtos/mala-primavera.pdf'],
    'mala-verao' => ['categoria' => 'mala', 'nome' => 'Manual Monte sua Mala: Verão', 'curto' => 'Verão',
                     'valor' => 3.00, 'numeros' => 1, 'arquivo' => 'data/produtos/mala-verao.pdf'],
    'mala-outono' => ['categoria' => 'mala', 'nome' => 'Manual Monte sua Mala: Outono', 'curto' => 'Outono',
                      'valor' => 3.00, 'numeros' => 1, 'arquivo' => 'data/produtos/mala-outono.pdf'],
    'mala-inverno' => ['categoria' => 'mala', 'nome' => 'Manual Monte sua Mala: Inverno', 'curto' => 'Inverno',
                       'valor' => 3.00, 'numeros' => 1, 'arquivo' => 'data/produtos/mala-inverno.pdf'],
    'colorir-livro-1' => ['categoria' => 'colorir', 'nome' => 'Livro para colorir: Uma aventura em Foz do Iguaçu', 'curto' => 'Uma aventura em Foz do Iguaçu',
                          'valor' => 5.00, 'numeros' => 2, 'arquivo' => 'data/produtos/colorir-livro-1.pdf'],
    'colorir-livro-2' => ['categoria' => 'colorir', 'nome' => 'Livro para colorir: Uma aventura em João Pessoa', 'curto' => 'Uma aventura em João Pessoa',
                          'valor' => 5.00, 'numeros' => 2, 'arquivo' => 'data/produtos/colorir-livro-2.pdf'],
];

/** Vendas de antes do catalogo nao tem itens: eram todas do roteiro de Gramado, 1 numero cada. */
const PRODUTO_LEGADO = 'roteiro-gramado';

/** Quantas unidades de um mesmo produto cabem numa compra. */
const MAX_UNIDADES_PRODUTO = 50;

function caminho_arquivo(string $p): string
{
    // caminho relativo e resolvido a partir da pasta do backend
    return preg_match('#^([a-zA-Z]:[\\\\/]|/)#', $p) ? $p : BASE_DIR . '/' . $p;
}

function produto(string $id): ?array
{
    return isset(PRODUTOS[$id]) ? ['id' => $id] + PRODUTOS[$id] : null;
}

function produto_disponivel(string $id): bool
{
    return isset(PRODUTOS[$id]) && is_file(caminho_arquivo(PRODUTOS[$id]['arquivo']));
}

/** O que a loja mostra: so produtos com PDF no servidor, na ordem do catalogo. */
function produtos_publicos(): array
{
    $lista = [];
    foreach (PRODUTOS as $id => $p) {
        if (produto_disponivel($id)) {
            $lista[] = ['id' => $id, 'categoria' => $p['categoria'], 'categoria_nome' => CATEGORIAS[$p['categoria']],
                        'nome' => $p['nome'], 'curto' => $p['curto'], 'valor' => $p['valor'], 'numeros' => $p['numeros']];
        }
    }
    return $lista;
}

/** Para o painel: cada produto e se o PDF foi encontrado. */
function produtos_status(): array
{
    return array_map(fn($id) => ['id' => $id, 'nome' => PRODUTOS[$id]['nome'], 'arquivo' => PRODUTOS[$id]['arquivo'],
                                 'disponivel' => produto_disponivel($id)], array_keys(PRODUTOS));
}

/**
 * Le o pedido do corpo ({itens: [{produto, qtd}]}) e devolve os itens validados,
 * com nome, valor e numeros copiados do catalogo.
 */
function itens_do_pedido(array $corpo): array
{
    $qtds = [];
    foreach ((array) ($corpo['itens'] ?? []) as $i) {
        $id = (string) ($i['produto'] ?? '');
        $qtd = (int) ($i['qtd'] ?? 0);
        if ($qtd === 0) {
            continue;
        }
        $p = produto($id) ?? erro(422, 'Produto não encontrado');
        if ($qtd < 0) erro(422, 'Quantidade inválida');
        if (!produto_disponivel($id)) erro(409, "{$p['nome']} está indisponível no momento");
        $qtds[$id] = ($qtds[$id] ?? 0) + $qtd;
    }
    if (!$qtds) erro(422, 'Escolha pelo menos um produto');

    $itens = [];
    foreach ($qtds as $id => $qtd) {
        $p = PRODUTOS[$id];
        if ($qtd > MAX_UNIDADES_PRODUTO) erro(422, 'No máximo ' . MAX_UNIDADES_PRODUTO . " unidades de {$p['nome']} por compra");
        $itens[] = ['produto' => $id, 'nome' => $p['nome'], 'qtd' => $qtd, 'valor_unitario' => $p['valor'],
                    'numeros_por_unidade' => $p['numeros']];
    }
    return $itens;
}

/** Total de numeros da sorte que os itens dao. */
function numeros_dos_itens(array $itens): int
{
    return array_sum(array_map(fn($i) => (int) $i['qtd'] * (int) $i['numeros_por_unidade'], $itens));
}

/** Valor total dos itens, em reais. */
function valor_dos_itens(array $itens): float
{
    return round(array_sum(array_map(fn($i) => (int) $i['qtd'] * (float) $i['valor_unitario'], $itens)), 2);
}

/** "2x Roteiro Gramado, 1x Manual Monte sua Mala: Verão" */
function resumo_itens(array $itens): string
{
    return implode(', ', array_map(fn($i) => "{$i['qtd']}x {$i['nome']}", $itens));
}

/** Itens gravados da venda. Venda antiga, sem itens, vira o roteiro de Gramado com 1 numero por unidade. */
function itens_da_venda(array $venda): array
{
    $itens = todos('SELECT produto, nome, qtd, valor_unitario, numeros_por_unidade FROM venda_itens WHERE venda_id=? ORDER BY id',
        [(int) $venda['id']]);
    if ($itens) {
        return $itens;
    }
    $qtd = max(1, (int) $venda['qtd']);
    return [['produto' => PRODUTO_LEGADO, 'nome' => PRODUTOS[PRODUTO_LEGADO]['nome'], 'qtd' => $qtd,
             'valor_unitario' => round((float) $venda['valor'] / $qtd, 2), 'numeros_por_unidade' => 1]];
}

/** Itens de varias vendas de uma vez (listas do painel e da conta), por venda_id. */
function itens_das_vendas(array $vendas): array
{
    if (!$vendas) {
        return [];
    }
    $ids = array_map(fn($v) => (int) $v['id'], $vendas);
    $marcas = implode(',', array_fill(0, count($ids), '?'));
    $porVenda = [];
    foreach (todos("SELECT venda_id, produto, nome, qtd, valor_unitario, numeros_por_unidade FROM venda_itens
                     WHERE venda_id IN ({$marcas}) ORDER BY id", $ids) as $i) {
        $porVenda[(int) $i['venda_id']][] = array_diff_key($i, ['venda_id' => 1]);
    }
    foreach ($vendas as $v) {
        $porVenda[(int) $v['id']] ??= itens_da_venda($v);   // venda antiga
    }
    return $porVenda;
}

// ================================================================= DOWNLOADS

/** Download liberado: pagamento confirmado e venda nao cancelada. */
function venda_liberada(array $venda): bool
{
    return !empty($venda['pago_em']) && $venda['status'] !== 'cancelado';
}

/** Token secreto da venda, usado nos links de download. Venda antiga ganha um na primeira vez. */
function token_download(array $venda): string
{
    if (!empty($venda['token_download'])) {
        return $venda['token_download'];
    }
    $token = bin2hex(random_bytes(16));
    q('UPDATE vendas SET token_download=? WHERE id=? AND token_download IS NULL', [$token, (int) $venda['id']]);
    return (string) um('SELECT token_download FROM vendas WHERE id=?', [(int) $venda['id']])['token_download'];
}

/**
 * Um link por produto da venda (o mesmo PDF nao repete se o cliente levou 2 unidades).
 * $absoluto: com dominio, para o e-mail; sem, para a loja.
 */
function downloads_da_venda(array $venda, ?array $itens = null, bool $absoluto = false): array
{
    if (!venda_liberada($venda)) {
        return [];
    }
    $token = token_download($venda);
    $base = $absoluto ? url_publica() : '';
    $links = [];
    foreach ($itens ?? itens_da_venda($venda) as $i) {
        $links[$i['produto']] ??= ['produto' => $i['produto'], 'nome' => $i['nome'],
                                   'url' => "{$base}/api/downloads/{$token}/{$i['produto']}"];
    }
    return array_values($links);
}

/** Resposta de erro em texto: quem abre o link do e-mail ve uma frase, nao um JSON. */
function falha_download(int $codigo, string $msg): void
{
    http_response_code($codigo);
    header('Content-Type: text/plain; charset=utf-8');
    echo $msg;
}

/** GET /api/downloads/{token}/{produto}: entrega o PDF de um produto comprado. */
function rota_download(string|int $token, string|int $produto): void
{
    $token = (string) $token;
    $produto = (string) $produto;
    $venda = um('SELECT * FROM vendas WHERE token_download=?', [$token]);
    if (!$venda || !venda_liberada($venda)) {
        falha_download(404, 'Link de download inválido ou compra ainda não paga.');
        return;
    }
    if (!in_array($produto, array_column(itens_da_venda($venda), 'produto'), true)) {
        falha_download(404, 'Este produto não faz parte desta compra.');
        return;
    }
    $arquivo = isset(PRODUTOS[$produto]) ? caminho_arquivo(PRODUTOS[$produto]['arquivo']) : '';
    if (!is_file($arquivo)) {
        error_log("Download: arquivo do produto {$produto} nao encontrado ({$arquivo})");
        falha_download(503, 'Arquivo temporariamente indisponível. Tente de novo mais tarde ou fale com a gente.');
        return;
    }
    // PDFs grandes: sem limite de tempo e sem buffer, o arquivo vai direto para o cliente
    set_time_limit(0);
    while (ob_get_level() > 0) {
        ob_end_clean();
    }
    header('Content-Type: application/pdf');
    header('Content-Disposition: attachment; filename="' . $produto . '.pdf"');
    header('Content-Length: ' . filesize($arquivo));
    header('Cache-Control: private, no-store');
    header('X-Content-Type-Options: nosniff');
    readfile($arquivo);
}
