// srs.test.js — testes da repetição espaçada e do plano de voo.

import { teste, igual } from './harness.js';
import { atualizar, devidas, dominada, dia, somarDias, proximoModo, INTERVALOS } from '../js/srs.js';
import { palavrasEsperadas, estadoPlano, nivelAtual, diasSeguidos } from '../js/plano.js';

const T = (txt) => new Date(`${txt}T12:00:00`).getTime(); // meio-dia local
const tent = (data, resultado, modo = 'escrita') => ({ t: T(data), resultado, modo });

teste('somarDias atravessa meses e anos', () => {
  igual(somarDias('2026-12-31', 1), '2027-01-01');
  igual(somarDias('2026-02-27', 3), '2026-03-02');
});

teste('palavra nova certa vai para a caixa 1 (volta amanhã)', () => {
  igual(atualizar({}, 'certo', T('2026-12-01')), { caixa: 1, proxima: '2026-12-02' });
});

teste('acertar na hora sobe uma caixa com o intervalo certo', () => {
  const f = { caixa: 2, proxima: '2026-12-01' };
  igual(atualizar(f, 'certo', T('2026-12-01')), { caixa: 3, proxima: somarDias('2026-12-01', INTERVALOS[3]) });
});

teste('acertar antes da hora não sobe (não vale empinar)', () => {
  const f = { caixa: 2, proxima: '2026-12-05' };
  igual(atualizar(f, 'certo', T('2026-12-01')), { caixa: 2, proxima: '2026-12-05' });
});

teste('errar volta à caixa 1 e repete amanhã', () => {
  igual(atualizar({ caixa: 4, proxima: '2026-12-01' }, 'errado', T('2026-12-01')), { caixa: 1, proxima: '2026-12-02' });
});

teste('quase certo fica na mesma caixa e repete amanhã', () => {
  igual(atualizar({ caixa: 3, proxima: '2026-12-01' }, 'quase', T('2026-12-01')), { caixa: 3, proxima: '2026-12-02' });
});

teste('a caixa máxima não passa de 5', () => {
  igual(atualizar({ caixa: 5, proxima: '2026-12-01' }, 'certo', T('2026-12-01')).caixa, 5);
});

teste('devidas: só as que chegaram à data, as mais atrasadas primeiro', () => {
  const fichas = [
    { id: 'a', proxima: '2026-12-03' },
    { id: 'b', proxima: '2026-11-20' },
    { id: 'c', proxima: '2026-12-01' },
    { id: 'd' },
  ];
  igual(devidas(fichas, '2026-12-01').map((f) => f.id), ['d', 'b', 'c']);
});

teste('dominada: 3 dias diferentes, escrita e ditado', () => {
  igual(dominada({ tentativas: [tent('2026-12-01', 'certo'), tent('2026-12-02', 'certo', 'ditado'), tent('2026-12-05', 'certo')] }), true);
});

teste('não dominada: só 2 dias', () => {
  igual(dominada({ tentativas: [tent('2026-12-01', 'certo'), tent('2026-12-01', 'certo', 'ditado'), tent('2026-12-02', 'certo')] }), false);
});

teste('não dominada: nunca de ouvido', () => {
  igual(dominada({ tentativas: [tent('2026-12-01', 'certo'), tent('2026-12-02', 'certo'), tent('2026-12-03', 'certo')] }), false);
});

teste('não dominada: "quase" e escolha múltipla não contam', () => {
  igual(dominada({ tentativas: [tent('2026-12-01', 'quase'), tent('2026-12-02', 'certo', 'ditado'), tent('2026-12-03', 'certo', 'escolha'), tent('2026-12-04', 'certo')] }), false);
});

teste('um erro apaga o domínio (desce de nível)', () => {
  const t = [tent('2026-12-01', 'certo'), tent('2026-12-02', 'certo', 'ditado'), tent('2026-12-03', 'certo'), tent('2026-12-04', 'errado')];
  igual(dominada({ tentativas: t }), false);
});

teste('proximoModo escolhe o modo que falta', () => {
  igual(proximoModo({ tentativas: [tent('2026-12-01', 'certo')] }, true), 'ditado');
  igual(proximoModo({ tentativas: [tent('2026-12-01', 'certo', 'ditado')] }, true), 'escrita');
  igual(proximoModo({ tentativas: [] }, false), 'escrita');
});

// ---------- plano de voo ----------
const inicio = T('2026-12-01');
const exame = T('2031-06-01');

teste('plano: no início esperas 0 palavras e no fim 4000', () => {
  igual(palavrasEsperadas(inicio, exame, inicio), 0);
  igual(palavrasEsperadas(inicio, exame, exame), 4000);
});

teste('plano: a 15% do tempo devias ter o A1 (650)', () => {
  igual(palavrasEsperadas(inicio, exame, inicio + 0.15 * (exame - inicio)), 650);
});

teste('plano: adiantado, em dia e atrasado', () => {
  const agora = inicio + 0.15 * (exame - inicio); // esperadas 650
  igual(estadoPlano({ dominadas: 900, inicioMs: inicio, exameMs: exame, agoraMs: agora }).ritmo, 'adiantado');
  igual(estadoPlano({ dominadas: 640, inicioMs: inicio, exameMs: exame, agoraMs: agora }).ritmo, 'em-dia');
  igual(estadoPlano({ dominadas: 550, inicioMs: inicio, exameMs: exame, agoraMs: agora }).ritmo, 'atrasado');
  igual(estadoPlano({ dominadas: 200, inicioMs: inicio, exameMs: exame, agoraMs: agora }).ritmo, 'muito-atrasado');
});

teste('plano: no primeiro dia estás em dia', () => {
  igual(estadoPlano({ dominadas: 0, inicioMs: inicio, exameMs: exame, agoraMs: inicio }).ritmo, 'em-dia');
});

teste('plano: palavras por semana até à próxima escala', () => {
  const e = estadoPlano({ dominadas: 0, inicioMs: inicio, exameMs: exame, agoraMs: inicio });
  igual(e.proxima.nivel, 'A1');
  igual(e.porSemana > 0 && e.porSemana < 30, true);
});

teste('nível atual pelo vocabulário', () => {
  igual(nivelAtual(0), 'A1');
  igual(nivelAtual(700), 'A2');
  igual(nivelAtual(5000), 'B2');
});

teste('dias seguidos', () => {
  igual(diasSeguidos(['2026-11-29', '2026-11-30', '2026-12-01'], '2026-12-01', '2026-11-30'), 3);
  igual(diasSeguidos(['2026-11-29', '2026-11-30'], '2026-12-01', '2026-11-30'), 2);
  igual(diasSeguidos(['2026-11-28'], '2026-12-01', '2026-11-30'), 0);
});

teste('dia() usa a data local', () => {
  igual(dia(T('2026-12-01')), '2026-12-01');
});
