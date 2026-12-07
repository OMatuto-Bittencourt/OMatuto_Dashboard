"use client";

import DataTable, { type Coluna } from "@/components/ui/DataTable";
import { IconeUsuarios } from "@/components/ui/icones";
import type { Funcionario } from "@/lib/dre";
import { ITENS_FOLHA } from "@/lib/dre-calculo";
import { fmtBRL2 } from "@/lib/format";

const nomeDe = (f: Funcionario) => f.nome ?? `Chapa ${f.chapa}`;
const lojaDe = (f: Funcionario) => f.loja_nome ?? `Coligada ${f.codcoligada}`;

/** Abre a folha do DRE por pessoa, com os valores do TOTVS. A página só monta este componente para o perfil master. */
export default function TabelaFuncionarios({ linhas, nota }: { linhas: Funcionario[]; nota: string }) {
  const itens = ITENS_FOLHA.filter((i) => linhas.some((f) => f[i.item] !== 0));
  const colunas: Coluna<Funcionario>[] = [
    {
      id: "nome",
      titulo: "Funcionário",
      ordenar: nomeDe,
      celula: (f) => (
        <span className="grid">
          <span className="font-medium">{nomeDe(f)}</span>
          <span className="text-xs text-foreground-suave">{f.funcao ?? "–"}</span>
        </span>
      ),
    },
    { id: "loja", titulo: "Loja", ordenar: lojaDe, celula: lojaDe, classe: "whitespace-nowrap" },
    ...itens.map(
      (i) =>
        ({
          id: i.item,
          titulo: i.nome,
          alinhar: "direita",
          ordenar: (f) => f[i.item],
          celula: (f) => (f[i.item] ? fmtBRL2(f[i.item]) : "–"),
          classe: "whitespace-nowrap",
        }) satisfies Coluna<Funcionario>,
    ),
    { id: "total", titulo: "Total", alinhar: "direita", ordenar: (f) => f.total, celula: (f) => <b>{fmtBRL2(f.total)}</b>, classe: "whitespace-nowrap" },
  ];
  return (
    <DataTable
      titulo="Por funcionário (TOTVS)"
      icone={IconeUsuarios}
      linhas={linhas}
      colunas={colunas}
      chave={(f) => `${f.codcoligada}-${f.chapa}-${f.loja_nome}`}
      ordemInicial={{ coluna: "total", direcao: "desc" }}
      nomeItens={["funcionário", "funcionários"]}
      busca={{ placeholder: "Buscar nome, função ou loja…", texto: (f) => `${f.nome} ${f.funcao} ${f.loja_nome}` }}
      vazio="A folha do TOTVS não tem dados neste período (começa em set/2026)."
      rodape={nota}
      cartaoMobile={(f) => ({
        cabecalho: (
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 font-semibold">{nomeDe(f)}</span>
            <b className="shrink-0 tabular-nums">{fmtBRL2(f.total)}</b>
          </div>
        ),
        corpo: (
          <div className="grid gap-1 text-sm text-foreground-suave">
            <span>
              {f.funcao ?? "–"} · {lojaDe(f)}
            </span>
            {itens
              .filter((i) => f[i.item])
              .map((i) => (
                <span key={i.item} className="flex justify-between gap-3">
                  <span>{i.nome}</span>
                  <span className="tabular-nums">{fmtBRL2(f[i.item])}</span>
                </span>
              ))}
          </div>
        ),
      })}
    />
  );
}
