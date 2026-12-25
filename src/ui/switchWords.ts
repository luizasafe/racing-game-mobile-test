/** Mostra as duas opções de uma chave lado a lado, com a que vale acesa. */
export function switchWords(button: HTMLButtonElement, labels: readonly [string, string], first: boolean) {
  if (!button.classList.contains('word-switch')) {
    button.classList.add('word-switch');
    button.replaceChildren(...labels.map((label) => {
      const word = document.createElement('span');
      word.textContent = label;
      return word;
    }));
    // Tocar na que já vale não troca.
    button.addEventListener('click', (event) => {
      if ((event.target as Element).classList.contains('is-on')) event.stopImmediatePropagation();
    }, { capture: true });
  }
  [...button.children].forEach((word, i) => word.classList.toggle('is-on', (i === 0) === first));
}
