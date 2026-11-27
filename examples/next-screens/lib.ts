export const EPISODES = [1, 2, 3, 4, 5, 6].map((n) => ({ id: `ep-${n}`, title: `Episodio ${n}`, text: 'Por qué el cielo es azul, explicado en un minuto.' }));
export const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
