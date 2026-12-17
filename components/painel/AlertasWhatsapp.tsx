"use client";

import { useActionState, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { carregarAlertas, previaDoFormulario, salvarAlertas, type DadosAlertas, type ResultadoSalvar } from "@/app/acoes-alertas";
import Alert from "@/components/ui/Alert";
import Gaveta from "@/components/ui/Gaveta";
import { IconeFechar, IconeMensagem } from "@/components/ui/icones";
import { HORARIOS, MAX_DESTINATARIOS, mostrarWhatsapp, type RegraAlertas } from "@/lib/alertas-regras";
import { cn } from "@/lib/cn";

const DIAS = [
  { v: 1, curto: "Seg", nome: "segunda" },
  { v: 2, curto: "Ter", nome: "terça" },
  { v: 3, curto: "Qua", nome: "quarta" },
  { v: 4, curto: "Qui", nome: "quinta" },
  { v: 5, curto: "Sex", nome: "sexta" },
  { v: 6, curto: "Sáb", nome: "sábado" },
  { v: 7, curto: "Dom", nome: "domingo" },
];

/** Uma linha da lista "Quem recebe" enquanto é editada. */
type Linha = {
  chave: string;
  id: number | null;
  nome: string;
  whatsapp: string;
  recebe_alertas: boolean;
  agente_ativo: boolean;
  ultimo_envio: string | null;
};

const paraLinhas = (dados: DadosAlertas): Linha[] =>
  dados.destinatarios.map((d) => ({ ...d, chave: `d${d.id}`, whatsapp: mostrarWhatsapp(d.whatsapp) }));

let seq = 0;
const linhaNova = (): Linha => ({
  chave: `n${++seq}`,
  id: null,
  nome: "",
  whatsapp: "",
  recebe_alertas: true,
  agente_ativo: false,
  ultimo_envio: null,
});

/** Botão liga/desliga compacto de cada pessoa ("Alertas", "Perguntas"). */
function Chave({ ligado, aoTrocar, rotulo, nomePessoa }: { ligado: boolean; aoTrocar: () => void; rotulo: string; nomePessoa: string }) {
  return (
    <button
      type="button"
      aria-pressed={ligado}
      aria-label={`${rotulo} para ${nomePessoa || "esta pessoa"}`}
      onClick={aoTrocar}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors focus-visible:ring-3 focus-visible:ring-brand-earth-400/60 focus-visible:outline-none disabled:cursor-not-allowed",
        ligado ? "border-brand-red-700 bg-brand-red-700 text-white" : "border-border bg-surface text-muted-foreground hover:bg-surface-muted",
      )}
    >
      <span aria-hidden className={cn("size-1.5 rounded-full", ligado ? "bg-white" : "bg-border")} />
      {rotulo}
    </button>
  );
}

