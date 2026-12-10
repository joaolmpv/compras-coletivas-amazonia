import type { AvaliacaoPublica } from "@/lib/types";

const formatadorData = new Intl.DateTimeFormat("pt-BR");

function EstrelasExibicao({ rating }: { rating: number }) {
  return (
    <span aria-label={`${rating} de 5 estrelas`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <span key={i} className={i <= rating ? "text-amber-500" : "text-muted-foreground"}>
          ★
        </span>
      ))}
    </span>
  );
}

export function AvaliacaoPublicaCard({ avaliacao }: { avaliacao: AvaliacaoPublica }) {
  return (
    <div className="flex flex-col gap-1 border-b py-3 last:border-b-0">
      <div className="flex items-center justify-between">
        <EstrelasExibicao rating={avaliacao.rating} />
        <span className="text-xs text-muted-foreground">{formatadorData.format(new Date(avaliacao.createdAt))}</span>
      </div>
      {avaliacao.comment && <p className="text-sm">{avaliacao.comment}</p>}
    </div>
  );
}
