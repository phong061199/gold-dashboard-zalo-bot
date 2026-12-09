const { fetchWorldGold, fetchDoji, fetchBtmc } = require('./scrapers/vangToday');
const { fetchSjc, fetchPnj } = require('./scrapers/baomoi');
const { fetchMiHong } = require('./scrapers/mihong');
const { fetchNgocDu } = require('./scrapers/ngocdu');
const { saveSnapshot, getCurrent } = require('./store');

async function safeFetch(name, fn) {
  try {
    const data = await fn();
    return { ok: true, data };
  } catch (err) {
    console.error(`[aggregator] Lỗi lấy giá ${name}:`, err.message);
    return { ok: false, error: err.message };
  }
}

async function updateAll() {
  const [world, sjc, pnj, mihong, ngocdu, doji, btmc] = await Promise.all([
    safeFetch('world', fetchWorldGold),
    safeFetch('sjc', fetchSjc),
    safeFetch('pnj', fetchPnj),
    safeFetch('mihong', fetchMiHong),
    safeFetch('ngocdu', fetchNgocDu),
    safeFetch('doji', fetchDoji),
    safeFetch('btmc', fetchBtmc),
  ]);

  const previous = getCurrent();

  const snapshot = {
    timestamp: Date.now(),
    world: world.ok ? world.data : previous?.world || null,
    sources: {
      sjc: sjc.ok ? sjc.data : previous?.sources?.sjc || null,
      pnj: pnj.ok ? pnj.data : previous?.sources?.pnj || null,
      mihong: mihong.ok ? mihong.data : previous?.sources?.mihong || null,
      ngocdu: ngocdu.ok ? ngocdu.data : previous?.sources?.ngocdu || null,
      doji: doji.ok ? doji.data : previous?.sources?.doji || null,
      btmc: btmc.ok ? btmc.data : previous?.sources?.btmc || null,
    },
    errors: [world, sjc, pnj, mihong, ngocdu, doji, btmc]
      .map((r, i) =>
        !r.ok
          ? {
              source: ['world', 'sjc', 'pnj', 'mihong', 'ngocdu', 'doji', 'btmc'][i],
              error: r.error,
            }
          : null
      )
      .filter(Boolean),
  };

  saveSnapshot(snapshot);
  return snapshot;
}

module.exports = { updateAll };
