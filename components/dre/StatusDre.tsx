import { cn } from "@/lib/cn";
import type { ClasseLinha } from "@/lib/dre-calculo";
import Pill, { type TomPill, type VariantePill } from "@/components/ui/Pill";

/** Estados de uma informação do DRE. Cada um tem cor e explicação fixas, usadas na tabela, nos cartões, no painel e na legenda. */
export type Status = "parcial" | "sem_dado" | "nao_apurado" | "acima" | "dentro";

export const STATUS: Record<Status, { rotulo: string; explicacao: string; tom: TomPill; variante: VariantePill; classe?: string }> = {
  parcial: { rotulo: "Parcial", explicacao: "Valor em apuração: há linhas acima sem dado no banco, então ainda pode mudar.", tom: "aviso", variante: "suave" },
  sem_dado: { rotulo: "Sem dados", explicacao: "Não há fonte no banco para esta linha no período. Não é zero.", tom: "neutro", variante: "suave" },
  nao_apurado: {
    rotulo: "Não apurado",
    explicacao: "Cálculo ainda não realizado: faltam as linhas que o formam, e repetir o subtotal de cima induziria a erro.",
    tom: "neutro",
    variante: "contorno",
    classe: "border-dashed italic",
  },
  acima: { rotulo: "Acima da referência", explicacao: "Acima da referência definida pelo cliente para o indicador.", tom: "perigo", variante: "suave" },
  dentro: { rotulo: "Dentro da referência", explicacao: "Dentro da referência definida pelo cliente para o indicador.", tom: "sucesso", variante: "suave" },
};

/** Pílula de status do DRE (DreStatusBadge). `texto` troca o rótulo padrão, mantendo cor e explicação. */
export default function StatusDre({ status, texto, className }: { status: Status; texto?: string; className?: string }) {
  const s = STATUS[status];
  return (
    <Pill tom={s.tom} variante={s.variante} title={s.explicacao} className={cn("px-1.5! py-px! text-[11px]! font-semibold", s.classe, className)}>
      {texto ?? s.rotulo}
    </Pill>
  );
}

export const CLASSE: Record<ClasseLinha, { rotulo: string; tom: TomPill }> = {
  receita: { rotulo: "Receita", tom: "sucesso" },
  despesa: { rotulo: "Despesa", tom: "perigo" },
  subtotal: { rotulo: "Subtotal / resultado", tom: "marca" },
  informativo: { rotulo: "Informativo", tom: "neutro" },
};

/** Legenda das cores e estados da tabela. */
export function LegendaDre({ className }: { className?: string }) {
  return (
    <div className={cn("flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-foreground-suave", className)}>
      <span className="font-semibold text-foreground">Legenda:</span>
      <span className="inline-flex items-center gap-1.5">
        <span className="size-3 rounded-sm bg-emerald-500/20 ring-1 ring-emerald-500/40" aria-hidden /> Receita
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="size-3 rounded-sm bg-surface ring-1 ring-border" aria-hidden /> Despesa
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="size-3 rounded-sm bg-brand-red-500/15 ring-1 ring-brand-red-500/30" aria-hidden /> Subtotal
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="size-3 rounded-sm bg-brand-earth-400/30 ring-1 ring-brand-earth-500/50" aria-hidden /> EBITDA
      </span>
      {(["parcial", "sem_dado", "nao_apurado"] as const).map((s) => (
        <span key={s} className="inline-flex items-center gap-1.5">
          <StatusDre status={s} />
          <span className="max-sm:hidden">{STATUS[s].explicacao.split(":")[0].split(".")[0].toLowerCase()}</span>
        </span>
      ))}
    </div>
  );
}
