const express = require('express');
const { getCurrent, getHistorySince } = require('../store');
const { updateAll } = require('../aggregator');
const { crawlAndSyncHistory } = require('../scrapers/historyCrawler');
const { predictTomorrowGold } = require('../ai/goldPredictor');

const router = express.Router();
const predictCache = new Map();
const PREDICT_CACHE_TTL_MS = 3 * 60 * 1000;

// GET /api/current -> snapshot giá mới nhất
router.get('/current', (req, res) => {
  const current = getCurrent();
  if (!current) return res.status(503).json({ error: 'Chưa có dữ liệu, hệ thống vừa khởi động.' });
  res.json(current);
});

// GET /api/history?days=30 -> lịch sử để vẽ biểu đồ (theo ngày: 1, tuần: 7, tháng: 30, 3 tháng: 90)
router.get('/history', (req, res) => {
  const days = Math.min(365, Math.max(1, parseInt(req.query.days, 10) || 30));
  res.json(getHistorySince(days));
});

// POST /api/refresh -> ép cào lại snapshot hiện tại ngay lập tức
router.post('/refresh', async (req, res) => {
  try {
    const snapshot = await updateAll();
    res.json(snapshot);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST & GET /api/sync-history -> cào & đồng bộ dữ liệu lịch sử 3 tháng (90 ngày) gần nhất
router.all('/sync-history', async (req, res) => {
  try {
    const days = Math.min(365, Math.max(7, parseInt(req.query.days || req.body?.days, 10) || 90));
    const result = await crawlAndSyncHistory(days);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/predict?subject=sjc&refresh=0 -> AI dự đoán giá vàng ngày mai (Biểu đồ kỹ thuật + Báo chí)
router.get('/predict', async (req, res) => {
  try {
    const subject = (req.query.subject || 'sjc').toLowerCase();
    const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
    const cached = predictCache.get(subject);
    if (!forceRefresh && cached && Date.now() - cached.ts < PREDICT_CACHE_TTL_MS) {
      return res.json({ ...cached.data, fromCache: true });
    }
    const result = await predictTomorrowGold(subject);
    predictCache.set(subject, { ts: Date.now(), data: result });
    res.json({ ...result, fromCache: false });
  } catch (err) {
    console.error('[api/predict] Lỗi dự báo:', err.message);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
