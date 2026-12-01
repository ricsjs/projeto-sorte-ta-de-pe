import { useEffect, useState } from 'react'
import { api, getToken, setToken } from './api.js'

const brl = (v) => (v ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const cpfFmt = (c) => (c || '').replace(/\D/g, '').replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4')
const dataFmt = (s) => (s ? new Date(s.replace(' ', 'T')).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '')
const STATUS = {
  aguardando_pagamento: 'Aguardando pagamento', pago: 'Pago, enviando', entregue: 'Entregue',
  falha_envio: 'Pago, reenvio pendente', sem_numero: 'Pago, números pendentes', cancelado: 'Cancelada',
}
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`
const resumo = (itens = []) => itens.map((i) => `${i.qtd}× ${i.nome}`).join(', ')
const MAX_UNIDADES = 50   // por produto, igual ao backend

// produtos do catalogo agrupados por categoria, na ordem em que chegam
function agrupar(produtos = []) {
  const m = new Map()
  for (const p of produtos) {
    if (!m.has(p.categoria)) m.set(p.categoria, { id: p.categoria, nome: p.categoria_nome, produtos: [] })
    m.get(p.categoria).produtos.push(p)
  }
  return [...m.values()]
}

function Downloads({ downloads }) {
  if (!downloads?.length) return null
  return (
    <div className="downloads">
      {downloads.map((d) => (
        <a key={d.produto} className="baixar" href={d.url} download>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true"><path d="M12 4v11m0 0l-4.5-4.5M12 15l4.5-4.5M5 19h14" /></svg>
          <span>{d.nome}</span>
        </a>
      ))}
    </div>
  )
}

export default function Loja() {
  const [status, setStatus] = useState(null)
  const [conta, setConta] = useState(undefined)   // undefined = carregando, null = deslogado
  const [venda, setVenda] = useState(null)
  // categoria pedida pelo endereco (#roteiro, #mala, #colorir) ou pelos cartoes do topo.
  // Sem login, desce ate o cadastro e guarda o pedido; depois do login, desce ate a categoria.
  const [alvo, setAlvo] = useState(() => window.location.hash.slice(1) || null)

  useEffect(() => {
    const aoMudar = () => setAlvo(window.location.hash.slice(1) || null)
    window.addEventListener('hashchange', aoMudar)
    return () => window.removeEventListener('hashchange', aoMudar)
  }, [])

  useEffect(() => {
    if (!alvo || !status || conta === undefined) return
    if (!status.produtos?.some((p) => p.categoria === alvo)) { setAlvo(null); return }   // hash que nao e categoria
    if (!conta) { requestAnimationFrame(() => irPara('acesso')); return }
    requestAnimationFrame(() => irPara(`cat-${alvo}`, 'comprar'))
    setAlvo(null)
  }, [alvo, status, conta])

  const carregarStatus = () => api.lojaStatus().then(setStatus).catch(() => {})
  const carregarConta = () => {
    if (!getToken()) { setConta(null); return Promise.resolve() }
    return api.minhaConta().then(setConta).catch(() => { setToken(''); setConta(null) })
  }
  useEffect(() => { carregarStatus(); carregarConta().then(voltouDoPagamento) }, [])

  // cliente voltou da pagina da InfinitePay: confirma o pagamento e abre a compra
  function voltouDoPagamento() {
    const q = new URLSearchParams(window.location.search)
    if (!q.get('pagamento')) return
    window.history.replaceState(null, '', window.location.pathname)
    const order_nsu = q.get('order_nsu') || q.get('pagamento')
    const transaction_nsu = q.get('transaction_nsu')
    if (!getToken() || !transaction_nsu) return
    api.retornoInfinitepay({ order_nsu, transaction_nsu, slug: q.get('slug') || '' })
      .then((r) => r.venda_id && setVenda(r.venda_id))
      .catch(() => {})
  }

  async function sair() { try { await api.sair() } catch {} setToken(''); setConta(null); setVenda(null) }
  function voltar() { setVenda(null); carregarStatus(); carregarConta() }

  if (!status || conta === undefined) return <p className="sub">Carregando...</p>

  return (
    <>
      <Topo status={status} logado={!!conta} onEscolher={setAlvo} />
      {!conta && <>
        <ol className="passos">
          <li><span className="n">1</span><span><b>Crie sua conta</b>Uma vez só, com seu CPF.</span></li>
          <li><span className="n">2</span><span><b>Escolha seus produtos</b>Cada um vale números da sorte. Pague tudo num único PIX.</span></li>
          <li><span className="n">3</span><span><b>Receba na hora</b>Seus PDFs e números por e-mail.</span></li>
        </ol>
        <Acesso onEntrou={carregarConta} />
      </>}
      {conta && !venda && <Conta conta={conta} status={status} onSair={sair} onComprou={setVenda} onEditou={carregarConta} />}
      {conta && venda && <Compra id={venda} onVoltar={voltar} />}
    </>
  )
}

// rola ate o primeiro alvo que existir na tela e destaca por um instante
function irPara(...ids) {
  const el = ids.map((id) => document.getElementById(id)).find(Boolean)
  if (!el) return
  el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  el.classList.remove('destaque'); void el.offsetWidth; el.classList.add('destaque')
  setTimeout(() => el.classList.remove('destaque'), 1600)
}

function Topo({ status, logado, onEscolher }) {
  // deslogado: cadastro/login, lembrando a categoria para depois do login;
  // logado: o bloco da categoria (ou o card de compra, se a loja estiver fechada)
  const abrir = (cat) => {
    if (logado) { irPara(`cat-${cat}`, 'comprar'); return }
    onEscolher(cat)
    irPara('acesso')
  }
  const vendidos = Math.max(0, (status.total ?? 0) - status.livres)
  return (
    <section className="card hero">
      <span className="tag">E-book + sorteio pela Loteria Federal</span>
      <h1>PRODUTOS DIGITAIS QUE MELHORAM SUA EXPERIÊNCIA E AINDA PODEM TE DAR UM PRÊMIO</h1>
      <p>Roteiros, manuais de mala e livros para colorir. Cada produto vale números da sorte: quanto mais números, mais chances você tem.</p>
      {status.sorteio && <p style={{ margin: '0 0 12px' }}><b>{status.sorteio.nome}</b>{status.sorteio.data_sorteio && ` · sorteio em ${status.sorteio.data_sorteio.split('-').reverse().join('/')}`}</p>}
      <div className="chips">
        {agrupar(status.produtos).map((c) => (
          <button type="button" className="chip" key={c.id} onClick={() => abrir(c.id)}
            aria-label={`${c.nome}: ${logado ? 'escolher' : 'criar conta ou entrar para comprar'}`}>
            <b>{brl(c.produtos[0].valor)}</b>{c.nome} · {plural(c.produtos[0].numeros, 'número', 'números')}
            <span className="chip-acao">{logado ? 'Escolher' : 'Comprar'} →</span>
          </button>
        ))}
      </div>
      {status.total > 0 && <div className="estoque" aria-hidden="true"><i style={{ width: `${Math.min(100, (vendidos / status.total) * 100)}%` }} /></div>}
    </section>
  )
}

// ------------------------------------------------------------ cadastro e login
function Acesso({ onEntrou }) {
  const [modo, setModo] = useState('cadastro')
  const [f, setF] = useState({ nome: '', nome_social: '', cpf: '', email: '', whatsapp: '', senha: '', login: '' })
  const [erro, setErro] = useState('')
  const [carregando, setCarregando] = useState(false)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

  async function enviar(e) {
    e.preventDefault(); setErro(''); setCarregando(true)
    try {
      const r = modo === 'cadastro' ? await api.cadastrar(f) : await api.entrar(f.login, f.senha)
      setToken(r.token); await onEntrou()
    } catch (err) { setErro(err.message) } finally { setCarregando(false) }
  }

  return (
    <form className="card" id="acesso" onSubmit={enviar}>
      <div className="tabs" role="tablist">
        <button type="button" role="tab" className={modo === 'cadastro' ? 'on' : ''} onClick={() => { setModo('cadastro'); setErro('') }}>Criar conta</button>
        <button type="button" role="tab" className={modo === 'login' ? 'on' : ''} onClick={() => { setModo('login'); setErro('') }}>Já tenho conta</button>
      </div>
      {modo === 'cadastro' ? <>
        <p className="sub">O CPF identifica o titular dos números no sorteio. Depois é só entrar e comprar quantos quiser.</p>
        <div className="campos">
          <div><label htmlFor="c-nome">Nome completo</label><input id="c-nome" value={f.nome} onChange={set('nome')} required autoComplete="name" /></div>
          <div><label htmlFor="c-social">Nome social (opcional)</label><input id="c-social" value={f.nome_social} onChange={set('nome_social')} maxLength={150} placeholder="como prefere ser chamado(a)" /></div>
          <div><label htmlFor="c-cpf">CPF</label><input id="c-cpf" value={f.cpf} onChange={set('cpf')} required inputMode="numeric" placeholder="000.000.000-00" /></div>
          <div><label htmlFor="c-email">E-mail</label><input id="c-email" type="email" value={f.email} onChange={set('email')} required autoComplete="email" /></div>
          <div><label htmlFor="c-wpp">WhatsApp com DDD</label><input id="c-wpp" value={f.whatsapp} onChange={set('whatsapp')} required inputMode="tel" placeholder="(11) 99999-0000" /></div>
          <div><label htmlFor="c-senha">Senha</label><input id="c-senha" type="password" value={f.senha} onChange={set('senha')} required minLength={6} autoComplete="new-password" placeholder="mínimo 6 caracteres" /></div>
        </div>
      </> : <>
        <p className="sub">Entre com o e-mail ou o CPF que você cadastrou.</p>
        <div className="campos">
          <div><label htmlFor="l-login">E-mail ou CPF</label><input id="l-login" value={f.login} onChange={set('login')} required autoComplete="username" /></div>
          <div><label htmlFor="l-senha">Senha</label><input id="l-senha" type="password" value={f.senha} onChange={set('senha')} required autoComplete="current-password" /></div>
        </div>
      </>}
      {erro && <p className="err">{erro}</p>}
      <button className="primary" disabled={carregando}>{carregando ? 'Aguarde...' : modo === 'cadastro' ? 'Criar conta e continuar' : 'Entrar'}</button>
    </form>
  )
}

function EditarCadastro({ cliente, onSalvou }) {
  const [f, setF] = useState({ nome_social: cliente.nome_social || '', whatsapp: cliente.whatsapp, nova_senha: '', confirmar: '', senha_atual: '' })
  const [erro, setErro] = useState('')
  const [carregando, setCarregando] = useState(false)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

  async function salvar(e) {
    e.preventDefault(); setErro('')
    if (f.nova_senha !== f.confirmar) { setErro('A confirmação não bate com a nova senha'); return }
    setCarregando(true)
    try {
      await api.editarCadastro({ nome_social: f.nome_social, whatsapp: f.whatsapp, nova_senha: f.nova_senha, senha_atual: f.senha_atual })
      await onSalvou()
    } catch (err) { setErro(err.message) } finally { setCarregando(false) }
  }

  return (
    <form className="card" onSubmit={salvar}>
      <h2>Editar cadastro</h2>
      <p className="sub">Nome completo, CPF e e-mail não mudam por aqui. Deixe a nova senha em branco para manter a atual.</p>
      <div className="campos">
        <div><label htmlFor="e-social">Nome social (opcional)</label><input id="e-social" value={f.nome_social} onChange={set('nome_social')} maxLength={150} placeholder="como prefere ser chamado(a)" /></div>
        <div><label htmlFor="e-wpp">WhatsApp com DDD</label><input id="e-wpp" value={f.whatsapp} onChange={set('whatsapp')} required inputMode="tel" /></div>
        <div><label htmlFor="e-nova">Nova senha</label><input id="e-nova" type="password" value={f.nova_senha} onChange={set('nova_senha')} minLength={6} autoComplete="new-password" placeholder="mínimo 6 caracteres" /></div>
        <div><label htmlFor="e-conf">Confirmar nova senha</label><input id="e-conf" type="password" value={f.confirmar} onChange={set('confirmar')} autoComplete="new-password" /></div>
        <div><label htmlFor="e-atual">Senha atual</label><input id="e-atual" type="password" value={f.senha_atual} onChange={set('senha_atual')} required autoComplete="current-password" placeholder="para confirmar a alteração" /></div>
      </div>
      {erro && <p className="err">{erro}</p>}
      <button className="primary" disabled={carregando}>{carregando ? 'Salvando...' : 'Salvar alterações'}</button>
    </form>
  )
}

// ------------------------------------------------------------ area do cliente
function Bilhete({ n, grande }) {
  return (
    <div className={`ticket ${grande ? 'grande' : ''} ${n.status === 'cancelado' ? 'off' : ''}`}>
      <div className="num">{n.numero}</div>
      <div className="info">{n.sorteio_nome ? `${n.sorteio_nome} · ` : ''}Série {n.serie || '-'} · {n.sorteio || '-'}{n.status === 'cancelado' && ' · cancelado'}</div>
    </div>
  )
}

function Conta({ conta, status, onSair, onComprou, onEditou }) {
  const [carrinho, setCarrinho] = useState({})   // { produto_id: qtd }
  const [editando, setEditando] = useState(false)
  const [erro, setErro] = useState('')
  const [carregando, setCarregando] = useState(false)
  const { cliente, compras, numeros } = conta
  const tratamento = cliente.nome_social || cliente.nome
  const produtos = status.produtos || []
  const max = Math.max(0, status.max_por_compra)
  const fechada = status.pausada || status.livres === 0 || produtos.length === 0
  const pendentes = compras.filter((c) => c.status === 'aguardando_pagamento')
  const ajustar = (id, v) => setCarrinho({ ...carrinho, [id]: Math.min(MAX_UNIDADES, Math.max(0, Number.isFinite(v) ? v : 0)) })

  const itens = produtos.filter((p) => carrinho[p.id] > 0).map((p) => ({ ...p, qtd: carrinho[p.id] }))
  const totalValor = Math.round(itens.reduce((s, i) => s + i.qtd * i.valor, 0) * 100) / 100
  const totalNumeros = itens.reduce((s, i) => s + i.qtd * i.numeros, 0)
  const passou = totalNumeros > max

  // um link por produto, juntando todas as compras pagas
  const meusDownloads = [...new Map(compras.flatMap((c) => c.downloads || []).map((d) => [d.produto, d])).values()]

  async function comprar() {
    setErro(''); setCarregando(true)
    try {
      const r = await api.criarVenda(itens.map((i) => ({ produto: i.id, qtd: i.qtd })))
      setCarrinho({})
      if (r.link_pagamento && !r.pix_copia_cola) { window.location.href = r.link_pagamento; return }
      onComprou(r.venda_id)
    } catch (err) { setErro(err.message) } finally { setCarregando(false) }
  }

  return (
    <>
      <div className="card perfil">
        <span className="avatar">{tratamento[0]}</span>
        <div style={{ minWidth: 0, flex: 1 }}>
          <h2 style={{ margin: 0 }}>Olá, {tratamento.split(' ')[0]}</h2>
          <div className="sub" style={{ margin: 0, fontSize: '.9rem' }}>CPF {cpfFmt(cliente.cpf)} · {cliente.email}</div>
        </div>
        <button className="ghost" onClick={() => setEditando(!editando)}>{editando ? 'Fechar' : 'Editar cadastro'}</button>
        <button className="ghost" onClick={onSair}>Sair</button>
      </div>

      {editando && <EditarCadastro cliente={cliente} onSalvou={async () => { await onEditou(); setEditando(false) }} />}

      <div className="card" id="comprar">
        <h2>Comprar</h2>
        {fechada ? <p className="sub">{!status.sorteio ? 'Nenhum sorteio aberto no momento. Volte em breve.' : status.livres === 0 ? 'Os números deste sorteio esgotaram. Volte em breve.' : produtos.length === 0 ? 'Nenhum produto disponível no momento. Volte em breve.' : 'Vendas pausadas no momento. Volte em breve.'}</p> : <>
          {agrupar(produtos).map((cat) => (
            <div className="categoria" id={`cat-${cat.id}`} key={cat.id}>
              <h3>{cat.nome}</h3>
              {cat.produtos.map((p) => {
                const q = carrinho[p.id] || 0
                return (
                  <div className={`produto ${q > 0 ? 'on' : ''}`} key={p.id}>
                    <div className="produto-info">
                      <b>{p.curto}</b>
                      <span>{brl(p.valor)} · ganha {plural(p.numeros, 'número', 'números')}</span>
                    </div>
                    <div className="qtd pequena">
                      <button onClick={() => ajustar(p.id, q - 1)} disabled={q === 0} aria-label={`Diminuir ${p.nome}`}>−</button>
                      <input type="number" min="0" max={MAX_UNIDADES} value={q} aria-label={`Quantidade de ${p.nome}`} onChange={(e) => ajustar(p.id, parseInt(e.target.value || '0', 10))} />
                      <button onClick={() => ajustar(p.id, q + 1)} aria-label={`Aumentar ${p.nome}`}>+</button>
                    </div>
                  </div>
                )
              })}
            </div>
          ))}
          <div className="total">
            <span>{itens.length === 0 ? 'Escolha seus produtos acima' : <>Você ganha <b style={{ color: 'var(--fg)' }}>{plural(totalNumeros, 'número da sorte', 'números da sorte')}</b></>}</span>
            <strong>{brl(totalValor)}</strong>
          </div>
          {passou && <p className="err">Este pedido daria {totalNumeros} números, mas cada compra pode gerar até {max}. Tire alguns produtos ou faça outra compra depois.</p>}
          {erro && <p className="err">{erro}</p>}
          <button className="primary" disabled={carregando || itens.length === 0 || passou} onClick={comprar}>{carregando ? 'Gerando PIX...' : itens.length === 0 ? 'Gerar PIX' : `Gerar PIX de ${brl(totalValor)}`}</button>
          <p className="sub" style={{ margin: '10px 0 0', fontSize: '.85rem' }}>Junte produtos diferentes num PIX só. Até {max} números por compra. Pode comprar quantas vezes quiser.</p>
        </>}
      </div>

      {pendentes.length > 0 && (
        <div className="card" style={{ borderColor: 'var(--sun)' }}>
          <h2>PIX aguardando pagamento</h2>
          {pendentes.map((c) => (
            <div key={c.id} className="row" style={{ justifyContent: 'space-between', padding: '6px 0' }}>
              <span>Compra #{c.id} · {resumo(c.itens)} · <b>{brl(c.valor)}</b></span>
              <button className="ghost" onClick={() => onComprou(c.id)}>Ver PIX</button>
            </div>
          ))}
        </div>
      )}

      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
          <h2 style={{ margin: 0 }}>Meus números da sorte</h2>
          <span className="pill pago">{plural(conta.total_numeros, 'número', 'números')}</span>
        </div>
        {numeros.length === 0
          ? <p className="sub" style={{ margin: 0 }}>Você ainda não tem números. Cada produto comprado te dá números da sorte.</p>
          : <div className="bilhetes">{numeros.map((n) => <Bilhete key={`${n.venda_id}-${n.numero}`} n={n} />)}</div>}
      </div>

      {meusDownloads.length > 0 && (
        <div className="card">
          <h2>Meus produtos</h2>
          <p className="sub" style={{ marginTop: -6 }}>Baixe seus PDFs quando quiser.</p>
          <Downloads downloads={meusDownloads} />
        </div>
      )}

      {compras.length > 0 && (
        <div className="card">
          <h2>Minhas compras</h2>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Compra</th><th>Data</th><th>Produtos</th><th>Números</th><th>Valor</th><th>Situação</th></tr></thead>
              <tbody>
                {compras.map((c) => (
                  <tr key={c.id}>
                    <td>#{c.id}</td><td>{dataFmt(c.criado_em)}</td><td style={{ whiteSpace: 'normal', minWidth: 200 }}>{resumo(c.itens)}</td><td>{c.qtd}</td><td>{brl(c.valor)}</td>
                    <td><span className={`pill ${c.status}`}>{STATUS[c.status] || c.status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  )
}

// ------------------------------------------------------------ PIX e resultado
function Compra({ id, onVoltar }) {
  const [venda, setVenda] = useState(null)
  const [erro, setErro] = useState('')
  const [carregando, setCarregando] = useState(false)

  useEffect(() => { api.verVenda(id).then(setVenda).catch((e) => setErro(e.message)) }, [id])
  // enquanto aguarda pagamento ou a entrega terminar, consulta a compra a cada 2s
  useEffect(() => {
    if (!venda || !['aguardando_pagamento', 'pago'].includes(venda.status)) return
    const t = setInterval(() => api.verVenda(id).then(setVenda).catch(() => {}), 2000)
    return () => clearInterval(t)
  }, [venda, id])

  async function simularPagamento() {
    setCarregando(true); setErro('')
    try { await api.simularPagamento(id); setVenda(await api.verVenda(id)) } catch (err) { setErro(err.message) } finally { setCarregando(false) }
  }
  async function copiarPix() {
    try { await navigator.clipboard.writeText(venda.pix_copia_cola) } catch {}
  }

  if (erro && !venda) return <div className="card"><p className="err">{erro}</p><button className="ghost" onClick={onVoltar}>Voltar</button></div>
  if (!venda) return <p className="sub">Carregando...</p>
  const ativos = venda.numeros.filter((n) => n.status === 'atribuido')

  if (ativos.length > 0) {
    return (
      <div className="card numero-sorte">
        <span className="selo"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6"><path d="M5 12l5 5L20 7" /></svg></span>
        <h1>Pagamento confirmado!</h1>
        <p className="sub" style={{ margin: 0 }}>
          {venda.status === 'pago' && 'Enviando seus produtos e números por e-mail...'}
          {venda.status === 'entregue' && `Enviamos seus produtos e ${ativos.length === 1 ? 'seu número' : `seus ${ativos.length} números`} para ${venda.email}.`}
          {venda.status === 'falha_envio' && 'Seus produtos e números estão garantidos. O envio do e-mail falhou e nossa equipe vai reenviar.'}
        </p>
        <div className="bilhetes">{ativos.map((n) => <Bilhete key={n.numero} n={n} grande={ativos.length <= 4} />)}</div>
        {venda.downloads?.length > 0 && <>
          <h2 style={{ marginTop: 6 }}>Baixe seus produtos</h2>
          <Downloads downloads={venda.downloads} />
        </>}
        <button className="primary" style={{ maxWidth: 340, marginTop: 18 }} onClick={onVoltar}>Ver minha conta e comprar mais</button>
      </div>
    )
  }

  if (venda.status === 'sem_numero') {
    return (
      <div className="card">
        <h1>Pagamento recebido, números pendentes</h1>
        <p className="sub">Os números acabaram no momento do seu pagamento. A equipe foi avisada e seus {venda.qtd} números serão liberados em breve. Seus produtos já estão liberados.</p>
        <Downloads downloads={venda.downloads} />
        <button className="ghost" onClick={onVoltar}>Voltar para minha conta</button>
      </div>
    )
  }

  if (venda.pagamento === 'infinitepay' || (venda.link_pagamento && !venda.pix_copia_cola)) {
    return (
      <div className="card">
        <h1>Finalize o pagamento</h1>
        <div className="total" style={{ marginTop: 10 }}>
          <span>{resumo(venda.itens)} · {plural(venda.qtd, 'número', 'números')}</span>
          <strong>{brl(venda.valor)}</strong>
        </div>
        <p className="sub">O pagamento é feito na página segura da InfinitePay, por PIX ou cartão. Depois de pagar, você volta para cá e vê seus números e produtos.</p>
        <a className="primary botao-link" href={venda.link_pagamento}>Pagar com PIX ou cartão</a>
        <p className="sub" style={{ fontSize: '.88rem' }}>Já pagou? Esta tela atualiza sozinha quando o pagamento for confirmado.</p>
        <button className="ghost" onClick={onVoltar}>Voltar para minha conta</button>
      </div>
    )
  }

  return (
    <div className="card">
      <h1>Pague com PIX</h1>
      <div className="total" style={{ marginTop: 10 }}>
        <span>{resumo(venda.itens)} · {plural(venda.qtd, 'número', 'números')}</span>
        <strong>{brl(venda.valor)}</strong>
      </div>
      {venda.pix_qrcode && (
        <img className="qrcode" src={`data:image/png;base64,${venda.pix_qrcode}`} alt="QR Code do PIX" />
      )}
      <label>PIX copia e cola</label>
      <div className="pix">{venda.pix_copia_cola}</div>
      <div className="row" style={{ marginTop: 10, justifyContent: 'space-between' }}>
        <button className="ghost" onClick={copiarPix}>Copiar código</button>
        <span className="sub" style={{ margin: 0, fontSize: '.88rem' }}>Esta tela atualiza sozinha quando o pagamento cair.</span>
      </div>
      {venda.pagamento === 'simulado' && (
        <div className="simulacao">
          <span className="mock">SIMULAÇÃO</span>
          <p style={{ margin: '0 0 10px', fontSize: '.9rem' }}>Pagamento real desligado. Aqui você confirma pelo botão.</p>
          <button className="primary" onClick={simularPagamento} disabled={carregando}>Simular pagamento confirmado</button>
        </div>
      )}
      {erro && <p className="err">{erro}</p>}
      <button className="ghost" onClick={onVoltar}>Voltar para minha conta</button>
    </div>
  )
}
