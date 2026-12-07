import Link from "next/link";
import Alert from "@/components/ui/Alert";
import PageHeader from "@/components/ui/PageHeader";

export default function NaoEncontrado() {
  return (
    <div className="grid gap-5">
      <PageHeader titulo="DRE" />
      <Alert variante="info" titulo="Não encontrado.">
        Esta linha ou nota não existe no DRE, ou ainda não tem dados.{" "}
        <Link href="/dre" className="font-semibold text-inherit underline underline-offset-2">
          Voltar ao DRE
        </Link>
      </Alert>
    </div>
  );
}
