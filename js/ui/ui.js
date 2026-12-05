/* Primitivas de interface reutilizadas por todas as telas. */
(function (BH) {
  'use strict';

  const { C, time } = BH;

  const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = (value) => String(value == null ? '' : value).replace(/[&<>"']/g, (c) => ESCAPES[c]);

  const balanceClass = (min) => (min > 0 ? 'pos' : min < 0 ? 'neg' : 'zero');
  const balance = (min) => `<span class="balance ${balanceClass(min)}">${time.formatDuration(min, true)}</span>`;
  const timeOrDash = (v) => (v ? esc(v) : '<span class="muted">--:--</span>');

  function toast(message, type = 'success') {
    const host = document.getElementById('toasts');
    const node = document.createElement('div');
    node.className = `toast ${type}`;
    node.setAttribute('role', type === 'error' ? 'alert' : 'status');
    node.textContent = message;
    host.appendChild(node);
    setTimeout(() => node.remove(), C.TOAST_MS);
  }

  /** Diálogo de confirmação acessível (elemento <dialog>). Resolve true/false. */
  function confirm(message, { confirmLabel = 'Confirmar', danger = false } = {}) {
    const dialog = document.getElementById('confirm-dialog');
    dialog.querySelector('[data-message]').textContent = message;
    const ok = dialog.querySelector('[data-ok]');
    ok.textContent = confirmLabel;
    ok.className = danger ? 'btn danger' : 'btn primary';
    const form = dialog.querySelector('form');
    // Resolve direto no envio do formulário/Esc em vez do evento "close", que nem todo motor dispara de forma confiável.
    return new Promise((resolve) => {
      function done(result) {
        form.removeEventListener('submit', onSubmit);
        dialog.removeEventListener('cancel', onCancel);
        dialog.close();
        resolve(result);
      }
      function onSubmit(ev) {
        ev.preventDefault();
        done(Boolean(ev.submitter) && ev.submitter.value === 'ok');
      }
      function onCancel(ev) {
        ev.preventDefault();
        done(false);
      }
      form.addEventListener('submit', onSubmit);
      dialog.addEventListener('cancel', onCancel);
      dialog.showModal();
      ok.focus();
    });
  }

  /** Mostra a lista de erros de validação dentro do formulário (ou limpa, se vazia). */
  function showErrors(form, errors) {
    const box = form.querySelector('.form-errors');
    box.hidden = !errors.length;
    box.innerHTML = errors.length ? `<ul>${errors.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>` : '';
    if (errors.length) box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  const errorBox = () => '<div class="form-errors" role="alert" hidden></div>';

  function download(filename, content, mime) {
    const url = URL.createObjectURL(new Blob([content], { type: mime }));
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  /** Valores de texto do formulário, já sem espaços nas pontas. */
  const formValues = (form) => Object.fromEntries(
    Array.from(new FormData(form).entries(), ([k, v]) => [k, typeof v === 'string' ? v.trim() : v]),
  );

  const options = (map, selected) => Object.entries(map)
    .map(([value, text]) => `<option value="${esc(value)}"${value === selected ? ' selected' : ''}>${esc(text)}</option>`)
    .join('');

  function statusBadge(st) {
    return `<span class="badge status-${esc(st)}">${esc(C.STATUS_LABELS[st])}</span>`;
  }

  /** Executa uma ação assíncrona da tela mostrando qualquer exceção como aviso, sem engoli-la. */
  async function guard(action) {
    try {
      return await action();
    } catch (err) {
      toast(err.message || String(err), 'error');
      throw err;
    }
  }

  BH.ui = Object.freeze({
    esc, balance, balanceClass, timeOrDash, toast, confirm, showErrors, errorBox,
    download, formValues, options, statusBadge, guard,
  });
})(window.BH = window.BH || {});
