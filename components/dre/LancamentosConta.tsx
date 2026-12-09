import Link from "next/link";
import { IconeSetaDireita } from "@/components/ui/icones";
import type { Lancamento } from "@/lib/dre-livro";
import { fmtBRL2, fmtData, fmtInt } from "@/lib/format";

/** Maiores lançamentos de uma conta no painel lateral (DreAccountTransactions), com o link para a lista completa. */
export default function LancamentosConta({
  lancamentos,
  total,
  nomes,
  hrefTodos,
}: {
  lancamentos: Lancamento[];
  total: number;
  /** Nome de cada subconta pelo código. */
  nomes: Record<string, string>;
  hrefTodos: string;
}) {
  if (!lancamentos.length) return <p className="m-0 text-sm text-muted-foreground">Nenhum lançamento nesta competência.</p>;
  return (
    <div className="grid gap-2">
      <ul className="m-0 grid list-none gap-0 divide-y divide-border p-0">
        {lancamentos.map((l, i) => (
          <li key={`${l.titulo}-${l.parcela}-${l.linha}-${i}`} className="flex items-start gap-3 py-2.5 text-[13px]">
            <span className="w-20 shrink-0 tabular-nums text-foreground-suave">{fmtData(l.competencia)}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium text-foreground" title={l.fornecedor_nome ?? l.observacao ?? undefined}>
                {l.fornecedor_nome ?? l.observacao ?? <i className="font-normal text-muted-foreground">Nome restrito a administradores</i>}
              </span>
              <span className="block truncate text-xs text-muted-foreground">
                {[nomes[l.linha], l.loja_nome, l.nota && `NF ${l.nota}`].filter(Boolean).join(" · ")}
              </span>
            </span>
            <span className="shrink-0 font-semibold tabular-nums">{fmtBRL2(l.valor)}</span>
          </li>
        ))}
      </ul>
      {total > lancamentos.length && (
        <Link href={hrefTodos} className="inline-flex items-center gap-1 justify-self-end text-sm font-semibold text-brand-red-700 dark:text-red-400">
          Ver todos ({fmtInt(total)}) <IconeSetaDireita className="size-4" />
        </Link>
      )}
    </div>
  );
}
