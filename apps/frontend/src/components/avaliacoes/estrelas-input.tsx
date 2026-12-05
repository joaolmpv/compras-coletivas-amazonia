import { Fragment } from "react";

// Estrelas via radio+label (sem JS) -- ordem no DOM e 5,4,3,2,1 com
// flex-row-reverse pra exibir 1..5 da esquerda pra direita; o seletor de
// irmao geral (Tailwind "peer-checked:" compila pra "~", que seleciona
// TODOS os irmaos seguintes, nao so o adjacente) ilumina a propria
// estrela marcada e todas as seguintes no DOM -- que, com a ordem
// invertida, sao visualmente as estrelas ANTERIORES (de 1 at a marcada).
// Input e label precisam ser irmaos DIRETOS do fieldset pra isso
// funcionar -- nao aninhar o <input> dentro do proprio <label>.
export function EstrelasInput({ name = "rating" }: { name?: string }) {
  return (
    <fieldset className="flex flex-row-reverse items-center gap-1" aria-label="Nota de 1 a 5 estrelas">
      {[5, 4, 3, 2, 1].map((valor) => (
        <Fragment key={valor}>
          <input id={`${name}-${valor}`} type="radio" name={name} value={valor} required className="peer sr-only" />
          <label
            htmlFor={`${name}-${valor}`}
            className="cursor-pointer text-2xl text-muted-foreground peer-checked:text-amber-500"
          >
            ★
          </label>
        </Fragment>
      ))}
    </fieldset>
  );
}