function QuemRecebe({ linhas, setLinhas, podeEditar }: { linhas: Linha[]; setLinhas: (f: (l: Linha[]) => Linha[]) => void; podeEditar: boolean }) {
  const mudar = (chave: string, campo: Partial<Linha>) => setLinhas((l) => l.map((x) => (x.chave === chave ? { ...x, ...campo } : x)));
  const campo =
    "w-full min-w-0 rounded-lg border border-border bg-surface px-3 py-2 text-sm focus:border-foreground focus:outline-none disabled:bg-surface-muted";
  return (
    <div className="grid gap-2">
      {linhas.length === 0 && (
        <p className="m-0 rounded-lg border border-dashed border-border px-3 py-3 text-center text-xs text-muted-foreground">
          Ninguém na lista ainda.
        </p>
      )}
      <ul className="m-0 grid list-none gap-2 p-0">
        {linhas.map((l) => (
          <li key={l.chave} className="grid gap-2 rounded-xl border border-border bg-surface-muted/40 p-2.5">
            <input type="hidden" name="dest_id" value={l.id ?? ""} />
            <input type="hidden" name="dest_alertas" value={l.recebe_alertas ? "1" : "0"} />
            <input type="hidden" name="dest_agente" value={l.agente_ativo ? "1" : "0"} />
            <div className="flex items-start gap-2">
              <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-[1fr_11rem]">
                <input
                  name="dest_nome"
                  value={l.nome}
                  onChange={(e) => mudar(l.chave, { nome: e.target.value })}
                  placeholder="Nome"
                  aria-label="Nome"
                  maxLength={80}
                  className={campo}
                />
                <input
                  name="dest_whatsapp"
                  value={l.whatsapp}
                  onChange={(e) => mudar(l.chave, { whatsapp: e.target.value })}
                  placeholder="(19) 99999-9999"
                  aria-label={`WhatsApp de ${l.nome || "esta pessoa"}`}
                  inputMode="tel"
                  className={cn(campo, "tabular-nums")}
                />
              </div>
              {podeEditar && (
                <button
                  type="button"
                  onClick={() => setLinhas((x) => x.filter((y) => y.chave !== l.chave))}
                  aria-label={`Tirar ${l.nome || "esta pessoa"} da lista`}
                  title="Tirar da lista"
                  className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-full text-muted-foreground hover:bg-surface-muted hover:text-foreground"
                >
                  <IconeFechar className="size-4" />
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Chave ligado={l.recebe_alertas} aoTrocar={() => mudar(l.chave, { recebe_alertas: !l.recebe_alertas })} rotulo="Alertas" nomePessoa={l.nome} />
              <Chave ligado={l.agente_ativo} aoTrocar={() => mudar(l.chave, { agente_ativo: !l.agente_ativo })} rotulo="Perguntas" nomePessoa={l.nome} />
              {l.ultimo_envio && <span className="ml-auto text-[11px] text-muted-foreground">Último alerta: {l.ultimo_envio}</span>}
            </div>
          </li>
        ))}
      </ul>
      {podeEditar && linhas.length < MAX_DESTINATARIOS && (
        <button
          type="button"
          onClick={() => setLinhas((l) => [...l, linhaNova()])}
          className="justify-self-start cursor-pointer rounded-full border border-dashed border-border bg-surface px-3 py-1.5 text-[13px] font-semibold text-foreground hover:bg-surface-muted"
        >
          + Adicionar pessoa
        </button>
      )}
    </div>
  );
}

function Secao({ titulo, dica, children }: { titulo: string; dica?: ReactNode; children: ReactNode }) {
  return (
    <section className="grid gap-3 border-b border-border py-4 first:pt-0 last:border-b-0">
      <div>
        <h3 className="m-0 text-sm font-semibold text-foreground">{titulo}</h3>
        {dica && <p className="m-0 mt-0.5 text-xs text-muted-foreground">{dica}</p>}
      </div>
      {children}
    </section>
  );
}

/** Interruptor liga/desliga (checkbox nativo, acessível pelo teclado). */
function Interruptor({ nome, padrao, rotulo, detalhe }: { nome: keyof RegraAlertas; padrao: boolean; rotulo: ReactNode; detalhe?: ReactNode }) {
  return (
    <label className="flex cursor-pointer items-start gap-3">
      <input type="checkbox" name={nome} defaultChecked={padrao} className="peer sr-only" />
      <span
        aria-hidden
        className="relative mt-0.5 h-5 w-9 shrink-0 rounded-full bg-border transition-colors after:absolute after:left-0.5 after:top-0.5 after:size-4 after:rounded-full after:bg-white after:shadow-sm after:transition-transform peer-checked:bg-brand-red-700 peer-checked:after:translate-x-4 peer-focus-visible:ring-3 peer-focus-visible:ring-brand-earth-400/60"
      />
      <span className="min-w-0 text-sm">
        <span className="font-medium">{rotulo}</span>
        {detalhe && <span className="block text-xs text-muted-foreground">{detalhe}</span>}
      </span>
    </label>
  );
}

function Percentual({ nome, padrao, rotulo }: { nome: keyof RegraAlertas; padrao: number; rotulo: string }) {
  return (
    <span className="inline-flex items-center gap-1">
      <input
        name={nome}
        type="number"
        min={30}
        max={100}
        step={5}
        defaultValue={padrao}
        aria-label={rotulo}
        className="w-16 rounded-md border border-border bg-surface px-2 py-1 text-right text-sm tabular-nums focus:border-foreground focus:outline-none"
      />
      <span className="text-sm text-muted-foreground">%</span>
    </span>
  );
}

function Formulario({ dados }: { dados: DadosAlertas }) {
  const c = dados.regra;
  const form = useRef<HTMLFormElement>(null);
  const [res, salvar, salvando] = useActionState<ResultadoSalvar, FormData>(salvarAlertas, undefined);
  const [previa, setPrevia] = useState(dados.previa);
  const [linhas, setLinhas] = useState<Linha[]>(() => paraLinhas(dados));
  const [calculando, calcular] = useTransition();

  useEffect(() => {
    if (res?.previa !== undefined) setPrevia(res.previa);
    if (res?.dados) setLinhas(paraLinhas(res.dados)); // pessoas novas ganham id: o próximo salvar não as duplica
  }, [res]);

  const atualizarPrevia = () => form.current && calcular(async () => setPrevia(await previaDoFormulario(new FormData(form.current!))));

  return (
    <form ref={form} action={salvar} id="form-alertas" className="grid">
      {!dados.instalado && (
        <Alert variante="aviso" titulo="Ainda não instalado." className="mb-4">
          O banco ainda não tem as tabelas dos alertas (scripts <code>supabase/alertas_whatsapp*.sql</code>). Dá para ver a tela, mas não salvar.
        </Alert>
      )}

      {!dados.podeEditar && dados.instalado && (
        <Alert variante="info" titulo="Somente leitura." className="mb-4">
          Só administradores alteram os alertas e a lista de quem recebe.
        </Alert>
      )}

      <fieldset disabled={!dados.podeEditar} className="m-0 grid min-w-0 border-0 p-0">
      <Secao
        titulo="Quem recebe"
        dica={
          <>
            Nome e WhatsApp de cada pessoa; não precisa ter login no painel. <b className="font-semibold">Alertas</b>: recebe a mensagem
            do dia. <b className="font-semibold">Perguntas</b>: pode perguntar ao agente sobre vendas, DRE e outros dados da rede.
          </>
        }
      >
        <QuemRecebe linhas={linhas} setLinhas={setLinhas} podeEditar={dados.podeEditar} />
      </Secao>

      <Secao titulo="Alertas">
        <Interruptor nome="ativo" padrao={c.ativo} rotulo="Alertas ligados" detalhe="Desligado, ninguém recebe. A lista e as regras ficam guardadas." />
      </Secao>

      <Secao titulo="Quando enviar" dica="As vendas de ontem ficam completas por volta das 10h. Se a carga atrasar, a mensagem espera até 3 horas.">
        <fieldset className="m-0 flex flex-wrap gap-1.5 border-0 p-0">
          <legend className="sr-only">Dias de envio</legend>
          {DIAS.map((d) => (
            <label key={d.v} title={d.nome} className="cursor-pointer">
              <input type="checkbox" name="dias" value={d.v} defaultChecked={c.dias_semana.includes(d.v)} className="peer sr-only" />
              <span className="grid h-9 w-11 place-items-center rounded-full border border-border bg-surface text-[13px] font-semibold text-foreground transition-colors hover:bg-surface-muted peer-checked:border-brand-red-700 peer-checked:bg-brand-red-700 peer-checked:text-white peer-focus-visible:ring-3 peer-focus-visible:ring-brand-earth-400/60">
                {d.curto}
              </span>
            </label>
          ))}
        </fieldset>
        <div className="flex items-center gap-2 text-sm">
          <label htmlFor="alerta-hora">Horário</label>
          <select
            id="alerta-hora"
            name="hora_envio"
            defaultValue={c.hora_envio}
            className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-sm focus:border-foreground focus:outline-none"
          >
            {HORARIOS.map((h) => (
              <option key={h} value={h}>
                {h}
              </option>
            ))}
          </select>
        </div>
      </Secao>

      <Secao titulo="O que avisar" dica="Normal = mediana dos últimos 8 dias de mesmo dia da semana da loja (sábado com sábado, segunda com segunda).">
        <div className="grid gap-3.5">
          <Interruptor
            nome="loja_abaixo"
            padrao={c.loja_abaixo}
            rotulo="Loja vendendo abaixo do normal"
            detalhe={
              <span className="mt-1 flex flex-wrap items-center gap-1.5">
                Avisar quando a venda de ontem ficar abaixo de <Percentual nome="loja_limite_pct" padrao={c.loja_limite_pct} rotulo="Limite da loja em %" /> do normal
              </span>
            }
          />
          <Interruptor
            nome="rede_abaixo"
            padrao={c.rede_abaixo}
            rotulo="Rede vendendo abaixo do normal"
            detalhe={
              <span className="mt-1 flex flex-wrap items-center gap-1.5">
                Soma das lojas abaixo de <Percentual nome="rede_limite_pct" padrao={c.rede_limite_pct} rotulo="Limite da rede em %" /> do normal
              </span>
            }
          />
          <Interruptor
            nome="loja_sem_venda"
            padrao={c.loja_sem_venda}
            rotulo="Loja sem venda registrada"
            detalhe="Loja que costuma vender e não registrou venda ontem: loja fechada, falha de carga ou troca de sistema. Avisa nos 3 primeiros dias."
          />
          <Interruptor nome="resumo_diario" padrao={c.resumo_diario} rotulo="Resumo diário" detalhe="Manda todo dia, mesmo sem alerta: total da rede e as lojas acima de 130% do normal (até 5)." />
        </div>
      </Secao>

      <Secao
        titulo="Feriados"
        dica="Loja em feriado ou dia atípico (véspera, carnaval, ponto facultativo) não recebe alerta, e esses dias ficam fora do normal: em feriado a rede chega a vender o dobro."
      >
        {dados.feriados.length ? (
          <ul className="m-0 grid list-none gap-1 p-0 text-[13px]">
            {dados.feriados.map((f) => (
              <li key={`${f.data}-${f.nome}-${f.onde}`} className="flex flex-wrap items-baseline gap-x-2">
                <span className="w-20 shrink-0 tabular-nums text-muted-foreground">{f.data}</span>
                <span className="font-medium">{f.nome}</span>
                <span className="text-xs text-muted-foreground">
                  {f.onde}
                  {f.tipo === "atipico" ? " · dia atípico" : ""}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="m-0 text-xs text-muted-foreground">{dados.instalado ? "Nenhum feriado nos próximos 60 dias." : "A lista aparece depois que o script for aplicado no banco."}</p>
        )}
      </Secao>

      <Secao titulo="Prévia de hoje" dica="O que seria enviado hoje com estes limites (vendas de ontem). Não envia nada.">
        {previa ? (
          <>
            <pre className="m-0 whitespace-pre-wrap rounded-xl rounded-tl-sm border border-border bg-surface-muted px-3.5 py-3 font-interface text-[13px] leading-relaxed text-foreground">
              {previa.mensagem.replace(/\*/g, "")}
            </pre>
            {!previa.enviar && <p className="m-0 text-xs text-muted-foreground">Com estes limites, hoje não haveria envio: nenhum alerta disparou.</p>}
          </>
        ) : (
          <p className="m-0 text-xs text-muted-foreground">{dados.instalado ? "Sem prévia." : "A prévia aparece depois que o script for aplicado no banco."}</p>
        )}
        <button
          type="button"
          onClick={atualizarPrevia}
          disabled={calculando || !dados.instalado}
          className="justify-self-start rounded-full border border-border bg-surface px-3 py-1.5 text-[13px] font-semibold text-foreground hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50"
        >
          {calculando ? "Calculando…" : "Atualizar prévia"}
        </button>
      </Secao>
      </fieldset>

      {(res?.erro || res?.ok) && (
        <p
          role={res.erro ? "alert" : "status"}
          className={cn("m-0 mt-2 rounded-lg border-l-3 px-3 py-2 text-[13px]", res.erro ? "border-brand-red-700 bg-brand-red-500/8" : "border-emerald-600 bg-emerald-500/8")}
        >
          {res.erro ?? res.ok}
        </p>
      )}
      <input type="submit" hidden disabled={salvando} />
      <span className="sr-only" aria-live="polite">
        {salvando ? "Salvando" : ""}
      </span>
    </form>
  );
}

/** Gaveta "Alertas no WhatsApp": regras da rede e lista de quem recebe, carregadas ao abrir. */
export default function AlertasWhatsapp({ aberta, aoFechar }: { aberta: boolean; aoFechar: () => void }) {
  const [dados, setDados] = useState<DadosAlertas | null>(null);
  const [erro, setErro] = useState(false);
  const [, carregar] = useTransition();

  useEffect(() => {
    if (!aberta) return;
    setErro(false);
    carregar(async () => {
      try {
        setDados(await carregarAlertas());
      } catch {
        setErro(true);
      }
    });
  }, [aberta]);

  return (
    <Gaveta
      aberta={aberta}
      aoFechar={aoFechar}
      titulo="Alertas no WhatsApp"
      icone={IconeMensagem}
      rodape={
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={aoFechar}
            className="cursor-pointer rounded-full border border-border bg-surface px-4 py-2 text-sm font-semibold text-foreground hover:bg-surface-muted"
          >
            Fechar
          </button>
          <button
            type="submit"
            form="form-alertas"
            disabled={!dados?.instalado || !dados.podeEditar}
            className="cursor-pointer rounded-full border-0 bg-brand-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-red-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Salvar
          </button>
        </div>
      }
    >
      {erro ? (
        <Alert variante="perigo" titulo="Não foi possível carregar.">
          Tente de novo em instantes.
        </Alert>
      ) : dados ? (
        <Formulario dados={dados} />
      ) : (
        <p className="m-0 py-8 text-center text-sm text-muted-foreground">Carregando…</p>
      )}
    </Gaveta>
  );
}
