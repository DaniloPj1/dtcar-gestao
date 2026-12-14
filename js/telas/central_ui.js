// Peças pequenas da Central do meu número (chave liga/desliga, fichas de escolha, campos que gravam ao terminar).
import { html, useState, useEffect } from "../lib.js";

/** Chave liga/desliga com o estado ESCRITO (Ligado / Desligado): em preto e branco continua claro. */
export const Chave = ({ on, onChange, off = false, rotulo = "", ligada = "Ligado", desligada = "Desligado" }) =>
  html`<button type="button" class=${"ce-sw" + (on ? " on" : "")} role="switch" aria-checked=${on ? "true" : "false"} aria-label=${rotulo || undefined}
    disabled=${off} onClick=${onChange}>${on ? ligada : desligada}</button>`;

/** Linha "texto + chave". */
export const LinhaChave = ({ titulo, desc, on, onChange, off, ligada, desligada }) => html`<div class="ce-lin">
  <p><b>${titulo}</b>${desc ? html`<span>${desc}</span>` : null}</p>
  <${Chave} on=${on} onChange=${onChange} off=${off} rotulo=${titulo} ligada=${ligada} desligada=${desligada} /></div>`;

/** Ficha de escolha (uma entre várias, ou várias). */
export const Ficha = ({ nome, on, onClick, off = false }) =>
  html`<button type="button" class=${"ce-chip" + (on ? " on" : "")} aria-pressed=${on ? "true" : "false"} disabled=${off} onClick=${onClick}>${nome}</button>`;

/** Texto que o Danilo digita: aparece na hora na tela e só grava quando ele sai do campo (não grava a cada letra). */
export function Texto({ valor, onGravar, area = false, max = 1200, onVivo, ...resto }) {
  const [v, setV] = useState(valor || "");
  useEffect(() => { setV(valor || ""); }, [valor]);
  const muda = e => { const t = e.target.value.slice(0, max); setV(t); if (onVivo) onVivo(t); };
  const fim = e => { const t = e.target.value.slice(0, max); if (t !== (valor || "")) onGravar(t); };
  return area ? html`<textarea class="inp" maxlength=${max} value=${v} onInput=${muda} onBlur=${fim} ...${resto}></textarea>`
    : html`<input class="inp" maxlength=${max} value=${v} onInput=${muda} onBlur=${fim} ...${resto} />`;
}

/** Número com limites: ao sair do campo, corta no mínimo/máximo e grava. */
export function Numero({ valor, min, max, onGravar, ...resto }) {
  const [v, setV] = useState(String(valor));
  useEffect(() => { setV(String(valor)); }, [valor]);
  const fim = () => { const n = Number(v); const c = Number.isFinite(n) && v !== "" ? Math.min(max, Math.max(min, Math.round(n))) : min;
    setV(String(c)); if (c !== Number(valor)) onGravar(c); };
  return html`<input class="inp ce-num" type="number" min=${min} max=${max} value=${v} onInput=${e => setV(e.target.value)} onBlur=${fim}
    onKeyDown=${e => { if (e.key === "Enter") e.target.blur(); }} ...${resto} />`;
}

/** Hora (HH:MM) que grava ao mudar. */
export const Hora = ({ valor, onGravar, ...resto }) =>
  html`<input class="inp" type="time" value=${valor || ""} onChange=${e => onGravar(e.target.value)} ...${resto} />`;
