import Alert from "@/components/ui/Alert";
import PageHeader from "@/components/ui/PageHeader";

/** Tela do DRE quando ainda não há o que mostrar (script não rodado ou nenhuma venda). */
export default function SemDre({ situacao }: { situacao: "sem_script" | "vazio" }) {
  return (
    <div className="grid gap-5">
      <PageHeader titulo="DRE" descricao="Demonstrativo do resultado por loja e por mês." />
      {situacao === "sem_script" ? (
        <Alert variante="aviso" titulo="O DRE ainda não foi criado no banco.">
          Rode o arquivo <code>supabase/dre.sql</code> no SQL Editor do Supabase e recarregue esta página.
        </Alert>
      ) : (
        <Alert variante="info" titulo="Sem dados.">
          Nenhuma venda sincronizada até agora.
        </Alert>
      )}
    </div>
  );
}
