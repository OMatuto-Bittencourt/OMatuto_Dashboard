import "server-only";
import { faltaScript, linhasDre, mesesDre, type MesDre } from "./dre";
import { lerFiltros, type FiltrosDre, type LinhaModelo, type ParamsDre } from "./dre-calculo";
import { lojasComVenda } from "./queries";

export type ContextoDre = {
  situacao: "ok";
  modelo: LinhaModelo[];
  meses: MesDre[];
  /** Só os meses do período escolhido. */
  periodo: MesDre[];
  lojas: { loja_id: string; nome: string }[];
  nomeLoja: string;
  filtros: FiltrosDre;
};

/** Modelo, meses, lojas e filtros validados: o que todas as telas do DRE precisam antes de consultar valores. */
export async function contextoDre(sp: ParamsDre): Promise<ContextoDre | { situacao: "sem_script" | "vazio" }> {
  let dados;
  try {
    dados = await Promise.all([linhasDre(), mesesDre(), lojasComVenda()]);
  } catch (e) {
    if (faltaScript(e)) return { situacao: "sem_script" };
    throw e;
  }
  const [modelo, meses, lojas] = dados;
  const filtros = lerFiltros(
    sp,
    meses,
    lojas.map((l) => l.loja_id),
    modelo.map((l) => l.codigo),
  );
  if (!filtros || !modelo.length) return { situacao: "vazio" };
  return {
    situacao: "ok",
    modelo,
    meses,
    periodo: meses.filter((m) => m.mes >= filtros.de && m.mes <= filtros.ate),
    lojas,
    nomeLoja: lojas.find((l) => l.loja_id === filtros.loja)?.nome ?? "Todas as lojas",
    filtros,
  };
}
