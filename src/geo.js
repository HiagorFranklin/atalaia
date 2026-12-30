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

export const COR = {
  fundo: '#050d12', mar: '#07141b', terra: '#17252c', divisa: '#33474f', costa: '#3f565f',
  grade: 'rgba(64,190,190,.13)', caso: '#ff4326', recente: '#ffb52e', traco: '#ff8a3d', destaque: '#2fd6ee', noite: 'rgba(1,5,9,.24)', escolhido: '#0d4a58', papel: '#e8f1f2',
};
