/* Comportamento comum das telas de cadastro: lista à esquerda e formulário à
   direita, que alterna entre "novo" e "editando". Os elementos seguem o padrão
   #<prefixo>-form, -titulo, -editando, -salvar e -cancelar no index.html. */
import { $, preencherForm } from '../utils.js';

export function controleCadastro(prefixo, textos) {
  const form = $(`#${prefixo}-form`);
  const campoId = form.elements.namedItem('id');   // form.id seria o id do próprio <form>
  const titulo = $(`#${prefixo}-titulo`);
  const selo = $(`#${prefixo}-editando`);
  const salvar = $(`#${prefixo}-salvar`);
  const cancelar = $(`#${prefixo}-cancelar`);

  const ctl = {
    form,
    get id() { return Number(campoId.value) || null; },
    novo() {
      form.reset();
      campoId.value = '';
      form.classList.remove('editando');
      titulo.textContent = textos.novo;
      salvar.textContent = textos.salvarNovo;
      cancelar.textContent = 'Limpar';
      selo.hidden = true;
      textos.aoMudar?.(null);
    },
    editar(registro) {
      form.reset();
      preencherForm(form, registro);
      form.classList.add('editando');
      titulo.textContent = textos.editar(registro);
      salvar.textContent = 'Salvar alterações';
      cancelar.textContent = 'Cancelar edição';
      selo.hidden = false;
      textos.aoMudar?.(registro);
      if (matchMedia('(max-width: 1180px)').matches) form.scrollIntoView({ behavior: 'smooth', block: 'start' });
      form.querySelector('input:not([type=hidden])')?.focus({ preventScroll: true });
    },
  };
  cancelar.addEventListener('click', () => ctl.novo());
  return ctl;
}

/** Envia o botão de salvar para o estado "salvando…" enquanto a promessa roda. */
export async function salvando(botao, fn) {
  const texto = botao.textContent;
  botao.disabled = true;
  botao.textContent = 'Salvando…';
  try { return await fn(); }
  finally { botao.disabled = false; botao.textContent = texto; }
}
