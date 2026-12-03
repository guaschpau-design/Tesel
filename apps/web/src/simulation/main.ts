// The presentation simulator (ADR-0169): the app itself, on a world that exists only in this page.
// Its address says which show to play, at which moment to open it and in which language:
// `?show=torredembarra&momento=3&lang=en`. No page of the site links here.

import { mount } from 'svelte';

import '../app.css';
import { detectLocale } from '../lib/i18n/index.ts';
import { DEFAULT_SHOW, SHOWS } from './shows/index.ts';
import Simulator from './Simulator.svelte';

const target = document.getElementById('app');
if (!target) throw new Error('index.html must contain #app');

const asked = new URLSearchParams(window.location.search);
const locale = detectLocale([asked.get('lang') ?? '', ...navigator.languages]);
const show = (SHOWS.get(asked.get('show') ?? '') ?? DEFAULT_SHOW)(locale);
// Moments are numbered from 1 in the address, as the bar shows them.
const start = Math.max(0, Math.trunc(Number(asked.get('momento') ?? 1)) - 1 || 0);

export default mount(Simulator, { target, props: { show, locale, start } });
