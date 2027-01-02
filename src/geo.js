// Geografia usada pelo mapa plano e pelo globo.
import { feature, mesh } from 'topojson-client';
import mundo from 'world-atlas/countries-50m.json';
import paises from './paises.json';

export { paises };
export const porIso = new Map(paises.map((p) => [p.iso, p]));
export const isoPorNumero = new Map(paises.map((p) => [p.num, p.iso]));
export const terras = feature(mundo, mundo.objects.countries).features;
export const formaPorIso = new Map(terras.map((f) => [isoPorNumero.get(f.id), f]));
export const divisas = mesh(mundo, mundo.objects.countries, (a, b) => a !== b);
export const costa = mesh(mundo, mundo.objects.land);

/** De onde sai a luz do farol (Brasília) e quanto dura uma volta. */
export const FAROL = { lon: -47.9, lat: -15.8, volta: 15_000 };

/** Cor do território: quanto mais casos, mais quente. */
export const calorDoPais = (n, max) => {
  const f = 0.14 + 0.86 * Math.sqrt(n / max);
  const mix = (a, b) => Math.round(a + (b - a) * f);
  return `rgb(${mix(23, 122)} ${mix(37, 34)} ${mix(44, 24)})`;
};

export const COR = {
  fundo: '#050d12', mar: '#07141b', terra: '#17252c', divisa: '#33474f', costa: '#3f565f',
  grade: 'rgba(64,190,190,.13)', caso: '#ff4326', recente: '#ffb52e', traco: '#ff8a3d', destaque: '#2fd6ee', noite: 'rgba(1,5,9,.24)', aura: 'rgba(47,190,214,.055)', escolhido: '#0d4a58', papel: '#e8f1f2',
};
